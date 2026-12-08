// Small DOM helpers and shared components.
import { D, get, titleOf, hrefOf, TYPE_LABEL } from "./data.js?v=62";
import * as St from "./store.js?v=62";
import { richEditor, plainText } from "./editor.js?v=62";

export function h(tag, attrs, ...children) {
  const el = document.createElementNS(tag === "svg" || attrs?.["data-svg"] ? "http://www.w3.org/2000/svg" : "http://www.w3.org/1999/xhtml", tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false || k === "data-svg") continue;
    if (k === "class") el.setAttribute("class", v);
    else if (k.startsWith("on") && typeof v === "function") el.addEventListener(k.slice(2), v);
    else if (k === "value" && "value" in el) el.value = v;
    else if (k === "checked" || k === "selected") el[k] = !!v;
    else el.setAttribute(k, v === true ? "" : v);
  }
  for (const c of children.flat(Infinity)) {
    if (c == null || c === false) continue;
    el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return el;
}
// Append children, skipping null/false and flattening arrays (Element.append would stringify them).
export function put(el, ...kids) { for (const c of kids.flat(Infinity)) if (c != null && c !== false) el.append(c); return el; }
export const svg = (tag, attrs, ...children) => h(tag, { ...attrs, "data-svg": true }, ...children);

export const plural = (n, w, p) => `${n} ${n === 1 ? w : p || w + "s"}`;
export const pct = (a, b) => (b ? Math.round((a / b) * 100) : 0);
export const fmtDate = (iso) => new Date(iso).toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

export function announce(msg) {
  const a = document.getElementById("announcer");
  a.textContent = ""; setTimeout(() => (a.textContent = msg), 30);
}
let toastTimer;
export function toast(msg) {
  const t = document.getElementById("toast");
  t.textContent = msg; t.hidden = false;
  clearTimeout(toastTimer); toastTimer = setTimeout(() => (t.hidden = true), 2600);
}

export const link = (type, id, text) => h("a", { href: hrefOf(type, id) }, text || titleOf(type, id));

// Inline list of links separated by commas.
export function linkList(type, ids, empty = "None in the course materials.") {
  if (!ids.length) return h("span", { class: "muted" }, empty);
  return ids.flatMap((id, i) => [i ? ", " : "", link(type, id)]);
}

export const kicker = (text) => h("p", { class: "kicker" }, text);

// A small text label. Shape/color are never the only signal: the label text says it.
export const tag = (text, kind = "") => h("span", { class: `tag ${kind}` }, text);

export function basisTag(basis) {
  if (basis === "opinion") return tag("Verified in supplied opinion", "tag-verified");
  if (basis === "slides") return tag("From course slides; opinion not supplied", "tag-flag");
  if (basis === "course") return tag("Course materials", "");
  if (basis === "supplementary") return tag("Supplementary explanation", "tag-supp");
  return null;
}

export function progressBar(done, total, label) {
  const p = pct(done, total);
  return h("div", { class: "progress" },
    h("div", { class: "progress-track", role: "progressbar", "aria-valuemin": 0, "aria-valuemax": total, "aria-valuenow": done, "aria-label": label },
      h("div", { class: "progress-fill", style: `width:${p}%` })),
    h("span", { class: "progress-text" }, `${done} of ${total} · ${p}%`));
}

// Toggle button for bookmarks.
export function saveButton(type, id) {
  const b = h("button", { type: "button", class: "btn btn-quiet", "aria-pressed": String(St.isSaved(type, id)) });
  const paint = () => { const on = St.isSaved(type, id); b.textContent = on ? "★ Saved" : "☆ Save"; b.setAttribute("aria-pressed", String(on)); };
  b.addEventListener("click", () => { const on = St.toggleSaved(type, id); paint(); announce(on ? "Saved to your materials." : "Removed from saved materials."); });
  paint();
  return b;
}

// Checkbox to mark something reviewed.
export function reviewToggle(key, label = "Mark as reviewed", onChange) {
  const id = "rv-" + key.replace(/[^a-z0-9]/gi, "-");
  const box = h("input", { type: "checkbox", id, checked: St.isReviewed(key) });
  box.addEventListener("change", () => { St.setReviewed(key, box.checked); announce(box.checked ? "Marked as reviewed." : "Marked as not reviewed."); onChange && onChange(box.checked); });
  return h("label", { class: "check", for: id }, box, h("span", {}, label));
}

// Button to mark a section reviewed. Reads "Review" at rest, previews "Reviewed" on hover or
// keyboard focus, and turns green with a check once pressed. aria-pressed carries the state.
export function reviewButton(key, onChange) {
  const b = h("button", { type: "button", class: "review-btn", "data-review-key": key },
    h("span", { class: "rb-idle" }, "Review"), h("span", { class: "rb-hover", "aria-hidden": "true" }, "Reviewed"),
    h("span", { class: "rb-done" }, h("span", { "aria-hidden": "true" }, "✓ "), "Reviewed"));
  const paint = () => { const on = St.isReviewed(key); b.setAttribute("aria-pressed", String(on)); b.setAttribute("aria-label", "Reviewed"); };
  b.addEventListener("click", () => {
    const on = !St.isReviewed(key); St.setReviewed(key, on);
    // The same item can have a button in "Your progress" and at the end of its section: update both.
    document.querySelectorAll(".review-btn").forEach((x) => { if (x.dataset.reviewKey === key) x.setAttribute("aria-pressed", String(on)); });
    paint(); announce(on ? "Marked as reviewed." : "Marked as not reviewed."); onChange && onChange(on);
  });
  paint();
  return b;
}

