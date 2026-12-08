// Notes: My Notes (split-pane list + editor) and Saved Materials.
import { richEditor, renderNote } from "../editor.js?v=62";
import { D, get, titleOf, hrefOf, TYPE_LABEL } from "../data.js?v=62";
import * as St from "../store.js?v=62";
import { setQuery } from "../router.js?v=62";
import { h, put, kicker, select, moduleOptions, announce, toast, fmtDate, emptyState, plural } from "../ui.js?v=62";

export function renderNotes(route) {
  const sub = route.parts[1];
  if (route.query.get("new")) {
    const n = St.createNote({ title: "Untitled note", module: route.query.get("module") || null });
    history.replaceState(null, "", `#/notes/${n.id}?edit=1`);
    return renderNotes({ parts: ["notes", n.id], query: new URLSearchParams("edit=1") });
  }
  const isSaved = sub === "saved";
  return h("div", { class: "page" },
    h("header", { class: "page-head" }, kicker("Your study materials"), h("h1", {}, "Notes"),
      h("p", { class: "meta" }, "Write notes here, or use “Take a note” on any page. Notes save automatically in this browser. To keep a copy or move your notes to another computer, download a backup and restore it there.")),
    h("nav", { class: "subnav", "aria-label": "Notes sections" },
      h("a", { href: "#/notes", "aria-current": !isSaved ? "page" : null }, "My Notes ", h("span", { class: "count" }, `(${St.S.notes.length})`)),
      h("a", { href: "#/notes/saved", "aria-current": isSaved ? "page" : null }, "Saved Materials ", h("span", { class: "count" }, `(${St.S.bookmarks.length})`))),
    isSaved ? savedView(route) : notesView(route, sub));
}

function notesView(route, noteId) {
  const f = { q: route.query.get("q") || "", module: route.query.get("module") || "", kind: route.query.get("kind") || "", topic: route.query.get("topic") || "" };
  const readAll = noteId === "read";
  const current = !readAll && noteId && St.S.notes.find((n) => n.id === noteId);
  // A note opens for reading; ?edit=1 (or a brand-new, still-empty note) opens the editor.
  const editing = current && (route.query.get("edit") === "1" || (current.title === "Untitled note" && !current.body.trim()));
  const listEl = h("ul", { class: "index-list note-list" });
  const status = h("p", { class: "muted", style: "font-size:.85rem;margin:.4rem 0", "aria-live": "polite" });
  const topics = [...new Set(St.S.notes.map((n) => n.topic).filter(Boolean))].sort();
  const qs = () => { const p = new URLSearchParams(); for (const [k, v] of Object.entries(f)) if (v) p.set(k, v); const s = p.toString(); return s ? "?" + s : ""; };
  const readAllLink = h("a", { class: "btn btn-quiet", href: `#/notes/read${qs()}` }, "Read all");
  const paint = () => {
    const items = filterNotes(f);
    status.textContent = plural(items.length, "note");
    readAllLink.setAttribute("href", `#/notes/read${qs()}`);
    readAllLink.textContent = items.length === St.S.notes.length ? "Read all" : `Read these ${items.length}`;
    listEl.replaceChildren(...items.map((n) => h("li", {}, h("a", { href: `#/notes/${n.id}${qs()}`, "aria-current": current && n.id === current.id ? "page" : null },
      h("span", { class: "t" }, n.title || "Untitled note"),
      h("span", { class: "s" }, [n.attach ? `On ${titleOf(n.attach.type, n.attach.id)}` : "Standalone", n.module ? `Week ${get("module", n.module)?.week}` : null, n.topic || null].filter(Boolean).join(" · ")),
      h("span", { class: "s" }, `Edited ${fmtDate(n.updated)}`)))));
    if (!items.length) put(listEl, h("li", { class: "empty" }, St.S.notes.length ? "No notes match." : "No notes yet."));
  };
  const set = (k, v) => { f[k] = v; setQuery({ [k]: v }); paint(); };
  const qIn = h("input", { type: "search", id: "notes-q", value: f.q, placeholder: "Search notes…" });
  qIn.addEventListener("input", () => set("q", qIn.value.trim()));
  const exportBtn = h("button", { type: "button", class: "btn btn-quiet" }, "Export as Markdown");
  exportBtn.addEventListener("click", exportNotes);
  const index = h("div", { class: "split-index notes-index" },
    h("div", { class: "row", style: "margin-bottom:.6rem" }, h("a", { class: "btn", href: "#/notes?new=1" }, "+ New note"), St.S.notes.length ? readAllLink : null, St.S.notes.length ? exportBtn : null),
    backupControls(),
    h("div", { class: "filters", style: "grid-template-columns:1fr", role: "search", "aria-label": "Search notes" },
      h("div", { class: "field" }, h("label", { for: "notes-q" }, "Keyword"), qIn),
      select("notes-module", "Module", moduleOptions(), f.module, (v) => set("module", v)),
      select("notes-kind", "Attached to", [["", "Anything"], ["standalone", "Standalone notes"], ["module", "Modules"], ["concept", "Concepts"], ["case", "Cases"], ["statute", "Statutes"]], f.kind, (v) => set("kind", v)),
      topics.length ? select("notes-topic", "Topic", [["", "All topics"], ...topics.map((t) => [t, t])], f.topic, (v) => set("topic", v)) : null),
    status, listEl);
  paint();
  const detail = readAll ? readAllView(f, qs()) : current ? (editing ? editor(current) : reader(current, qs())) : noteId ? h("div", {}, h("h2", {}, "Note not found"), h("p", {}, "It may have been deleted.")) :
    h("div", {}, h("h2", { style: "margin-top:0" }, "Your notes"), h("p", { class: "prose" }, "Choose a note to read or edit it, or start a new one. You can organize notes by module and topic, and attach them to a concept, case, or statute from that item's page."),
      h("p", {}, h("a", { class: "btn", href: "#/notes?new=1" }, "+ New note")),
      !St.S.notes.length ? emptyState("You haven't written any notes yet.", null, h("a", { href: "#/notes?new=1" }, "Write your first note")) : null);
  return h("div", { class: `notes-split ${current || readAll ? "has-detail" : ""}` }, index, h("div", {}, detail));
}

