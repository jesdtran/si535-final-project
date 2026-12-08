// Rich-text note editor (Canvas-style toolbar) and the matching renderer.
//
// Notes are still stored as plain text, using a small set of marks:
//   **bold**  *italic*  ++underline++  ~~strikethrough~~  ==highlight==
//   ### heading    - bulleted item    1. numbered item    > quote
// So backups, Markdown export, and search keep working, and nothing a student types is ever
// stored or rendered as HTML. renderNote() builds the DOM from text nodes only; the editor
// accepts pasted and dropped content as plain text only.
import { h } from "./ui.js?v=62";

const INLINE = { "**": "strong", "*": "em", "++": "u", "~~": "s", "==": "mark" };
const PAIRS = ["**", "++", "~~", "=="];
const BUL = /^\s*[-*•]\s+/, NUM = /^\s*(\d+)[.)]\s+/, HEAD = /^#{1,6}\s+/, QUOTE = /^>\s?/;

// ---------- text -> DOM ----------
function closeAt(s, from, m) {
  for (let i = from; i < s.length; i++) {
    if (s[i] === "\\") { i++; continue; }
    if (m === "*" && s.startsWith("**", i)) { i++; continue; }
    if (s.startsWith(m, i)) return i;
  }
  return -1;
}
export function inline(s) {
  const out = []; let buf = "", i = 0;
  const flush = () => { if (buf) { out.push(document.createTextNode(buf)); buf = ""; } };
  while (i < s.length) {
    if (s[i] === "\\" && i + 1 < s.length) { buf += s[i + 1]; i += 2; continue; }
    const m = PAIRS.find((t) => s.startsWith(t, i)) || (s[i] === "*" ? "*" : null);
    if (m) {
      const end = closeAt(s, i + m.length, m);
      if (end > i + m.length) { flush(); out.push(h(INLINE[m], {}, inline(s.slice(i + m.length, end)))); i = end + m.length; continue; }
    }
    buf += s[i]; i++;
  }
  flush();
  return out;
}
const lead = (line) => (line.startsWith("\\") ? line.slice(1) : line);

// Note text as headings, paragraphs, quotes and lists. With keepBlank, empty lines become empty
// paragraphs (so the editor keeps the student's spacing); otherwise they are skipped.
export function renderNote(text, { keepBlank = false } = {}) {
  const out = []; let list = null, quote = null;
  const end = () => { list = null; quote = null; };
  for (const line of String(text || "").replace(/\r/g, "").split("\n")) {
    if (!line.startsWith("\\") && BUL.test(line)) {
      quote = null; if (!list || list.tagName !== "UL") { list = h("ul", {}); out.push(list); }
      list.append(h("li", {}, inline(line.replace(BUL, "")))); continue;
    }
    if (!line.startsWith("\\") && NUM.test(line)) {
      quote = null; if (!list || list.tagName !== "OL") { list = h("ol", {}); out.push(list); }
      list.append(h("li", {}, inline(line.replace(NUM, "")))); continue;
    }
    if (!line.startsWith("\\") && QUOTE.test(line)) {
      list = null; if (!quote) { quote = h("blockquote", {}); out.push(quote); }
      quote.append(h("p", {}, inline(line.replace(QUOTE, "")) )); continue;
    }
    end();
    if (!line.trim()) { if (keepBlank) out.push(h("p", {}, h("br"))); continue; }
    if (!line.startsWith("\\") && HEAD.test(line)) out.push(h("h3", {}, inline(line.replace(HEAD, ""))));
    else out.push(h("p", {}, inline(lead(line))));
  }
  return out;
}

// Note text without the marks, for short previews.
export function plainText(text) {
  const d = h("div", {}, renderNote(text));
  return [...d.childNodes].map((n) => n.textContent).join(" ").replace(/\s+/g, " ").trim();
}

