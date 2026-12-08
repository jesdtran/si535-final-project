// Local stand-in for Supabase, for trying the account pages without a real project.
//
//   cd tests/accounts && npm install && npm run mock
//   open http://localhost:8531/si-535-final-project/
//
// * Serves the site at /si-535-final-project/ with js/config.js pointed at this stand-in.
// * Implements the handful of Supabase Auth endpoints the app uses (sign-up, email links, password
//   sign-in, refresh, reset, update user, sign-out) and the database calls (/rest/v1/rpc/...), which
//   run the REAL migration in an in-memory Postgres (PGlite) with the caller's role and JWT claims.
// * Instead of sending email, it keeps an outbox: GET http://localhost:54331/__outbox
// * Test helpers: POST /__expire {email,kind} expires that user's links; POST /__revoke {email} ends
//   that user's sessions and makes their current access tokens count as expired (to see the
//   "session expired" handling).
//
// This is test tooling, not a backend. It is not secure and must never be deployed.
import http from "node:http";
import { readFile, stat } from "node:fs/promises";
import { createHmac, randomBytes, randomUUID, scryptSync, timingSafeEqual, createHash } from "node:crypto";
import { join, extname, normalize } from "node:path";
import { fileURLToPath } from "node:url";
import { makeDb } from "./db.mjs";
import { SEED } from "./seed.mjs";

const ROOT = join(fileURLToPath(new URL(".", import.meta.url)), "..", "..");
const SITE_PORT = 8531, API_PORT = 54331;
const SITE_URL = `http://localhost:${SITE_PORT}/si-535-final-project/`;
const API_URL = `http://localhost:${API_PORT}`;
const ACCESS_TTL = Number(process.env.ACCESS_TTL || 3600);
const LINK_TTL = 3600;
const SECRET = randomBytes(32);

const db = await makeDb();
const outbox = [];
const links = new Map();        // token_hash -> { user_id, kind, expires }
const refresh = new Map();      // refresh_token -> { user_id, session_id, amr, revoked }
const notBefore = new Map();    // user_id -> access tokens issued before this time are treated as expired (test helper)

// ---------- helpers ----------
const b64u = (b) => Buffer.from(b).toString("base64url");
function jwt(claims) {
  const head = b64u(JSON.stringify({ alg: "HS256", typ: "JWT" })), body = b64u(JSON.stringify(claims));
  return `${head}.${body}.${b64u(createHmac("sha256", SECRET).update(`${head}.${body}`).digest())}`;
}
function verifyJwt(token) {
  const [h, b, s] = String(token || "").split(".");
  if (!s) return null;
  const want = b64u(createHmac("sha256", SECRET).update(`${h}.${b}`).digest());
  if (want.length !== s.length || !timingSafeEqual(Buffer.from(want), Buffer.from(s))) return null;
  const c = JSON.parse(Buffer.from(b, "base64url").toString());
  return c.exp > Date.now() / 1000 ? c : { expired: true };
}
const hashPw = (pw) => { const salt = randomBytes(16).toString("hex"); return `${salt}:${scryptSync(pw, salt, 32).toString("hex")}`; };
const checkPw = (pw, stored) => { if (!stored) return false; const [salt, h] = stored.split(":"); return timingSafeEqual(Buffer.from(h, "hex"), scryptSync(pw, salt, 32)); };
const now = () => Math.floor(Date.now() / 1000);
async function userBy(where, v) { return (await db.query(`select * from auth.users where ${where} = $1`, [v])).rows[0]; }
function userJson(u) {
  return { id: u.id, aud: "authenticated", role: "authenticated", email: u.email, email_confirmed_at: u.email_confirmed_at, confirmed_at: u.email_confirmed_at,
    last_sign_in_at: u.last_sign_in_at, recovery_sent_at: u.recovery_sent_at, app_metadata: { provider: "email", providers: ["email"] },
    user_metadata: u.raw_user_meta_data || {}, identities: [], created_at: u.created_at, updated_at: u.updated_at, is_anonymous: false };
}
async function session(u, method, keepAmr) {
  const session_id = keepAmr?.session_id || randomUUID();
  const amr = keepAmr?.amr || [{ method, timestamp: now() }];
  const rt = randomBytes(24).toString("base64url");
  refresh.set(rt, { user_id: u.id, session_id, amr });
  const exp = now() + ACCESS_TTL;
  return { access_token: jwt({ sub: u.id, aud: "authenticated", role: "authenticated", email: u.email, exp, iat: now(), session_id, amr, aal: "aal1", is_anonymous: false }),
    token_type: "bearer", expires_in: ACCESS_TTL, expires_at: exp, refresh_token: rt, user: userJson(u) };
}
function mail(u, kind) {
  const token_hash = createHash("sha256").update(randomBytes(32)).digest("hex");
  links.set(token_hash, { user_id: u.id, kind, expires: now() + LINK_TTL });
  // Same link shape as supabase/templates/*.html.
  const link = `${SITE_URL}?auth=${kind === "recovery" ? "reset" : "confirm"}&token_hash=${token_hash}&type=${kind === "recovery" ? "recovery" : "email"}`;
  outbox.push({ to: u.email, kind, link, at: new Date().toISOString() });
}
const authErr = (status, error_code, msg) => ({ status, body: { code: status, error_code, msg } });

