import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { mkdirSync, rmSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import path from 'node:path';
import { openDatabase } from '../server/db.mjs';
import { createApplication } from '../server/index.mjs';

// A legacy database whose users table still has the administrator/viewer-only
// CHECK constraint and no employee_id column.
function legacyDatabase() {
  const dir = path.resolve('test-output', `roles-legacy-${randomUUID()}`);
  mkdirSync(dir, { recursive: true });
  const file = path.join(dir, 'legacy.sqlite');
  const raw = new DatabaseSync(file);
  raw.exec(`CREATE TABLE users(id TEXT PRIMARY KEY,email TEXT NOT NULL UNIQUE COLLATE NOCASE,name TEXT NOT NULL,password_hash TEXT NOT NULL,role TEXT NOT NULL CHECK(role IN ('administrator','viewer')),permissions TEXT NOT NULL DEFAULT '{}',branches TEXT NOT NULL DEFAULT '[]',modules TEXT NOT NULL DEFAULT '[]',active INTEGER NOT NULL DEFAULT 1,language TEXT NOT NULL DEFAULT 'ar',mfa_secret TEXT,mfa_pending TEXT,version INTEGER NOT NULL DEFAULT 1,created_at TEXT NOT NULL);
    INSERT INTO users VALUES('u1','owner@example.invalid','Owner','x','administrator','{}','[]','[]',1,'ar',NULL,NULL,1,'2026-01-01T00:00:00Z');`);
  raw.close();
  return { dir, file };
}

test('the users migration adds manager/employee roles and employee_id to a legacy database', t => {
  const { dir, file } = legacyDatabase();
  const db = openDatabase(file);
  t.after(() => { try { db.close(); } catch {} try { rmSync(dir, { recursive: true, force: true }); } catch {} });
  const columns = db.prepare('PRAGMA table_info(users)').all().map(column => column.name);
  assert.ok(columns.includes('employee_id'));
  const sql = db.prepare("SELECT sql FROM sqlite_master WHERE name='users'").get().sql;
  assert.match(sql, /'manager'/);
  assert.match(sql, /'employee'/);
  // The pre-existing administrator row survives the rebuild.
  assert.equal(db.prepare('SELECT role FROM users WHERE id=?').get('u1').role, 'administrator');
  // New roles are now accepted.
  db.prepare("INSERT INTO users(id,email,name,password_hash,role,created_at,employee_id) VALUES('u2','m@example.invalid','Manager','x','manager','2026-01-01T00:00:00Z',NULL)").run();
  db.prepare("INSERT INTO users(id,email,name,password_hash,role,created_at,employee_id) VALUES('u3','e@example.invalid','Employee','x','employee','2026-01-01T00:00:00Z','emp-1')").run();
  assert.equal(db.prepare('SELECT COUNT(*) n FROM users').get().n, 3);
});

async function apiServer(t) {
  const db = openDatabase(':memory:');
  const { server } = createApplication({ db, disableJobs: true });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(async () => { await new Promise(resolve => server.close(resolve)); db.close(); });
  const base = 'http://127.0.0.1:' + server.address().port;
  const jars = new Map();
  const request = async (path, { method = 'GET', body, as } = {}) => {
    const response = await fetch(base + path, {
      method,
      headers: { ...(as && jars.get(as) ? { Cookie: jars.get(as) } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}) },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    const setCookie = response.headers.get('set-cookie');
    if (as && setCookie) jars.set(as, setCookie.split(';')[0]);
    const text = await response.text();
    let data; try { data = JSON.parse(text); } catch { data = text; }
    return { status: response.status, data };
  };
  return { request, db };
}

async function seed(t) {
  const { request, db } = await apiServer(t);
  const setup = await request('/api/setup', { method: 'POST', body: { companyNameAr: 'شركة', companyNameEn: 'Co', adminName: 'Owner', email: 'owner@example.invalid', password: 'Owner-Password-123!', branchNameAr: 'فرع أ', branchNameEn: 'Branch A' }, as: 'admin' });
  assert.equal(setup.status, 201);
  const boot = await request('/api/bootstrap', { as: 'admin' });
  const branchA = boot.data.branches[0];
  const branchB = (await request('/api/branches', { method: 'POST', body: { nameAr: 'فرع ب', nameEn: 'Branch B' }, as: 'admin' })).data;
  const e1 = (await request('/api/employees', { method: 'POST', body: { nameEn: 'Employee One', branchId: branchA.id, joinDate: '2020-01-01', basicSalaryHalala: 300000 }, as: 'admin' })).data;
  const e2 = (await request('/api/employees', { method: 'POST', body: { nameEn: 'Employee Two', branchId: branchB.id, joinDate: '2020-01-01', basicSalaryHalala: 300000 }, as: 'admin' })).data;
  const manager = await request('/api/users', { method: 'POST', body: { email: 'manager@example.invalid', name: 'Branch manager', password: 'Manager-Password-123!', role: 'manager', branches: [branchA.id] }, as: 'admin' });
  assert.equal(manager.status, 201);
  const employeeUser = await request('/api/users', { method: 'POST', body: { email: 'self@example.invalid', name: 'Self service', password: 'Self-Password-123!', role: 'employee', employeeId: e1.id }, as: 'admin' });
  assert.equal(employeeUser.status, 201);
  assert.equal(employeeUser.data.employeeId, e1.id);
  await request('/api/login', { method: 'POST', body: { email: 'manager@example.invalid', password: 'Manager-Password-123!' }, as: 'manager' });
  await request('/api/login', { method: 'POST', body: { email: 'self@example.invalid', password: 'Self-Password-123!' }, as: 'employee' });
  return { request, db, branchA, branchB, e1, e2 };
}

test('user creation validates the employee link for self-service accounts', async t => {
  const { request } = await apiServer(t);
  await request('/api/setup', { method: 'POST', body: { companyNameAr: 'شركة', companyNameEn: 'Co', adminName: 'Owner', email: 'owner@example.invalid', password: 'Owner-Password-123!', branchNameAr: 'فرع', branchNameEn: 'Branch' }, as: 'admin' });
  const missing = await request('/api/users', { method: 'POST', body: { email: 'x@example.invalid', name: 'X', password: 'Password-123!', role: 'employee' }, as: 'admin' });
  assert.equal(missing.status, 400);
  const unknown = await request('/api/users', { method: 'POST', body: { email: 'x@example.invalid', name: 'X', password: 'Password-123!', role: 'employee', employeeId: 'no-such-employee' }, as: 'admin' });
  assert.equal(unknown.status, 404);
  const manager = await request('/api/users', { method: 'POST', body: { email: 'm@example.invalid', name: 'M', password: 'Password-123!', role: 'manager' }, as: 'admin' });
  assert.equal(manager.status, 201);
});

test('a branch manager writes operational records only inside their branch', async t => {
  const { request, e1, e2, branchB } = await seed(t);
  const own = await request('/api/attendance', { method: 'POST', body: { employeeId: e1.id, workDate: '2026-11-07', scheduledStart: '10:00', scheduledEnd: '18:00', checkIn: '10:00', checkOut: '18:00' }, as: 'manager' });
  assert.equal(own.status, 201);
  const otherBranch = await request('/api/attendance', { method: 'POST', body: { employeeId: e2.id, workDate: '2026-11-07', scheduledStart: '10:00', scheduledEnd: '18:00' }, as: 'manager' });
  assert.equal(otherBranch.status, 403);
  const financial = await request('/api/deductions', { method: 'POST', body: { employeeId: e1.id, amountHalala: 1000, category: 'other_authorized', period: '2026-11' }, as: 'manager' });
  assert.equal(financial.status, 403);
  const users = await request('/api/users', { method: 'POST', body: { email: 'no@example.invalid', name: 'No', password: 'Password-123!', role: 'viewer' }, as: 'manager' });
  assert.equal(users.status, 403);
  const directory = await request('/api/employees', { as: 'manager' });
  assert.ok(directory.data.length > 0);
  assert.ok(directory.data.every(employee => employee.branchId !== branchB.id));
});

test('employee self-service reads only their own records and files their own leave', async t => {
  const { request, e1, e2 } = await seed(t);
  await request('/api/attendance', { method: 'POST', body: { employeeId: e1.id, workDate: '2026-11-07', scheduledStart: '10:00', scheduledEnd: '18:00', checkIn: '10:00', checkOut: '18:00' }, as: 'admin' });
  await request('/api/attendance', { method: 'POST', body: { employeeId: e2.id, workDate: '2026-11-07', scheduledStart: '10:00', scheduledEnd: '18:00', checkIn: '10:00', checkOut: '18:00' }, as: 'admin' });
  const boot = await request('/api/bootstrap', { as: 'employee' });
  assert.deepEqual(boot.data.employees.map(employee => employee.id), [e1.id]);
  assert.ok(boot.data.attendance.every(record => record.employeeId === e1.id));
  const other = await request('/api/employees/' + e2.id, { as: 'employee' });
  assert.equal(other.status, 403);
  // The server forces the caller's own employee and the pending status.
  const leave = await request('/api/leave', { method: 'POST', body: { employeeId: e2.id, type: 'annual', startDate: '2026-12-01', endDate: '2026-12-03', status: 'approved' }, as: 'employee' });
  assert.equal(leave.status, 201);
  assert.equal(leave.data.employeeId, e1.id);
  assert.equal(leave.data.status, 'pending');
  const attendance = await request('/api/attendance', { method: 'POST', body: { employeeId: e1.id, workDate: '2026-11-08', scheduledStart: '10:00', scheduledEnd: '18:00' }, as: 'employee' });
  assert.equal(attendance.status, 403);
});

test('employee self-service can object to their own decided violation only', async t => {
  const { request, e1, e2 } = await seed(t);
  const today = new Date().toISOString().slice(0, 10);
  const own = await request('/api/violations', { method: 'POST', body: { employeeId: e1.id, sectionKey: 'attendance', rowNo: 3, occurredAt: today }, as: 'admin' });
  const other = await request('/api/violations', { method: 'POST', body: { employeeId: e2.id, sectionKey: 'attendance', rowNo: 3, occurredAt: today }, as: 'admin' });
  await request(`/api/violations/${own.data.event.id}/decide`, { method: 'POST', body: {}, as: 'admin' });
  await request(`/api/violations/${other.data.event.id}/decide`, { method: 'POST', body: {}, as: 'admin' });
  const ownList = await request('/api/violations?employeeId=' + e2.id, { as: 'employee' });
  assert.equal(ownList.status, 403);
  const ownEvents = await request('/api/violations', { as: 'employee' });
  assert.ok(ownEvents.data.events.every(event => event.employeeId === e1.id));
  const objectOwn = await request(`/api/violations/${own.data.event.id}/object`, { method: 'POST', body: { reason: 'اعتراض الموظف' }, as: 'employee' });
  assert.equal(objectOwn.status, 200);
  assert.equal(objectOwn.data.status, 'objected');
  const objectOther = await request(`/api/violations/${other.data.event.id}/object`, { method: 'POST', body: { reason: 'not mine' }, as: 'employee' });
  assert.equal(objectOther.status, 403);
  const decide = await request(`/api/violations/${own.data.event.id}/decide`, { method: 'POST', body: {}, as: 'employee' });
  assert.equal(decide.status, 403);
});

test('a branch manager decides violations only inside their branch', async t => {
  const { request, e1, e2 } = await seed(t);
  const today = new Date().toISOString().slice(0, 10);
  const own = await request('/api/violations', { method: 'POST', body: { employeeId: e1.id, sectionKey: 'attendance', rowNo: 3, occurredAt: today }, as: 'admin' });
  const other = await request('/api/violations', { method: 'POST', body: { employeeId: e2.id, sectionKey: 'attendance', rowNo: 3, occurredAt: today }, as: 'admin' });
  const decideOwn = await request(`/api/violations/${own.data.event.id}/decide`, { method: 'POST', body: {}, as: 'manager' });
  assert.equal(decideOwn.status, 200);
  const decideOther = await request(`/api/violations/${other.data.event.id}/decide`, { method: 'POST', body: {}, as: 'manager' });
  assert.equal(decideOther.status, 403);
});
