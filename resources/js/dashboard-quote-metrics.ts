import type { QuoteItem } from "./modules";

// Dashboard-only projection: never writes or changes operational quote records.
export function uniqueDashboardQuotes(quotes: QuoteItem[]) {
  const byId = new Map(quotes.map(quote => [quote.id, quote]));
  const family = (quote: QuoteItem) => {
    let current = quote;
    const seen = new Set<string>();
    while (current.revisionOf && !seen.has(current.id)) {
      seen.add(current.id);
      const parent = byId.get(current.revisionOf);
      if (!parent) return current.revisionOf.replace(/-R\d+$/, "");
      current = parent;
    }
    return current.id.replace(/-R\d+$/, "");
  };
  const groups = new Map<string, QuoteItem[]>();
  for (const quote of quotes) {
    if (quote.status === "Draft") continue;
    const key = family(quote);
    groups.set(key, [...(groups.get(key) ?? []), quote]);
  }
  return [...groups.values()].map(items => {
    const ordered = [...items].sort((a, b) => Number(b.id.match(/-R(\d+)$/)?.[1] ?? 0) - Number(a.id.match(/-R(\d+)$/)?.[1] ?? 0) || b.updatedISO.localeCompare(a.updatedISO) || b.id.localeCompare(a.id));
    return { quote: ordered[0], issuedISO: items.map(item => item.updatedISO.slice(0, 10)).sort()[0] };
  });
}

export function dashboardPaymentVerified(quote: QuoteItem) {
  return quote.paymentStatus === "Verified" || ["Payment Verified", "Ready to Order", "Awaiting Warehouse Receipt", "Partially Received", "In Warehouse", "Shipped"].includes(quote.fulfilmentStatus ?? "");
}

export function dashboardCustomerConfirmed(quote: QuoteItem) {
  return Boolean(quote.customerConfirmedAt) || quote.status === "Customer Accepted" || dashboardPaymentVerified(quote);
}

export function dashboardOpenForecast(quote: QuoteItem) {
  return quote.status !== "Cancelled" && !quote.status.startsWith("Closed -") && quote.fulfilmentStatus !== "Order Cancelled" && quote.customerPaymentOutcome !== "Paid" && !dashboardPaymentVerified(quote);
}

export function productionQuotes(quotes:QuoteItem[]) {
  const family=(q:QuoteItem)=>(q.revisionOf || q.id).replace(/(?:-R\d+)+$/,"");
  const tests=new Set(quotes.filter(q=>q.orderClosureReason==="Test Order").map(family));
  return quotes.filter(q=>!tests.has(family(q)));
}

export function acceptedValue(quotes:QuoteItem[]) {
  const issued=productionQuotes(quotes).filter(q=>!["Draft","Pending Head KAM","Approved"].includes(q.status));
  return uniqueDashboardQuotes(issued).reduce((sum,{quote})=>sum+(quote.status==="Customer Accepted"?quote.value:0),0);
}

export function requestStages(quotes:QuoteItem[]) {
  const families=new Map<string,QuoteItem>();
  for(const q of [...quotes].sort((a,b)=>Number(a.id.match(/-R(\d+)$/)?.[1]??0)-Number(b.id.match(/-R(\d+)$/)?.[1]??0))) {
    const family=(q.revisionOf||q.id).replace(/(?:-R\d+)+$/,"");
    if(q.status!=="Draft" || !families.has(family)) families.set(family,q);
  }
  return [...families.values()].map(q=>({id:q.id,stage:q.status==="Sent to Customer"?"Awaiting Customer Confirmation":q.fulfilmentStatus==="Invoice Sent"?"Awaiting Payment":q.generatedInvoice && !q.generatedInvoice.approvedAt && q.status==="Customer Accepted" && !dashboardPaymentVerified(q)?"Awaiting Invoice Approval":q.fulfilmentStatus && q.fulfilmentStatus!=="Not started"?q.fulfilmentStatus:q.status}));
}
