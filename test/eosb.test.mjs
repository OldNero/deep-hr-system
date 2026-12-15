import test from 'node:test';
import assert from 'node:assert/strict';
import JSZip from 'jszip';
import { openDatabase } from '../server/db.mjs';
import { createApplication } from '../server/index.mjs';
import { initBusiness, handleBusiness, createRecord, getRecord } from '../server/business.mjs';
import { calculateEosb, exactTenure } from '../server/eosb.calculator.ts';

const base = {
  hireDate: '2010-01-01',
  exitReason: 'resignation',
  lastMonthlyWage: 600000,
};

function calculate(lastWorkingDay, overrides = {}) {
  return calculateEosb({ ...base, lastWorkingDay, ...overrides });
}

function fixture() {
  const db = openDatabase(':memory:');
  initBusiness(db);
  const user = { id: 'eosb-admin', role: 'administrator', permissions: { employees: true }, branches: [], modules: [] };
  const department = createRecord(db, 'departments', { nameAr: 'المطبخ', nameEn: 'Kitchen' });
  const job = createRecord(db, 'jobs', { nameAr: 'طباخ', nameEn: 'Cook', departmentId: department.id });
  const employee = createRecord(db, 'employees', {
    number: 'EOSB-0001',
    nameAr: 'موظف تجريبي',
    nameEn: 'Fictional Employee',
    iqamaNumber: '2451234567',
    nationality: 'السعودية',
    healthCertificateExpiry: '2026-05-04',
    visaReturnDate: '2025-03-10',
    joinDate: '2020-01-01',
    jobTitleId: job.id,
    departmentId: department.id,
    totalSalaryHalala: 600000,
    basicSalaryHalala: 390000,
    housingAllowanceHalala: 150000,
    transportAllowanceHalala: 60000,
  });
  const invoke = async (path, body = {}, method = 'POST', actor = user, query = new URLSearchParams()) =>
    handleBusiness({ db, user: actor, method, path, body, query, audit: () => {}, now: new Date() });
  return { db, user, employee, invoke };
}

test('resignation tiers follow Articles 85 and 87 boundaries', () => {
  assert.equal(calculate('2011-10-25').eosbMultiplier, 0);
  assert.equal(calculate('2011-10-25').netEosb, 0);

  const twoYears = calculate('2012-01-01');
  assert.equal(twoYears.eosbMultiplier, 1 / 3);
  assert.equal(twoYears.eosbPercent, 33.3);

  const fiveYears = calculate('2015-01-01');
  assert.equal(fiveYears.eosbMultiplier, 2 / 3);
  assert.equal(fiveYears.netEosb, 1000000);

  const tenYears = calculate('2020-01-01');
  assert.equal(tenYears.eosbMultiplier, 1);
  assert.equal(tenYears.netEosb, 4500000);

  assert.equal(calculate('2011-10-25', { exitReason: 'employer_termination' }).eosbMultiplier, 1);
  assert.equal(calculate('2011-10-25', { exitReason: 'contract_expiration' }).eosbMultiplier, 1);
  assert.equal(calculate('2011-10-25', { exitReason: 'article_81_valid_cause' }).eosbMultiplier, 1);
  assert.equal(calculate('2011-10-25', { exitReason: 'force_majeure' }).eosbMultiplier, 1);
  assert.equal(calculate('2011-10-25', { exitReason: 'marriage_or_maternity_exit' }).eosbMultiplier, 1);
  assert.equal(calculate('2011-10-25', { exitReason: 'paid_vacation' }).eosbMultiplier, 1);
  assert.equal(calculate('2011-10-25', { exitReason: 'paid_vacation' }).deadlineDays, 14);
});

