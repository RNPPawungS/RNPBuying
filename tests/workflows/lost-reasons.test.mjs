import test from 'node:test';
import assert from 'node:assert/strict';
import { ORDER_CLOSURE_REASONS, isLostOrder, lostReasonCounts, normalizeLostReason } from '../../resources/js/lost-reasons.ts';

test('general order closure reasons include Other', () => {
  assert.equal(ORDER_CLOSURE_REASONS.includes('Other'), true);
  assert.ok(ORDER_CLOSURE_REASONS.includes("Test Order"));
});

test('lost reason chart counts only lost orders and calculates share of all lost orders', () => {
  const result = lostReasonCounts([
    {status:'Cancelled',orderClosureReason:'Price or budget'},
    {status:'Closed - Not Paid',customerNonPaymentReason:'Payment deadline expired'},
    {status:'Closed - Not Confirmed',customerConfirmationNote:'No response'},
    {status:'Sent to Customer'},
  ]);
  assert.equal(result.total, 3);
  assert.deepEqual(result.reasons.map(({reason,count,percentage}) => ({reason,count,percentage})), [
    {reason:'Customer did not respond',count:1,percentage:33.33},
    {reason:'Payment not completed',count:1,percentage:33.33},
    {reason:'Price or budget',count:1,percentage:33.33},
  ]);
});

test('legacy lost records with unrecognized notes fall into Other', () => {
  assert.equal(isLostOrder({status:'Cancelled'}), true);
  assert.equal(isLostOrder({status:'Approved'}), false);
  assert.equal(normalizeLostReason('legacy note with no category'), 'Other');
  assert.equal(normalizeLostReason(), 'Other / Unspecified');
});

test('pre-quotation cancelled requests are counted in the lost total', () => {
  const result = lostReasonCounts([{status:'Cancelled',closureReason:'Service or route unavailable'}]);
  assert.equal(result.total, 1);
  assert.deepEqual(result.reasons[0], {reason:'Service or route unavailable',count:1,percentage:100});
});
