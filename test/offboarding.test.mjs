import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { openDatabase } from '../server/db.mjs';
import { initBusiness, createRecord } from '../server/business.mjs';
import { createApplication } from '../server/index.mjs';
import { passwordHash, createSession } from '../server/security.mjs';

async function setup(t) {
  const folder = mkdtempSync(path.join(tmpdir(), 'offboarding-'));
  process.env.STORAGE_PATH = path.join(folder, 'storage');
  process.env.KEY_PATH = path.join(folder, 'storage.key');
  const db = openDatabase(':memory:');
  initBusiness(db);
  const app = createApplication({ db, disableJobs: true });
  await new Promise((resolve) => app.server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${app.server.address().port}`;
  const ownerId = 'fictional-offboarding-owner';
  db.prepare('INSERT INTO users(id,email,name,password_hash,role,created_at) VALUES(?,?,?,?,?,?)')
    .run(ownerId, 'offboarding-owner@example.invalid', 'Fictional offboarding owner', passwordHash('Fictional-Offboarding-Password!'), 'administrator', new Date().toISOString());
  const token = createSession(db, ownerId);
  const employee = createRecord(db, 'employees', {
    nameAr: 'موظف مغادر',
    nameEn: 'Leaving Employee',
    joinDate: '2024-01-01',
    status: 'active',
    workerStatus: 'active',
  });
  const call = async (route, options = {}) => {
    const response = await fetch(base + route, {
      ...options,
      headers: { 'content-type': 'application/json', cookie: `amhr_session=${token}`, ...options.headers },
    });
    return { status: response.status, body: await response.json().catch(() => null) };
  };
  t.after(() => {
    app.server.close();
    db.close();
    rmSync(folder, { recursive: true, force: true });
    delete process.env.STORAGE_PATH;
    delete process.env.KEY_PATH;
  });
  return { db, call, employee };
}

test('offboarding marks an employee as ended and stores the leave reason', async (t) => {
  const { db, call, employee } = await setup(t);
  const response = await call(`/api/employees/${employee.id}/offboard`, {
    method: 'POST',
    body: JSON.stringify({ endDate: '2026-12-01', reason: 'Resignation', version: employee.version }),
  });
  assert.equal(response.status, 200);
  const saved = JSON.parse(db.prepare('SELECT data FROM employees WHERE id=?').get(employee.id).data);
  assert.equal(saved.status, 'ended');
  assert.equal(saved.workerStatus, 'ended');
  assert.equal(saved.endDate, '2026-12-01');
  assert.equal(saved.leftReason, 'Resignation');
  assert.ok(saved.offboardedAt);
  assert.ok(saved.offboardedBy);
});

test('offboarding requires a reason and a valid leave date', async (t) => {
  const { call, employee } = await setup(t);
  const missingReason = await call(`/api/employees/${employee.id}/offboard`, {
    method: 'POST',
    body: JSON.stringify({ endDate: '2026-12-01' }),
  });
  assert.equal(missingReason.status, 400);
  const earlyDate = await call(`/api/employees/${employee.id}/offboard`, {
    method: 'POST',
    body: JSON.stringify({ endDate: '2023-01-01', reason: 'Resignation' }),
  });
  assert.equal(earlyDate.status, 400);
});