test('tenure is exact across leap years and Article 84 splits at five years', () => {
  assert.deepEqual(exactTenure('2020-01-01', '2021-01-01'), { years: 1, months: 0, days: 0 });
  assert.deepEqual(exactTenure('2020-02-29', '2021-02-28'), { years: 0, months: 11, days: 30 });
  assert.deepEqual(exactTenure('2020-01-01', '2021-12-31'), { years: 1, months: 11, days: 30 });

  const sixYears = calculate('2016-01-01', { exitReason: 'employer_termination' });
  assert.equal(sixYears.tenureYears, 6);
  assert.equal(sixYears.first5YearsEosb, 1500000);
  assert.equal(sixYears.beyond5YearsEosb, 600000);
  assert.equal(sixYears.grossEosb, 2100000);
});

test('final settlement adds unpaid salary and leave, floors net at zero and sets deadline', () => {
  const calc = calculate('2015-01-01', { unpaidSalaryDays: 3, unusedLeaveDays: 5, deductionsAmount: 10000 });
  assert.equal(calc.netEosb, 1000000);
  assert.equal(calc.unpaidSalaryAmount, 60000);
  assert.equal(calc.unusedLeaveAmount, 100000);
  assert.equal(calc.totalGrossSettlement, 1160000);
  assert.equal(calc.finalNetPayout, 1150000);
  assert.equal(calc.payoutDeadlineDate, '2015-01-15');
  assert.equal(calc.deadlineDays, 14);

  const floored = calculate('2015-01-01', { deductionsAmount: 5000000 });
  assert.equal(floored.finalNetPayout, 0);

  const terminated = calculate('2015-01-01', { exitReason: 'employer_termination' });
  assert.equal(terminated.payoutDeadlineDate, '2015-01-08');
  assert.equal(terminated.deadlineDays, 7);

  const rounded = calculate('2021-01-01', { hireDate: '2020-01-01', lastMonthlyWage: 300001, exitReason: 'contract_expiration' });
  assert.equal(rounded.first5YearsEosb, 150001);
});

test('the settlement sheet amounts override the calculator and custody and advance are deducted', async () => {
  const { db, employee, invoke } = fixture();
  try {
    const created = await invoke('/api/eosb', {
      employeeId: employee.id,
      lastWorkingDay: '2025-01-01',
      exitReason: 'resignation',
      unusedLeaveAmount: 123456,
      unpaidSalaryAmount: 220000,
      serviceBenefitAmount: 3000000,
      custodyAmount: 50000,
      advanceAmount: 70000,
      deductionsAmount: 25000,
      deductionsNotes: 'عهدة وسلفة',
    });
    const record = created.data;
    assert.equal(record.unusedLeaveAmount, 123456);
    assert.equal(record.unpaidSalaryAmount, 220000);
    assert.equal(record.netEosb, 3000000);
    assert.equal(record.custodyAmount, 50000);
    assert.equal(record.advanceAmount, 70000);
    assert.equal(record.totalGrossSettlement, 3343456);
    assert.equal(record.finalNetPayout, 3198456);

    // Editing a draft recalculates from the new rows.
    const edited = await invoke(`/api/eosb/${record.id}`, {
      employeeId: employee.id,
      hireDate: record.hireDate,
      lastWorkingDay: '2025-02-01',
      exitReason: 'resignation',
      lastMonthlyWage: record.lastMonthlyWage,
      unusedLeaveAmount: 100000,
      unpaidSalaryAmount: 0,
      serviceBenefitAmount: 2000000,
      custodyAmount: 0,
      advanceAmount: 0,
      deductionsAmount: 0,
      version: record.version,
    }, 'PATCH');
    assert.equal(edited.data.finalNetPayout, 2100000);
  } finally {
    db.close();
  }
});