function filterNotes(f) {
  const ql = f.q.toLowerCase();
  return [...St.S.notes].sort((a, b) => b.updated.localeCompare(a.updated)).filter((n) =>
    (!ql || `${n.title} ${n.body} ${n.topic}`.toLowerCase().includes(ql)) &&
    (!f.module || n.module === f.module) && (!f.topic || n.topic === f.topic) &&
    (!f.kind || (f.kind === "standalone" ? !n.attach : n.attach?.type === f.kind)));
}

// Note text with its formatting (see js/editor.js). Built from text nodes, never as HTML.
function renderBody(text) {
  if (!text.trim()) return [h("p", { class: "muted" }, "This note is empty.")];
  return renderNote(text);
}

function noteMeta(n) {
  const bits = [];
  if (n.attach && get(n.attach.type, n.attach.id)) bits.push([`${TYPE_LABEL[n.attach.type]}: `, h("a", { href: hrefOf(n.attach.type, n.attach.id) }, titleOf(n.attach.type, n.attach.id))]);
  if (n.module && get("module", n.module)) bits.push(h("a", { href: `#/modules/${n.module}` }, `Week ${get("module", n.module).week}`));
  if (n.topic) bits.push(`Topic: ${n.topic}`);
  bits.push(`Edited ${fmtDate(n.updated)}`);
  return h("p", { class: "note-meta" }, bits.flatMap((b, i) => (i ? [" · ", b] : [b])));
}

function deleteButton(n) {
  const del = h("button", { type: "button", class: "btn btn-danger" }, "Delete");
  del.addEventListener("click", () => { if (confirm(`Delete “${n.title || "Untitled note"}”? This can't be undone.`)) { St.deleteNote(n.id); toast("Note deleted."); location.hash = "#/notes"; } });
  return del;
}

