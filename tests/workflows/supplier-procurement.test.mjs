import test from 'node:test';
import assert from 'node:assert/strict';
import {
  canReturnSupplierFundsToKAM,
  recordSupplierPayment,
  releaseSupplierFundsToOPT,
  returnSupplierFundsToKAM,
  supplierDocumentsTask,
  submitSupplierDocuments,
} from '../../resources/js/supplier-procurement.ts';

const faTask = (id = 101, quoteId = 'Q1') => ({
  id,
  role: 'FA',
  title: 'Release funds for supplier purchase',
  ref: quoteId,
  quoteId,
  owner: 'FA Queue',
  age: 'today',
  priority: 'Urgent',
  type: 'release_supplier_funds',
});

test('verified customer payment assigns supplier document collection to KAM before FA funding', () => {
  const task = supplierDocumentsTask('RNP-BY-26-1003-001', 'KAM Owner', 101);
  assert.equal(task.role, 'KAM');
  assert.equal(task.title, 'Submit supplier documents for payment');
  assert.equal(task.type, 'submit_supplier_documents');
  assert.equal(task.owner, 'KAM Owner');
});

test('KAM submits multiple supplier files and the document total is saved for FA', () => {
  const quote = {
    id: 'Q1',
    kam: 'KAM Owner',
    supplierDocuments: [{ fileName: 'old.pdf', fileKey: 'supplier-document/Q1/old.pdf' }],
  };
  const task = supplierDocumentsTask('Q1', 'KAM Owner', 101);
  const other = { id: 77, role: 'OPT', title: 'Other task', ref: 'W1', owner: 'OPT Queue', age: 'today', priority: 'Normal', type: 'warehouse_receive' };
  const result = submitSupplierDocuments(
    [quote],
    [task, other],
    101,
    [
      { fileName: 'invoice-1.pdf', fileKey: 'supplier-document/Q1/1.pdf' },
      { fileName: 'invoice-2.pdf', fileKey: 'supplier-document/Q1/2.pdf' },
    ],
    12500.5,
    102,
  );

  assert.equal(result.quotes[0].supplierDocuments.length, 3);
  assert.equal(result.quotes[0].supplierRequestedAmount, 12500.5);
  assert.equal(result.quotes[0].fulfilmentStatus, 'Awaiting Supplier Funding');
  assert.equal(result.tasks[0].role, 'FA');
  assert.equal(result.tasks[0].title, 'Release funds for supplier purchase');
  assert.equal(result.tasks[0].type, 'release_supplier_funds');
  assert.equal(result.tasks[1].id, 77);
  assert.equal(quote.supplierDocuments.length, 1);
});

test('supplier document submission requires a valid task, at least one file, and a positive amount', () => {
  const task = supplierDocumentsTask('Q1', 'KAM', 101);
  const file = [{ fileName: 'invoice.pdf', fileKey: 'supplier-document/Q1/invoice.pdf' }];
  assert.throws(() => submitSupplierDocuments([{ id: 'Q1' }], [task], 101, [], 100, 102), /at least one/i);
  assert.throws(() => submitSupplierDocuments([{ id: 'Q1' }], [task], 101, file, 0, 102), /total supplier amount/i);
  assert.throws(() => submitSupplierDocuments([{ id: 'Q1' }], [], 101, file, 100, 102), /no longer available/i);
});

test('Admin can return a pending FA task after KAM submitted documents and amount', () => {
  const quote = { id: 'Q1', kam: 'KAM Owner', paymentStatus: 'Verified', fulfilmentStatus: 'Payment Verified', procurementStatus: 'Awaiting Supplier Documents' };
  const kamTask = supplierDocumentsTask('Q1', 'KAM Owner', 100);
  const submitted = submitSupplierDocuments(
    [quote],
    [kamTask],
    100,
    [{ fileName: 'invoice.pdf', fileKey: 'supplier-document/Q1/invoice.pdf' }],
    8000,
    101,
  );
  const task = submitted.tasks[0];

  assert.equal(canReturnSupplierFundsToKAM(submitted.quotes[0], submitted.tasks, task), true);
  const result = returnSupplierFundsToKAM(submitted.quotes, submitted.tasks, task.id, 102, 'Admin User', '2026-10-09T06:00:00.000Z');
  assert.equal(result.quotes[0].paymentStatus, 'Verified');
  assert.equal(result.quotes[0].fulfilmentStatus, 'Awaiting Supplier Documents');
  assert.equal(result.quotes[0].procurementStatus, 'Awaiting Supplier Documents');
  assert.equal(result.quotes[0].supplierRequestedAmount, 8000);
  assert.equal(result.quotes[0].supplierDocuments[0].fileName, 'invoice.pdf');
  assert.equal(result.quotes[0].procurementReassignedBy, 'Admin User');
  assert.deepEqual(result.tasks.map(({ role, type }) => ({ role, type })), [{ role: 'KAM', type: 'submit_supplier_documents' }]);
});