test('preview auto-fills employee data without persisting a settlement', async () => {
  const { db, employee, invoke } = fixture();
  try {
    const result = await invoke('/api/eosb/preview', {
      employeeId: employee.id,
      lastWorkingDay: '2025-01-01',
      exitReason: 'resignation',
    });
    assert.ok(result.data);
    assert.equal(result.data.input.hireDate, '2020-01-01');
    assert.equal(result.data.input.lastMonthlyWage, 600000);
    assert.equal(result.data.totalTenureDecimal, 5);
    assert.equal(result.data.netEosb, 1000000);
    assert.equal(result.data.payoutDeadlineDate, '2025-01-15');
    assert.ok(result.data.input.unusedLeaveDays >= 0);
    assert.equal(db.prepare('SELECT count(*) n FROM end_of_service_settlements').get().n, 0);
    const withoutBenefit = await invoke('/api/eosb/preview', {
      employeeId: employee.id,
      lastWorkingDay: '2025-01-01',
      exitReason: 'paid_vacation',
      includeServiceBenefit: false,
    });
    assert.equal(withoutBenefit.data.netEosb, 0);
    assert.equal(withoutBenefit.data.includeServiceBenefit, false);
  } finally {
    db.close();
  }
});

test('payroll period salary is calculated through the last working day', async () => {
  const { db, user, employee, invoke } = fixture();
  try {
    const mid = await invoke('/api/eosb/payroll-period', {}, 'GET', user, new URLSearchParams({ employeeId: employee.id, date: '2025-01-15' }));
    assert.equal(mid.data.period, '2025-01');
    assert.equal(mid.data.throughDate, '2025-01-15');
    assert.equal(mid.data.salary.grossHalala, 600000);
    assert.equal(mid.data.salaryDueHalala, 290323);
    const full = await invoke('/api/eosb/payroll-period', {}, 'GET', user, new URLSearchParams({ employeeId: employee.id, date: '2025-01-31' }));
    assert.equal(full.data.throughDate, '2025-01-31');
    assert.equal(full.data.salaryDueHalala, 600000);
  } finally {
    db.close();
  }
});

test('draft settlements can be edited and recalculated, approved ones cannot', async () => {
  const { db, employee, invoke } = fixture();
  try {
    const created = await invoke('/api/eosb', {
      employeeId: employee.id,
      lastWorkingDay: '2025-01-01',
      exitReason: 'resignation',
      unpaidSalaryDays: 3,
      unusedLeaveDays: 5,
      deductionsAmount: 10000,
      deductionsNotes: 'First draft',
    });
    assert.equal(created.data.version, 1);

    const edit = {
      employeeId: employee.id,
      hireDate: '2020-01-01',
      lastWorkingDay: '2026-01-01',
      exitReason: 'employer_termination',
      lastMonthlyWage: 600000,
      unpaidSalaryDays: 0,
      unusedLeaveDays: 0,
      deductionsAmount: 10000,
      deductionsNotes: 'Corrected draft',
    };

    const updated = await invoke(`/api/eosb/${created.data.id}`, {
      ...edit,
      version: created.data.version,
    }, 'PATCH');
    assert.equal(updated.data.status, 'draft');
    assert.equal(updated.data.version, 2);
    assert.equal(updated.data.lastWorkingDay, '2026-01-01');
    assert.equal(updated.data.unpaidSalaryDays, 0);
    assert.equal(updated.data.deductionsNotes, 'Corrected draft');
    assert.equal(updated.data.tenureYears, 6);
    assert.notEqual(updated.data.finalNetPayout, created.data.finalNetPayout);

    await assert.rejects(
      invoke(`/api/eosb/${created.data.id}`, { ...edit, version: created.data.version }, 'PATCH'),
      (error) => error.status === 409,
    );

    await assert.rejects(
      invoke(`/api/eosb/${created.data.id}`, { ...edit, employeeId: 'someone-else', version: updated.data.version }, 'PATCH'),
      (error) => error.status === 409,
    );

    const approved = await invoke(`/api/eosb/${created.data.id}/status`, {
      status: 'approved',
      version: updated.data.version,
      markEmployeeEnded: false,
      reason: '',
    }, 'PATCH');
    assert.equal(approved.data.status, 'approved');

    await assert.rejects(
      invoke(`/api/eosb/${created.data.id}`, { ...edit, version: approved.data.version }, 'PATCH'),
      (error) => error.status === 409,
    );
  } finally {
    db.close();
  }
});