// Read-only view of one note.
function reader(n, qs) {
  const sep = qs ? "&" : "?";
  return h("article", { class: "note-reader" },
    h("div", { class: "row spread editor-bar" }, h("a", { href: `#/notes${qs}`, class: "back-link", style: "margin:0" }, "← All notes"), h("a", { class: "btn btn-quiet", href: "#/notes?new=1" }, "+ New note")),
    h("h2", { class: "note-title" }, n.title || "Untitled note"),
    noteMeta(n),
    h("div", { class: "note-body prose" }, renderBody(n.body)),
    h("div", { class: "row", style: "margin-top:1.2rem" }, h("a", { class: "btn", href: `#/notes/${n.id}${qs}${sep}edit=1` }, "Edit note"), deleteButton(n)));
}

// All notes matching the current filters, one after another, for reading or review.
function readAllView(f, qs) {
  const items = filterNotes(f);
  const filtered = items.length !== St.S.notes.length;
  return h("div", { class: "note-reader" },
    h("div", { class: "row spread editor-bar" }, h("a", { href: `#/notes${qs}`, class: "back-link", style: "margin:0" }, "← All notes"), h("a", { class: "btn btn-quiet", href: "#/notes?new=1" }, "+ New note")),
    h("h2", { class: "note-title" }, filtered ? `Reading ${plural(items.length, "note")} that ${items.length === 1 ? "matches" : "match"} your filters` : `All your notes (${items.length})`),
    h("p", { class: "muted", style: "font-size:.88rem" }, "Newest first. Use the filters to read one module or topic at a time."),
    items.length ? items.map((n) => h("article", { class: "note-read-item" },
      h("h3", {}, h("a", { href: `#/notes/${n.id}` }, n.title || "Untitled note")),
      noteMeta(n),
      h("div", { class: "note-body prose" }, renderBody(n.body)),
      h("p", { style: "font-size:.88rem" }, h("a", { href: `#/notes/${n.id}?edit=1` }, "Edit")))) : emptyState("No notes match these filters."));
}