// ---------- auth endpoints ----------
async function auth(method, path, q, body, bearer) {
  if (method === "POST" && path === "/signup") {
    const email = String(body.email || "").trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return authErr(400, "email_address_invalid", "Email address is invalid");
    if (String(body.password || "").length < 8) return authErr(422, "weak_password", "Password should be at least 8 characters.");
    const existing = await userBy("email", email);
    if (existing) return { status: 200, body: { id: randomUUID(), aud: "authenticated", role: "", email, identities: [], user_metadata: {}, app_metadata: {}, created_at: new Date().toISOString() } }; // like Supabase: no hint that it exists
    const u = (await db.query("insert into auth.users (email, encrypted_password, raw_user_meta_data) values ($1,$2,$3) returning *", [email, hashPw(body.password), JSON.stringify(body.data || {})])).rows[0];
    mail(u, "signup");
    return { status: 200, body: userJson(u) };
  }
  if (method === "POST" && path === "/resend") {
    const u = await userBy("email", String(body.email || "").trim().toLowerCase());
    if (u && !u.email_confirmed_at) mail(u, "signup");
    return { status: 200, body: {} };
  }
  if (method === "POST" && path === "/recover") {
    const u = await userBy("email", String(body.email || "").trim().toLowerCase());
    if (u) { await db.query("update auth.users set recovery_sent_at = now() where id = $1", [u.id]); mail(u, "recovery"); }
    return { status: 200, body: {} };
  }
  if (method === "POST" && path === "/verify") {
    const l = links.get(body.token_hash);
    if (!l || l.expires < now()) return authErr(403, "otp_expired", "Email link is invalid or has expired");
    links.delete(body.token_hash);                                    // single use
    if (l.kind === "signup") await db.query("update auth.users set email_confirmed_at = coalesce(email_confirmed_at, now()) where id = $1", [l.user_id]);
    await db.query("update auth.users set last_sign_in_at = now() where id = $1", [l.user_id]);
    return { status: 200, body: await session(await userBy("id", l.user_id), "otp") };
  }
  if (method === "POST" && path === "/token" && q.get("grant_type") === "password") {
    const u = await userBy("email", String(body.email || "").trim().toLowerCase());
    if (!u || !checkPw(String(body.password || ""), u.encrypted_password)) return authErr(400, "invalid_credentials", "Invalid login credentials");
    if (!u.email_confirmed_at) return authErr(400, "email_not_confirmed", "Email not confirmed");
    await db.query("update auth.users set last_sign_in_at = now() where id = $1", [u.id]);
    return { status: 200, body: await session(await userBy("id", u.id), "password") };
  }
  if (method === "POST" && path === "/token" && q.get("grant_type") === "refresh_token") {
    const r = refresh.get(body.refresh_token);
    if (!r || r.revoked) return authErr(400, "refresh_token_not_found", "Invalid Refresh Token: Refresh Token Not Found");
    r.revoked = true;                                                  // rotation
    return { status: 200, body: await session(await userBy("id", r.user_id), null, r) };
  }
  const c = verifyJwt(bearer);
  if (!c || c.expired) return authErr(401, "bad_jwt", "invalid JWT");
  if (method === "GET" && path === "/user") return { status: 200, body: userJson(await userBy("id", c.sub)) };
  if (method === "PUT" && path === "/user") {
    const u = await userBy("id", c.sub);
    if (body.password) {
      if (String(body.password).length < 8) return authErr(422, "weak_password", "Password should be at least 8 characters.");
      if (checkPw(body.password, u.encrypted_password)) return authErr(422, "same_password", "New password should be different from the old password.");
      await db.query("update auth.users set encrypted_password = $2, updated_at = now() where id = $1", [u.id, hashPw(body.password)]);
    }
    if (body.data) await db.query("update auth.users set raw_user_meta_data = raw_user_meta_data || $2::jsonb where id = $1", [u.id, JSON.stringify(body.data)]);
    return { status: 200, body: userJson(await userBy("id", c.sub)) };
  }
  if (method === "POST" && path === "/logout") {
    for (const r of refresh.values()) if (r.user_id === c.sub && (q.get("scope") === "global" || r.session_id === c.session_id)) r.revoked = true;
    return { status: 204, body: null };
  }
  return authErr(404, "not_found", "Not implemented in the local stand-in");
}

