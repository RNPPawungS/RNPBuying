import assert from "node:assert/strict";
import test from "node:test";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import ts from "typescript";
import postcss from "postcss";
const code = ts.transpileModule(await readFile(new URL("../app/quotation-print.ts", import.meta.url), "utf8"), {compilerOptions:{module:ts.ModuleKind.ESNext}}).outputText;
const { quotationPrintPageRule } = await import(`data:text/javascript;base64,${Buffer.from(code).toString("base64")}`);

test("page header contains the selected quotation number as one safe CSS string", () => {
  for (const id of ["RNP-BY-26-1003-001", '"; } </style><script>alert(1)</script>\\\nไทย']) {
    const css = quotationPrintPageRule(id);
    assert.ok(!css.includes("</style>"));
    const root = postcss.parse(css);
    const declarations = [];
    root.walkDecls((decl) => declarations.push(decl));
    assert.equal(declarations.length, 1);
    assert.equal(declarations[0].prop, "content");
    const decoded = declarations[0].value.slice(1,-1).replace(/\\([0-9a-f]+) /g, (_, hex) => String.fromCodePoint(parseInt(hex,16)));
    assert.equal(decoded, id);
    assert.equal(declarations[0].parent.name, "top-right");
    assert.equal(declarations[0].parent.parent.params, "rnp-quotation");
    assert.equal(declarations[0].parent.parent.parent.params, "print");
  }
});

test("named quotation pages reserve header/footer space and use native page counters", async () => {
  const css = await readFile(new URL("../app/globals.css", import.meta.url), "utf8");
  const root = postcss.parse(css);
  let page;
  root.walkAtRules("page", rule => { if (rule.params === "rnp-quotation") page = rule; });
  assert.ok(page);
  assert.equal(page.parent.params, "print");
  assert.equal(page.nodes.find(node => node.prop === "margin").value, "26mm 12mm 18mm");
  const footer = page.nodes.find(node => node.name === "bottom-center");
  assert.equal(footer.nodes.find(node => node.prop === "content").value, '"Page " counter(page) " of " counter(pages)');
  const logo = page.nodes.find(node => node.name === "top-left");
  assert.match(logo.nodes.find(node => node.prop === "background-image").value, /rnp-express-official-logo\.png/);
  await readFile(new URL("../public/rnp-express-official-logo.png", import.meta.url));
});

test("official transparent logo is unchanged and used in the quotation body", async () => {
  const png = await readFile(new URL("../public/rnp-express-official-logo.png", import.meta.url));
  assert.equal(createHash("sha256").update(png).digest("hex"), "4ca50dc165c3193d984cafe44bc2a96a32da99e40b94346ba9444ad40e33b6cc");
  assert.equal(png.readUInt32BE(16), 768);
  assert.equal(png.readUInt32BE(20), 768);
  assert.equal(png[25], 6, "PNG retains RGBA transparency");
  const source = await readFile(new URL("../app/modules.tsx", import.meta.url), "utf8");
  assert.match(source, /className="quote-official-logo" src="\/rnp-express-official-logo.png"/);
});

test("logo frames never clip the artwork and print header contains the whole asset", async () => {
  const root = postcss.parse(await readFile(new URL("../app/globals.css", import.meta.url), "utf8"));
  root.walkRules(rule => {
    if (rule.selector === ".quote-logo-frame") {
      const declarations = Object.fromEntries(rule.nodes.filter(node => node.type === "decl").map(node => [node.prop,node.value]));
      assert.equal(declarations.height, "auto");
      assert.notEqual(declarations.overflow, "hidden");
    }
    if (rule.selector.includes("quote-official-logo")) {
      assert.ok(!rule.nodes.some(node => node.prop === "overflow" && node.value === "hidden"));
    }
  });
  let logo;
  root.walkAtRules("top-left", rule => { logo=rule; });
  assert.equal(logo.nodes.find(node => node.prop === "background-size").value, "contain");
});
