// Permission tests for the accounts migration, run against a real Postgres engine (PGlite) as the
// same database roles Supabase's API uses. Synthetic accounts only.
//   npm test   (from tests/accounts, after npm install)
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { makeDb, as, claimsFor } from "./db.mjs";

let db, alpha, beta, admin;
const digest = (uid, answer) => createHash("sha256").update(`lic-sq:${uid}:${answer.trim().toLowerCase().replace(/\s+/g, " ")}`).digest("hex");
const rejects = async (p, re) => { await assert.rejects(p, (e) => { assert.match(e.message, re); return true; }); };

before(async () => {
  db = await makeDb();
  const mk = async (email, name, meta = {}) => (await db.query(
    "insert into auth.users (email, email_confirmed_at, raw_user_meta_data) values ($1, now(), $2) returning id",
    [email, JSON.stringify({ display_name: name, ...meta })])).rows[0].id;
  alpha = await mk("alpha.student@example.com", "Alpha Student");
  beta = await mk("beta.student@example.com", "Beta Student", { role: "admin" }); // a role in metadata must be ignored
  admin = await mk("gsi.admin@example.com", "GSI Admin");
  // First admin, the way the README says: from the SQL editor (database owner), not from the app.
  await db.query("update public.profiles set role = 'admin' where id = $1", [admin]);
  await as(db, claimsFor(alpha), "select public.save_my_progress($1)", [{ attempts: [{ qid: "q1", correct: true }], notes: [{ id: "n1", title: "Alpha's private note" }] }]);
  await as(db, claimsFor(beta), "select public.save_my_progress($1)", [{ attempts: [{ qid: "q2", correct: false }] }]);
});

test("new accounts are students, even if sign-up metadata asks for admin", async () => {
  const r = await db.query("select role from public.profiles where id = $1", [beta]);
  assert.equal(r.rows[0].role, "student");
});

test("anonymous visitors can read nothing and call nothing", async () => {
  await rejects(as(db, null, "select * from public.profiles"), /permission denied/);
  await rejects(as(db, null, "select * from public.progress"), /permission denied/);
  await rejects(as(db, null, "select public.get_my_account()"), /permission denied/);
  await rejects(as(db, null, "select * from public.admin_list_users()"), /permission denied/);
});

test("a student sees only their own profile", async () => {
  const r = await as(db, claimsFor(alpha), "select id from public.profiles");
  assert.deepEqual(r.rows.map((x) => x.id), [alpha]);
  const other = await as(db, claimsFor(alpha), "select * from public.profiles where id = $1", [beta]);
  assert.equal(other.rows.length, 0);
});

test("a student cannot read or overwrite another student's progress", async () => {
  const r = await as(db, claimsFor(alpha), "select user_id from public.progress");
  assert.deepEqual(r.rows.map((x) => x.user_id), [alpha]);
  const upd = await as(db, claimsFor(alpha), "update public.progress set data = '{}' where user_id = $1 returning user_id", [beta]);
  assert.equal(upd.rows.length, 0);
  await rejects(as(db, claimsFor(alpha), "insert into public.progress (user_id, data) values ($1, '{}')", [beta]), /row-level security|duplicate key/);
  const del = await as(db, claimsFor(alpha), "delete from public.progress where user_id = $1 returning user_id", [beta]);
  assert.equal(del.rows.length, 0);
  const still = await db.query("select data from public.progress where user_id = $1", [beta]);
  assert.equal(still.rows[0].data.attempts[0].qid, "q2");
});

test("a student cannot promote themselves or re-enable a disabled account", async () => {
  await rejects(as(db, claimsFor(alpha), "update public.profiles set role = 'admin' where id = $1", [alpha]), /permission denied/);
  await rejects(as(db, claimsFor(alpha), "update public.profiles set disabled = false where id = $1", [alpha]), /permission denied/);
  await rejects(as(db, claimsFor(alpha), "insert into public.profiles (id, role) values (gen_random_uuid(), 'admin')"), /permission denied/);
  const r = await db.query("select role from public.profiles where id = $1", [alpha]);
  assert.equal(r.rows[0].role, "student");
});

