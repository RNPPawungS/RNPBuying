export type InvoiceQuote = {currency?:string; exchangeRate?:number; value:number};
export function invoiceCurrencyChoices(rates:Array<{currency:string;status:string;effectiveFrom:string;effectiveTo:string}>, quote:InvoiceQuote | undefined, today:string) {
  return [...new Set(['THB',...rates.filter(r=>r.status==='Active' && r.effectiveFrom<=today && r.effectiveTo>=today).map(r=>r.currency),...(quote?.currency?[quote.currency]:[])])];
}
export function invoiceFields(quote:InvoiceQuote, input:unknown, currency:string, choices:readonly string[]) {
  if (typeof input !== 'number' && (typeof input !== 'string' || !input.trim())) throw new Error('Invoice amount is required.');
  const amount=Number(input);
  if (!Number.isFinite(amount) || amount<0) throw new Error('Enter a non-negative numeric invoice amount.');
  if (!choices.includes(currency)) throw new Error('Select a supported invoice currency.');
  const rate=currency==='THB'?1:currency===quote.currency?quote.exchangeRate:undefined;
  if (!rate || !Number.isFinite(rate) || rate<=0) throw new Error(`This quotation has no saved fixed rate for ${currency}. Select THB or the quotation currency with a saved rate; current rates cannot be used.`);
  return {invoiceEnteredAmount:amount,invoiceCurrency:currency,invoiceExchangeRate:rate,invoiceAmount:Math.round((amount*rate+Number.EPSILON)*100)/100};
}
export function invoiceDefaultAmount(quote:InvoiceQuote | undefined) {
  if (!quote) return undefined;
  return !quote.currency || quote.currency==='THB'?quote.value:quote.exchangeRate && quote.exchangeRate>0?Math.round(quote.value/quote.exchangeRate*100)/100:undefined;
}
