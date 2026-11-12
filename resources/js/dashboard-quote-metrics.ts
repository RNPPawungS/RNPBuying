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
