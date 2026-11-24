import test from 'node:test';
import assert from 'node:assert/strict';
import {paymentCurrencyChoices,paymentFields,paymentDisplayDifference} from '../../resources/js/payment-currency.ts';

test('foreign invoice defaults payment currencies to invoice currency and THB',()=>{
  assert.deepEqual(paymentCurrencyChoices({invoiceCurrency:'CNY'}),['THB','CNY']);
  assert.deepEqual(paymentCurrencyChoices({currency:'USD'}),['THB','USD']);
});

test('CNY payment keeps original amount and stores fixed-rate THB equivalent',()=>{
  const result=paymentFields({invoiceCurrency:'CNY',invoiceExchangeRate:4.6},'1337.14','CNY',['THB','CNY']);
  assert.deepEqual(result,{paymentEnteredAmount:1337.14,paymentCurrency:'CNY',paymentExchangeRate:4.6,paymentAmount:6150.84});
});

test('legacy THB-only payment remains readable and THB payment does not need FX rate',()=>{
  assert.equal(paymentFields({invoiceCurrency:'CNY',invoiceExchangeRate:4.6},'6552','THB',['THB','CNY']).paymentAmount,6552);
  assert.equal(paymentFields({},'1337.14','THB',['THB']).paymentCurrency,'THB');
});

test('same-currency difference displays in invoice currency; mixed currencies compare canonical THB',()=>{
  assert.deepEqual(paymentDisplayDifference({value:6552,invoiceEnteredAmount:1424.35,invoiceCurrency:'CNY',paymentEnteredAmount:1337.14,paymentCurrency:'CNY',paymentAmount:6148.84,invoiceAmount:6552}),{amount:-87.21,currency:'CNY'});
  assert.deepEqual(paymentDisplayDifference({value:6552,invoiceEnteredAmount:1424.35,invoiceCurrency:'CNY',paymentEnteredAmount:6552,paymentCurrency:'THB',paymentAmount:6552,invoiceAmount:6552}),{amount:0,currency:'THB'});
});

test('invalid or unsupported payment currencies are rejected',()=>{
  assert.throws(()=>paymentFields({invoiceCurrency:'CNY'},1,'CNY',['THB','CNY']),/no saved fixed rate/);
  assert.throws(()=>paymentFields({invoiceCurrency:'CNY',invoiceExchangeRate:4.6},-1,'CNY',['THB','CNY']),/non-negative/);
  assert.throws(()=>paymentFields({invoiceCurrency:'CNY',invoiceExchangeRate:4.6},1,'USD',['THB','CNY']),/supported payment currency/);
});
