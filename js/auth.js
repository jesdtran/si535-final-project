// Accounts: Supabase Auth in the browser, plus the account functions in the database.
// Nothing here decides who may see what. The browser only asks; the database rules and
// functions (supabase/migrations) answer. With an empty js/config.js, accounts stay off.
import { CONFIG } from "./config.js?v=62";

const LIB = "js/vendor/supabase-2.120.0.js";
const STORAGE_KEY = "lic-auth";            // where Supabase keeps the session (localStorage)
const LINK_KEY = "lic-link";               // an email link waiting for the "Continue" click (sessionStorage)
const RECOVERY_KEY = "lic-recovery";       // this tab opened a valid reset link (sessionStorage)
const NEXT_KEY = "lic-next";               // where to go after sign-up / reset (localStorage)

export const BASE = location.origin + location.pathname;   // e.g. https://you.github.io/si-535-final-project/

function keyProblem(k) {
  if (!k) return null;
  if (/^sb_secret_/i.test(k)) return "secret";
  try { if (JSON.parse(atob(k.split(".")[1].replace(/-/g, "+").replace(/_/g, "/"))).role === "service_role") return "secret"; } catch { /* not a JWT */ }
  return null;
}
const configured = !!(CONFIG.supabaseUrl && CONFIG.supabaseKey);
const badKey = keyProblem(CONFIG.supabaseKey);

// Shared state the views read. status: off | loading | signedOut | signedIn | error
export const A = { status: configured && !badKey ? "loading" : badKey ? "error" : "off", session: null, user: null, account: null, expired: false, notice: null, error: badKey ? "js/config.js holds a secret key. Accounts are off until it's replaced with the publishable (anon) key." : null };
export const accountsOn = () => A.status !== "off";
export const isAdmin = () => A.status === "signedIn" && A.account?.role === "admin" && !A.account.disabled;

const subs = new Set();
export const onAuth = (f) => subs.add(f);
const emit = () => subs.forEach((f) => { try { f(A); } catch (e) { console.error(e); } });

let client = null;
let manualSignOut = false;
let loadedFor = null;

