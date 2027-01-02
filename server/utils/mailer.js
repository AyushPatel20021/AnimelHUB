import nodemailer from 'nodemailer';
import { env, hasEmailProvider, hasSmtp } from '../config/env.js';

let transporter = null;

function getTransporter() {
  if (!transporter) {
    transporter = nodemailer.createTransport({
      host: env.smtpHost,
      port: env.smtpPort,
      secure: env.smtpPort === 465,
      connectionTimeout: 10000,
      greetingTimeout: 10000,
      socketTimeout: 15000,
      auth: {
        user: env.smtpUser,
        pass: env.smtpPass,
      },
    });
  }
  return transporter;
}

function escapeHtml(value) {
  return String(value || '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function makeMailerError(message, statusCode = 502) {
  const err = new Error(message);
  err.statusCode = statusCode;
  err.expose = true;
  return err;
}

async function sendViaBrevo({ to, subject, text, html, replyTo }) {
  const payload = {
    sender: {
      name: env.emailFromName,
      email: env.emailFromAddress,
    },
    to: [{ email: to }],
    subject,
    textContent: text,
    htmlContent: html,
  };
  if (replyTo) {
    payload.replyTo = { email: replyTo };
  }

  const res = await fetch('https://api.brevo.com/v3/smtp/email', {
    method: 'POST',
    headers: {
      'api-key': env.brevoApiKey,
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(15000),
  });

  if (!res.ok) {
    const errBody = await res.text().catch(() => '');
    console.error(`[mailer] Brevo API error (${res.status}):`, errBody.slice(0, 240));
    throw makeMailerError(
      'Email provider (Brevo) rejected the request. Check BREVO_API_KEY and verify your sender email.',
      502,
    );
  }
  return 'brevo-api';
}

async function sendViaResend({ to, subject, text, html, replyTo }) {
  const payload = {
    from: env.smtpFrom,
    to: [to],
    subject,
    text,
    html,
  };
  if (replyTo) {
    payload.reply_to = replyTo;
  }

  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${env.resendApiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(15000),
  });

  if (!res.ok) {
    const errBody = await res.text().catch(() => '');
    console.error(`[mailer] Resend API error (${res.status}):`, errBody.slice(0, 240));
    throw makeMailerError(
      'Email provider (Resend) rejected the request. Check RESEND_API_KEY and verified sender domain.',
      502,
    );
  }
  return 'resend-api';
}

async function deliverEmail({ to, subject, text, html, replyTo }) {
  if (!hasEmailProvider) {
    throw makeMailerError(
      'Email service is not configured. Set BREVO_API_KEY (or RESEND_API_KEY) on Railway, or SMTP settings locally.',
      503,
    );
  }

  if (env.brevoApiKey) {
    return sendViaBrevo({ to, subject, text, html, replyTo });
  }
  if (env.resendApiKey) {
    return sendViaResend({ to, subject, text, html, replyTo });
  }
  if (!hasSmtp) {
    throw makeMailerError('Email service is not configured.', 503);
  }

  await getTransporter().sendMail({
    from: env.smtpFrom,
    to,
    replyTo,
    subject,
    text,
    html,
  });
  return env.smtpHost;
}

export async function sendOtpEmail(email, otp, name = '', purpose = 'signup') {
  const isReset = purpose === 'reset';
  const cleanName = String(name || '').trim().slice(0, 80);
  const greetingText = cleanName ? `Hello ${cleanName},\n\n` : '';
  const greetingHtml = cleanName
    ? `<p style="margin:0 0 10px;font-size:14px;">Hello ${escapeHtml(cleanName)},</p>`
    : '';
  const subject = isReset
    ? 'Animal-Hub - Password Reset OTP'
    : 'Your Animal-Hub verification code';
  const bodyLead = isReset
    ? 'Use this verification code to reset your Animal-Hub account password:'
    : 'Use this verification code to confirm your email address and create your account:';
  const ignoreNote = isReset
    ? 'If you did not request a password reset, you can safely ignore this email.'
    : 'If you did not request this registration, please ignore this email.';

  try {
    const provider = await deliverEmail({
      to: email,
      subject,
      text: `${greetingText}Your Animal-Hub OTP is ${otp}. It expires in 10 minutes. ${ignoreNote}`,
      html: `<div style="font-family:Inter,Arial,sans-serif;padding:24px;color:#171f1a;background:#f7faf5;border-radius:16px;max-width:460px;">
        <h2 style="color:#1f7333;margin:0 0 10px;">🐾 Animal-Hub</h2>
        ${greetingHtml}
        <p style="margin:0 0 12px;font-size:14px;">${bodyLead}</p>
        <div style="font-size:30px;font-weight:700;letter-spacing:8px;margin:18px 0;padding:14px 18px;background:#dbf2e0;color:#14291a;border-radius:12px;text-align:center;">${otp}</div>
        <p style="color:#616b63;font-size:12px;margin:0;">This code expires in 10 minutes. ${ignoreNote}</p>
      </div>`,
    });
    console.log(`[mailer] Sent OTP email via ${provider} to ${email}`);
    return { deliveredViaSmtp: provider !== 'brevo-api' && provider !== 'resend-api', provider };
  } catch (err) {
    if (err.expose) throw err;
    console.error('[mailer] Failed to send OTP email:', err.code || err.message);
    if (err.code === 'EAUTH') {
      throw makeMailerError(
        'Gmail rejected the SMTP login. Verify SMTP_USER and your 16-character Google App Password.',
        502,
      );
    }
    if (err.code === 'ETIMEDOUT' || err.code === 'ENETUNREACH' || err.code === 'ECONNREFUSED') {
      throw makeMailerError(
        'Email server connection timed out. Railway Free/Hobby plans block SMTP ports (465/587) — add BREVO_API_KEY or RESEND_API_KEY on Railway.',
        503,
      );
    }
    throw makeMailerError('Could not send OTP email right now. Please try again later.', 502);
  }
}

export async function sendSupportEmail({
  userName,
  userEmail,
  userPhone = '',
  topic,
  orderId = '',
  message,
}) {
  const supportInbox = process.env.SUPPORT_EMAIL || env.smtpUser || 'animalhub.200211@gmail.com';
  const safeName = escapeHtml(userName);
  const safeEmail = escapeHtml(userEmail);
  const safePhone = escapeHtml(userPhone || 'Not provided');
  const safeTopic = escapeHtml(topic);
  const safeOrder = escapeHtml(orderId || 'N/A');
  const safeMessage = escapeHtml(message).replaceAll('\n', '<br />');

  try {
    const provider = await deliverEmail({
      to: supportInbox,
      replyTo: userEmail,
      subject: `[Animal-Hub Support] ${topic}${orderId ? ` (${orderId})` : ''} - ${userName}`,
      text: [
        `New Animal-Hub Support Request`,
        `Topic: ${topic}`,
        `From: ${userName} <${userEmail}>`,
        `Phone: ${userPhone || 'Not provided'}`,
        `Order ID: ${orderId || 'N/A'}`,
        ``,
        `Message:`,
        message,
      ].join('\n'),
      html: `<div style="font-family:Inter,Arial,sans-serif;padding:24px;color:#171f1a;background:#f7faf5;border-radius:16px;max-width:540px;">
        <h2 style="color:#1f7333;margin:0 0 12px;">🐾 Animal-Hub Support Request</h2>
        <table style="width:100%;border-collapse:collapse;font-size:13px;margin-bottom:14px;">
          <tr><td style="padding:4px 0;color:#616b63;width:110px;">Support topic</td><td style="padding:4px 0;font-weight:700;">${safeTopic}</td></tr>
          <tr><td style="padding:4px 0;color:#616b63;">From</td><td style="padding:4px 0;">${safeName} (&lt;${safeEmail}&gt;)</td></tr>
          <tr><td style="padding:4px 0;color:#616b63;">Phone</td><td style="padding:4px 0;">${safePhone}</td></tr>
          <tr><td style="padding:4px 0;color:#616b63;">Order ID</td><td style="padding:4px 0;">${safeOrder}</td></tr>
        </table>
        <div style="background:#ffffff;border:1px solid #e1e8e0;border-radius:12px;padding:14px;font-size:13.5px;line-height:1.55;">
          ${safeMessage}
        </div>
        <p style="color:#616b63;font-size:11.5px;margin:14px 0 0;">Reply directly to this email to respond to ${safeName}.</p>
      </div>`,
    });
    console.log(`[mailer] Sent support email (${topic}) via ${provider} to ${supportInbox}`);
    return { deliveredViaSmtp: provider !== 'brevo-api' && provider !== 'resend-api', supportInbox, provider };
  } catch (err) {
    if (err.expose) throw err;
    console.error('[mailer] Failed to send support email:', err.code || err.message);
    if (err.code === 'ETIMEDOUT' || err.code === 'ENETUNREACH' || err.code === 'ECONNREFUSED') {
      throw makeMailerError(
        'Email server connection timed out. Railway Free/Hobby plans block SMTP — add BREVO_API_KEY or RESEND_API_KEY on Railway.',
        503,
      );
    }
    throw makeMailerError('Could not send your support email right now. Please try again.', 502);
  }
}
