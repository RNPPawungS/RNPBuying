import test from 'node:test';
import assert from 'node:assert/strict';
import { shipmentGroups, taskQueueCount } from '../../resources/js/shipment-queue.ts';

const row = (id, quoteId, status = 'In Warehouse', arrivedISO = '2026-08-20') => ({id, quoteId, status, arrivedISO, customer:'Customer', item:id, destination:'SG', arrived:'', kam:'KAM'});

test('many product lines collapse to one quotation without changing source records', () => {
  const items = Array.from({length:100}, (_, i) => row(`W${i}`, 'Q1'));
  const before = JSON.stringify(items);
  const groups = shipmentGroups(items);
  assert.equal(groups.length, 1);
  assert.equal(groups[0].ready.length, 100);
  assert.equal(JSON.stringify(items), before);
});
test('partial shipments stay until all lines ship, including goods awaiting receipt', () => {
  const items = [row('W1','Q1','Shipped'), row('W2','Q1','Awaiting Receipt','')];
  assert.equal(shipmentGroups(items)[0].status, 'Awaiting Receipt');
  assert.equal(shipmentGroups(items)[0].pending.length, 1);
  assert.equal(shipmentGroups(items.map(item => ({...item,status:'Shipped'}))).length, 0);
});
test('partially shipped and ready counts reflect independent items', () => {
  const group = shipmentGroups([row('W1','Q1','Shipped'),row('W2','Q1'),row('W3','Q1','Awaiting Receipt','')])[0];
  assert.equal(group.status, 'Partially Shipped');
  assert.equal(group.ready.length, 1);
  assert.equal(group.pending.length, 2);
  assert.equal(group.shipped.length, 1);
});
test('oldest received goods first and no grouping by customer', () => {
  const groups = shipmentGroups([row('W1','Q1','In Warehouse','2026-08-25'),row('W2','Q2','In Warehouse','2026-08-10')]);
  assert.deepEqual(groups.map(group => group.key), ['quote:Q2','quote:Q1']);
});
test('missing quotation IDs never merge unrelated items', () => {
  assert.equal(shipmentGroups([row('W1'),row('W2')]).length, 2);
});
test('awaiting receipt only is still a receiving task, not a shipment', () => {
  assert.equal(shipmentGroups([row('W1','Q1','Awaiting Receipt','')]).length, 0);
});
test('badge counts one shipment per order and preserves other tasks and role visibility', () => {
  const items = [row('W1','Q1'),row('W2','Q1')];
  const tasks = [{type:'warehouse_ship'},{type:'warehouse_ship'},{type:'warehouse_receive'}];
  assert.equal(taskQueueCount(tasks,items,true), 2);
  assert.equal(taskQueueCount([],items,false), 0);
});
