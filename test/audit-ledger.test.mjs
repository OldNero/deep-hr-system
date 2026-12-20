import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { mkdirSync } from 'node:fs';
import { createApplication } from '../server/index.mjs';
import { openDatabase, auditEvent, queryAuditEvents } from '../server/db.mjs';

const password = 'Fictional-Owner-Password-2026!';
const fixtureCompany = { companyNameAr: 'شركة اختبار ledger', companyNameEn: 'Fictional Ledger Co.', adminName: 'Test Owner', email: 'ledger-owner@example.invalid', password, branchNameAr: 'فرع السجل', branchNameEn: 'Ledger branch', language: 'ar' };
mkdirSync('test-output', { recursive: true });
process.env.STORAGE_PATH = path.resolve('test-output', 'audit-ledger-uploads');
process.env.KEY_PATH = path.resolve('test-output', 'audit-ledger-storage.key');

async function fixture(t) {
  const db = openDatabase(':memory:');
  const { server } = createApplication({ db, disableJobs: true });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  const api = async (route, { method = 'GET', body, cookie, headers = {} } = {}) => {
    const response = await fetch(base + route, {
      method,
      headers: { ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}), ...(cookie ? { Cookie: cookie } : {}), ...headers },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    });
    const text = await response.text();
    let data;
    try { data = JSON.parse(text); } catch { data = text; }
    return { status: response.status, data, text, cookie: response.headers.get('set-cookie')?.split(';')[0] };
  };
  t.after(async () => { await new Promise((resolve) => server.close(resolve)); db.close(); });
  const enroll = async () => {
    const result = await api('/api/setup', { method: 'POST', body: fixtureCompany });
    assert.equal(result.status, 201, JSON.stringify(result.data));
    return result;
  };
  return { api, enroll };
}

test('audit ledger stores request metadata and supports filtering', () => {
  const db = openDatabase(':memory:');
  db.prepare('INSERT INTO users(id,email,name,password_hash,role,permissions,branches,modules,active,language,version,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)').run(
    'u1', 'alice@example.invalid', 'Alice', 'x', 'administrator', '{}', '[]', '[]', 1, 'en', 1, new Date().toISOString(),
  );
  auditEvent(db, { id: 'u1', name: 'Alice' }, { action: 'session.login', entity: 'users', recordId: 'u1', request: { ip: '10.0.0.5', userAgent: 'TestAgent', method: 'POST', path: '/api/login' } });
  auditEvent(db, { id: 'u1', name: 'Alice' }, { action: 'user.updated', entity: 'users', recordId: 'u1', before: { name: 'Alice' }, after: { name: 'Alicia' } });
  auditEvent(db, { id: 'system', name: 'System' }, { action: 'backup.succeeded', entity: 'backups' });
  const all = queryAuditEvents(db, {});
  assert.equal(all.total, 3);
  assert.equal(all.events[0].action, 'backup.succeeded');
  const login = all.events.find((event) => event.action === 'session.login');
  assert.equal(login.actorName, 'Alice');
  assert.equal(login.changes.request.ip, '10.0.0.5');
  assert.equal(login.changes.request.userAgent, 'TestAgent');
  assert.equal(login.changes.request.path, '/api/login');
  assert.equal(queryAuditEvents(db, { q: 'Alicia' }).total, 1);
  assert.equal(queryAuditEvents(db, { actorId: 'u1' }).total, 2);
  const today = new Date().toISOString().slice(0, 10);
  assert.equal(queryAuditEvents(db, { from: today, to: today }).total, 3);
  assert.ok(all.actions.includes('session.login'));
  assert.ok(all.actors.some((actor) => actor.id === 'u1' && actor.email === 'alice@example.invalid'));
  assert.ok(all.actors.some((actor) => actor.id === 'system'));
  db.close();
});

test('activity ledger API records who did what and is admin only', async (t) => {
  const { api, enroll } = await fixture(t);
  const owner = await enroll();
  const viewerResult = await api('/api/users', { method: 'POST', cookie: owner.cookie, body: { name: 'Read only', email: 'viewer-ledger@example.invalid', password: 'Fictional-Viewer-Password!', role: 'viewer' } });
  assert.equal(viewerResult.status, 201, JSON.stringify(viewerResult.data));
  const viewerLogin = await api('/api/login', { method: 'POST', body: { email: 'viewer-ledger@example.invalid', password: 'Fictional-Viewer-Password!' } });
  assert.equal(viewerLogin.status, 200, JSON.stringify(viewerLogin.data));

  const failedLogin = await api('/api/login', { method: 'POST', body: { email: fixtureCompany.email, password: 'wrong' }, headers: { 'User-Agent': 'LedgerTest/1.0' } });
  assert.equal(failedLogin.status, 401);
  const created = await api('/api/views', { method: 'POST', cookie: owner.cookie, body: { collection: 'employees', name: 'Ledger view', data: { search: 'x' } } });
  assert.equal(created.status, 201, JSON.stringify(created.data));
  const preferences = await api('/api/preferences', { method: 'PUT', cookie: owner.cookie, body: { language: 'en' } });
  assert.equal(preferences.status, 200);
  const logout = await api('/api/logout', { method: 'POST', cookie: owner.cookie, body: {}, headers: { 'User-Agent': 'LedgerTest/1.0' } });
  assert.equal(logout.status, 200);

  const denied = await api('/api/audit', { cookie: viewerLogin.cookie });
  assert.equal(denied.status, 403);
  const relogin = await api('/api/login', { method: 'POST', body: { email: fixtureCompany.email, password } });
  assert.equal(relogin.status, 200, JSON.stringify(relogin.data));
  const list = await api('/api/audit?limit=50', { cookie: relogin.cookie });
  assert.equal(list.status, 200, JSON.stringify(list.data));
  assert.ok(Array.isArray(list.data.events));
  assert.ok(list.data.total >= 6);
  for (const action of ['session.login-failed', 'view.created', 'preferences.updated', 'session.logout', 'session.login']) {
    assert.ok(list.data.events.some((event) => event.action === action), action);
  }
  const failed = list.data.events.find((event) => event.action === 'session.login-failed');
  assert.equal(failed.changes.request.userAgent, 'LedgerTest/1.0');
  assert.ok(failed.changes.request.ip);
  assert.equal(failed.changes.details.email, fixtureCompany.email);
  assert.ok(failed.changes.request.path === '/api/login');
  const filtered = await api('/api/audit?action=view.created', { cookie: relogin.cookie });
  assert.equal(filtered.status, 200);
  assert.equal(filtered.data.events.length, 1);
  assert.equal(filtered.data.events[0].changes.details.name, 'Ledger view');
  const search = await api('/api/audit?q=Ledger%20view', { cookie: relogin.cookie });
  assert.equal(search.status, 200);
  assert.ok(search.data.events.some((event) => event.action === 'view.created'));
  assert.ok(search.data.actors.some((actor) => actor.id === viewerResult.data.id));
});
