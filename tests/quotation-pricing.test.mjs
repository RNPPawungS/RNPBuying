import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import ts from "typescript";
const code = ts.transpileModule(await readFile(new URL("../app/quotation-pricing.ts", import.meta.url), "utf8"), {compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
const { quotationPricing, discountError, quotationCategoryValue, quotedCurrencyTotal, reconciliationMatches } = await import(`data:text/javascript;base64,${Buffer.from(code).toString("base64")}`);
const line = (category, unitPrice, tax="VAT 0%", discount=0) => ({id:category,category,name:category,qty:1,unit:"JOB",unitPrice,tax,discount});

test("fixed and percentage discounts reduce the taxable base and retain shipping category", () => {
  const lines = [line("Goods", 1000), line("International Shipping", 1000, "VAT 7% Exclusive")];
  const fixed = quotationPricing(lines, "fixed", 200);
  const percent = quotationPricing(lines, "percentage", 10);
  assert.deepEqual(fixed, percent);
  assert.ok(Math.abs(fixed.vat - 63) < 1e-9);
  assert.equal(fixed.total, 1863);
  assert.equal(fixed.categories.Goods, 900);
  assert.equal(fixed.categories["International Shipping"], 963);
  assert.equal(quotedCurrencyTotal(fixed.total,"CNY",4.9),380.2);
  assert.equal(reconciliationMatches({value:1863,invoiceAmount:1863,paymentAmount:1863}),true);
  assert.equal(reconciliationMatches({value:1863,invoiceAmount:2070,paymentAmount:2070}),false);
});

test("validation rejects negative, non-finite and over-cap discounts", () => {
  const lines = [line("Goods",1000,"VAT 0%",100)];
  for (const amount of [-1, 901, Infinity, NaN]) assert.ok(discountError(lines,"fixed",amount));
  for (const amount of [-1, 101, Infinity, NaN]) assert.ok(discountError(lines,"percentage",amount));
  assert.equal(discountError(lines,"fixed",900),null);
  assert.equal(discountError(lines,"percentage",100),null);
  assert.equal(quotationPricing(lines,"fixed",900).total,0);
  assert.equal(quotationPricing(lines,"percentage",100).total,0);
  assert.equal(quotationPricing(lines,"none",999).total,900);
});

test("current corrected legacy example keeps its existing discount exactly once", () => {
  const lines = [line("Goods",1908,"VAT 0%",1000),line("Goods",1145),line("Goods",445),line("Goods",439),line("Goods",878),line("Goods",474),line("Goods",178),line("Domestic Shipping",118),line("International Shipping",1967),line("Other",0)];
  const quote = {id:"RNP-BY-26-1003-001",lines,value:6552,quotedValue:6552/4.9};
  const result = quotationPricing(lines);
  assert.equal(result.subtotal,7552);
  assert.equal(result.discount,1000);
  assert.equal(result.vat,0);
  assert.equal(result.total,6552);
  assert.equal((result.subtotal/4.9).toFixed(2),"1541.22");
  assert.equal((result.discount/4.9).toFixed(2),"204.08");
  assert.equal(quotedCurrencyTotal(result.total,"CNY",4.9),1337.14);
  assert.equal(quotationCategoryValue(quote,["International Shipping"]),1967);
  assert.equal(quotationPricing(lines,"none",0).total,quote.value);
});

test("new order discount needs no Other line and category cents reconcile", () => {
  const lines = [line("Goods",5585),line("International Shipping",1967)];
  const result = quotationPricing(lines,"fixed",1000);
  assert.equal(result.total,6552);
  assert.equal(quotedCurrencyTotal(result.total,"CNY",4.9),1337.14);
  assert.equal(Object.values(result.categories).reduce((sum,n)=>sum+n,0),6552);
  assert.equal(quotationCategoryValue({lines,orderDiscountType:"fixed",orderDiscountValue:1000},["International Shipping"]),result.categories["International Shipping"]);
});

test("inclusive VAT is discounted within the price, without adding VAT again", () => {
  const result = quotationPricing([line("International Shipping",1070,"VAT 7% Inclusive")],"percentage",10);
  assert.equal(result.total,963);
  assert.equal(result.vat,0);
});
