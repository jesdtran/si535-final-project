// Course readings: a library of the course files (by week) and a reader for each one.
// Files live in readings/ and are described in data/readings.json. PDFs open in the browser's own
// viewer; Word files were converted at build time to structured text (readings/<id>.json), which is
// rendered here with text nodes only.
import { D, get, hrefOf } from "../data.js?v=62";
import { h, put, kicker, tag, plural, announce, fmtDate } from "../ui.js?v=62";
import * as St from "../store.js?v=62";
import { richEditor } from "../editor.js?v=62";
import { watchFor, watchItem, WATCH_NOTE } from "../watch.js?v=62";

// CourtListener (Free Law Project's free archive of U.S. court opinions) links, from data/cases.json.
// "opinion" links were built from the case's citation and checked to open that opinion; "search"
// links run a CourtListener search because no direct link could be confirmed.
export const CL_NOTE = "CourtListener is a free, nonprofit archive of U.S. court opinions run by Free Law Project. It is not part of the course materials, and it shows the full published opinion, not a version edited for this course.";
export function courtListenerLink(k, cls = "btn btn-quiet") {
  const cl = k?.courtListener; if (!cl) return null;
  const text = cl.kind === "opinion" ? "Read on CourtListener" : "Find on CourtListener";
  return h("a", { class: cls, href: cl.url, target: "_blank", rel: "noopener" }, text,
    h("span", { class: "visually-hidden" }, ` (${k.shortName || k.name}, opens CourtListener in a new tab)`));
}

const KIND = { case: "Court opinion", report: "Government report", handout: "Course handout", publication: "Publication", reference: "Reference page" };
const weekNum = (r) => String(Number(r.week));
const weekOf = (r) => (D.syllabus?.weeks || []).find((w) => w.week === weekNum(r));
const sizeOf = (r) => (r.pages ? plural(r.pages, "page") : r.words ? `about ${Math.round(r.words / 250)} min read` : null);

export const readingHref = (r) => `#/readings/${r.id}`;
export const readingFor = (ref) => (D.readings || []).find((r) => r.file && (r.id === ref || r.case === ref));

// A short "Read here" link for lists elsewhere in the app (syllabus, modules, case pages).
export function readHereLink(r, text = "read it here") {
  return h("a", { href: readingHref(r), class: "read-here" }, text);
}

// Course files for a week that the syllabus does not list for that week.
export function extraReadingsForWeek(week) {
  const listed = new Set();
  for (const b of week.before || []) { if (b.case) listed.add(b.case); if (b.reading) listed.add(b.reading); }
  return (D.readings || []).filter((r) => weekNum(r) === week.week && r.file && !listed.has(r.id) && !listed.has(r.case));
}

export function renderReadings(route) {
  const id = route.parts[1];
  if (id) {
    const r = (D.readings || []).find((x) => x.id === id);
    if (r) return reader(r);
    return h("div", { class: "page" }, h("h1", {}, "Reading not found"), h("p", {}, h("a", { href: "#/readings" }, "See all course readings")));
  }
  return library();
}

document.addEventListener("click", (e) => {
  const a = e.target.closest?.("a[data-jump]"); if (!a) return;
  const el = document.getElementById(a.dataset.jump); if (!el) return;
  e.preventDefault(); el.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  el.querySelector("h2")?.setAttribute("tabindex", "-1"); el.querySelector("h2")?.focus({ preventScroll: true });
});

