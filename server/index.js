import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import cookieParser from 'cookie-parser';
import express from 'express';
import { rateLimit } from 'express-rate-limit';
import { connectDB, disconnectDB, isDbConnected } from './config/db.js';
import { env } from './config/env.js';
import authRoutes from './routes/auth.js';
import conversationRoutes from './routes/conversations.js';
import imageRoutes from './routes/images.js';
import listingRoutes from './routes/listings.js';
import notificationRoutes from './routes/notifications.js';
import orderRoutes from './routes/orders.js';
import supportRoutes from './routes/support.js';
import userRoutes from './routes/users.js';

const app = express();
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const distDir = path.resolve(__dirname, '../dist');
const distIndexPath = path.join(distDir, 'index.html');

if (env.isProduction) {
  app.set('trust proxy', 1);
}

const allowedOrigins = new Set(env.corsOrigins);
const LAN_ORIGIN_RE =
  /^http:\/\/(10\.\d{1,3}\.\d{1,3}\.\d{1,3}|192\.168\.\d{1,3}\.\d{1,3}|172\.(1[6-9]|2\d|3[01])\.\d{1,3}\.\d{1,3})(:\d{1,5})?$/;

function isAllowedOrigin(origin) {
  if (!origin) return false;
  if (allowedOrigins.has(origin)) return true;
  if (env.isProduction || !LAN_ORIGIN_RE.test(origin)) return false;
  try {
    const { hostname } = new URL(origin);
    return hostname.split('.').every((octet) => Number(octet) <= 255);
  } catch {
    return false;
  }
}

app.use((req, res, next) => {
  const origin = req.headers.origin;
  if (isAllowedOrigin(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Credentials', 'true');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
  }
  if (req.method === 'OPTIONS') {
    return res.status(204).end();
  }
  return next();
});

app.use(express.json({ limit: '2mb' }));
app.use(cookieParser());

app.get('/api/health', (_req, res) => {
  const connected = isDbConnected();
  res.status(connected ? 200 : 503).json({
    ok: connected,
    database: connected ? 'connected' : 'disconnected',
  });
});

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 30,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  skip: (req) => req.method === 'GET' && (req.path === '/me' || req.path === '/config'),
  message: { error: 'Too many authentication requests. Please try again in a few minutes.' },
});

const supportLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 60,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { error: 'Too many support requests. Please wait a few minutes.' },
});

app.use('/api/auth', authLimiter, authRoutes);
app.use('/api/users', userRoutes);
app.use('/api/images', imageRoutes);
app.use('/api/listings', listingRoutes);
app.use('/api/orders', orderRoutes);
app.use('/api/conversations', conversationRoutes);
app.use('/api/notifications', notificationRoutes);
app.use('/api/support', supportLimiter, supportRoutes);

app.use('/api', (_req, res) => {
  res.status(404).json({ error: 'API endpoint not found.' });
});

// Serve the built React frontend from the same URL in production (Render / Railway).
if (env.isProduction && fs.existsSync(distIndexPath)) {
  app.use(express.static(distDir));
  app.use((req, res, next) => {
    if (req.method === 'GET' && !req.path.startsWith('/api')) {
      return res.sendFile(distIndexPath);
    }
    return next();
  });
}

app.use((err, _req, res, _next) => {
  if (err?.code === 'LIMIT_FILE_SIZE') {
    return res.status(400).json({ error: 'Image must be 5 MB or smaller.' });
  }
  if (err?.code === 'LIMIT_FILE_COUNT') {
    return res.status(400).json({ error: 'You can upload up to 4 images at once.' });
  }
  const status = err?.statusCode || err?.status || 500;
  const message =
    status >= 500 && env.isProduction && !err?.expose
      ? 'Internal server error.'
      : err?.message || 'Something went wrong.';
  if (status >= 500) {
    console.error('[api-error]', err);
  }
  return res.status(status).json({ error: message });
});

async function start() {
  try {
    await connectDB();
    const server = app.listen(env.port, '0.0.0.0', () => {
      const lanUrls = Object.values(os.networkInterfaces())
        .flat()
        .filter((addr) => addr && addr.family === 'IPv4' && !addr.internal)
        .map((addr) => `http://${addr.address}:${env.port}`);
      console.log(`[api] Animal-Hub server listening on http://0.0.0.0:${env.port}`);
      console.log(`[api]   Local PC:  http://localhost:${env.port}`);
      console.log(`[api]   Emulator:  http://10.0.2.2:${env.port}`);
      for (const url of lanUrls) {
        console.log(`[api]   LAN/Phone: ${url}`);
      }
    });

    const shutdown = async () => {
      console.log('\n[api] Shutting down...');
      server.close(async () => {
        await disconnectDB();
        process.exit(0);
      });
    };

    process.once('SIGINT', shutdown);
    process.once('SIGTERM', shutdown);
  } catch (error) {
    console.error('[api] Failed to connect to MongoDB:', error.message);
    process.exit(1);
  }
}

start();
