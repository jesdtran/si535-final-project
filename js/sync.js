// Keeps a signed-in student's learning progress (notes, quiz attempts, reviewed items, saved items,
// comparisons, submitted deadlines) in their account, so they can pick up on another device.
// The database only lets each student read and write their own row.
import { onChange, progressSnapshot, applyProgress, clearProgress, hasProgress } from "./store.js?v=62";
import { A, onAuth, rpc, setBeforeSignOut } from "./auth.js?v=62";

const META = "lic:sync";     // { owner: user id whose progress this browser holds, or null for signed-out work; dirty }
const STASH = "lic:stash";   // unsaved changes kept aside when a session expires: { owner, data }

export const SYNC = { state: "idle", at: null, merged: false };   // idle | loading | saving | saved | offline | error
const subs = new Set();
export const onSync = (f) => subs.add(f);
const emit = () => subs.forEach((f) => f(SYNC));

const read = (k) => { try { return JSON.parse(localStorage.getItem(k) || "null"); } catch { return null; } };
const write = (k, v) => { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, JSON.stringify(v)); } catch {} };

let owner = null;            // user id we're syncing for
let applying = false;
let timer = null;
let serverAt = null;         // updated_at of the copy we last saw
let lastSent = null;         // JSON of the last copy saved, to skip saves when only display settings changed

// ---- merging two copies (used when signed-out work or unsaved changes meet the account's copy) ----
const byKey = (arr, key) => new Map((arr || []).map((x) => [key(x), x]));
function unionBy(a, b, key, newer) {
  const m = byKey(a, key);
  for (const [k, v] of byKey(b, key)) { const o = m.get(k); m.set(k, !o || !newer || newer(v) >= newer(o) ? v : o); }
  return [...m.values()];
}
export function merge(server, local) {
  const s = server || {}, l = local || {};
  return {
    reviewed: { ...(s.reviewed || {}), ...(l.reviewed || {}) },
    revealed: { ...(s.revealed || {}), ...(l.revealed || {}) },
    submitted: { ...(s.submitted || {}), ...(l.submitted || {}) },
    notes: unionBy(s.notes, l.notes, (n) => n.id, (n) => n.updated || "").sort((x, y) => String(y.updated).localeCompare(String(x.updated))),
    bookmarks: unionBy(s.bookmarks, l.bookmarks, (b) => b.type + ":" + b.id, (b) => b.at || ""),
    recent: unionBy(s.recent, l.recent, (r) => r.type + ":" + r.id, (r) => r.at || "").sort((x, y) => String(y.at).localeCompare(String(x.at))).slice(0, 30),
    attempts: unionBy(s.attempts, l.attempts, (a) => a.qid + "@" + a.at).sort((x, y) => String(x.at).localeCompare(String(y.at))),
    compare: (l.compare && l.compare.length ? l.compare : s.compare) || [],
  };
}

function setState(state) { SYNC.state = state; emit(); }

async function pull() {
  const row = await rpc("get_my_progress");
  return row ? { data: row.data, at: row.updated_at } : null;
}

async function push() {
  clearTimeout(timer); timer = null;
  if (!owner || A.user?.id !== owner) return;
  setState("saving");
  try {
    const snap = progressSnapshot();
    serverAt = await rpc("save_my_progress", { new_data: snap });
    lastSent = JSON.stringify(snap);
    write(META, { owner, dirty: false });
    SYNC.at = serverAt; setState("saved");
  } catch (e) {
    console.warn("Progress not saved yet:", e.message);
    if (!owner) return;                 // the session ended meanwhile; the unsaved copy was set aside
    write(META, { owner, dirty: true });
    setState(navigator.onLine === false ? "offline" : "error");
  }
}
export const syncNow = () => push();

function apply(data) {
  applying = true;
  try { applyProgress(data); } finally { applying = false; }
  window.dispatchEvent(new Event("lic:rerender"));
}

async function start(uid) {
  owner = uid; setState("loading");
  const meta = read(META) || { owner: null, dirty: false };
  const stash = read(STASH);
  let server;
  try { server = await pull(); } catch (e) { console.warn(e); owner = null; setState("error"); return; }
  const local = progressSnapshot();
  let result;
  SYNC.merged = false;
  if (meta.owner === uid) result = meta.dirty ? merge(server?.data, local) : (server ? server.data : local);
  else if (meta.owner == null && hasProgress(local)) { result = merge(server?.data, local); SYNC.merged = true; }
  else result = server ? server.data : {};            // another account's copy was here: never mix it in
  if (stash && stash.owner === uid) result = merge(result, stash.data);
  write(STASH, null);
  serverAt = server?.at || null;
  apply(result);
  write(META, { owner: uid, dirty: false });
  if (!server || JSON.stringify(server.data) !== JSON.stringify(progressSnapshot())) await push();
  else { lastSent = JSON.stringify(server.data); SYNC.at = serverAt; setState("saved"); }
}

// Signed out on purpose: save what's pending, then take this student's progress off the device.
setBeforeSignOut(async () => {
  if (!owner) return;                 // nothing of this account's is on the device (e.g. a disabled account)
  if (timer) await push();
  owner = null; clearTimeout(timer);
  applying = true; try { clearProgress(); } finally { applying = false; }
  write(META, { owner: null, dirty: false });
  setState("idle");
  window.dispatchEvent(new Event("lic:rerender"));
});

let lastUser = null;
onAuth(() => {
  const uid = A.status === "signedIn" ? A.user.id : null;
  if (uid === lastUser) return;
  const prev = lastUser; lastUser = uid;
  if (uid) { start(uid); return; }
  // Session ended without "Sign out" (expired or revoked): keep unsaved changes aside for that student
  // and clear the screen, so the next person on this browser doesn't see them.
  if (prev || (read(META)?.owner && A.expired)) {
    const meta = read(META);
    if (meta?.owner && meta.dirty) write(STASH, { owner: meta.owner, data: progressSnapshot() });
    if (meta?.owner) {
      applying = true; try { clearProgress(); } finally { applying = false; }
      write(META, { owner: null, dirty: false });
      window.dispatchEvent(new Event("lic:rerender"));
    }
  }
  owner = null; clearTimeout(timer); setState("idle");
});

onChange(() => {
  if (applying || !owner || JSON.stringify(progressSnapshot()) === lastSent) return;
  write(META, { owner, dirty: true });
  clearTimeout(timer); timer = setTimeout(push, 1500);
});

// Coming back to the tab: pick up changes made on another device.
document.addEventListener("visibilitychange", async () => {
  if (document.visibilityState !== "visible" || !owner || timer || read(META)?.dirty) return;
  try {
    const server = await pull();
    if (server && server.at !== serverAt) { serverAt = server.at; lastSent = JSON.stringify(server.data); apply(server.data); SYNC.at = server.at; setState("saved"); }
  } catch { /* offline: try again next time */ }
});
window.addEventListener("online", () => { if (owner && read(META)?.dirty) push(); });
window.addEventListener("pagehide", () => { if (owner && timer) push(); });
