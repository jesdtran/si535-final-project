// Shared, persistent learner state. Everything lives in this browser's localStorage.
const KEY = "lic:v3";
const defaults = () => ({
  reviewed: {},      // key -> ISO date (see materialsOf in data.js)
  bookmarks: [],     // [{ type, id, at }]
  notes: [],         // [{ id, title, body, attach: {type,id}|null, module, topic, created, updated }]
  recent: [],        // [{ type, id, at }] most recent first
  attempts: [],      // [{ qid, choice, correct, at }]
  compare: [],       // up to two case ids
  revealed: {},      // exercise model answers opened
  theme: "system",
  graphHelp: true,
  readerNotes: "side", // where the notes panel opens on reading pages: "side" or "below"
  noteTitleHidden: false, // reading notes: title field tucked away (name is asked for on close)
  readerWidth: 100,    // in "below", the share of the width (%) given to the reading
  readerSplit: 55,     // in "below", the share of the screen height (%) given to the reading
  submitted: {},     // deadline name -> ISO date the student marked it submitted (their own record only)   // Connections "How to use" panel open
});

let ok = true;
const listeners = new Set();

function migrate() {
  // Carry over notes and progress from the earlier single-page version (lic:v2).
  try {
    const old = JSON.parse(localStorage.getItem("lic:v2") || "null");
    if (!old) return null;
    const s = defaults();
    s.theme = old.theme || "system";
    const now = new Date().toISOString();
    for (const [k, v] of Object.entries(old.notes || {})) {
      if (typeof v === "string" && v.trim()) {
        const module = (k.match(/^week\d+/) || [null])[0];
        s.notes.push({ id: "n" + Math.random().toString(36).slice(2, 9), title: `Earlier note (${k})`, body: v, attach: null, module, topic: "", created: now, updated: now });
      }
    }
    return s;
  } catch { return null; }
}

export const S = (() => {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return Object.assign(defaults(), JSON.parse(raw));
    return migrate() || defaults();
  } catch { ok = false; return defaults(); }
})();

export const storageOK = () => ok;

export function save() {
  try { localStorage.setItem(KEY, JSON.stringify(S)); ok = true; } catch { ok = false; }
  listeners.forEach((f) => f());
}
export const onChange = (f) => listeners.add(f);

const now = () => new Date().toISOString();

// ---- review state ----
export const isReviewed = (key) => !!S.reviewed[key];
export function setReviewed(key, on) { if (on) S.reviewed[key] = now(); else delete S.reviewed[key]; save(); }

// ---- bookmarks ----
export const isSaved = (type, id) => S.bookmarks.some((b) => b.type === type && b.id === id);
export function toggleSaved(type, id) {
  if (isSaved(type, id)) S.bookmarks = S.bookmarks.filter((b) => !(b.type === type && b.id === id));
  else S.bookmarks.unshift({ type, id, at: now() });
  save();
  return isSaved(type, id);
}

// ---- recently viewed ----
export function visit(type, id) {
  S.recent = [{ type, id, at: now() }, ...S.recent.filter((r) => !(r.type === type && r.id === id))].slice(0, 30);
  save();
}

// ---- notes ----
export function createNote(fields) {
  const n = { id: "n" + Date.now().toString(36) + Math.random().toString(36).slice(2, 5), title: "", body: "", attach: null, module: null, topic: "", created: now(), updated: now(), ...fields };
  S.notes.unshift(n); save(); return n;
}
export function updateNote(id, fields) {
  const n = S.notes.find((x) => x.id === id); if (!n) return null;
  Object.assign(n, fields, { updated: now() }); save(); return n;
}
export function deleteNote(id) { S.notes = S.notes.filter((x) => x.id !== id); save(); }
export const isSubmitted = (name) => !!S.submitted?.[name];
export function setSubmitted(name, on) { S.submitted ||= {}; if (on) S.submitted[name] = now(); else delete S.submitted[name]; save(); }
export const notesFor = (type, id) => S.notes.filter((n) => n.attach && n.attach.type === type && n.attach.id === id);

// ---- practice ----
export function recordAttempt(qid, choice, correct) { S.attempts.push({ qid, choice, correct, at: now() }); save(); }
export function latestAttempts() {
  const m = {};
  for (const a of S.attempts) m[a.qid] = a;
  return m;
}
export const missedIds = () => Object.values(latestAttempts()).filter((a) => !a.correct).map((a) => a.qid);

// ---- comparison ----
export function toggleCompare(id) {
  if (S.compare.includes(id)) S.compare = S.compare.filter((x) => x !== id);
  else S.compare = [...S.compare, id].slice(-2);
  save();
  return S.compare.includes(id);
}

export function resetAll() { Object.assign(S, defaults(), { theme: S.theme }); save(); }

// ---- account sync helpers ----
// Learning progress that follows a signed-in student between devices. Display preferences
// (theme, reader layout and sizes) stay with the device.
export const PROGRESS_KEYS = ["reviewed", "bookmarks", "notes", "recent", "attempts", "compare", "revealed", "submitted"];
export function progressSnapshot() {
  return JSON.parse(JSON.stringify(Object.fromEntries(PROGRESS_KEYS.map((k) => [k, S[k]]))));
}
export function hasProgress(p = progressSnapshot()) {
  return PROGRESS_KEYS.some((k) => { const v = p?.[k]; return Array.isArray(v) ? v.length > 0 : v && typeof v === "object" && Object.keys(v).length > 0; });
}
// Replace this browser's progress with `p` (missing keys reset to empty). `quiet` skips change listeners.
export function applyProgress(p, { quiet = false } = {}) {
  const d = defaults();
  for (const k of PROGRESS_KEYS) S[k] = p && p[k] != null && typeof p[k] === typeof d[k] && Array.isArray(p[k]) === Array.isArray(d[k]) ? p[k] : d[k];
  if (quiet) { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch { ok = false; } }
  else save();
}
export const clearProgress = (opts) => applyProgress(null, opts);
