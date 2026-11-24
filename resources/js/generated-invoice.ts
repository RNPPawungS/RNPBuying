import type {AppData,QuoteItem,RequestItem,TaskItem} from './modules';
import {quotationPricing,quotedCurrencyTotal,discountError} from './quotation-pricing.ts';
export type InvoiceBilling={customerId:string;phone:string;email:string;source:string;destination:string;address:string;taxId:string};
export type GeneratedInvoice={billing?:InvoiceBilling;number:string;title:'INVOICE';createdAt:string;quote:QuoteItem;customer?:RequestItem;seller:{name:string;address:string;logo:string};paymentTerms:string[];approvedAt?:string;approvedBy?:string;sentAt?:string;sentBy?:string};
export const invoiceNumberFor=(id:string)=>`RNP-INV-${id.replace(/^RNP-BY-/, '')}`;
export function generateInvoice(quote:QuoteItem,customer:RequestItem|undefined,at:string):QuoteItem {
  if (quote.generatedInvoice || quote.invoiceNumber || quote.invoiceFileKey || quote.invoiceFile) return quote;
  if (!['Approved','Sent to Customer','Customer Accepted'].includes(quote.status)) throw new Error('Only an approved quotation can generate an invoice.');
  const currency=quote.currency ?? 'THB',rate=currency==='THB'?1:quote.exchangeRate;
  if (!rate || !Number.isFinite(rate) || rate<=0) throw new Error('The saved quotation fixed rate is required.');
  const number=invoiceNumberFor(quote.id);
  const snapshot=JSON.parse(JSON.stringify(quote)) as QuoteItem;
  return {...quote,invoiceNumber:number,invoiceAmount:quote.value,invoiceEnteredAmount:quote.value/rate,invoiceCurrency:currency,invoiceExchangeRate:rate,generatedInvoice:{number,title:'INVOICE',createdAt:at,quote:snapshot,customer:customer?JSON.parse(JSON.stringify(customer)):undefined,seller:{name:'RNP Express Co., Ltd.',address:'200 Pattanachonabot 3 Road, Khlong Song Ton Nun, Lat Krabang, Bangkok 10520',logo:'/rnp-express-official-logo.png'},paymentTerms:['Payment must be made to the company bank account stated in the final document.','Goods cost is based on the store total provided for procurement.',...(currency!=='THB'?['For payments made in a foreign currency, all bank charges, intermediary bank fees and currency-conversion fees shall be borne by the customer. RNP Express must receive the full quoted amount.']:[])]}};
}
export function invoiceTask(quote:QuoteItem,type:'approve_invoice'|'send_invoice'|'record_payment',id:number):TaskItem {
  return {id,role:type==='approve_invoice'?'FA':'KAM',title:type==='approve_invoice'?'Review and approve generated Invoice':type==='send_invoice'?'Send generated Invoice to customer':'Record customer payment',type,quoteId:quote.id,ref:quote.id,owner:type==='approve_invoice'?'FA Queue':quote.kam||'KAM Queue',age:'just now',priority:type==='record_payment'?'Normal':'Urgent'};
}
export function advanceInvoice(data:AppData,task:TaskItem,role:string,actor:string,at:string):AppData {
  if (!data.tasks.some(t=>t.id===task.id && t.type===task.type)) return data; // stale/retry cannot recreate queues
  const quote=data.quotes.find(q=>q.id===(task.quoteId??task.ref));
  if (!quote?.generatedInvoice) throw new Error('Generated invoice unavailable.');
  const invoice=quote.generatedInvoice;
  if (task.type==='approve_invoice') {
    if (!['FA','Admin'].includes(role)) throw new Error('Only FA may approve the invoice.');
    if (invoice.approvedAt) return data;
  } else if(task.type==='send_invoice') {
    if (!['KAM','Admin'].includes(role) || !invoice.approvedAt) throw new Error('FA approval is required before KAM sends the invoice.');
    if(invoice.sentAt)return data;
  } else throw new Error('Invalid invoice transition.');
  const approved=task.type==='approve_invoice';
  const next={...quote,generatedInvoice:{...invoice,...(approved?{approvedAt:at,approvedBy:actor}:{sentAt:at,sentBy:actor})},fulfilmentStatus:approved?'Invoice Approved':'Invoice Sent',reconciliationStatus:'Awaiting Customer Payment'};
  return {...data,quotes:data.quotes.map(q=>q.id===quote.id?next:q),tasks:[invoiceTask(next,approved?'send_invoice':'record_payment',Date.parse(at)),...data.tasks.filter(t=>t.ref!==quote.id && t.quoteId!==quote.id)]};
}
// Validate only generated invoices; legacy uploaded invoices keep their existing path.
export function validateGeneratedInvoice(old:QuoteItem|undefined,next:QuoteItem,role:string) {
  if (!old?.generatedInvoice) return;
  const before=old.generatedInvoice,after=next.generatedInvoice;
  if(!after)throw new Error('Generated invoice cannot be removed.');
  const comparable=(value:unknown)=>JSON.stringify(value,(_key,item)=>item && typeof item==="object" && !Array.isArray(item) ? Object.fromEntries(Object.keys(item).sort().map(key=>[key,item[key]])) : item);
  const core=(i:GeneratedInvoice)=>{const {approvedAt,approvedBy,sentAt,sentBy,...document}=i;return document;};
  let permitted=before;
  if (!before.approvedAt && !before.sentAt && !after.approvedAt && !after.sentAt && ["Admin","FA","KAM"].includes(role)
      && typeof after.quote?.customer==="string" && after.quote.customer.trim() && after.quote.customer.length<=200
      && Array.isArray(after.paymentTerms) && after.paymentTerms.length && after.paymentTerms.every(term=>typeof term==="string" && term.trim()) && after.paymentTerms.join("\n").length<=5000) {
    permitted={...before,quote:{...before.quote,customer:after.quote.customer},paymentTerms:after.paymentTerms};
  }
  if (["Admin","FA"].includes(role) && comparable(core(permitted))!==comparable(core(after))) {
    if (before.approvedAt!==after.approvedAt || before.sentAt!==after.sentAt) throw new Error("Save invoice edits separately from workflow actions.");
    const q=after.quote;
    if (!after.number?.trim() || !q.customer?.trim() || !q.kam?.trim() || !after.seller.name?.trim() || !after.paymentTerms?.every(t=>typeof t==="string") || !Array.isArray(q.lines) || !q.lines.length) throw new Error("Complete the invoice details.");
    if (!/^[A-Z]{3}$/.test(q.currency??"") || !Number.isFinite(q.exchangeRate) || !(q.exchangeRate!>0) || (q.currency==="THB" && q.exchangeRate!==1)) throw new Error("Invalid invoice currency or rate.");
    const problem=discountError(q.lines,q.orderDiscountType??"none",q.orderDiscountValue??0);
    if(problem) throw new Error(problem);
    const price=quotationPricing(q.lines,q.orderDiscountType,q.orderDiscountValue);
    const foreign=quotedCurrencyTotal(price.total,q.currency!,q.exchangeRate!);
    if(q.value!==price.total || q.quotedValue!==foreign || next.invoiceAmount!==price.total || next.invoiceEnteredAmount!==foreign || next.invoiceCurrency!==q.currency || next.invoiceExchangeRate!==q.exchangeRate || next.invoiceNumber!==after.number) throw new Error("Invoice totals are immutable except through line calculations.");
    permitted={...before,number:after.number,createdAt:after.createdAt,billing:after.billing,seller:{...before.seller,name:after.seller.name,address:after.seller.address},paymentTerms:after.paymentTerms,quote:{...before.quote,customer:q.customer,kam:q.kam,updatedISO:q.updatedISO,validTo:q.validTo,lines:q.lines,currency:q.currency,exchangeRate:q.exchangeRate,orderDiscountType:q.orderDiscountType,orderDiscountValue:q.orderDiscountValue,intl:price.categories["International Shipping"]??0,value:price.total,quotedValue:foreign}};
  }
  if(comparable(core(permitted))!==comparable(core(after)) || next.invoiceNumber!==permitted.number)throw new Error('The generated invoice snapshot and number are immutable.');
  if(before.approvedAt && (after.approvedAt!==before.approvedAt || after.approvedBy!==before.approvedBy))throw new Error('Invoice approval history cannot be replaced.');
  if(before.sentAt && (after.sentAt!==before.sentAt || after.sentBy!==before.sentBy))throw new Error('Invoice sending history cannot be replaced.');
  if(!before.approvedAt && after.approvedAt && !['Admin','FA'].includes(role))throw new Error('Only FA may approve the invoice.');
  if(!before.sentAt && after.sentAt && (!before.approvedAt || !['Admin','KAM'].includes(role)))throw new Error('KAM may send only an FA-approved invoice.');
}