// ---------- "next" (return to the lesson after signing in) ----------
export function safeNext(n) {
  return typeof n === "string" && /^\/[A-Za-z0-9/_\-.~%?=&+]*$/.test(n) && !n.startsWith("//") && n.length < 400 ? n : "/";
}
export const currentRoute = () => safeNext("/" + location.hash.replace(/^#\/?/, ""));
export const rememberNext = (n) => { try { localStorage.setItem(NEXT_KEY, safeNext(n)); } catch {} };
export function takeNext(fallback = "/") {
  try { const n = localStorage.getItem(NEXT_KEY); localStorage.removeItem(NEXT_KEY); return n ? safeNext(n) : fallback; } catch { return fallback; }
}
export const go = (route) => { location.hash = "#" + safeNext(route); };

// ---------- email links ----------
function captureLink() {
  const q = new URLSearchParams(location.search);
  const hashErr = /^#error=/.test(location.hash) ? new URLSearchParams(location.hash.slice(1)) : null;
  const err = q.get("error_description") || q.get("error") || hashErr?.get("error_description") || hashErr?.get("error");
  const auth = q.get("auth");
  if (!auth && !q.get("token_hash") && !q.get("code") && !err) return;
  const type = q.get("type") || "";
  const kind = auth === "reset" || type === "recovery" ? "reset" : "confirm";
  const link = { kind, token_hash: q.get("token_hash"), type, code: q.get("code"), error: err || null, error_code: q.get("error_code") || hashErr?.get("error_code") || null };
  try { sessionStorage.setItem(LINK_KEY, JSON.stringify(link)); } catch {}
  // Take the token out of the address bar and history before anything else runs.
  history.replaceState(null, "", location.pathname + "#/" + (kind === "reset" ? "reset" : "verify"));
}
export function pendingLink() { try { return JSON.parse(sessionStorage.getItem(LINK_KEY) || "null"); } catch { return null; } }
const clearLink = () => { try { sessionStorage.removeItem(LINK_KEY); } catch {} };
export const inRecovery = () => { try { return !!sessionStorage.getItem(RECOVERY_KEY); } catch { return false; } };
const setRecovery = (on) => { try { on ? sessionStorage.setItem(RECOVERY_KEY, "1") : sessionStorage.removeItem(RECOVERY_KEY); } catch {} };

// ---------- errors in plain words ----------
const MESSAGES = {
  invalid_credentials: "That email and password don't match an account.",
  email_not_confirmed: "Confirm your email first. We can send the link again.",
  otp_expired: "This link has expired or has already been used.",
  same_password: "Choose a password you haven't used for this account.",
  weak_password: "Choose a stronger password: at least 8 characters, not a common one.",
  over_email_send_rate_limit: "Too many emails were requested. Wait a few minutes and try again.",
  over_request_rate_limit: "Too many attempts. Wait a few minutes and try again.",
  email_address_invalid: "Enter a valid email address.",
  signup_disabled: "New sign-ups are turned off for this site.",
  reauthentication_required: "Please confirm your current password and try again.",
  recovery_link_required: "Open the reset link from your email to continue.",
  admin_only: "Only admins can do that.",
  cannot_change_own_account: "You can't change your own role or status. Ask another admin.",
  invalid_display_name: "Use 1 to 60 characters for your name.",
  not_allowed: "Your account can't make that change right now.",
  account_disabled: "This account has been disabled. If you think that's a mistake, contact the course team.",
};
export function explain(err) {
  if (!err) return "";
  const code = err.code || "";
  const msg = String(err.message || err);
  for (const k of Object.keys(MESSAGES)) if (code === k || msg.includes(k)) return MESSAGES[k];
  if (/expired|invalid.*(link|token)/i.test(msg)) return MESSAGES.otp_expired;
  if (/fetch|network|Failed to/i.test(msg)) return "Can't reach the account service. Check your connection and try again.";
  return msg.length < 160 ? msg : "Something went wrong. Try again.";
}
const raise = (error) => { const e = new Error(error.message || "error"); e.code = error.code || error.error_code || ""; throw e; };

// ---------- start-up ----------
function loadLib() {
  if (window.supabase?.createClient) return Promise.resolve(window.supabase);
  return new Promise((res, rej) => {
    const s = document.createElement("script");
    s.src = LIB; s.onload = () => res(window.supabase); s.onerror = () => rej(new Error("Couldn't load the account library."));
    document.head.append(s);
  });
}

export async function initAuth() {
  if (A.status === "off" || A.status === "error") return;
  captureLink();
  let hadSession = false;
  try { hadSession = !!localStorage.getItem(STORAGE_KEY); } catch {}
  try {
    const lib = await loadLib();
    client = lib.createClient(CONFIG.supabaseUrl, CONFIG.supabaseKey, {
      auth: { flowType: "pkce", detectSessionInUrl: false, persistSession: true, autoRefreshToken: true, storageKey: STORAGE_KEY },
    });
    client.auth.onAuthStateChange((event, session) => { setTimeout(() => onEvent(event, session), 0); });
    const { data } = await client.auth.getSession();
    if (!data.session && hadSession) A.expired = true;
    await onEvent("INITIAL_SESSION", data.session);
  } catch (e) {
    console.error(e);
    A.status = "error"; A.error = explain(e); emit();
  }
}

async function onEvent(event, session) {
  const before = A.user?.id || null;
  A.session = session || null;
  A.user = session?.user || null;
  if (!session) {
    if (event === "SIGNED_OUT" && before && !manualSignOut) A.expired = true;
    manualSignOut = false; loadedFor = null; A.account = null; A.status = "signedOut"; setRecovery(false);
    emit(); return;
  }
  A.expired = false;
  if (event === "PASSWORD_RECOVERY") setRecovery(true);
  if (loadedFor !== session.user.id || event === "USER_UPDATED" || event === "SIGNED_IN") {
    loadedFor = session.user.id;
    await refreshAccount();
    if (!A.session) return;                // the session was rejected while loading the account
    if (A.account?.disabled) {
      A.notice = "disabled";
      await signOut();
      return;
    }
  }
  A.status = "signedIn";
  emit();
}

export async function refreshAccount() {
  try { A.account = (await rpc("get_my_account")) || null; }
  catch (e) { console.error(e); A.account = null; }
  return A.account;
}

// The server no longer accepts this session (expired, revoked, or the account was removed).
// Try one refresh; if that fails, end the session here and say so.
async function sessionRejected() {
  const { data, error } = await client.auth.refreshSession();
  if (!error && data.session) return true;
  await client.auth.signOut({ scope: "local" }).catch(() => {});
  A.expired = true; manualSignOut = false;
  await onEvent("SIGNED_OUT", null);
  A.expired = true; emit();
  return false;
}
const unauthorized = (res) => res.status === 401 || /^PGRST30[1-3]$/.test(res.error?.code || "");

// ---------- actions ----------
export async function signIn(email, password) {
  const { data, error } = await client.auth.signInWithPassword({ email: email.trim(), password });
  if (error) raise(error);
  A.notice = null;
  await onEvent("SIGNED_IN", data.session);
  if (A.notice === "disabled") raise({ message: "account_disabled", code: "account_disabled" });
  return data;
}

export async function signUp(name, email, password, next) {
  rememberNext(next || "/");
  const { data, error } = await client.auth.signUp({
    email: email.trim(), password,
    options: { data: { display_name: name.trim() }, emailRedirectTo: BASE + "?auth=confirm" },
  });
  if (error) raise(error);
  if (data.session) await onEvent("SIGNED_IN", data.session);   // only when the project doesn't require confirmation
  return { needsConfirmation: !data.session };
}

export async function resendConfirmation(email) {
  const { error } = await client.auth.resend({ type: "signup", email: email.trim(), options: { emailRedirectTo: BASE + "?auth=confirm" } });
  if (error && !/rate|limit/i.test(error.message)) return;   // never reveal whether the address has an account
  if (error) raise(error);
}

export async function sendReset(email, next) {
  if (next) rememberNext(next);
  const { error } = await client.auth.resetPasswordForEmail(email.trim(), { redirectTo: BASE + "?auth=reset" });
  // Same confirmation for every address. Only "slow down" errors are shown, since they say nothing about the account.
  if (error && /rate|limit/i.test(error.message + (error.code || ""))) raise(error);
}

// Use the link from the email (after the student clicks Continue, so link scanners can't spend it).
export async function useLink(link) {
  let res;
  if (link.token_hash) res = await client.auth.verifyOtp({ token_hash: link.token_hash, type: link.type || (link.kind === "reset" ? "recovery" : "email") });
  else if (link.code) res = await client.auth.exchangeCodeForSession(link.code);
  else raise({ message: link.error || "otp_expired", code: link.error_code || "otp_expired" });
  if (res.error) {
    // Keep the failure so the page can say the link expired or was used, and offer a new one.
    try { sessionStorage.setItem(LINK_KEY, JSON.stringify({ kind: link.kind, error: res.error.message || "otp_expired", error_code: res.error.code || "otp_expired" })); } catch {}
    raise(res.error);
  }
  clearLink();
  if (link.kind === "reset") setRecovery(true);
  A.notice = null;
  await onEvent("SIGNED_IN", res.data.session);
  if (A.notice === "disabled") raise({ message: "account_disabled", code: "account_disabled" });
  return res.data;
}
export const dropLink = clearLink;

export async function signOut({ everywhere = false } = {}) {
  manualSignOut = true;
  await beforeSignOut();
  const { error } = await client.auth.signOut({ scope: everywhere ? "global" : "local" });
  if (error) console.warn(error);
  await onEvent("SIGNED_OUT", null);
}
let beforeSignOutHook = async () => {};
export const setBeforeSignOut = (f) => { beforeSignOutHook = f; };
const beforeSignOut = () => beforeSignOutHook().catch((e) => console.warn(e));

// Confirm the current password by signing in again. This starts a fresh session, which the
// database requires (within 10 minutes) for security-question changes.
export async function reauthenticate(password) {
  const { data, error } = await client.auth.signInWithPassword({ email: A.user.email, password });
  if (error) { const e = new Error("Your current password isn't right."); e.code = "bad_current_password"; throw e; }
  A.session = data.session;
  return data;
}

export async function changePassword(current, next) {
  await reauthenticate(current);
  const { error } = await client.auth.updateUser({ password: next });
  if (error) raise(error);
}

export async function setNewPassword(next) {
  const { error } = await client.auth.updateUser({ password: next });
  if (error) raise(error);
  setRecovery(false);
}

export async function rpc(fn, args) {
  let res = await client.rpc(fn, args);
  if (res.error && unauthorized(res) && A.user) {
    if (await sessionRejected()) res = await client.rpc(fn, args);
    else raise({ message: "Your session ended. Sign in again.", code: "session_expired" });
  }
  if (res.error) raise(res.error);
  return res.data;
}

// The answer never leaves the browser in readable form: it's normalized and hashed with SHA-256
// (tied to the account), and the database stores only a salted bcrypt hash of that digest.
export async function answerDigest(answer, uid = A.user?.id) {
  const norm = String(answer).trim().toLowerCase().replace(/\s+/g, " ");
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`lic-sq:${uid}:${norm}`));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export const clearNotice = () => { A.notice = null; };
export const clearExpired = () => { A.expired = false; };