// Notes attached to an item, with an inline composer that writes to the shared notes store.
export function notesPanel(type, id, moduleId) {
  const wrap = h("section", { class: "notes-panel", "aria-labelledby": `np-${id}` });
  const render = () => {
    wrap.replaceChildren();
    const mine = St.notesFor(type, id);
    put(wrap, h("h2", { id: `np-${id}`, class: "section-title" }, "Your notes"));
    if (mine.length) put(wrap, h("ul", { class: "note-mini-list" }, mine.map((n) =>
      h("li", {}, h("a", { href: `#/notes/${n.id}` }, n.title || "Untitled note"), h("span", { class: "muted" }, ` · edited ${fmtDate(n.updated)}`), n.body ? h("p", {}, ((t) => t.slice(0, 220) + (t.length > 220 ? "…" : ""))(plainText(n.body))) : null))));
    else put(wrap, h("p", { class: "muted" }, "No notes on this yet. Notes you add here also appear in the Notes tab."));
    const titleIn = h("input", { type: "text", id: `nt-${id}`, value: `Note on ${titleOf(type, id)}` });
    const bodyIn = richEditor({ label: "Note", minRows: 4 });
    const form = h("form", { class: "note-form" },
      h("label", { for: `nt-${id}` }, "Title"), titleIn,
      bodyIn,
      h("div", { class: "row" }, h("button", { type: "submit", class: "btn" }, "Add note")));
    form.addEventListener("submit", (e) => {
      e.preventDefault();
      if (!bodyIn.value.trim()) { bodyIn.focus(); announce("Write something before adding the note."); return; }
      St.createNote({ title: titleIn.value.trim() || "Untitled note", body: bodyIn.value.trim(), attach: { type, id }, module: moduleId || null });
      toast("Note added. It also appears in Notes.");
      render();
      const hd = wrap.querySelector("h2"); hd.setAttribute("tabindex", "-1"); hd.focus();
    });
    put(wrap, h("details", { class: "composer" }, h("summary", {}, "+ Add a note here"), form));
  };
  render();
  // Notes saved from the "Take a note" dialog show up here without reloading the page.
  const onNotes = () => { if (!wrap.isConnected) { window.removeEventListener("lic:notes", onNotes); return; } render(); };
  window.addEventListener("lic:notes", onNotes);
  return wrap;
}

export function emptyState(title, body, action) {
  return h("div", { class: "empty" }, h("p", { class: "empty-title" }, title), body ? h("p", {}, body) : null, action || null);
}

export function select(id, label, options, value, onChange) {
  const s = h("select", { id }, options.map(([v, t]) => h("option", { value: v, selected: v === value }, t)));
  s.addEventListener("change", () => onChange(s.value));
  return h("div", { class: "field" }, h("label", { for: id }, label), s);
}

export function itemTypeLabel(type) { return TYPE_LABEL[type] || type; }

export function moduleOptions(all = "All modules") {
  return [["", all], ...D.modules.map((m) => [m.id, `Week ${m.week}: ${m.title}`])];
}
export function areaOptions(all = "All areas of law") {
  return [["", all], ...D.areas.map((a) => [a.id, a.name])];
}
export { get, titleOf, hrefOf };

// ---- Section cards ----
// Groups each top-level "section-title" heading and the content after it into a card with a
// color accent. The heading text always names the section; color is only a visual aid.
const TONES = [
  [/coming up|deadline|due|schedule|syllabus/i, "amber"],
  [/case/i, "rust"],
  [/statut|provision/i, "olive"],
  [/practice|exercise|review|performance|quiz/i, "green"],
  [/note|saved|recent/i, "purple"],
  [/progress|grading|polic|privacy|connection/i, "gray"],
];
const toneFor = (text) => (TONES.find(([re]) => re.test(text)) || [, "blue"])[1];
const isTitle = (el) => el.matches?.("h2.section-title");
const titleIn = (el) => el.querySelector?.(":scope > h2.section-title, :scope > .block-head > h2.section-title");

function makeCard(el, title) {
  el.classList.add("card", `tone-${el.dataset.tone || title.dataset.tone || toneFor(title.textContent)}`);
  return el;
}

function cardifyChildren(root) {
  const kids = [...root.children];
  if (!kids.some((k) => isTitle(k))) return;
  let card = null;
  for (const k of kids) {
    if (isTitle(k)) { card = makeCard(h("section", {}), k); k.replaceWith(card); card.append(k); continue; }
    const t = !k.classList.contains("card") && titleIn(k);
    if (t) { makeCard(k, t); card = null; continue; }
    if (k.classList.contains("card")) { card = null; continue; }
    if (card) card.append(k);
  }
}

export function cardify(root) {
  if (!root || root.nodeType !== 1) return;
  if (!root.classList.contains("card") && !root.classList.contains("block-head")) cardifyChildren(root);
  for (const k of [...root.children]) cardify(k);
}