// ---------- DOM -> text ----------
const esc = (t) => t.replace(/\\/g, "\\\\").replace(/\*/g, "\\*").replace(/(\+\+|~~|==)/g, (m) => m[0] + "\\" + m[1]);
const MARK_OF = { B: "**", STRONG: "**", I: "*", EM: "*", U: "++", S: "~~", STRIKE: "~~", DEL: "~~", MARK: "==" };
function inlineText(node) {
  let s = "";
  for (const c of node.childNodes) {
    if (c.nodeType === 3) s += esc(c.textContent.replace(/\u00a0/g, " "));
    else if (c.nodeType === 1) {
      if (c.tagName === "BR") { s += "\n"; continue; }
      const inner = inlineText(c), m = MARK_OF[c.tagName];
      if (!m || !inner.trim()) { s += inner; continue; }
      // Keep spaces outside the marks: "** bold**" would not read back as bold.
      const [, a, core, b] = inner.match(/^(\s*)([\s\S]*?)(\s*)$/);
      s += `${a}${m}${core}${m}${b}`;
    }
  }
  return s;
}
const guard = (line) => (BUL.test(line) || NUM.test(line) || HEAD.test(line) || QUOTE.test(line) ? "\\" + line : line);
export function toText(root) {
  const lines = [];
  const para = (el) => { for (const l of inlineText(el).split("\n")) lines.push(guard(l)); };
  const BLOCK = /^(P|DIV|H[1-6]|UL|OL|BLOCKQUOTE)$/;
  const walk = (parent) => {
    let loose = null; // inline content sitting directly in a container
    const flushLoose = () => { if (loose) { para(loose); loose = null; } };
    for (const c of parent.childNodes) {
      const tag = c.nodeType === 1 ? c.tagName : null;
      if (!tag || !BLOCK.test(tag)) { (loose ||= document.createElement("p")).append(c.cloneNode(true)); continue; }
      flushLoose();
      // Browsers sometimes nest a list inside a paragraph; read such a paragraph as a container.
      if ((tag === "P" || tag === "DIV") && [...c.children].some((k) => BLOCK.test(k.tagName))) { walk(c); continue; }
      if (/^H[1-6]$/.test(tag)) { const t = inlineText(c).replace(/\n/g, " ").trim(); lines.push(t ? `### ${t}` : ""); }
      else if (tag === "UL" || tag === "OL") [...c.querySelectorAll(":scope > li")].forEach((li, i) => lines.push(`${tag === "UL" ? "-" : `${i + 1}.`} ${inlineText(li).replace(/\n/g, " ").trim()}`));
      else if (tag === "BLOCKQUOTE") { const kids = [...c.children].filter((k) => /^(P|DIV)$/.test(k.tagName)); (kids.length ? kids : [c]).forEach((k) => inlineText(k).split("\n").forEach((l) => lines.push(`> ${l}`))); }
      else para(c);
    }
    flushLoose();
  };
  walk(root);
  return lines.join("\n").replace(/\n{3,}/g, "\n\n").replace(/^\n+|\n+$/g, "");
}

// ---------- the editor ----------
const letter = (tag, t) => h(tag, {}, t);
const svg = (d) => { const s = document.createElementNS("http://www.w3.org/2000/svg", "svg"); s.setAttribute("viewBox", "0 0 24 24"); s.setAttribute("width", "18"); s.setAttribute("height", "18"); s.setAttribute("aria-hidden", "true"); s.setAttribute("fill", "none"); s.setAttribute("stroke", "currentColor"); s.setAttribute("stroke-width", "2"); s.setAttribute("stroke-linecap", "round"); s.setAttribute("stroke-linejoin", "round"); s.innerHTML = d; return s; };
const PATHS = {
  highlight: '<path d="M9 11 4 16v4h4l5-5"/><path d="m9 11 6-6 4 4-6 6z"/><path d="M15 21h6"/>',
  ul: '<path d="M9 6h11M9 12h11M9 18h11"/><circle cx="4" cy="6" r="1"/><circle cx="4" cy="12" r="1"/><circle cx="4" cy="18" r="1"/>',
  ol: '<path d="M10 6h10M10 12h10M10 18h10"/><path d="M4 4h1v4M3.5 8h2.5M3.5 14.5a1.2 1.2 0 0 1 2.2.6c0 .9-2.2 1.4-2.2 2.9h2.5"/>',
  quote: '<path d="M7 7h4v5c0 3-2 5-4 5M14 7h4v5c0 3-2 5-4 5"/>',
  clear: '<path d="M4 7V5h11v2M9.5 5l-3 14M12 19h-5"/><path d="m15 13 6 6M21 13l-6 6"/>',
  undo: '<path d="M9 14 4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/>',
  redo: '<path d="m15 14 5-5-5-5"/><path d="M20 9H9.5a5.5 5.5 0 0 0 0 11H13"/>',
};