test("a student can rename only themselves", async () => {
  const r = await as(db, claimsFor(alpha), "select public.set_display_name('  Alpha S.  ') as n");
  assert.equal(r.rows[0].n, "Alpha S.");
  const sneaky = await as(db, claimsFor(alpha), "update public.profiles set display_name = 'hacked' where id = $1 returning id", [beta]);
  assert.equal(sneaky.rows.length, 0);
  await rejects(as(db, claimsFor(alpha), "select public.set_display_name('')"), /invalid_display_name/);
});

test("a student calling admin functions directly is refused", async () => {
  await rejects(as(db, claimsFor(alpha), "select * from public.admin_list_users()"), /admin_only/);
  await rejects(as(db, claimsFor(alpha), "select public.admin_set_role($1, 'admin')", [alpha]), /admin_only/);
  await rejects(as(db, claimsFor(alpha), "select public.admin_set_disabled($1, true)", [beta]), /admin_only/);
});

test("private tables and helpers are out of reach", async () => {
  await rejects(as(db, claimsFor(alpha), "select * from private.security_answers"), /permission denied/);
  await rejects(as(db, claimsFor(alpha), "select * from private.admin_audit"), /permission denied/);
  await rejects(as(db, claimsFor(alpha), "select private.require_fresh_auth()"), /permission denied/);
});

test("an admin can list users, change roles and disable accounts, but not their own", async () => {
  const list = await as(db, claimsFor(admin), "select email, role, total from public.admin_list_users('student')");
  assert.deepEqual(list.rows.map((x) => x.email).sort(), ["alpha.student@example.com", "beta.student@example.com"]);
  const cols = Object.keys((await as(db, claimsFor(admin), "select * from public.admin_list_users()")).rows[0]);
  assert.ok(!cols.some((c) => /answer|question|password|progress/.test(c)), "admin listing exposes no security-question or progress fields");
  await as(db, claimsFor(admin), "select public.admin_set_role($1, 'admin')", [beta]);
  assert.equal((await db.query("select role from public.profiles where id = $1", [beta])).rows[0].role, "admin");
  await as(db, claimsFor(admin), "select public.admin_set_role($1, 'student')", [beta]);
  await rejects(as(db, claimsFor(admin), "select public.admin_set_role($1, 'student')", [admin]), /cannot_change_own_account/);
  await rejects(as(db, claimsFor(admin), "select public.admin_set_disabled($1, true)", [admin]), /cannot_change_own_account/);
  await rejects(as(db, claimsFor(admin), "select public.admin_set_role($1, 'owner')", [beta]), /invalid_role/);
  const audit = await db.query("select action, detail from private.admin_audit order by id");
  assert.deepEqual(audit.rows.map((a) => a.action + ":" + a.detail), ["set_role:admin", "set_role:student"]);
});

test("an admin cannot read a student's progress", async () => {
  const r = await as(db, claimsFor(admin), "select * from public.progress");
  assert.equal(r.rows.length, 0);
});

test("a disabled account loses access to its data until re-enabled", async () => {
  await as(db, claimsFor(admin), "select public.admin_set_disabled($1, true)", [beta]);
  const acct = await as(db, claimsFor(beta), "select public.get_my_account() as a");
  assert.equal(acct.rows[0].a.disabled, true);
  const prog = await as(db, claimsFor(beta), "select public.get_my_progress() as p");
  assert.equal(prog.rows[0].p, null);
  await rejects(as(db, claimsFor(beta), "select public.save_my_progress('{}')"), /row-level security/);
  await rejects(as(db, claimsFor(beta), "select public.set_display_name('x')"), /not_allowed/);
  await as(db, claimsFor(admin), "select public.admin_set_disabled($1, false)", [beta]);
  const back = await as(db, claimsFor(beta), "select public.get_my_progress() as p");
  assert.equal(back.rows[0].p.data.attempts[0].qid, "q2");
});

test("a disabled admin loses admin powers", async () => {
  const second = (await db.query("insert into auth.users (email, email_confirmed_at) values ('second.admin@example.com', now()) returning id")).rows[0].id;
  await db.query("update public.profiles set role = 'admin' where id = $1", [second]);
  await as(db, claimsFor(admin), "select public.admin_set_disabled($1, true)", [second]);
  await rejects(as(db, claimsFor(second), "select * from public.admin_list_users()"), /admin_only/);
  // They can still see their own row (that's how the app learns the account is disabled), and nothing else.
  const r = await as(db, claimsFor(second), "select id, disabled from public.profiles");
  assert.deepEqual(r.rows, [{ id: second, disabled: true }]);
});