function library() {
  const all = D.readings || [];
  const hosted = all.filter((r) => r.file).length;
  const weeks = [...new Set(all.map((r) => weekNum(r)))].sort((a, b) => a - b);
  return h("div", { class: "page" },
    h("header", { class: "page-head" }, kicker("SI 519 · Course files"), h("h1", {}, "Course readings"),
      h("p", { class: "lede" }, hosted === all.length ? `Read all ${all.length} course files here, week by week.` : `Read the course files here, week by week. ${hosted} of ${all.length} are on this site; the rest are on Canvas.`)),
    h("p", { class: "jump-links" }, "Also here: ", h("a", { href: "#/readings", "data-jump": "rd-courts" }, "In the courts now"), " (new and ongoing cases) · ",
      h("a", { href: "#/readings", "data-jump": "rd-elsewhere" }, "Cases without a course file")),
    h("p", { class: "muted" }, "Cases marked “edited” are excerpts the instructor prepared for this course. The syllabus decides what is assigned. If a file and the syllabus disagree, follow the syllabus and Canvas."),
    weeks.map((n) => {
      const w = (D.syllabus?.weeks || []).find((x) => x.week === n);
      const list = all.filter((r) => weekNum(r) === n);
      return h("section", { class: "readings-week", id: `rd-week${n}` },
        h("h2", { class: "section-title" }, `Week ${n}${w ? `: ${w.title}` : ""}`),
        h("ul", { class: "rule-list reading-list" }, list.map((r) => h("li", {},
          h("div", { class: "row spread" },
            r.file ? h("a", { href: readingHref(r), class: "reading-title" }, r.title) : h("span", { class: "reading-title" }, r.title),
            r.file ? h("a", { href: readingHref(r), class: "btn btn-quiet btn-small", "aria-label": `Read ${r.title}` }, "Read") : tag("On Canvas")),
          h("span", { class: "sub" }, [KIND[r.kind], r.note?.startsWith("Edited excerpt") ? "edited" : null, r.author, sizeOf(r), r.format === "pdf" ? "PDF" : null].filter(Boolean).join(" · ")),
          r.file ? null : h("span", { class: "sub" }, r.note)))),
        w && (w.module || n === "15") ? h("p", {}, h("a", { href: `#/syllabus?week=${w.week === "15" ? "week15" : w.module}` }, `Week ${n} in the syllabus`)) : null);
    }),
    inTheCourts(),
    elsewhere());
}

// Live CourtListener searches for each course topic, newest first (see js/watch.js).
function inTheCourts() {
  const topics = watchFor();
  if (!topics.length) return null;
  return h("section", { class: "readings-week", id: "rd-courts" },
    h("h2", { class: "section-title" }, "In the courts now"),
    h("p", {}, "Follow new and ongoing cases on the topics this course covers. Each link runs a fresh search on CourtListener, so it's current whenever you open it."),
    h("p", { class: "muted" }, WATCH_NOTE),
    h("ul", { class: "rule-list reading-list" }, topics.map((t) => watchItem(t, { showWeek: true }))));
}

// Cases the course discusses whose opinion isn't in the course files: point to CourtListener.
function elsewhere() {
  const order = (k) => (D.modules || []).findIndex((m) => m.id === k.modules?.[0]);
  const cases = (D.cases || []).filter((k) => k.courtListener && !readingFor(k.id)).sort((a, b) => order(a) - order(b));
  if (!cases.length) return null;
  return h("section", { class: "readings-week", id: "rd-elsewhere" },
    h("h2", { class: "section-title" }, "Cases without a course file"),
    h("p", { class: "muted" }, `The course discusses these ${cases.length} cases, but their opinions aren't in the course files. ${CL_NOTE} “Read” opens the opinion; “Find” opens a search, because a direct link couldn't be confirmed, so check the court and year match.`),
    h("ul", { class: "rule-list reading-list" }, cases.map((k) => h("li", {},
      h("div", { class: "row spread" },
        h("a", { href: hrefOf("case", k.id), class: "reading-title" }, k.name),
        courtListenerLink(k, "btn btn-quiet btn-small")),
      h("span", { class: "sub" }, [k.citation, k.court, k.modules?.[0] && get("module", k.modules[0]) ? `Week ${Number(k.modules[0].replace("week", ""))}` : null].filter(Boolean).join(" · "))))));
}

