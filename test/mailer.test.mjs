import test from 'node:test';
import assert from 'node:assert/strict';
import { openDatabase } from '../server/db.mjs';
import { mailStatus, saveMailSettings } from '../server/mailer.mjs';

test('mail settings are private and preserve an existing password', () => {
  const db = openDatabase(':memory:');
  assert.equal(mailStatus(db).configured, false);

  const saved = saveMailSettings(db, {
    host: 'smtp.example.com',
    port: 587,
    secure: false,
    user: 'hr@example.com',
    pass: 'first-secret',
    fromEmail: 'hr@example.com',
    fromName: 'Deep HR',
  });
  assert.equal(saved.configured, true);
  assert.equal(saved.hasPassword, true);
  assert.equal(saved.pass, undefined);
  assert.equal(mailStatus(db).pass, undefined);

  const updated = saveMailSettings(db, { host: 'smtp.example.com', port: 465, secure: true, fromEmail: 'hr@example.com' });
  assert.equal(updated.hasPassword, true);
  assert.equal(updated.port, 465);
  assert.equal(updated.secure, true);
});

test('mail settings reject invalid ports and sender addresses', () => {
  const db = openDatabase(':memory:');
  assert.throws(() => saveMailSettings(db, { host: 'smtp.example.com', port: 70000, fromEmail: 'hr@example.com' }), /port/i);
  assert.throws(() => saveMailSettings(db, { host: 'smtp.example.com', port: 587, fromEmail: 'not-an-email' }), /email/i);
});
