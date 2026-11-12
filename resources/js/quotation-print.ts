// Escape every character so saved quotation IDs cannot inject CSS or close
// the inline style element. Page metadata exists only while its preview is open.
export function quotationPrintPageRule(quotationNumber: string, title = "QUOTATION"): string {
  const cssNumber = Array.from(quotationNumber, (character) =>
    `\\${character.codePointAt(0)!.toString(16)} `,
  ).join("");
  const cssTitle = Array.from(title, character => `\\${character.codePointAt(0)!.toString(16)} `).join("");
  return `@media print { @page rnp-quotation { ${title === "QUOTATION" ? "" : `@top-center { content: "${cssTitle}"; }`} @top-right { content: "${cssNumber}"; } } }`;
}
