import 'dotenv/config';
import crypto from 'node:crypto';

const nodeEnv = process.env.NODE_ENV || 'development';
const isProduction = nodeEnv === 'production';

let jwtSecret = process.env.JWT_SECRET;
if (!jwtSecret || jwtSecret === 'replace-with-a-long-random-secret') {
  if (isProduction) {
    throw new Error('JWT_SECRET must be set to a strong secret in production.');
  }
  jwtSecret = crypto.randomBytes(32).toString('hex');
  console.warn('[env] JWT_SECRET not configured; using an ephemeral dev secret (sessions reset on restart).');
}

const otpSecret =
  process.env.OTP_SECRET && process.env.OTP_SECRET !== 'replace-with-a-long-random-secret'
    ? process.env.OTP_SECRET
    : jwtSecret;

// Support both SMTP_USER/SMTP_PASS and EMAIL_USER/EMAIL_PASS naming conventions.
const rawSmtpUser = (process.env.SMTP_USER || process.env.EMAIL_USER || '').trim();
const rawSmtpPass = (process.env.SMTP_PASS || process.env.EMAIL_PASS || '').trim();
const rawSmtpHost = (process.env.SMTP_HOST || '').trim();
const isGmail =
  rawSmtpHost.toLowerCase().includes('gmail.com') ||
  (!rawSmtpHost && rawSmtpUser.toLowerCase().endsWith('@gmail.com'));

const smtpHost = rawSmtpHost || (isGmail ? 'smtp.gmail.com' : '');
const smtpPort = Number(process.env.SMTP_PORT) || (isGmail ? 465 : 587);
const smtpPass = isGmail ? rawSmtpPass.replace(/\s+/g, '') : rawSmtpPass;
const rawSmtpFrom = (process.env.SMTP_FROM || '').trim();
const smtpFrom =
  rawSmtpFrom && rawSmtpFrom !== 'Animal-Hub <no-reply@animal-hub.example>'
    ? rawSmtpFrom
    : rawSmtpUser
      ? `Animal-Hub <${rawSmtpUser}>`
      : 'Animal-Hub <no-reply@animal-hub.example>';
const brevoApiKey = (process.env.BREVO_API_KEY || '').trim();
const resendApiKey = (process.env.RESEND_API_KEY || '').trim();
const fromMatch = smtpFrom.match(/^(.*?)<([^>]+)>$/);
const emailFromName = (fromMatch ? fromMatch[1] : 'Animal-Hub').trim() || 'Animal-Hub';
const emailFromAddress = (fromMatch ? fromMatch[2] : smtpFrom).trim();

const rawCorsOrigins = (process.env.CORS_ORIGIN || '').trim();
const corsOrigins = [
  'http://localhost:5173',
  'http://127.0.0.1:5173',
  'https://localhost',
  'http://localhost',
  'capacitor://localhost',
  ...rawCorsOrigins
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean),
];

export const env = {
  nodeEnv,
  isProduction,
  port: Number(process.env.PORT) || 5000,
  corsOrigins: [...new Set(corsOrigins)],
  mongodbUri:
    process.env.MONGODB_URI ||
    process.env.MONGO_URI ||
    'mongodb://127.0.0.1:27017/animal-hub',
  jwtSecret,
  otpSecret,
  cookieName: 'ah_session',
  googleClientId: (
    process.env.GOOGLE_CLIENT_ID ||
    process.env.VITE_GOOGLE_CLIENT_ID ||
    ''
  ).trim(),
  isGmail,
  smtpHost,
  smtpPort,
  smtpUser: rawSmtpUser,
  smtpPass,
  smtpFrom,
  brevoApiKey,
  resendApiKey,
  emailFromName,
  emailFromAddress,
};

export const hasSmtp = Boolean(env.smtpHost && env.smtpUser && env.smtpPass);
export const hasEmailProvider = Boolean(env.brevoApiKey || env.resendApiKey || hasSmtp);