let uid = 0;
// Returns an element that behaves like a <textarea> for its callers: it has .value (note text),
// .focus(), and fires "input" when the content changes.
export function richEditor({ label = "Notes", value = "", placeholder = "", minRows = 6 } = {}) {
  const n = ++uid;
  const labelEl = h("span", { class: "rte-label", id: `rte-l-${n}` }, label);
  const area = h("div", { class: "rte-area prose", contenteditable: "true", role: "textbox", "aria-multiline": "true", "aria-labelledby": `rte-l-${n}`, "data-placeholder": placeholder, spellcheck: "true", style: `--rte-min:${minRows * 1.55}em` });
  const exec = (cmd, arg = null) => { area.focus(); document.execCommand(cmd, false, arg); paint(); area.dispatchEvent(new Event("input", { bubbles: true })); };
  const blockOf = () => { const s = getSelection(); let el = s.anchorNode; while (el && el !== area) { if (el.nodeType === 1 && /^(H[1-6]|BLOCKQUOTE|P|DIV|LI)$/.test(el.tagName)) { if (el.tagName === "P" && el.parentElement?.tagName === "BLOCKQUOTE") return "BLOCKQUOTE"; return el.tagName; } el = el.parentNode; } return "P"; };
  const inMark = () => { let el = getSelection().anchorNode; while (el && el !== area) { if (el.nodeType === 1 && el.tagName === "MARK") return el; el = el.parentNode; } return null; };
  const toggleHighlight = () => {
    area.focus();
    const m = inMark();
    if (m) { const r = document.createRange(); r.selectNodeContents(m); const s = getSelection(); s.removeAllRanges(); s.addRange(r); document.execCommand("insertHTML", false, m.innerHTML); }
    else {
      const s = getSelection(); if (!s.rangeCount || s.isCollapsed) return;
      const box = document.createElement("div"); box.append(s.getRangeAt(0).cloneContents());
      // Rebuild the selection from its text + marks only, then wrap it.
      const safe = document.createElement("div"); safe.append(...renderNote(toText(box)).flatMap((p) => [...p.childNodes]));
      document.execCommand("insertHTML", false, `<mark>${safe.innerHTML}</mark>`);
    }
    paint(); area.dispatchEvent(new Event("input", { bubbles: true }));
  };
  const B = (key, title, content, run, state) => { const b = h("button", { type: "button", class: "rte-btn", title, "aria-label": title, tabindex: "-1" }, content); b.addEventListener("mousedown", (e) => e.preventDefault()); b.addEventListener("click", run); b._state = state; return b; };
  const blockToggle = (tag) => () => exec("formatBlock", blockOf() === tag ? "P" : tag);
  const buttons = [
    B("bold", "Bold (Ctrl/⌘+B)", letter("b", "B"), () => exec("bold"), () => document.queryCommandState("bold")),
    B("italic", "Italic (Ctrl/⌘+I)", letter("i", "I"), () => exec("italic"), () => document.queryCommandState("italic")),
    B("underline", "Underline (Ctrl/⌘+U)", letter("u", "U"), () => exec("underline"), () => document.queryCommandState("underline")),
    B("strike", "Strikethrough", letter("s", "S"), () => exec("strikeThrough"), () => document.queryCommandState("strikeThrough")),
    B("highlight", "Highlight (Ctrl/⌘+Shift+H)", svg(PATHS.highlight), toggleHighlight, () => !!inMark()),
    "sep",
    B("heading", "Heading", h("span", { class: "rte-h" }, "H"), blockToggle("H3"), () => /^H[1-6]$/.test(blockOf())),
    B("ul", "Bulleted list", svg(PATHS.ul), () => exec("insertUnorderedList"), () => document.queryCommandState("insertUnorderedList")),
    B("ol", "Numbered list", svg(PATHS.ol), () => exec("insertOrderedList"), () => document.queryCommandState("insertOrderedList")),
    B("quote", "Quote", svg(PATHS.quote), blockToggle("BLOCKQUOTE"), () => blockOf() === "BLOCKQUOTE"),
    "sep",
    B("clear", "Clear formatting", svg(PATHS.clear), () => { exec("removeFormat"); if (inMark()) toggleHighlight(); if (blockOf() !== "P" && blockOf() !== "LI") exec("formatBlock", "P"); }, null),
    B("undo", "Undo (Ctrl/⌘+Z)", svg(PATHS.undo), () => exec("undo"), null),
    B("redo", "Redo (Ctrl/⌘+Shift+Z)", svg(PATHS.redo), () => exec("redo"), null),
  ];
  const real = buttons.filter((b) => b !== "sep");
  real[0].tabIndex = 0;
  const bar = h("div", { class: "rte-bar", role: "toolbar", "aria-label": `${label} formatting` },
    buttons.map((b) => (b === "sep" ? h("span", { class: "rte-sep", "aria-hidden": "true" }) : b)));
  // Arrow keys move between toolbar buttons; Tab moves on to the writing area.
  bar.addEventListener("keydown", (e) => {
    const i = real.indexOf(document.activeElement); if (i < 0) return;
    const j = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: real.length - 1 }[e.key];
    if (j == null) return; e.preventDefault();
    const k = (j + real.length) % real.length; real.forEach((b) => (b.tabIndex = -1)); real[k].tabIndex = 0; real[k].focus();
  });
  const paint = () => { if (!area.contains(getSelection().anchorNode)) return; for (const b of real) if (b._state) b.setAttribute("aria-pressed", String(!!b._state())); };
  document.addEventListener("selectionchange", () => { if (!area.isConnected) return; paint(); });

  area.addEventListener("focus", () => { try { document.execCommand("defaultParagraphSeparator", false, "p"); document.execCommand("styleWithCSS", false, false); } catch {} });
  // Paste and drop as plain text, so outside formatting or markup never enters a note.
  area.addEventListener("paste", (e) => { e.preventDefault(); document.execCommand("insertText", false, e.clipboardData.getData("text/plain")); });
  area.addEventListener("drop", (e) => { e.preventDefault(); const t = e.dataTransfer.getData("text/plain"); if (!t) return;
    const pos = document.caretRangeFromPoint?.(e.clientX, e.clientY); if (pos) { const s = getSelection(); s.removeAllRanges(); s.addRange(pos); } document.execCommand("insertText", false, t); });
  area.addEventListener("keydown", (e) => {
    const mod = e.metaKey || e.ctrlKey;
    if (mod && e.shiftKey && e.key.toLowerCase() === "h") { e.preventDefault(); toggleHighlight(); return; }
    if (mod && e.shiftKey && e.key.toLowerCase() === "x") { e.preventDefault(); exec("strikeThrough"); return; }
  });
  // Typing "- ", "* ", "1. ", "### " or "> " at the start of a line turns it into a list, heading
  // or quote, as in most editors. Watching input (not keys) covers every way text arrives.
  area.addEventListener("input", (e) => {
    if (e.inputType !== "insertText" || e.data !== " ") return;
    const s = getSelection(); if (!s.isCollapsed) return;
    const node = s.anchorNode; if (!node || node.nodeType !== 3) return;
    const before = node.textContent.slice(0, s.anchorOffset).replace(/\u00a0/g, " ");
    const block = node.parentElement?.closest("p,div,li,h3,blockquote");
    if (!block || block === area || block.tagName === "LI" || block.firstChild !== node) return;
    const cmd = /^[-*] $/.test(before) ? "insertUnorderedList" : /^1[.)] $/.test(before) ? "insertOrderedList" : before === "### " ? "H3" : before === "> " ? "BLOCKQUOTE" : null;
    if (!cmd) return;
    const r = document.createRange(); r.setStart(node, 0); r.setEnd(node, s.anchorOffset); s.removeAllRanges(); s.addRange(r);
    document.execCommand("delete");
    if (cmd.startsWith("insert")) exec(cmd); else exec("formatBlock", cmd);
    // Chrome can leave the new list inside the old paragraph (<p><ul>…</ul></p>); unwrap it.
    const sel = getSelection(), at = sel.anchorNode, off = sel.anchorOffset;
    for (const l of area.querySelectorAll("p > ul, p > ol")) { const p = l.parentElement; if (p.parentElement === area && p.childNodes.length === 1) p.replaceWith(l); }
    if (at && area.contains(at)) { const r = document.createRange(); r.setStart(at, Math.min(off, at.nodeType === 3 ? at.length : at.childNodes.length)); r.collapse(true); sel.removeAllRanges(); sel.addRange(r); }
  });

  const wrap = h("div", { class: "rte" }, labelEl, bar, area);
  const load = (text) => { area.replaceChildren(...renderNote(text, { keepBlank: true })); if (!area.firstChild) area.append(h("p", {}, h("br"))); };
  load(value);
  Object.defineProperty(wrap, "value", { get: () => toText(area), set: (t) => load(t) });
  wrap.focus = (opts) => {
    area.focus(opts);
    const r = document.createRange(); r.selectNodeContents(area); r.collapse(false); const s = getSelection(); s.removeAllRanges(); s.addRange(r);
  };
  wrap.area = area;
  return wrap;
}
