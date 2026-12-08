// "Take a note" button available on every page. Opens a dialog that saves a note to this
// browser, attached to whatever the student is looking at (a module, concept, case, or statute).
import { get, titleOf, TYPE_LABEL } from "./data.js?v=62";
import * as St from "./store.js?v=62";
import { parseRoute } from "./router.js?v=62";
import { h, toast, announce } from "./ui.js?v=62";
import { richEditor } from "./editor.js?v=62";

const ATTACHABLE = ["module", "concept", "case", "statute"];
const LEARN = { concepts: "concept", cases: "case", statutes: "statute" };

// What the current page is about, if anything a note can attach to.
export function pageContext(route = parseRoute()) {
  const [tab, a, b] = route.parts;
  let ctx = null;
  if (tab === "modules" && a && get("module", a)) ctx = { type: "module", id: a };
  else if (tab === "learn" && LEARN[a] && b && get(LEARN[a], b)) ctx = { type: LEARN[a], id: b };
  else if (tab === "connections") {
    const [t, id] = (route.query.get("focus") || "").split(":");
    if (ATTACHABLE.includes(t) && get(t, id)) ctx = { type: t, id };
  }
  // Module to file the note under, even when it isn't attached to anything.
  let module = route.query.get("module") || route.query.get("week") || null;
  if (ctx?.type === "module") module = ctx.id;
  else if (ctx) module = (get(ctx.type, ctx.id).modules || [])[0] || module;
  if (module && !get("module", module)) module = null;
  return { ctx, module };
}

let dialog, form, titleIn, bodyIn, attachBox, attachRow, statusEl, current;

function build() {
  titleIn = h("input", { type: "text", id: "qn-title", autocomplete: "off" });
  bodyIn = richEditor({ label: "Note", placeholder: "Write your note. It saves to this browser when you press Save.", minRows: 8 });
  attachBox = h("input", { type: "checkbox", id: "qn-attach" });
  attachRow = h("label", { class: "check", for: "qn-attach" }, attachBox, h("span", {}));
  statusEl = h("p", { class: "muted", style: "font-size:.85rem;margin:0", "aria-live": "polite" });
  const cancel = h("button", { type: "button", class: "btn btn-quiet" }, "Cancel");
  cancel.addEventListener("click", () => dialog.close());
  form = h("form", { method: "dialog", class: "editor" },
    h("h2", { id: "qn-heading", style: "margin:0 0 .3rem" }, "Take a note"),
    h("p", { class: "muted", style: "font-size:.88rem;margin:0 0 .6rem" }, "Notes are saved in this browser and listed in the Notes tab, where you can edit, organize, and export them."),
    h("label", { for: "qn-title" }, "Title"), titleIn,
    bodyIn,
    attachRow,
    h("div", { class: "row spread", style: "margin-top:.8rem" }, h("div", { class: "row" }, h("button", { type: "submit", class: "btn" }, "Save note"), cancel), statusEl));
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    if (!bodyIn.value.trim() && !titleIn.value.trim()) { statusEl.textContent = "Write something before saving."; bodyIn.focus(); return; }
    const attach = current.ctx && attachBox.checked ? current.ctx : null;
    const n = St.createNote({ title: titleIn.value.trim() || "Untitled note", body: bodyIn.value.trim(), attach, module: current.module });
    bodyIn.value = ""; titleIn.value = "";
    dialog.close();
    toast(parseRoute().parts[0] === "notes" ? "Note saved." : "Note saved. Find it in the Notes tab.");
    announce(`Note “${n.title}” saved.`);
    window.dispatchEvent(new Event("lic:notes"));
    if (parseRoute().parts[0] === "notes") location.hash = `#/notes/${n.id}`;
  });
  // Ctrl+S / ⌘S saves from inside the dialog too.
  form.addEventListener("keydown", (e) => { if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "s") { e.preventDefault(); form.requestSubmit(); } });
  dialog = h("dialog", { class: "note-dialog", "aria-labelledby": "qn-heading" }, form);
  // Click on the backdrop closes it; typed text stays for next time.
  dialog.addEventListener("click", (e) => { if (e.target === dialog) dialog.close(); });
  document.body.append(dialog);
}

export function openQuickNote() {
  if (!dialog) build();
  current = pageContext();
  const { ctx } = current;
  if (ctx) {
    attachRow.hidden = false; attachBox.checked = true;
    attachRow.querySelector("span").textContent = `Attach to this ${TYPE_LABEL[ctx.type].toLowerCase()}: ${titleOf(ctx.type, ctx.id)}`;
    if (!titleIn.value) titleIn.value = `Note on ${titleOf(ctx.type, ctx.id)}`;
  } else {
    attachRow.hidden = true; attachBox.checked = false;
    if (!titleIn.value) titleIn.value = current.module ? `Week ${get("module", current.module).week} note` : "";
  }
  statusEl.textContent = "";
  dialog.showModal();
  bodyIn.focus();
}

export function initQuickNote() {
  const btn = document.getElementById("quick-note");
  // On a reading page the notes panel docks beside or below the file instead of opening a dialog.
  btn.addEventListener("click", () => {
    const ev = new Event("lic:reader-note", { cancelable: true });
    window.dispatchEvent(ev);
    if (!ev.defaultPrevented) openQuickNote();
  });
}