test('settlement lifecycle stores calculations and ends the employee on approval', async () => {
  const { db, user, employee, invoke } = fixture();
  try {
    const created = await invoke('/api/eosb', {
      employeeId: employee.id,
      lastWorkingDay: '2025-01-01',
      exitReason: 'resignation',
      unpaidSalaryDays: 3,
      unusedLeaveDays: 5,
      deductionsAmount: 10000,
      deductionsNotes: 'Outstanding advance recovery',
    });
    assert.equal(created.status, 201);
    assert.equal(created.data.status, 'draft');
    assert.equal(created.data.version, 1);
    assert.equal(created.data.finalNetPayout, 1150000);
    assert.equal(created.data.employeeId, employee.id);

    const list = await invoke('/api/eosb', {}, 'GET', user, new URLSearchParams({ employeeId: employee.id }));
    assert.equal(list.data.length, 1);
    assert.equal(list.data[0].id, created.data.id);

    const detail = await invoke(`/api/eosb/${created.data.id}`, {}, 'GET');
    assert.equal(detail.data.payoutDeadlineDate, '2025-01-15');

    const approved = await invoke(`/api/eosb/${created.data.id}/status`, {
      status: 'approved',
      version: created.data.version,
      markEmployeeEnded: true,
      reason: 'Approved by HR',
    }, 'PATCH');
    assert.equal(approved.data.status, 'approved');
    assert.equal(approved.data.version, 2);
    assert.ok(approved.data.approvedBy);

    const ended = getRecord(db, 'employees', employee.id);
    assert.equal(ended.status, 'archived');
    assert.equal(ended.workerStatus, 'ended');
    assert.equal(ended.endDate, '2025-01-01');
    assert.equal(ended.eosbSettlementId, created.data.id);

    await assert.rejects(
      invoke(`/api/eosb/${created.data.id}/status`, {
        status: 'paid',
        version: 1,
      }, 'PATCH'),
      (error) => error.status === 409,
    );

    const paid = await invoke(`/api/eosb/${created.data.id}/status`, {
      status: 'paid',
      version: approved.data.version,
      reason: 'Bank transfer complete',
    }, 'PATCH');
    assert.equal(paid.data.status, 'paid');
    assert.equal(paid.data.version, 3);
    assert.ok(paid.data.paidAt);

    await assert.rejects(
      invoke(`/api/eosb/${created.data.id}/status`, {
        status: 'approved',
        version: paid.data.version,
      }, 'PATCH'),
      (error) => error.status === 409,
    );

    const paidList = await invoke('/api/eosb', {}, 'GET', user, new URLSearchParams({ status: 'paid' }));
    assert.equal(paidList.data.length, 1);
    assert.equal(paidList.data[0].status, 'paid');
  } finally {
    db.close();
  }
});

test('draft settlements can be deleted but issued ones cannot', async () => {
  const { db, user, employee, invoke } = fixture();
  try {
    const created = await invoke('/api/eosb', {
      employeeId: employee.id,
      lastWorkingDay: '2025-01-01',
      exitReason: 'resignation',
      unpaidSalaryDays: 0,
      unusedLeaveDays: 0,
      deductionsAmount: 0,
    });
    assert.equal(created.status, 201);

    const removed = await invoke(`/api/eosb/${created.data.id}`, {}, 'DELETE');
    assert.equal(removed.data.id, created.data.id);
    assert.equal(removed.data.deleted, true);
    assert.equal((await invoke('/api/eosb', {}, 'GET')).data.length, 0);
    await assert.rejects(invoke(`/api/eosb/${created.data.id}`, {}, 'GET'), (error) => error.status === 404);

    const approvedRecord = await invoke('/api/eosb', {
      employeeId: employee.id,
      lastWorkingDay: '2025-01-01',
      exitReason: 'resignation',
      unpaidSalaryDays: 0,
      unusedLeaveDays: 0,
      deductionsAmount: 0,
    });
    await invoke(`/api/eosb/${approvedRecord.data.id}/status`, {
      status: 'approved',
      version: approvedRecord.data.version,
      markEmployeeEnded: false,
      reason: 'Approved by HR',
    }, 'PATCH');
    await assert.rejects(
      invoke(`/api/eosb/${approvedRecord.data.id}`, {}, 'DELETE'),
      (error) => error.status === 409,
    );
    assert.equal((await invoke(`/api/eosb/${approvedRecord.data.id}`, {}, 'GET')).data.status, 'approved');
  } finally {
    db.close();
  }
});

