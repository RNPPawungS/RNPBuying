export const ORDER_CLOSURE_REASONS = [
  "Customer changed their mind",
  "Price or budget",
  "Delivery time or deadline",
  "Service or route unavailable",
  "Chose another provider",
  "Customer did not respond",
  "Payment not completed",
  "Duplicate or incorrect order",
  "Operational issue",
  "Test Order",
  "Other",
] as const;

type LostOrder = {
  status?: string;
  fulfilmentStatus?: string;
  orderClosureReason?: string;
  orderClosureDetails?: string;
  closureReason?: string;
  customerNonPaymentReason?: string;
  customerConfirmationNote?: string;
};

export function isLostOrder(order: LostOrder) {
  return order.status === "Cancelled" || (order.status?.startsWith("Closed -") ?? false) || order.fulfilmentStatus === "Order Cancelled";
}

export function normalizeLostReason(raw?: string) {
  const value = (raw ?? "").trim();
  if (!value) return "Other / Unspecified";
  if ((ORDER_CLOSURE_REASONS as readonly string[]).includes(value)) return value;
  const reason = value.toLowerCase();
  if (/price|budget|cost/.test(reason)) return "Price or budget";
  if (/payment|paid|transfer/.test(reason)) return "Payment not completed";
  if (/time|deadline|late|delivery|transit/.test(reason)) return "Delivery time or deadline";
  if (/route|service|unavailable|cannot fulfill|can't fulfill/.test(reason)) return "Service or route unavailable";
  if (/another provider|competitor|elsewhere/.test(reason)) return "Chose another provider";
  if (/response|no response|no reply/.test(reason)) return "Customer did not respond";
  if (/duplicate|incorrect|mistake|test order/.test(reason)) return "Duplicate or incorrect order";
  if (/operat|stock|supplier/.test(reason)) return "Operational issue";
  if (/customer|change|cancel|not confirmed|decided not/.test(reason)) return "Customer changed their mind";
  return "Other";
}

export function lostReasonCounts<T extends LostOrder>(orders: T[]) {
  const lost = orders.filter(isLostOrder);
  const counts = new Map<string, number>();
  for (const order of lost) {
    const reason = normalizeLostReason(order.orderClosureReason ?? order.closureReason ?? order.customerNonPaymentReason ?? order.customerConfirmationNote);
    counts.set(reason, (counts.get(reason) ?? 0) + 1);
  }
  return { total: lost.length, reasons: [...counts].map(([reason, count]) => ({ reason, count, percentage: lost.length ? Math.round(count / lost.length * 10000) / 100 : 0 })).sort((a, b) => b.count - a.count || a.reason.localeCompare(b.reason)) };
}