// ---------- database calls (/rest/v1/rpc/<fn>) ----------
async function rpc(fn, args, bearer) {
  let claims = null;
  if (bearer && bearer.split(".").length === 3) {
    claims = verifyJwt(bearer);
    if (!claims || claims.expired || claims.iat < (notBefore.get(claims.sub) || 0)) return { status: 401, body: { code: "PGRST301", message: "JWT expired", details: null, hint: null } };
    if (claims.role !== "authenticated") claims = null;               // the publishable key itself: anonymous
  }
  const meta = (await db.query("select p.proretset, array(select unnest(p.proargnames) limit p.pronargs) as names from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname = $1", [fn])).rows[0];
  if (!meta) return { status: 404, body: { code: "PGRST202", message: `Could not find the function public.${fn}`, details: null, hint: null } };
  const names = Object.keys(args || {}).filter((k) => meta.names.includes(k));
  const call = `public.${fn}(${names.map((k, i) => `${k} => $${i + 1}`).join(", ")})`;
  const params = names.map((k) => (args[k] !== null && typeof args[k] === "object" ? JSON.stringify(args[k]) : args[k]));
  try {
    const r = await db.transaction(async (tx) => {
      await tx.query("select set_config('request.jwt.claims', $1, true)", [claims ? JSON.stringify(claims) : ""]);
      await tx.exec(`set local role ${claims ? "authenticated" : "anon"}`);
      return tx.query(meta.proretset ? `select * from ${call}` : `select ${call} as r`, params);
    });
    return { status: 200, body: meta.proretset ? r.rows : r.rows[0]?.r ?? null };
  } catch (e) {
    const code = e.code || "P0001";
    const status = code === "42501" ? (claims ? 403 : 401) : code === "P0002" ? 404 : 400;
    return { status, body: { code, message: e.message, details: e.detail || null, hint: e.hint || null } };
  }
}

// ---------- servers ----------
const send = (res, status, body, type = "application/json") => {
  res.writeHead(status, { "content-type": type, "access-control-allow-origin": "*", "access-control-allow-headers": "authorization, apikey, content-type, x-client-info, x-supabase-api-version, content-profile, accept-profile, prefer, x-retry-count", "access-control-allow-methods": "GET, POST, PUT, PATCH, DELETE, OPTIONS" });
  res.end(body == null ? "" : Buffer.isBuffer(body) ? body : JSON.stringify(body));   // always JSON, like PostgREST and Auth
};
const readBody = (req) => new Promise((ok) => { let d = ""; req.on("data", (c) => (d += c)); req.on("end", () => { try { ok(d ? JSON.parse(d) : {}); } catch { ok({}); } }); });

