import nodemailer from 'nodemailer';
import { getSetting, setSetting } from './db.mjs';

export function mailConfig(db) {
  const stored = getSetting(db, 'mail', {}) || {};
  return {
    host: String(process.env.SMTP_HOST || stored.host || ''),
    port: Number(process.env.SMTP_PORT || stored.port || 587),
    secure: String(process.env.SMTP_SECURE || stored.secure || '') === 'true',
    user: String(process.env.SMTP_USER || stored.user || ''),
    pass: String(process.env.SMTP_PASS || stored.pass || ''),
    fromEmail: String(process.env.SMTP_FROM || stored.fromEmail || ''),
    fromName: String(stored.fromName || ''),
  };
}

function fail(message, status = 400) {
  throw Object.assign(new Error(message), { status });
}

export function mailStatus(db) {
  const config = mailConfig(db);
  return {
    configured: Boolean(config.host && config.fromEmail),
    host: config.host,
    port: config.port,
    secure: config.secure,
    user: config.user,
    fromEmail: config.fromEmail,
    fromName: config.fromName,
    hasPassword: Boolean(config.pass),
    source: process.env.SMTP_HOST ? 'environment' : 'settings',
  };
}

export function saveMailSettings(db, input = {}) {
  const old = getSetting(db, 'mail', {}) || {};
  const host = String(input.host ?? old.host ?? '').trim();
  const fromEmail = String(input.fromEmail ?? old.fromEmail ?? '').trim();
  const port = Number(input.port ?? old.port ?? 587);
  const secure = input.secure === true || input.secure === 'true';
  const user = String(input.user ?? old.user ?? '').trim();
  const pass = input.pass === undefined || input.pass === '' ? String(old.pass || '') : String(input.pass);
  const fromName = String(input.fromName ?? old.fromName ?? '').trim();
  if (host && !/^[a-z0-9.-]+$/i.test(host)) fail('Invalid SMTP host / مضيف SMTP غير صالح');
  if (!Number.isInteger(port) || port < 1 || port > 65535) fail('Invalid SMTP port / منفذ SMTP غير صالح');
  if (fromEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(fromEmail)) fail('Invalid sender email / بريد المرسل غير صالح');
  if (user && !pass) fail('SMTP password is required when a username is set / كلمة مرور SMTP مطلوبة');
  const next = { host, port, secure, user, pass, fromEmail, fromName };
  setSetting(db, 'mail', next);
  return mailStatus(db);
}

export async function sendMail(db, { to, subject, text, html, attachments = [] }) {
  const config = mailConfig(db);
  if (!config.host || !config.fromEmail) {
    fail('Email is not configured. Add SMTP settings first. / البريد غير مهيأ. أضف إعدادات SMTP أولاً.', 409);
  }
  if (!to || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(to))) {
    fail('A valid recipient email is required / بريد المستلم مطلوب', 409);
  }
  const transporter = nodemailer.createTransport({
    host: config.host,
    port: config.port,
    secure: config.secure,
    auth: config.user ? { user: config.user, pass: config.pass } : undefined,
    connectionTimeout: 15000,
    greetingTimeout: 15000,
    socketTimeout: 30000,
  });
  return transporter.sendMail({
    from: config.fromName ? `"${config.fromName}" <${config.fromEmail}>` : config.fromEmail,
    to,
    subject,
    text,
    html,
    attachments,
  });
}
