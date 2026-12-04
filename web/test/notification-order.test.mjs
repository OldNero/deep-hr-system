import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_NOTIFICATION_ORDER, sortNotifications } from '../src/notification-order.ts';

const rows = [
  { id: 'late', createdAt: '2026-01-03T00:00:00Z', dueDate: '2026-04-01', urgency: 'info', employeeNameAr: 'ب' },
  { id: 'soon', createdAt: '2026-01-01T00:00:00Z', dueDate: '2026-02-01', urgency: 'warning', employeeNameAr: 'ج' },
  { id: 'overdue', createdAt: '2026-01-02T00:00:00Z', dueDate: '2026-01-15', urgency: 'overdue', employeeNameAr: 'أ' },
];

test('notification order defaults to the nearest due date', () => {
  assert.equal(DEFAULT_NOTIFICATION_ORDER, 'due');
  assert.deepEqual(sortNotifications(rows).map(row => row.id), ['overdue', 'soon', 'late']);
  assert.deepEqual(sortNotifications(rows, 'nonsense').map(row => row.id), ['overdue', 'soon', 'late']);
});

test('notification order supports urgency, creation and employee name', () => {
  assert.deepEqual(sortNotifications(rows, 'urgency').map(row => row.id), ['overdue', 'soon', 'late']);
  assert.deepEqual(sortNotifications(rows, 'newest').map(row => row.id), ['late', 'overdue', 'soon']);
  assert.deepEqual(sortNotifications(rows, 'oldest').map(row => row.id), ['soon', 'overdue', 'late']);
  assert.deepEqual(sortNotifications(rows, 'employee').map(row => row.id), ['overdue', 'late', 'soon']);
});

test('sorting does not mutate the source list', () => {
  const before = rows.map(row => row.id);
  sortNotifications(rows, 'newest');
  assert.deepEqual(rows.map(row => row.id), before);
});