function reader(r) {
  const w = weekOf(r);
  const mod = w?.module && get("module", w.module);
  const kase = r.case && get("case", r.case);
  const listed = w && (w.before || []).some((b) => b.case === r.case && r.case || b.reading === r.id);
  const body = h("div", { class: "reader-body" });
  const notes = readerNotes(r, mod);
  const page = h("div", { class: "page reader" },
    h("a", { href: "#/readings", class: "back-link" }, "← All course readings"),
    h("header", { class: "page-head" },
      kicker(`Week ${weekNum(r)} · ${KIND[r.kind] || "Reading"}`),
      h("h1", {}, r.title),
      h("p", { class: "muted reader-note" }, r.note, " ", listed ? "Listed in the syllabus for this week." : w ? "Shared in the course files for this week's topic. The syllabus does not list it as an assigned reading." : null),
      h("div", { class: "actions" },
        r.format === "pdf" ? [
          h("a", { class: "btn", href: r.file, target: "_blank", rel: "noopener" }, "Open PDF full screen"),
          h("a", { class: "btn btn-quiet", href: r.file, download: `${r.id}.pdf` }, "Download PDF")] : null,
        kase ? h("a", { class: "btn btn-quiet", href: hrefOf("case", r.case) }, "Case page in this app") : null,
        notes.toggle,
        mod ? h("a", { class: "btn btn-quiet", href: hrefOf("module", mod.id) }, `Week ${weekNum(r)} module`) : null)),
    h("div", { class: `reader-split${r.format === "pdf" ? " is-pdf" : ""}` }, h("div", { class: "reader-file" }, body, notes.widthHandle), notes.handle, notes.panel));
  notes.mount(page.querySelector(".reader-split"));
  if (r.format === "pdf") {
    put(body,
      h("p", { class: "pdf-phone-note" }, "On a phone, tap “Open PDF full screen” to read it in your browser's PDF viewer."),
      h("iframe", { class: "pdf-frame", src: `${r.file}#view=FitH`, title: `${r.title} (PDF)`, loading: "lazy" }));
  } else if (r.format === "text") {
    put(body, h("p", { class: "muted" }, "Loading…"));
    fetch(`${r.file}?v=62`).then((x) => { if (!x.ok) throw new Error(x.status); return x.json(); })
      .then((doc) => { body.replaceChildren(); put(body, h("article", { class: "opinion-text prose" }, renderBlocks(doc.blocks))); })
      .catch(() => { body.replaceChildren(); put(body, h("p", { class: "banner" }, "This reading could not be loaded. Try again, or find it on Canvas.")); });
  }
  return page;
}

// Default names for reading notes: "Untitled Notes", then "Untitled Notes 1", "Untitled Notes 2", …
const UNTITLED = "Untitled Notes";
const isUntitled = (t) => /^Untitled Notes( \d+)?$/.test(t || "");
function untitledName(exceptId) {
  const taken = new Set(St.S.notes.filter((n) => n.id !== exceptId).map((n) => n.title));
  if (!taken.has(UNTITLED)) return UNTITLED;
  for (let i = 1; ; i++) if (!taken.has(`${UNTITLED} ${i}`)) return `${UNTITLED} ${i}`;
}

// Asks for a name when notes are closed without one. Resolves with the chosen name, or the
// default if the student skips it (Esc, "Keep", or an empty field).
function askName(current) {
  return new Promise((resolve) => {
    const input = h("input", { type: "text", id: "nn-input", autocomplete: "off", value: current });
    const keep = h("button", { type: "button", class: "btn btn-quiet" }, `Keep “${current}”`);
    const form = h("form", { class: "editor", method: "dialog" },
      h("h2", { id: "nn-h", style: "margin:0 0 .3rem" }, "Name your notes"),
      h("p", { class: "muted", style: "margin:0 0 .6rem;font-size:.9rem" }, "A name makes these notes easy to find in the Notes tab."),
      h("label", { for: "nn-input" }, "Name"), input,
      h("div", { class: "row", style: "margin-top:.8rem" }, h("button", { type: "submit", class: "btn" }, "Save name"), keep));
    const dlg = h("dialog", { class: "note-dialog name-dialog", "aria-labelledby": "nn-h" }, form);
    let result = current;
    form.addEventListener("submit", (e) => { e.preventDefault(); result = input.value.trim() || current; dlg.close(); });
    keep.addEventListener("click", () => dlg.close());
    dlg.addEventListener("close", () => { dlg.remove(); resolve(result); });
    document.body.append(dlg); dlg.showModal(); input.select();
  });
}

