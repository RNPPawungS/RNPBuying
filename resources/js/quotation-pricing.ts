import type { QuoteItem, QuoteLine } from "./modules";

export type OrderDiscountType = "none" | "fixed" | "percentage";
const round = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100;
export function lineTotal(line: QuoteLine) {
  const net = Math.max(0, line.qty * line.unitPrice - line.discount);
  return line.tax === "VAT 7% Exclusive" ? net * 1.07 : net;
}

// All inputs and allocations are THB. Apply line discounts once, then allocate
// the order discount proportionally before calculating each line's VAT.
export function quotationPricing(lines: QuoteLine[], type: OrderDiscountType = "none", value = 0) {
  const subtotal = lines.reduce((sum, line) => sum + line.qty * line.unitPrice, 0);
  const nets = lines.map((line) => Math.max(0, line.qty * line.unitPrice - line.discount));
  const eligibleSubtotal = nets.reduce((sum, net) => sum + net, 0);
  const lineDiscount = subtotal - eligibleSubtotal;
  const safeValue = Number.isFinite(value) ? Math.max(0, value) : 0;
  const orderDiscount = type === "fixed" ? Math.min(safeValue, eligibleSubtotal) : type === "percentage" ? eligibleSubtotal * Math.min(100, safeValue) / 100 : 0;
  const factor = eligibleSubtotal ? (eligibleSubtotal - orderDiscount) / eligibleSubtotal : 0;
  const amounts = lines.map((line, index) => {
    const base = nets[index] * factor;
    const vat = line.tax === "VAT 7% Exclusive" ? base * .07 : 0;
    return { category: line.category, vat, total: base + vat };
  });
  const vat = amounts.reduce((sum, amount) => sum + amount.vat, 0);
  const total = round(eligibleSubtotal - orderDiscount + vat);
  const categories: Record<string, number> = {};
  for (const amount of amounts) categories[amount.category] = (categories[amount.category] ?? 0) + amount.total;
  // Reconcile category cents to the rounded order total without changing category.
  const keys = Object.keys(categories);
  let assigned = 0;
  keys.forEach((key, index) => { categories[key] = index === keys.length - 1 ? round(total - assigned) : round(categories[key]); assigned += categories[key]; });
  return { subtotal, eligibleSubtotal, lineDiscount, orderDiscount, discount: lineDiscount + orderDiscount, vat, total, categories };
}

export function discountError(lines: QuoteLine[], type: OrderDiscountType, value: number): string | null {
  if (!["none", "fixed", "percentage"].includes(type)) return "Select a valid discount type.";
  if (lines.some((line) => ![line.qty, line.unitPrice, line.discount].every(Number.isFinite) || line.qty <= 0 || line.unitPrice < 0 || line.discount < 0 || line.discount > line.qty * line.unitPrice)) return "Enter positive quantities and non-negative THB prices. Line discounts cannot exceed the line subtotal.";
  if (type === "none") return null;
  if (!Number.isFinite(value) || value < 0) return "Discount must be a non-negative number.";
  if (type === "percentage" && value > 100) return "Percentage discount must be between 0 and 100.";
  if (type === "fixed" && value > quotationPricing(lines).eligibleSubtotal) return "Fixed discount cannot exceed the eligible subtotal after line discounts.";
  return null;
}

export function quotationCategoryValue(quote: QuoteItem, categories: string[]) {
  // Saved legacy records retain their already-applied line discounts and totals.
  if (quote.orderDiscountType === undefined) return quote.lines.filter((line) => categories.includes(line.category)).reduce((sum, line) => sum + lineTotal(line), 0);
  const amounts = quotationPricing(quote.lines, quote.orderDiscountType, quote.orderDiscountValue).categories;
  return categories.reduce((sum, category) => sum + (amounts[category] ?? 0), 0);
}

export const quotedCurrencyTotal = (thb: number, currency: string, rate: number) => round(currency === "THB" ? thb : thb / rate);
export function reconciliationDifference(quote: Pick<QuoteItem, "value" | "paymentAmount">) { return (quote.paymentAmount ?? 0) - quote.value; }
export function reconciliationMatches(quote: Pick<QuoteItem, "value" | "paymentAmount" | "invoiceAmount">) {
  return Math.abs(reconciliationDifference(quote)) < .01 && Math.abs((quote.invoiceAmount ?? quote.value) - quote.value) < .01;
}
