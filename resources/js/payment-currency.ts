export type PaymentCurrencyQuote = {
  invoiceCurrency?: string;
  invoiceExchangeRate?: number;
  currency?: string;
  exchangeRate?: number;
};

export function paymentCurrencyChoices(quote: PaymentCurrencyQuote | undefined) {
  const invoiceCurrency = quote?.invoiceCurrency ?? quote?.currency ?? "THB";
  return [...new Set(["THB", invoiceCurrency])];
}

export function paymentFields(quote: PaymentCurrencyQuote, input: unknown, currency: string, choices: readonly string[]) {
  if (typeof input !== "number" && (typeof input !== "string" || !input.trim())) throw new Error("Payment amount is required.");
  const amount = Number(input);
  if (!Number.isFinite(amount) || amount < 0) throw new Error("Enter a non-negative payment amount.");
  if (!choices.includes(currency)) throw new Error("Select a supported payment currency.");
  const invoiceCurrency = quote.invoiceCurrency ?? quote.currency ?? "THB";
  const rate = currency === "THB" ? 1 : currency === invoiceCurrency ? quote.invoiceExchangeRate ?? quote.exchangeRate : undefined;
  if (!rate || !Number.isFinite(rate) || rate <= 0) throw new Error(`This invoice has no saved fixed rate for ${currency}. Select THB or ${invoiceCurrency}.`);
  return {
    paymentEnteredAmount: amount,
    paymentCurrency: currency,
    paymentExchangeRate: rate,
    paymentAmount: Math.round((amount * rate + Number.EPSILON) * 100) / 100,
  };
}

export function paymentDisplayDifference(quote: {
  value: number;
  paymentAmount?: number;
  paymentEnteredAmount?: number;
  paymentCurrency?: string;
  invoiceEnteredAmount?: number;
  invoiceCurrency?: string;
  invoiceAmount?: number;
}) {
  const invoiceCurrency = quote.invoiceEnteredAmount != null ? quote.invoiceCurrency ?? "THB" : "THB";
  const paymentCurrency = quote.paymentEnteredAmount != null ? quote.paymentCurrency ?? "THB" : "THB";
  if (invoiceCurrency === paymentCurrency && quote.invoiceEnteredAmount != null && quote.paymentEnteredAmount != null) {
    return { amount: Math.round(((quote.paymentEnteredAmount - quote.invoiceEnteredAmount) + Number.EPSILON) * 100) / 100, currency: invoiceCurrency };
  }
  return { amount: (quote.paymentAmount ?? 0) - (quote.invoiceAmount ?? quote.value), currency: "THB" };
}
