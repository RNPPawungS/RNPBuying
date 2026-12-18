// Thai display layer for the workspace.
//
// The screens are written in English. When a user picks ไทย, this module swaps
// on-screen English text for Thai in place, using the dictionary in
// thai-dictionary.ts. It only changes what is shown:
//   * saved data, form values and dropdown values stay in English, so the
//     workflow rules and reports keep working exactly as before;
//   * text the user types (inputs, text areas) is never touched;
//   * printed quotations, invoices and receipts (.quote-sheet) stay in English;
//   * text with no dictionary entry is simply left in English.
// Choosing EN restores every swapped text, and the choice is kept per browser.

import { TH, TH_PATTERNS } from "./thai-dictionary";

export type Lang = "en" | "th";
const STORAGE_KEY = "rnp-workspace-lang";
const ATTRS = ["placeholder", "title", "aria-label"] as const;
const SKIP_TEXT = "script,style,textarea,input,select option[data-keep-en],[contenteditable],.quote-sheet,[data-no-translate]";
const SKIP_ATTR = ".quote-sheet,[data-no-translate]";

type Swap = { source: string; shown: string };
const textSwaps = new WeakMap<Text, Swap>();
const attrSwaps = new WeakMap<Element, Partial<Record<(typeof ATTRS)[number], Swap>>>();
const touchedTexts = new Set<WeakRef<Text>>();
const touchedElements = new Set<WeakRef<Element>>();

let lang: Lang = "en";
let observer: MutationObserver | null = null;
const listeners = new Set<(next: Lang) => void>();

export function savedLang(): Lang {
  try { return localStorage.getItem(STORAGE_KEY) === "th" ? "th" : "en"; } catch { return "en"; }
}

export function currentLang(): Lang { return lang; }

export function onLangChange(listener: (next: Lang) => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

/** Translate one English UI string. Returns null when there is no Thai for it. */
export function toThai(text: string): string | null {
  const trimmed = text.trim();
  if (!trimmed || !/[A-Za-z]/.test(trimmed)) return null;
  let out: string | undefined = TH[trimmed];
  if (out === undefined) {
    for (const [pattern, replace] of TH_PATTERNS) {
      const match = trimmed.match(pattern);
      if (match) { out = replace(match); break; }
    }
  }
  if (out === undefined || out === trimmed) return null;
  const lead = text.match(/^\s*/)?.[0] ?? "";
  const trail = text.match(/\s*$/)?.[0] ?? "";
  return lead + out + trail;
}

function translateText(node: Text) {
  const parent = node.parentElement;
  if (!parent || parent.closest(SKIP_TEXT)) return;
  const value = node.nodeValue ?? "";
  const swap = textSwaps.get(node);
  if (swap && swap.shown === value) return; // already showing our Thai
  const shown = toThai(value);
  if (shown === null) { textSwaps.delete(node); return; }
  // An <option> without a value attribute takes its value from its text.
  // Pin the English value first so the selected value (and saved data) stays English.
  if (parent.tagName === "OPTION" && !parent.hasAttribute("value")) parent.setAttribute("value", value.trim());
  textSwaps.set(node, { source: value, shown });
  touchedTexts.add(new WeakRef(node));
  node.nodeValue = shown;
}

function translateAttrs(element: Element) {
  if (element.closest(SKIP_ATTR)) return;
  for (const name of ATTRS) {
    const value = element.getAttribute(name);
    if (value === null) continue;
    const swaps = attrSwaps.get(element) ?? {};
    if (swaps[name]?.shown === value) continue;
    const shown = toThai(value);
    if (shown === null) { delete swaps[name]; continue; }
    swaps[name] = { source: value, shown };
    attrSwaps.set(element, swaps);
    touchedElements.add(new WeakRef(element));
    element.setAttribute(name, shown);
  }
}

function translateTree(root: Node) {
  if (root.nodeType === Node.TEXT_NODE) { translateText(root as Text); return; }
  if (root.nodeType !== Node.ELEMENT_NODE) return;
  const element = root as Element;
  translateAttrs(element);
  const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (node.nodeType === Node.TEXT_NODE) translateText(node as Text);
    else translateAttrs(node as Element);
  }
}

function restoreEnglish() {
  for (const ref of touchedTexts) {
    const node = ref.deref();
    const swap = node && textSwaps.get(node);
    if (node && swap && node.nodeValue === swap.shown) node.nodeValue = swap.source;
    if (node) textSwaps.delete(node);
  }
  for (const ref of touchedElements) {
    const element = ref.deref();
    const swaps = element && attrSwaps.get(element);
    if (element && swaps) {
      for (const name of ATTRS) {
        const swap = swaps[name];
        if (swap && element.getAttribute(name) === swap.shown) element.setAttribute(name, swap.source);
      }
      attrSwaps.delete(element);
    }
  }
  touchedTexts.clear();
  touchedElements.clear();
}

function start() {
  if (observer) return;
  observer = new MutationObserver((records) => {
    for (const record of records) {
      if (record.type === "characterData") translateText(record.target as Text);
      else if (record.type === "attributes") translateAttrs(record.target as Element);
      else record.addedNodes.forEach(translateTree);
    }
  });
  observer.observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: [...ATTRS] });
  translateTree(document.body);
}

function stop() {
  observer?.disconnect();
  observer = null;
  restoreEnglish();
}

// Browser pop-ups (confirm / alert / prompt) get the same translation.
const nativeConfirm = window.confirm.bind(window);
const nativeAlert = window.alert.bind(window);
const nativePrompt = window.prompt.bind(window);
window.confirm = (message?: string) => nativeConfirm(lang === "th" && message ? toThai(message) ?? message : message);
window.alert = (message?: string) => nativeAlert(lang === "th" && message ? toThai(message) ?? message : message);
window.prompt = (message?: string, value?: string) => nativePrompt(lang === "th" && message ? toThai(message) ?? message : message, value);

export function setLang(next: Lang) {
  lang = next;
  try { localStorage.setItem(STORAGE_KEY, next); } catch { /* private mode: keep for this page only */ }
  document.documentElement.lang = next;
  if (next === "th") start(); else stop();
  listeners.forEach((listener) => listener(next));
}
