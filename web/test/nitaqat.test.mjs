import test from 'node:test';
import assert from 'node:assert/strict';
import { bandForPercentage, saudizationStats, projectSaudization, nationalityBreakdown } from '../src/nitaqat.ts';
import { isSaudiCitizenEmployee } from '../src/validation.ts';

const saudi = (extra = {}) => ({ status: 'active', workerStatus: 'active', nationality: 'Saudi Arabia', iqamaNumber: '', ...extra });
const expat = (extra = {}) => ({ status: 'active', workerStatus: 'active', nationality: 'India', iqamaNumber: '', servicesTransfer: 'تحت الكفالة', ...extra });

test('nitaqat: band thresholds', () => {
  assert.equal(bandForPercentage(80), 'platinum');
  assert.equal(bandForPercentage(75), 'platinum');
  assert.equal(bandForPercentage(60), 'high_green');
  assert.equal(bandForPercentage(40), 'medium_green');
  assert.equal(bandForPercentage(20), 'low_green');
  assert.equal(bandForPercentage(5), 'red');
});

test('nitaqat: stats count only active employees', () => {
  const list = [saudi(), saudi(), expat(), expat(), expat(), { ...saudi(), status: 'archived' }, { ...saudi(), status: 'ended' }];
  const s = saudizationStats(list);
  assert.equal(s.total, 5);
  assert.equal(s.saudi, 2);
  assert.equal(s.expatriates, 3);
  assert.equal(s.percentage, 40);
  assert.equal(s.band, 'medium_green');
});

test('nitaqat: empty workforce is zero not NaN', () => {
  const s = saudizationStats([]);
  assert.equal(s.total, 0);
  assert.equal(s.percentage, 0);
  assert.equal(s.band, 'red');
});

test('nitaqat: hiring simulator projects percentage and band', () => {
  const s = saudizationStats([saudi(), expat()]);
  const p = projectSaudization(s, { saudiHires: 3 });
  assert.equal(p.saudi, 4);
  assert.equal(p.total, 5);
  assert.equal(p.percentage, 80);
  assert.equal(p.band, 'platinum');
});

test('nitaqat: exits never go below zero', () => {
  const s = saudizationStats([saudi()]);
  const p = projectSaudization(s, { saudiExits: 5, expatriateExits: 5 });
  assert.equal(p.saudi, 0);
  assert.equal(p.total, 0);
  assert.equal(p.percentage, 0);
});

test('nitaqat: non-kafala expatriates are excluded from the calculator', () => {
  const list = [saudi(), expat({ servicesTransfer: '' }), expat({ servicesTransfer: 'تحت الكفالة' })];
  const s = saudizationStats(list);
  assert.equal(s.total, 2);
  assert.equal(s.saudi, 1);
  assert.equal(s.expatriates, 1);
  assert.equal(s.percentage, 50);
});

test('nitaqat: Saudi detection recognizes KSA, SA and Arabic aliases', () => {
  assert.equal(isSaudiCitizenEmployee({ nationality: 'KSA', iqamaNumber: '' }), true);
  assert.equal(isSaudiCitizenEmployee({ nationality: 'SA', iqamaNumber: '' }), true);
  assert.equal(isSaudiCitizenEmployee({ nationality: 'السعودية', iqamaNumber: '' }), true);
  assert.equal(isSaudiCitizenEmployee({ nationality: 'India', iqamaNumber: '' }), false);
});

test('nitaqat: nationality breakdown with resolver', () => {
  const list = [saudi({ nationality: 'Saudi Arabia' }), expat({ branchId: 'b1' }), saudi({ nationality: 'سعودي' })];
  const nat = nationalityBreakdown(list, (v) => (v === 'سعودي' ? 'Saudi Arabia' : String(v)));
  const sa = nat.find((n) => n.nationality === 'Saudi Arabia');
  assert.equal(sa.count, 2);
  assert.equal(sa.saudi, 2);
});