function editor(n) {
  const title = h("input", { type: "text", id: "ed-title", value: n.title });
  const body = richEditor({ label: "Note", value: n.body, placeholder: "Write your note…", minRows: 12 });
  const topic = h("input", { type: "text", id: "ed-topic", value: n.topic || "", list: "topic-list", placeholder: "e.g., exam review, fair use" });
  const topics = [...new Set(St.S.notes.map((x) => x.topic).filter(Boolean))];
  const mod = h("select", { id: "ed-module" }, moduleOptions("No module").map(([v, t]) => h("option", { value: v, selected: v === (n.module || "") }, t)));
  const statusEl = h("p", { class: "save-status", "aria-live": "polite" }, `Last saved ${fmtDate(n.updated)}`);
  let attach = n.attach;
  const attachEl = h("div");
  const paintAttach = () => {
    attachEl.replaceChildren(h("span", { class: "label" }, "Attached to"), " ");
    if (attach && get(attach.type, attach.id)) {
      const detach = h("button", { type: "button", class: "link-button" }, "Detach");
      detach.addEventListener("click", () => { attach = null; paintAttach(); markDirty(); });
      put(attachEl, `${TYPE_LABEL[attach.type]}: `, h("a", { href: hrefOf(attach.type, attach.id) }, titleOf(attach.type, attach.id)), " · ", detach);
    } else put(attachEl, h("span", { class: "muted" }, "Nothing (standalone note). Add notes from a concept, case, or statute page to attach them."));
  };
  paintAttach();
  let dirty = false;
  let timer;
  // Autosave shortly after typing stops, so edits survive navigation and refresh.
  const markDirty = () => { dirty = true; statusEl.textContent = "Unsaved changes…"; clearTimeout(timer); timer = setTimeout(() => { if (dirty && document.body.contains(form)) doSave(true); }, 700); };
  [title, body, topic].forEach((el) => el.addEventListener("input", markDirty));
  mod.addEventListener("change", markDirty);
  const doSave = (auto = false) => {
    St.updateNote(n.id, { title: title.value.trim() || "Untitled note", body: body.value, topic: topic.value.trim(), module: mod.value || null, attach });
    dirty = false; statusEl.textContent = `${auto ? "Autosaved" : "Saved"} ${fmtDate(new Date().toISOString())}`; if (!auto) announce("Note saved.");
    // Refresh the list entry without losing editor focus.
    const a = document.querySelector(`.note-list a[aria-current="page"] .t`); if (a) a.textContent = title.value.trim() || "Untitled note";
  };
  // "Done editing" saves right away, then shows the note for reading.
  const doneBtn = h("button", { type: "button", class: "btn" }, "Done editing");
  doneBtn.addEventListener("click", () => { doSave(true); location.hash = `#/notes/${n.id}`; });
  // Leaving the editor any other way also saves pending changes.
  window.addEventListener("hashchange", () => { if (dirty) doSave(true); }, { once: true });
  const form = h("form", { class: "editor", "aria-label": "Edit note" },
    h("div", { class: "row spread editor-bar" }, h("a", { href: "#/notes", class: "back-link", style: "margin:0" }, "← All notes"), h("div", { class: "row" }, doneBtn, h("a", { class: "btn btn-quiet", href: "#/notes?new=1" }, "+ New note"))),
    h("label", { for: "ed-title" }, "Title"), title,
    h("div", { class: "cols", style: "gap:0 1rem" }, h("div", { class: "field" }, h("label", { for: "ed-module" }, "Module"), mod), h("div", { class: "field" }, h("label", { for: "ed-topic" }, "Topic"), topic, h("datalist", { id: "topic-list" }, topics.map((t) => h("option", { value: t }))))),
    attachEl,
    body,
    h("div", { class: "row spread" }, h("div", { class: "row" }, h("button", { type: "submit", class: "btn btn-quiet" }, "Save now"), deleteButton(n)), statusEl),
    h("p", { class: "muted", style: "font-size:.82rem" }, "Notes save automatically as you type (or press Ctrl+S / ⌘S). Created ", fmtDate(n.created), "."));
  form.addEventListener("submit", (e) => { e.preventDefault(); doSave(); });
  form.addEventListener("keydown", (e) => { if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "s") { e.preventDefault(); doSave(); } });
  if (n.title === "Untitled note" && !n.body) setTimeout(() => title.select(), 0);
  return form;
}

function savedView(route) {
  const kind = route.query.get("kind") || "";
  const out = h("div");
  const paint = () => {
    out.replaceChildren();
    const items = St.S.bookmarks.filter((b) => get(b.type, b.id) && (!kind || b.type === kind));
    if (!items.length) { put(out, emptyState(St.S.bookmarks.length ? "Nothing saved of this type." : "Nothing saved yet.", "Use ☆ Save on any module, concept, case, or statute page.")); return; }
    const groups = {};
    for (const b of items) (groups[b.type] ||= []).push(b);
    for (const [t, bs] of Object.entries(groups)) put(out, h("h2", { class: "section-title" }, `${TYPE_LABEL[t]}s`), h("ul", { class: "rule-list" }, bs.map((b) => {
      const rm = h("button", { type: "button", class: "link-button" }, "Remove");
      rm.addEventListener("click", () => { St.toggleSaved(b.type, b.id); announce(`Removed ${titleOf(b.type, b.id)} from saved materials.`); paint(); });
      const notes = St.notesFor(b.type, b.id).length;
      return h("li", {}, h("div", { class: "row spread" }, h("a", { href: hrefOf(b.type, b.id) }, titleOf(b.type, b.id)), rm), h("span", { class: "sub" }, `Saved ${fmtDate(b.at)}${notes ? ` · ${plural(notes, "note")}` : ""}`));
    })));
  };
  paint();
  return h("div", { style: "max-width:820px" }, h("div", { class: "filters", style: "grid-template-columns:minmax(0,260px)" },
    select("saved-kind", "Show", [["", "All saved items"], ["module", "Modules"], ["concept", "Concepts"], ["case", "Cases"], ["statute", "Statutes"]], kind, (v) => { setQuery({ kind: v }); window.dispatchEvent(new Event("lic:rerender")); })), out);
}

