import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import ts from "typescript";
const code = ts.transpileModule(await readFile(new URL("../app/customer-phone.ts", import.meta.url), "utf8"), {compilerOptions:{module:ts.ModuleKind.ESNext}}).outputText;
const { customerPhoneError } = await import(`data:text/javascript;base64,${Buffer.from(code).toString("base64")}`);
test("Thai and international numbers validate without changing formatting", () => {
  for (const phone of ["0812345678", "+1 212 555 0123", "+44 20 7946 0958", "+1 (212) 555-0123", "1234567", "123456789012345"]) assert.equal(customerPhoneError(phone), "", phone);
});
test("required, character, digit-count and formatted-length limits", () => {
  for (const phone of ["", "       ", "08123abc78", "123456", "1234567890123456", "12+3456789", "++123456789", "1234567" + " ".repeat(19)]) assert.ok(customerPhoneError(phone), phone);
  assert.equal(customerPhoneError("1234567" + " ".repeat(18)), "");
});
test("create and edit submission preserve all three example phone strings", async () => {
  const source = await readFile(new URL("../app/modules.tsx", import.meta.url), "utf8");
  const start = source.indexOf("const submit = (event: FormEvent<HTMLFormElement>)", source.indexOf("function RequestModal("));
  const end = source.indexOf("  return <Modal", start);
  const submitCode = ts.transpileModule(source.slice(start, end), {compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText;
  for (const phone of ["0812345678", "+1 212 555 0123", "+44 20 7946 0958"]) {
    for (const initialRequest of [undefined, {id:"existing-request",phone:"0812345678",createdISO:"2026-09-01",created:"Existing",sales:"Sales",items:[],destination:"Taiwan"}]) {
      let saved;
      let error = "";
      const form = {elements:{namedItem:() => ({value:phone,setCustomValidity:(value) => {error=value;}})}, reportValidity:() => !error};
      const submit = new Function("customerPhoneError", "FormData", "initialRequest", "todayISO", "dateCode", "requests", "items", "onSubmit", "sourceChoice", "otherSource", "currentUserName", "deriveRequestStatus", "displayDate", "reservedRequestIds", `${submitCode}; return submit;`)(customerPhoneError, class {get(key) {return ({phone,firstName:"Test",lastName:"Customer",destination:"Taiwan"})[key] ?? "";}}, initialRequest, () => "2026-10-03", () => ({short:"261003"}), [], [], (value) => {saved=value;}, "Facebook", "", "Sales", () => "Pending LS Review", (value) => value, ["REQ-261003-009"]);
      submit({preventDefault(){},currentTarget:form});
      assert.equal(saved.phone, phone);
      if (initialRequest) assert.equal(saved.id, initialRequest.id);
      else assert.equal(saved.id, "REQ-261003-010", "archived IDs are never reused");
      assert.equal(JSON.parse(JSON.stringify(saved)).phone, phone);
    }
  }
});