test('Admin return is blocked after FA releases funds or when a KAM documents task is already open', () => {
  const task = faTask();
  const verified = { id: 'Q1', kam: 'KAM', paymentStatus: 'Verified', fulfilmentStatus: 'Payment Verified' };
  assert.equal(canReturnSupplierFundsToKAM({ ...verified, supplierFundingRoute: 'Direct to Supplier' }, [task], task), false);
  assert.equal(canReturnSupplierFundsToKAM(verified, [task, supplierDocumentsTask('Q1', 'KAM', 103)], task), false);
  assert.throws(() => returnSupplierFundsToKAM([{ ...verified, supplierFundingAmount: 250 }], [task], 101, 102, 'Admin', 'now'), /no longer eligible/i);
});

test('FA can pay Supplier directly without an attachment and the order goes straight to OPT', () => {
  const quote = {
    id: 'Q1',
    requestId: 'R1',
    kam: 'KAM Owner',
    customer: 'Customer One',
    lines: [
      { category: 'Goods', name: 'Camera', qty: 2 },
      { category: 'Service', name: 'Installation', qty: 1 },
    ],
    supplierRequestedAmount: 12000,
  };
  const oldWarehouse = { id: 'WH-OLD', quoteId: 'Q1', item: 'old goods' };
  const unrelatedWarehouse = { id: 'WH-OTHER', quoteId: 'Q2', item: 'other goods' };
  const result = releaseSupplierFundsToOPT(
    [quote],
    [faTask(), { ...faTask(202, 'Q2'), title: 'Other FA task' }],
    [{ id: 'R1', destination: 'Bangkok' }],
    [oldWarehouse, unrelatedWarehouse],
    101,
    { route: 'Direct to Supplier', amount: 11750, date: '2026-10-09', note: 'Invoice INV-1' },
    500,
  );

  assert.equal(result.quotes[0].supplierRequestedAmount, 12000);
  assert.equal(result.quotes[0].supplierFundingAmount, 11750);
  assert.equal(result.quotes[0].supplierFundingRoute, 'Direct to Supplier');
  assert.equal(result.quotes[0].procurementStatus, 'Supplier Paid by FA');
  assert.equal(result.quotes[0].fulfilmentStatus, 'Awaiting Warehouse Receipt');
  assert.deepEqual(result.tasks.map(({ role, type }) => ({ role, type })), [
    { role: 'OPT', type: 'warehouse_receive' },
    { role: 'FA', type: 'release_supplier_funds' },
  ]);
  assert.equal(result.tasks.some((item) => item.type === 'purchase_goods'), false);
  assert.equal(result.warehouse.length, 2);
  assert.equal(result.warehouse.find((item) => item.quoteId === 'Q1').destination, 'Bangkok');
  assert.equal(result.warehouse.find((item) => item.quoteId === 'Q1').item, 'Camera');
});

test('FA transfer to KAM requires transfer evidence, then routes the order straight to OPT', () => {
  const quote = { id: 'Q1', customer: 'Customer One', kam: 'KAM', lines: [{ category: 'Goods', name: 'Lamp', qty: 3 }] };
  assert.throws(
    () => releaseSupplierFundsToOPT([quote], [faTask()], [], [], 101, { route: 'Transfer to KAM', amount: 3000, date: '2026-10-09', note: '' }, 500),
    /transfer evidence/i,
  );

  const result = releaseSupplierFundsToOPT(
    [quote],
    [faTask()],
    [],
    [],
    101,
    { route: 'Transfer to KAM', amount: 3000, date: '2026-10-09', note: '', fileName: 'bank-slip.pdf', fileKey: 'fa-transfer/Q1/bank-slip.pdf' },
    500,
  );
  assert.equal(result.quotes[0].faTransferSlip, 'bank-slip.pdf');
  assert.equal(result.quotes[0].faTransferSlipKey, 'fa-transfer/Q1/bank-slip.pdf');
  assert.equal(result.tasks[0].role, 'OPT');
  assert.equal(result.tasks.some((item) => item.role === 'KAM'), false);
});

test('legacy KAM procurement tasks stay actionable without changing the new FA to OPT flow', () => {
  const quote = { id: 'Q1', supplierFundingRoute: 'Transfer to KAM', supplierFundingAmount: 12000 };
  const slips = [
    { fileName: 'transfer-1.png', fileKey: 'supplier-payment-slip/Q1/1.png' },
    { fileName: 'transfer-2.png', fileKey: 'supplier-payment-slip/Q1/2.png' },
  ];
  assert.throws(() => recordSupplierPayment(quote, { method: 'Bank Transfer', amount: 0, supplierPaymentSlips: slips }), /total amount/i);
  assert.throws(() => recordSupplierPayment(quote, { method: 'Bank Transfer', amount: 11750, supplierPaymentSlips: [] }), /evidence is required/i);
  const payment = recordSupplierPayment(quote, { method: 'Bank Transfer', amount: 11750, supplierPaymentSlips: slips });
  assert.equal(payment.supplierPaymentAmount, 11750);
  assert.deepEqual(payment.supplierPaymentSlips, slips);
  assert.equal(payment.supplierPaymentSlip, 'transfer-1.png');
  assert.equal(payment.supplierPaymentSlipKey, 'supplier-payment-slip/Q1/1.png');
  assert.equal(quote.supplierFundingAmount, 12000);
});
