import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bookingSlots, demoBookingRules, localToEpoch } from '../src/server/services/scheduling.ts';

test('converts Colombo local time to UTC', () => {
  assert.equal(new Date(localToEpoch('2027-01-15','19:00','Asia/Colombo')*1000).toISOString(), '2027-01-15T13:30:00.000Z');
});
test('generates all occupied half-hour slots across midnight', () => {
  const slots = bookingSlots('2027-01-15','23:30',4,demoBookingRules,0);
  assert.deepEqual(slots.map(x => new Date(x*1000).toISOString()), ['2027-01-15T18:00:00.000Z','2027-01-15T18:30:00.000Z','2027-01-15T19:00:00.000Z']);
});
test('rejects invalid dates, past times, unaligned slots and party sizes', () => {
  assert.throws(() => localToEpoch('2027-02-30','19:00','Asia/Colombo'));
  assert.throws(() => bookingSlots('2027-01-15','19:15',2,demoBookingRules,0));
  assert.throws(() => bookingSlots('2027-01-15','19:00',9,demoBookingRules,0));
  assert.throws(() => bookingSlots('2027-01-15','19:00',2,demoBookingRules,2_000_000_000));
});
test('rejects ambiguous and nonexistent local times', () => {
  assert.throws(() => localToEpoch('2027-03-14','02:30','America/New_York'));
  assert.throws(() => localToEpoch('2027-11-07','01:30','America/New_York'));
});