http.createServer(async (req, res) => {
  if (req.method === "OPTIONS") return send(res, 204, null);
  const url = new URL(req.url, API_URL);
  const body = await readBody(req);
  const bearer = (req.headers.authorization || "").replace(/^Bearer\s+/i, "");
  try {
    if (url.pathname === "/__outbox") return send(res, 200, outbox);
    if (url.pathname === "/__expire") {
      const u = await userBy("email", body.email); let n = 0;
      for (const l of links.values()) if (l.user_id === u?.id && (!body.kind || l.kind === body.kind)) { l.expires = now() - 1; n++; }
      return send(res, 200, { expired: n });
    }
    if (url.pathname === "/__revoke") { const u = await userBy("email", body.email); for (const r of refresh.values()) if (r.user_id === u?.id) r.revoked = true; if (u) notBefore.set(u.id, now() + 1); return send(res, 200, { ok: true }); }
    if (url.pathname.startsWith("/auth/v1")) { const r = await auth(req.method, url.pathname.slice(8), url.searchParams, body, bearer); return send(res, r.status, r.body); }
    if (url.pathname.startsWith("/rest/v1/rpc/")) { const r = await rpc(url.pathname.slice(13), body, bearer); return send(res, r.status, r.body); }
    return send(res, 404, { message: "Not implemented in the local stand-in (the app only uses rpc calls)" });
  } catch (e) { console.error(e); return send(res, 500, { message: e.message }); }
}).listen(API_PORT);

const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css", ".json": "application/json", ".pdf": "application/pdf", ".svg": "image/svg+xml", ".png": "image/png", ".txt": "text/plain" };
http.createServer(async (req, res) => {
  const url = new URL(req.url, SITE_URL);
  if (!url.pathname.startsWith("/si-535-final-project/")) { res.writeHead(302, { location: "/si-535-final-project/" }); return res.end(); }
  let rel = normalize(decodeURIComponent(url.pathname.slice("/si-535-final-project/".length)) || "index.html");
  if (rel.startsWith("..") || rel.startsWith("tests") || rel.startsWith("supabase")) { res.writeHead(404); return res.end(); }
  if (rel === "js/config.js") {
    res.writeHead(200, { "content-type": TYPES[".js"], "cache-control": "no-store" });
    return res.end(`export const CONFIG = { supabaseUrl: ${JSON.stringify(API_URL)}, supabaseKey: "sb_publishable_local_test_only" };\n`);
  }
  try {
    const file = join(ROOT, rel);
    if ((await stat(file)).isDirectory()) throw new Error("dir");
    res.writeHead(200, { "content-type": TYPES[extname(file)] || "application/octet-stream", "cache-control": "no-store" });
    res.end(await readFile(file));
  } catch { res.writeHead(404); res.end("Not found"); }
}).listen(SITE_PORT);

// Synthetic accounts and sample progress.
for (const s of SEED) {
  const u = (await db.query("insert into auth.users (email, encrypted_password, email_confirmed_at, raw_user_meta_data) values ($1,$2,now(),$3) returning id", [s.email, hashPw(s.password), JSON.stringify({ display_name: s.name })])).rows[0];
  if (s.role === "admin") await db.query("update public.profiles set role = 'admin' where id = $1", [u.id]);
  if (s.progress) await db.query("insert into public.progress (user_id, data) values ($1, $2)", [u.id, JSON.stringify(s.progress)]);
}
console.log(`Site:      ${SITE_URL}\nStand-in:  ${API_URL}  (outbox: ${API_URL}/__outbox)\nAccounts:  see tests/accounts/seed.mjs`);