test('eosb requires employee permission and validates payloads', async () => {
  const { db, employee, invoke } = fixture();
  try {
    const viewer = { id: 'viewer', role: 'employee', permissions: {}, branches: [], modules: [] };
    await assert.rejects(invoke('/api/eosb', {
      employeeId: employee.id,
      lastWorkingDay: '2025-01-01',
      exitReason: 'resignation',
    }, 'POST', viewer), (error) => error.status === 403);

    await assert.rejects(invoke('/api/eosb/preview', {
      employeeId: employee.id,
      lastWorkingDay: '2019-01-01',
      exitReason: 'resignation',
    }), (error) => error.status === 400);

    await assert.rejects(invoke('/api/eosb/preview', {
      employeeId: employee.id,
      lastWorkingDay: '2025-01-01',
      exitReason: 'resignation',
      lastMonthlyWage: -1,
    }), (error) => error.status === 400);

    await assert.rejects(invoke('/api/eosb', {
      employeeId: employee.id,
      lastWorkingDay: '2025-01-01',
      exitReason: 'resignation',
      unusedLeaveDays: -3,
    }), (error) => error.status === 400);

    await assert.rejects(invoke('/api/eosb', {
      employeeId: employee.id,
      lastWorkingDay: '2025-01-01',
      exitReason: 'resignation',
      settlementDetails: { salary: 'x'.repeat(301) },
    }), (error) => error.status === 400);
  } finally {
    db.close();
  }
});

test('docx and xlsx exports return real Arabic documents', async () => {
  const { db, employee, invoke } = fixture();
  try {
    const created = await invoke('/api/eosb', {
      employeeId: employee.id,
      lastWorkingDay: '2025-01-01',
      exitReason: 'resignation',
      unusedLeaveDays: 5,
      custodyAmount: 12345,
      advanceAmount: 67890,
      settlementDetails: { annual_leave: 'رصيد إجازة 2025', service_benefit: 'مكافأة نهاية الخدمة' },
    });
    const id = created.data.id;
    // The settlement sheet keeps the wording typed beside each amount.
    assert.deepEqual(created.data.settlementDetails, {
      annual_leave: 'رصيد إجازة 2025',
      service_benefit: 'مكافأة نهاية الخدمة',
    });

    const docx = await invoke(`/api/eosb/${id}/export/docx`, {}, 'GET');
    assert.ok(Buffer.isBuffer(docx.data));
    assert.match(docx.headers['Content-Type'], /wordprocessingml\.document/);
    assert.match(docx.headers['Content-Disposition'], /attachment/);
    assert.equal(docx.data.subarray(0, 2).toString(), 'PK');
    const zip = await JSZip.loadAsync(docx.data);
    const documentXml = await zip.file('word/document.xml').async('string');
    // The export is the owner's printed form: heading, register details, the
    // filled salary split and leave line, and no leftover placeholders.
    assert.match(documentXml, /كشف تصفية مستحقات موظف/);
    assert.match(documentXml, /موظف تجريبي/);
    assert.match(documentXml, /السعودية/);
    assert.match(documentXml, /طباخ/);
    assert.match(documentXml, /المطبخ/);
    assert.match(documentXml, /04\/05\/2026/);
    assert.match(documentXml, /3,900\.00/);
    assert.match(documentXml, /1,500\.00/);
    assert.match(documentXml, /600\.00/);
    assert.match(documentXml, /1,000\.00/);
    // Custody and advance are now entered rows, and the visa return date comes
    // from the employee register. Details text sits in the middle column.
    assert.match(documentXml, /10\/03\/2025/);
    assert.match(documentXml, /رصيد إجازة 2025/);
    assert.match(documentXml, /مكافأة نهاية الخدمة/);
    assert.match(documentXml, /123\.45/);
    assert.match(documentXml, /678\.90/);
    assert.ok(!documentXml.includes('{{'));

    const xlsx = await invoke('/api/eosb/export/xlsx', {}, 'GET');
    assert.ok(Buffer.isBuffer(xlsx.data));
    assert.match(xlsx.headers['Content-Type'], /spreadsheetml\.sheet/);
    assert.equal(xlsx.data.subarray(0, 2).toString(), 'PK');
  } finally {
    db.close();
  }
});