// ---- Backup & restore (JSON), so notes can be kept or moved to another browser ----
function backupControls() {
  const dl = h("button", { type: "button", class: "link-button" }, "Download backup");
  dl.addEventListener("click", () => {
    const data = { app: "law-in-context", kind: "notes-backup", version: 1, exported: new Date().toISOString(), notes: St.S.notes, bookmarks: St.S.bookmarks };
    download(new Blob([JSON.stringify(data, null, 1)], { type: "application/json" }), `si519-notes-backup-${new Date().toISOString().slice(0, 10)}.json`);
    announce("Backup downloaded.");
  });
  const file = h("input", { type: "file", accept: ".json,application/json", id: "restore-file", class: "visually-hidden" });
  const rs = h("label", { for: "restore-file", class: "link-button", tabindex: "0", role: "button" }, "Restore from backup");
  rs.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); file.click(); } });
  file.addEventListener("change", async () => {
    const f = file.files[0]; file.value = "";
    if (!f) return;
    try {
      const data = JSON.parse(await f.text());
      if (data?.app !== "law-in-context" || !Array.isArray(data.notes)) throw new Error("not a backup");
      const r = restore(data);
      toast(`Restored ${plural(r.added, "note")}${r.updated ? `, updated ${r.updated}` : ""}.`);
      window.dispatchEvent(new Event("lic:rerender"));
    } catch { toast("That file isn't a notes backup from this site."); }
  });
  return h("p", { class: "backup-row" }, dl, " · ", rs, file);
}

// Merge a backup into this browser: new notes are added, and a note that exists in both keeps
// whichever copy was edited most recently. Nothing here is deleted.
function restore(data) {
  let added = 0, updated = 0;
  for (const n of data.notes) {
    if (!n || typeof n.id !== "string" || typeof n.body !== "string") continue;
    const clean = { id: n.id, title: String(n.title || "Untitled note"), body: n.body, attach: n.attach && get(n.attach.type, n.attach.id) ? { type: n.attach.type, id: n.attach.id } : null,
      module: n.module && get("module", n.module) ? n.module : null, topic: String(n.topic || ""), ...(typeof n.source === "string" && /^reading:[a-z0-9-]+$/.test(n.source) ? { source: n.source } : {}), created: n.created || new Date().toISOString(), updated: n.updated || new Date().toISOString() };
    const mine = St.S.notes.find((x) => x.id === clean.id);
    if (!mine) { St.S.notes.push(clean); added++; }
    else if (clean.updated > mine.updated) { Object.assign(mine, clean); updated++; }
  }
  for (const b of Array.isArray(data.bookmarks) ? data.bookmarks : []) {
    if (b && get(b.type, b.id) && !St.S.bookmarks.some((x) => x.type === b.type && x.id === b.id)) St.S.bookmarks.push({ type: b.type, id: b.id, at: b.at || new Date().toISOString() });
  }
  St.save();
  return { added, updated };
}

function download(blob, name) {
  const a = h("a", { href: URL.createObjectURL(blob), download: name });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

function exportNotes() {
  const lines = ["# SI 519 notes: Intellectual Property and Information Law", "", `Exported ${new Date().toLocaleString()}`, ""];
  for (const n of [...St.S.notes].sort((a, b) => (a.module || "zz").localeCompare(b.module || "zz"))) {
    lines.push(`## ${n.title || "Untitled note"}`);
    const meta = [n.module ? `Week ${get("module", n.module)?.week}` : null, n.topic ? `Topic: ${n.topic}` : null, n.attach ? `On: ${titleOf(n.attach.type, n.attach.id)}` : null].filter(Boolean);
    if (meta.length) lines.push(`*${meta.join(" · ")}*`);
    lines.push("", n.body, "");
  }
  download(new Blob([lines.join("\n")], { type: "text/markdown" }), "si519-notes.md");
  announce("Notes exported.");
}
