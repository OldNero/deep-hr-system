import test from 'node:test';
import assert from 'node:assert/strict';
import { attendanceCounts, attendanceKind, isManualAttendance } from '../src/attendance-view.ts';

const manual = (status, extra = {}) => ({ status, attendanceMethod: 'whatsapp', ...extra });
const finger = (status, extra = {}) => ({ status, attendanceMethod: 'fingerprint', ...extra });

test('manual branches never show a present tick', () => {
	assert.equal(attendanceKind(manual('pending_manual')), 'blank');
	assert.equal(attendanceKind(manual('present')), 'blank');
	assert.equal(attendanceKind(manual('excused')), 'absent');
	assert.equal(attendanceKind(manual('absent')), 'absent');
	assert.equal(attendanceKind(manual('late', { policyLateMinutes: 20 })), 'late');
});

test('fingerprint branches keep their marks', () => {
	assert.equal(attendanceKind(finger('present')), 'present');
	assert.equal(attendanceKind(finger('late', { policyLateMinutes: 3 })), 'late');
	assert.equal(attendanceKind(finger('missing_punch')), 'missing');
	assert.equal(attendanceKind(finger('excused')), 'excused');
	assert.equal(attendanceKind(finger('absent')), 'absent');
});

test('a manual record is recognised by its snapshot too', () => {
	assert.equal(isManualAttendance({ scheduleSnapshot: { attendanceMethod: 'whatsapp' } }), true);
	assert.equal(isManualAttendance({ attendanceMethod: 'fingerprint' }), false);
	assert.equal(isManualAttendance(undefined), false);
});

test('un-reported manual days stay out of the period totals', () => {
	const counts = attendanceCounts([manual('pending_manual'), manual('pending_manual'), null, undefined]);
	assert.deepEqual(counts, { present: 0, absent: 0, lateDays: 0, lateMin: 0, missing: 0, excused: 0, recorded: 0 });
});

test('manual outcomes are counted without becoming an attended tick', () => {
	const counts = attendanceCounts([
		manual('present'),
		manual('late', { policyLateMinutes: 15 }),
		manual('absent'),
		manual('excused'),
		manual('pending_manual'),
	]);
	assert.equal(counts.present, 2);
	assert.equal(counts.absent, 2);
	assert.equal(counts.lateDays, 1);
	assert.equal(counts.lateMin, 15);
	assert.equal(counts.recorded, 4);
});

test('fingerprint days count as before', () => {
	const counts = attendanceCounts([
		finger('present'),
		finger('late', { policyLateMinutes: 5 }),
		finger('missing_punch'),
		finger('excused'),
		finger('absent'),
	]);
	assert.equal(counts.present, 3);
	assert.equal(counts.absent, 1);
	assert.equal(counts.missing, 1);
	assert.equal(counts.lateDays, 1);
	assert.equal(counts.lateMin, 5);
	assert.equal(counts.recorded, 5);
});