test("security questions need a recent sign-in and are stored only as salted hashes", async () => {
  await rejects(as(db, claimsFor(alpha, "password", 3600), "select public.set_security_question('First course at UMich?', $1)", [digest(alpha, "SI 500")]), /reauthentication_required/);
  await as(db, claimsFor(alpha), "select public.set_security_question('First course at UMich?', $1)", [digest(alpha, "SI 500")]);
  const row = (await db.query("select * from private.security_answers where user_id = $1", [alpha])).rows[0];
  assert.match(row.answer_hash, /^\$2[aby]\$10\$/);
  assert.ok(!row.answer_hash.includes(digest(alpha, "SI 500")));
  await rejects(as(db, claimsFor(alpha), "select public.set_security_question('First course?', 'SI 500')"), /invalid_answer/);
  const acct = (await as(db, claimsFor(alpha), "select public.get_my_account() as a")).rows[0].a;
  assert.equal(acct.security_question, "First course at UMich?");
  assert.ok(!JSON.stringify(acct).includes("$2"), "account info never includes the hash");
});

test("the security question can't be used without a reset-email session", async () => {
  // Signed in normally (password), no reset requested: refused.
  await rejects(as(db, claimsFor(alpha), "select public.recovery_security_question()"), /recovery_link_required/);
  await rejects(as(db, claimsFor(alpha), "select public.verify_security_answer($1)", [digest(alpha, "SI 500")]), /recovery_link_required/);
  // Reset requested, but this session came from a password sign-in, not the email link: still refused.
  await db.query("update auth.users set recovery_sent_at = now() - interval '1 minute' where id = $1", [alpha]);
  await rejects(as(db, claimsFor(alpha, "password"), "select public.verify_security_answer($1)", [digest(alpha, "SI 500")]), /recovery_link_required/);
  // Anonymous callers: refused.
  await rejects(as(db, null, "select public.verify_security_answer($1)", [digest(alpha, "SI 500")]), /permission denied/);
});

test("in a reset-email session, wrong answers are limited and then locked", async () => {
  await db.query("update auth.users set recovery_sent_at = now() - interval '1 minute' where id = $1", [alpha]);
  const link = claimsFor(alpha, "otp");
  const q = await as(db, link, "select public.recovery_security_question() as q");
  assert.equal(q.rows[0].q, "First course at UMich?");
  for (let i = 4; i >= 1; i--) {
    const r = (await as(db, link, "select public.verify_security_answer($1) as r", [digest(alpha, "wrong")])).rows[0].r;
    assert.deepEqual(r, { ok: false, remaining: i });
  }
  const locked = (await as(db, link, "select public.verify_security_answer($1) as r", [digest(alpha, "wrong")])).rows[0].r;
  assert.equal(locked.ok, false); assert.ok(locked.locked_until);
  const stillLocked = (await as(db, link, "select public.verify_security_answer($1) as r", [digest(alpha, "SI 500")])).rows[0].r;
  assert.equal(stillLocked.ok, false, "even the right answer is refused while locked");
  await db.query("update private.security_answers set locked_until = now() - interval '1 second' where user_id = $1", [alpha]);
  const ok = (await as(db, link, "select public.verify_security_answer($1) as r", [digest(alpha, "  si   500 ")])).rows[0].r;
  assert.deepEqual(ok, { ok: true, required: true });
});

test("an old reset request doesn't open the security question", async () => {
  await db.query("update auth.users set recovery_sent_at = now() - interval '2 hours' where id = $1", [alpha]);
  await rejects(as(db, claimsFor(alpha, "otp"), "select public.recovery_security_question()"), /recovery_link_required/);
});

test("removing the security question needs a recent sign-in", async () => {
  await rejects(as(db, claimsFor(alpha, "password", 3600), "select public.remove_security_question()"), /reauthentication_required/);
  await as(db, claimsFor(alpha), "select public.remove_security_question()");
  assert.equal((await db.query("select count(*)::int n from private.security_answers where user_id = $1", [alpha])).rows[0].n, 0);
});

test("deleting an auth user removes their profile, progress and answers", async () => {
  await db.query("delete from auth.users where id = $1", [beta]);
  assert.equal((await db.query("select count(*)::int n from public.profiles where id = $1", [beta])).rows[0].n, 0);
  assert.equal((await db.query("select count(*)::int n from public.progress where user_id = $1", [beta])).rows[0].n, 0);
});
