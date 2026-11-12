import { test } from 'node:test';
import assert from 'node:assert/strict';
import { uniqueDashboardQuotes, dashboardPaymentVerified, dashboardCustomerConfirmed, dashboardOpenForecast } from '../../resources/js/dashboard-quote-metrics.ts';
const q = (id, extra={}) => ({id, status:'Approved', updatedISO:'2026-10-01', ...extra});
test('revisions count once, latest issued wins, draft does not replace it; input unchanged', () => {
 const quotes=[q('Q'),q('Q-R1',{revisionOf:'Q',updatedISO:'2026-10-02'}),q('Q-R2',{revisionOf:'Q-R1',updatedISO:'2026-11-01'}),q('Q-R3',{revisionOf:'Q',status:'Draft'})];
 const snapshot=JSON.stringify(quotes);
 assert.deepEqual(uniqueDashboardQuotes(quotes).map(x=>[x.quote.id,x.issuedISO]),[['Q-R2','2026-10-01']]);
 assert.equal(JSON.stringify(quotes),snapshot);
});
test('missing base uses family suffix and independent orders stay separate',()=>{
 assert.equal(uniqueDashboardQuotes([q('Q-R1'),q('Q-R2'),q('OTHER',{requestId:'same'}),q('D',{status:'Draft'})]).length,2);
 assert.deepEqual(uniqueDashboardQuotes([]),[]);
});
test('payment implies confirmation and is excluded from forecast',()=>{
 for(const extra of [{paymentStatus:'Verified'},{fulfilmentStatus:'Shipped'}]){
 const quote=q('Q',extra); assert.equal(dashboardPaymentVerified(quote),true); assert.equal(dashboardCustomerConfirmed(quote),true); assert.equal(dashboardOpenForecast(quote),false);
 }
 assert.equal(dashboardCustomerConfirmed(q('Q',{customerConfirmedAt:'2026-10-01'})),true);
 assert.equal(dashboardCustomerConfirmed(q('Q')),false);
 assert.equal(dashboardOpenForecast(q('Q')),true);
 for(const extra of [{status:'Cancelled'},{status:'Closed - Lost'},{fulfilmentStatus:'Order Cancelled'},{customerPaymentOutcome:'Paid'}]) assert.equal(dashboardOpenForecast(q('Q',extra)),false);
});