// Notes panel that docks beside or below the file. One running note per reading, saved as the
// student types; it is attached to the case (or the week's module) so it also shows in Notes.
function readerNotes(r, mod) {
  const attach = r.case && get("case", r.case) ? { type: "case", id: r.case } : mod ? { type: "module", id: mod.id } : null;
  const find = () => St.S.notes.find((n) => n.source === `reading:${r.id}`);
  let split = null, timer = null;
  const toggle = h("button", { type: "button", class: "btn btn-quiet", "aria-expanded": "false", "aria-controls": `rn-${r.id}` }, "Take notes");
  const where = (pos, label) => h("button", { type: "button", class: "seg", "data-pos": pos }, label);
  const side = where("side", "Beside"), below = where("below", "Below");
  const close = h("button", { type: "button", class: "icon-btn", "aria-label": "Close notes" }, "×");
  const titleIn = h("input", { type: "text", id: `rn-t-${r.id}`, autocomplete: "off" });
  const bodyIn = richEditor({ label: "Notes", placeholder: "Write as you read: facts, holding, reasoning, questions for class. Saves as you type.", minRows: 8 });
  // The title field can be tucked away so the student can just write; it's asked for on close.
  const hideTitle = h("button", { type: "button", class: "link-button rn-title-toggle" }, "Hide title");
  const showTitle = h("button", { type: "button", class: "btn btn-quiet btn-small rn-show-title" }, "Show title");
  const titleRow = h("div", { class: "rn-title" }, h("div", { class: "row spread" }, h("label", { for: titleIn.id }, "Title"), hideTitle), titleIn);
  const status = h("p", { class: "muted rn-status", "aria-live": "polite" });
  const openLink = h("a", { href: "#/notes" }, "Open in Notes");
  const panel = h("aside", { class: "reader-notes", id: `rn-${r.id}`, "aria-labelledby": `rn-h-${r.id}`, hidden: true },
    h("div", { class: "rn-head" },
      h("h2", { id: `rn-h-${r.id}` }, "Your notes"),
      showTitle,
      h("div", { class: "seg-group", role: "group", "aria-label": "Show notes" }, side, below),
      close),
    titleRow,
    bodyIn,
    h("div", { class: "row spread rn-foot" }, status, openLink),
    h("p", { class: "muted rn-help" }, "Saved in this browser only.", attach ? ` Also listed in Notes, attached to ${attach.type === "case" ? "the case" : "this week's module"}.` : " Also listed in Notes."));

  const paintTitle = () => { const off = !!St.S.noteTitleHidden; titleRow.hidden = off; showTitle.hidden = !off; };
  hideTitle.addEventListener("click", () => { St.S.noteTitleHidden = true; St.save(); paintTitle(); bodyIn.focus(); announce("Title hidden. You'll be asked for a name when you close your notes."); });
  showTitle.addEventListener("click", () => { St.S.noteTitleHidden = false; St.save(); paintTitle(); titleIn.focus(); });
  paintTitle();
  const load = () => { const n = find(); titleIn.value = n?.title || untitledName(); bodyIn.value = n?.body || "";
    status.textContent = n ? `Saved ${fmtDate(n.updated)}` : "Not saved yet"; openLink.href = n ? `#/notes/${n.id}` : "#/notes"; openLink.hidden = !n; };
  const saveNow = () => {
    clearTimeout(timer); timer = null;
    const n = find(), title = titleIn.value.trim() || (n && isUntitled(n.title) ? n.title : untitledName(n?.id)), body = bodyIn.value;
    if (!n && !body.trim()) return;
    const saved = n ? St.updateNote(n.id, { title, body }) : St.createNote({ title, body, attach, module: mod?.id || null, source: `reading:${r.id}` });
    status.textContent = `Saved ${fmtDate(saved.updated)}`; openLink.href = `#/notes/${saved.id}`; openLink.hidden = false;
  };
  const queue = () => { status.textContent = "Saving…"; clearTimeout(timer); timer = setTimeout(saveNow, 600); };
  titleIn.addEventListener("input", queue); bodyIn.addEventListener("input", queue);
  bodyIn.addEventListener("focusout", () => timer && saveNow());
  panel.addEventListener("keydown", (e) => { if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "s") { e.preventDefault(); saveNow(); announce("Notes saved."); } });

  // Narrow screens have no room beside the file, so notes go below there whatever was chosen.
  const narrow = matchMedia("(max-width: 999px)");
  const paintPos = () => { const pos = St.S.readerNotes === "below" ? "below" : "side";
    const eff = narrow.matches ? "below" : pos;
    split?.classList.toggle("notes-side", eff === "side"); split?.classList.toggle("notes-below", eff === "below");
    for (const b of [side, below]) b.setAttribute("aria-pressed", String(b.dataset.pos === pos));
    if (split) paintHandles(); };
  const setOpen = (on, focus) => {
    panel.hidden = !on; split?.classList.toggle("notes-open", on);
    // The floating "Take a note" button would cover the panel, and does the same thing, so hide it.
    document.body.classList.toggle("reader-notes-open", on);
    toggle.setAttribute("aria-expanded", String(on)); toggle.textContent = on ? "Hide notes" : "Take notes";
    if (on) { load(); fitBelow(); if (focus) bodyIn.focus({ preventScroll: true }); } else if (timer) saveNow();
  };
  for (const b of [side, below]) b.addEventListener("click", () => { St.S.readerNotes = b.dataset.pos; St.save(); paintPos();
    announce(b.dataset.pos === "side" ? "Notes are beside the reading." : "Notes are below the reading.");
    fitBelow(); });
  // Closing saves, and asks for a name if the notes still have a default "Untitled Notes" one.
  const requestClose = async () => {
    saveNow();
    const n = find();
    if (n && n.body.trim() && isUntitled(n.title)) {
      const name = await askName(n.title);
      if (name !== n.title) { St.updateNote(n.id, { title: name }); titleIn.value = name; announce(`Notes saved as “${name}”.`); }
    }
    setOpen(false); toggle.focus();
  };
  toggle.addEventListener("click", () => (panel.hidden ? setOpen(true, true) : requestClose()));
  close.addEventListener("click", requestClose);
  // The floating "Take a note" button opens this panel while a reading is on screen.
  const onFab = (e) => { if (!panel.isConnected) { window.removeEventListener("lic:reader-note", onFab); return; }
    e.preventDefault(); setOpen(true, true); };
  window.addEventListener("lic:reader-note", onFab);
  window.addEventListener("hashchange", () => { if (timer) saveNow(); document.body.classList.remove("reader-notes-open"); }, { once: true });
  // Two handles size the reading in either layout; double-click one to reset it.
  //   Below: the reading scrolls in its own area on top and the notes fill the rest of the screen.
  //     The bar under the reading sets its share of that height, the bar on its right edge its width.
  //   Beside: the bar between the reading and the notes sets how much of the width the reading gets,
  //     and the bar under a PDF sets the PDF's height (text readings just run down the page).
  const R = {
    belowH: { min: 20, max: 80, def: 55, key: "readerSplit", unit: "%", what: "height" },
    belowW: { min: 40, max: 100, def: 100, key: "readerWidth", unit: "%", what: "width" },
    sideW: { min: 45, max: 75, def: null, key: "readerSideW", unit: "%", what: "width" },
    sideH: { min: 40, max: 150, def: 82, key: "readerSideH", unit: "vh", what: "height" },
  };
  const grip = () => h("span", { class: "grip", "aria-hidden": "true" });
  const handle = h("div", { class: "split-handle", role: "separator", tabindex: "0", "aria-orientation": "horizontal",
    title: "Drag to make the reading taller or shorter. Double-click to reset.",
    "aria-label": "Reading height. Use the up and down arrow keys." }, grip());
  const widthHandle = h("div", { class: "width-handle", role: "separator", tabindex: "0", "aria-orientation": "vertical",
    title: "Drag to make the reading wider or narrower. Double-click to reset.",
    "aria-label": "Reading width. Use the left and right arrow keys." }, grip());
  const isSide = () => !!split?.classList.contains("notes-side");
  const rangeFor = (el) => el === handle ? (isSide() ? R.sideH : R.belowH) : (isSide() ? R.sideW : R.belowW);
  const VARS = { readerSplit: "--file-h", readerWidth: "--file-w", readerSideW: "--side-w", readerSideH: "--side-h" };
  const clamp = (v, r) => Math.max(r.min, Math.min(r.max, Math.round(v)));
  // Current value; the beside width has no stored default, so it is read from the layout.
  const current = (r) => St.S[r.key] ?? r.def ?? Math.round((split.querySelector(".reader-file").getBoundingClientRect().width / split.getBoundingClientRect().width) * 100);
  const paintHandle = (el) => { const r = rangeFor(el), v = St.S[r.key] ?? r.def;
    el.setAttribute("aria-valuemin", String(r.min)); el.setAttribute("aria-valuemax", String(r.max));
    if (v == null) { el.removeAttribute("aria-valuenow"); el.removeAttribute("aria-valuetext"); return; }
    el.setAttribute("aria-valuenow", String(v));
    el.setAttribute("aria-valuetext", r.unit === "vh" ? `Reading is ${v}% of the screen tall` : `Reading uses ${v}% of the ${r.what}`); };
  const apply = (r) => { const v = St.S[r.key]; if (!split) return;
    if (v == null) split.style.removeProperty(VARS[r.key]); else split.style.setProperty(VARS[r.key], `${v}${r.unit}`); };
  const set = (el, v) => { const r = rangeFor(el);
    if (v == null) delete St.S[r.key]; else St.S[r.key] = clamp(v, r);
    apply(r); paintHandle(el); };
  const paintHandles = () => { for (const r of Object.values(R)) apply(r); paintHandle(handle); paintHandle(widthHandle); };
  const fitBelow = () => { if (!split || panel.hidden || !split.classList.contains("notes-below")) return;
    split.scrollIntoView({ block: "start", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" }); };
  // Where the pointer puts the edge, as a value for the handle being dragged.
  const fromPointer = (el, ev, box, file) => {
    if (el === handle) return isSide() ? ((ev.clientY - file.top) / innerHeight) * 100 : ((ev.clientY - box.top) / box.height) * 100;
    // Below keeps the reading centred, so its right edge moves half as far as its width changes.
    return isSide() ? ((ev.clientX - box.left) / box.width) * 100 : ((2 * (ev.clientX - (box.left + box.width / 2))) / box.width) * 100;
  };
  const resizer = (el, keys) => {
    el.addEventListener("keydown", (e) => {
      const r = rangeFor(el), step = keys[e.key];
      if (step) { e.preventDefault(); set(el, current(r) + step); St.save(); }
      else if (e.key === "Home" || e.key === "End") { e.preventDefault(); set(el, e.key === "Home" ? r.min : r.max); St.save(); }
    });
    el.addEventListener("dblclick", () => { set(el, rangeFor(el).def); St.save(); announce("Reading size reset."); });
    el.addEventListener("pointerdown", (e) => {
      e.preventDefault(); el.setPointerCapture(e.pointerId); split.classList.add("resizing");
      const box = split.getBoundingClientRect(), file = split.querySelector(".reader-body").getBoundingClientRect();
      const move = (ev) => set(el, fromPointer(el, ev, box, file));
      const up = () => { el.removeEventListener("pointermove", move); split.classList.remove("resizing"); St.save(); };
      el.addEventListener("pointermove", move); el.addEventListener("pointerup", up, { once: true }); el.addEventListener("pointercancel", up, { once: true });
    });
  };
  resizer(handle, { ArrowUp: -5, ArrowDown: 5, PageUp: -15, PageDown: 15 });
  resizer(widthHandle, { ArrowLeft: -5, ArrowRight: 5, PageDown: -15, PageUp: 15 });
  narrow.addEventListener("change", paintPos);
  return { toggle, panel, handle, widthHandle, mount(el) { split = el; paintPos(); } };
}

// Turn converted Word paragraphs into headings, paragraphs, block quotes and lists (text only).
function renderBlocks(blocks) {
  const out = []; let list = null;
  blocks.forEach((b, i) => {
    if (b.t === "title" || (i === 0 && b.t === "p")) return; // the page heading already shows the title
    if (b.t === "ol" || b.t === "li") {
      const tagName = b.t === "ol" ? "ol" : "ul";
      if (!list || list.tagName.toLowerCase() !== tagName) { list = h(tagName, {}); out.push(list); }
      list.append(h("li", {}, b.x)); return;
    }
    list = null;
    if (b.t === "h2") out.push(h("h2", { class: "opinion-h" }, b.x));
    else if (b.t === "h3") out.push(h("h3", { class: "opinion-h" }, b.x));
    else if (b.t === "h4") out.push(h("h4", { class: "opinion-h" }, b.x));
    else if (b.t === "q") out.push(h("blockquote", {}, b.x));
    else out.push(h("p", {}, b.x));
  });
  return out;
}