test('EOSB HTTP routes are dispatched before generic collections', async (t) => {
  const db = openDatabase(':memory:');
  const { server } = createApplication({ db, disableJobs: true });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(async () => {
    await new Promise((resolve) => server.close(resolve));
    db.close();
  });
  const base = `http://127.0.0.1:${server.address().port}`;
  const request = async (path, { method = 'GET', body, cookie } = {}) => {
    const response = await fetch(base + path, {
      method,
      headers: { ...(cookie ? { Cookie: cookie } : {}), ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}) },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    });
    const buffer = Buffer.from(await response.arrayBuffer());
    let data;
    try { data = JSON.parse(buffer.toString('utf8')); } catch { data = buffer; }
    return { status: response.status, data, buffer, headers: response.headers, cookie: response.headers.get('set-cookie')?.split(';')[0] };
  };

  const setup = await request('/api/setup', {
    method: 'POST',
    body: {
      companyNameAr: 'شركة اختبار نهاية الخدمة',
      companyNameEn: 'EOSB HTTP Test',
      adminName: 'EOSB HTTP Owner',
      email: 'eosb-http@example.invalid',
      password: 'Fictional-EOSB-HTTP-Password!',
      branchNameAr: 'الفرع الرئيسي',
    },
  });
  assert.equal(setup.status, 201, JSON.stringify(setup.data));
  const cookie = setup.cookie;

  const employee = await request('/api/employees', {
    method: 'POST',
    cookie,
    body: { number: 'HTTP-0001', nameAr: 'موظف اختبار HTTP', nameEn: 'HTTP Test Employee', joinDate: '2020-01-01', totalSalaryHalala: 600000 },
  });
  assert.equal(employee.status, 201, JSON.stringify(employee.data));

  const preview = await request('/api/eosb/preview', {
    method: 'POST',
    cookie,
    body: { employeeId: employee.data.id, lastWorkingDay: '2025-01-01', exitReason: 'resignation', unusedLeaveDays: 0, unpaidSalaryDays: 0, deductionsAmount: 0 },
  });
  assert.equal(preview.status, 200, JSON.stringify(preview.data));
  assert.equal(preview.data.tenureYears, 5);
  assert.equal(preview.data.netEosb, 1000000);
  assert.equal(preview.data.payoutDeadlineDate, '2025-01-15');

  const created = await request('/api/eosb', {
    method: 'POST',
    cookie,
    body: { employeeId: employee.data.id, lastWorkingDay: '2025-01-01', exitReason: 'resignation', unusedLeaveDays: 0, unpaidSalaryDays: 0, deductionsAmount: 0 },
  });
  assert.equal(created.status, 201, JSON.stringify(created.data));

  const detail = await request(`/api/eosb/${created.data.id}`, { cookie });
  assert.equal(detail.status, 200);
  assert.equal(detail.data.finalNetPayout, 1000000);

  const docx = await request(`/api/eosb/${created.data.id}/export/docx`, { cookie });
  assert.equal(docx.status, 200);
  assert.match(docx.headers.get('content-type'), /wordprocessingml\.document/);
  assert.equal(docx.buffer.subarray(0, 2).toString(), 'PK');

  const xlsx = await request('/api/eosb/export/xlsx', { cookie });
  assert.equal(xlsx.status, 200);
  assert.match(xlsx.headers.get('content-type'), /spreadsheetml\.sheet/);
  assert.equal(xlsx.buffer.subarray(0, 2).toString(), 'PK');
});
