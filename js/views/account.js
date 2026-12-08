// Account pages: sign in, sign up, confirm email, forgot / reset password, and account settings.
// The pages only ask; the database and Supabase Auth decide (see supabase/migrations).
import { h, kicker, tag, toast, fmtDate } from "../ui.js?v=62";
import * as Au from "../auth.js?v=62";
import { SYNC, syncNow, onSync } from "../sync.js?v=62";

const { A } = Au;
const MIN_PW = 8;

// ---------- small building blocks ----------
function page(kick, title, intro, ...body) {
  return h("div", { class: "page auth-page" },
    h("header", { class: "page-head" }, kicker(kick), h("h1", {}, title), intro ? h("p", { class: "meta" }, intro) : null),
    h("div", { class: "auth-body" }, body));
}
function field(id, label, attrs = {}, hint) {
  const input = h("input", { id, name: id, ...attrs });
  const hintEl = hint ? h("p", { class: "field-hint", id: id + "-hint" }, hint) : null;
  if (hintEl) input.setAttribute("aria-describedby", id + "-hint");
  return { input, el: h("div", { class: "field auth-field" }, h("label", { for: id }, label), input, hintEl) };
}
function passwordField(id, label, autocomplete, hint) {
  const f = field(id, label, { type: "password", autocomplete, required: true, minlength: autocomplete === "new-password" ? MIN_PW : null, spellcheck: "false" }, hint);
  const show = h("button", { type: "button", class: "pw-toggle", "aria-pressed": "false", "aria-controls": id }, "Show");
  show.addEventListener("click", () => {
    const on = f.input.type === "password";
    f.input.type = on ? "text" : "password"; show.textContent = on ? "Hide" : "Show"; show.setAttribute("aria-pressed", String(on));
  });
  const wrap = h("div", { class: "pw-wrap" });
  f.input.replaceWith(wrap);
  wrap.append(f.input, show);
  return f;
}
function message() {
  const el = h("p", { class: "form-msg", role: "alert", hidden: true });
  return {
    el,
    show(kind, text, ...extra) { el.className = `form-msg ${kind}`; el.replaceChildren(text, ...extra); el.hidden = false; },
    hide() { el.hidden = true; el.replaceChildren(); },
  };
}
async function busy(btn, label, fn) {
  const old = btn.textContent; btn.disabled = true; btn.textContent = label;
  try { return await fn(); } finally { if (btn.isConnected) { btn.disabled = false; btn.textContent = old; } }
}
const submit = (text) => h("button", { type: "submit", class: "btn" }, text);
const box = (...kids) => h("section", { class: "auth-box card tone-blue" }, kids);
const nextOf = (route) => Au.safeNext(route.query.get("next") || "/");
const withNext = (path, next) => next && next !== "/" ? `${path}?next=${encodeURIComponent(next)}` : path;
const pwProblem = (pw, again) => pw.length < MIN_PW ? `Use at least ${MIN_PW} characters.` : again != null && pw !== again ? "The two passwords don't match." : null;

function offPage() {
  return page("Accounts", "Accounts aren't set up here", null,
    box(h("p", {}, A.status === "error" && A.error ? A.error : "This copy of the site runs without accounts. Your notes and progress are saved in this browser only."),
      h("p", { class: "muted" }, "Site owners: see README → Accounts to connect Supabase."),
      h("a", { class: "btn btn-quiet", href: "#/" }, "Go to Overview")));
}
const waiting = () => page("Accounts", "Checking your sign-in…", null, box(h("p", { class: "muted" }, "One moment.")));

function notices() {
  const out = [];
  if (A.notice === "disabled") out.push(h("p", { class: "banner" }, "This account has been disabled. If you think that's a mistake, contact the course team."));
  if (A.expired) out.push(h("p", { class: "banner" }, "Your session ended. Sign in again to keep saving your progress to your account."));
  return out;
}

// ---------- sign in ----------
export function renderLogin(route) {
  if (!Au.accountsOn() || A.status === "error") return offPage();
  if (A.status === "loading") return waiting();
  const next = nextOf(route);
  if (A.status === "signedIn") {
    return page("Account", "You're signed in", null, box(
      h("p", {}, "Signed in as ", h("strong", {}, A.account?.display_name || A.user.email), "."),
      h("div", { class: "row" }, h("a", { class: "btn", href: "#" + next }, next === "/" ? "Go to Overview" : "Continue where you were"), h("a", { class: "btn btn-quiet", href: "#/account" }, "Account settings"))));
  }
  const email = field("li-email", "Email", { type: "email", autocomplete: "email", required: true, inputmode: "email", spellcheck: "false" });
  const pw = passwordField("li-password", "Password", "current-password");
  const msg = message();
  const btn = submit("Sign in");
  const form = h("form", { class: "auth-form", novalidate: true }, msg.el, email.el, pw.el,
    h("p", { class: "auth-aside" }, h("a", { href: withNext("#/forgot", next) }, "Forgot your password?")),
    h("div", { class: "row" }, btn));
  form.addEventListener("submit", (e) => {
    e.preventDefault(); msg.hide();
    if (!email.input.value.trim() || !pw.input.value) { msg.show("error", "Enter your email and password."); (email.input.value.trim() ? pw.input : email.input).focus(); return; }
    busy(btn, "Signing in…", async () => {
      try {
        await Au.signIn(email.input.value, pw.input.value);
        Au.clearExpired(); Au.clearNotice();
        toast("Signed in.");
        Au.go(next);
      } catch (err) {
        pw.input.value = "";
        if (err.code === "email_not_confirmed") {
          const again = h("button", { type: "button", class: "linklike" }, "Send the confirmation link again");
          again.addEventListener("click", () => busy(again, "Sending…", async () => {
            try { await Au.resendConfirmation(email.input.value); msg.show("ok", "If that address has an unconfirmed account, a new confirmation link is on its way."); }
            catch (e2) { msg.show("error", Au.explain(e2)); }
          }));
          msg.show("error", Au.explain(err) + " ", again);
        } else msg.show("error", Au.explain(err));
        if (err.code !== "account_disabled") pw.input.focus();
      }
    });
  });
  return page("Account", "Sign in", "Sign in to save your notes and practice history to your account and pick up on any device.",
    notices(), box(form, h("p", { class: "auth-switch" }, "New here? ", h("a", { href: withNext("#/signup", next) }, "Create a student account"))));
}

// ---------- sign up ----------
export function renderSignup(route) {
  if (!Au.accountsOn() || A.status === "error") return offPage();
  if (A.status === "loading") return waiting();
  const next = nextOf(route);
  if (A.status === "signedIn") return renderLogin(route);
  const name = field("su-name", "Your name", { type: "text", autocomplete: "name", required: true, maxlength: 60 }, "Shown on your account page and to course admins.");
  const email = field("su-email", "Email", { type: "email", autocomplete: "email", required: true, inputmode: "email", spellcheck: "false" }, "Use your umich.edu address if you have one.");
  const pw = passwordField("su-password", "Password", "new-password", `At least ${MIN_PW} characters.`);
  const pw2 = passwordField("su-password2", "Confirm password", "new-password");
  const msg = message();
  const btn = submit("Create account");
  const form = h("form", { class: "auth-form", novalidate: true }, msg.el, name.el, email.el, pw.el, pw2.el, h("div", { class: "row" }, btn));
  const wrap = box(form, h("p", { class: "auth-switch" }, "Already have an account? ", h("a", { href: withNext("#/login", next) }, "Sign in")));
  form.addEventListener("submit", (e) => {
    e.preventDefault(); msg.hide();
    const n = name.input.value.trim(), em = email.input.value.trim();
    const problem = !n ? "Enter your name." : !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(em) ? "Enter a valid email address." : pwProblem(pw.input.value, pw2.input.value);
    if (problem) { msg.show("error", problem); return; }
    busy(btn, "Creating account…", async () => {
      try {
        const r = await Au.signUp(n, em, pw.input.value, next);
        if (!r.needsConfirmation) { toast("Account created."); Au.go(Au.takeNext(next)); return; }
        wrap.replaceChildren(checkEmail(em, "confirm"));
        wrap.querySelector("h2").focus();
      } catch (err) { msg.show("error", Au.explain(err)); }
    });
  });
  return page("Account", "Create a student account", "Free for SI 519 students. New accounts are student accounts.", wrap);
}

// The "check your email" panel shown after sign-up or a reset request. Same words for every address.
function checkEmail(email, kind) {
  const msg = message();
  const again = h("button", { type: "button", class: "btn btn-quiet" }, "Send it again");
  again.addEventListener("click", () => busy(again, "Sending…", async () => {
    try { kind === "confirm" ? await Au.resendConfirmation(email) : await Au.sendReset(email); msg.show("ok", "Sent again. Check your inbox and spam folder."); }
    catch (err) { msg.show("error", Au.explain(err)); }
  }));
  return h("div", { class: "check-email" },
    h("h2", { tabindex: "-1" }, "Check your email"),
    kind === "confirm"
      ? h("p", {}, "If ", h("strong", {}, email), " can be used for a new account, we've sent it a link to confirm the address. Open the link to finish signing up. It works once.")
      : h("p", {}, "If an account uses ", h("strong", {}, email), ", we've sent it a link to choose a new password. The link works once and expires after an hour."),
    h("p", { class: "muted" }, "It can take a minute to arrive. Check your spam folder too."),
    msg.el, h("div", { class: "row" }, again, h("a", { class: "btn btn-quiet", href: "#/login" }, "Back to sign in")));
}

// A form to ask for a fresh link, used when a link has expired or was already used.
function freshLinkForm(kind) {
  const email = field(kind + "-again-email", "Email", { type: "email", autocomplete: "email", required: true, inputmode: "email", spellcheck: "false", value: A.user?.email || "" });
  const msg = message();
  const btn = submit(kind === "confirm" ? "Send a new confirmation link" : "Send a new reset link");
  const form = h("form", { class: "auth-form", novalidate: true }, msg.el, email.el, h("div", { class: "row" }, btn));
  const wrap = h("div", {}, form);
  form.addEventListener("submit", (e) => {
    e.preventDefault(); msg.hide();
    const em = email.input.value.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(em)) { msg.show("error", "Enter a valid email address."); return; }
    busy(btn, "Sending…", async () => {
      try { kind === "confirm" ? await Au.resendConfirmation(em) : await Au.sendReset(em); wrap.replaceChildren(checkEmail(em, kind)); wrap.querySelector("h2").focus(); }
      catch (err) { msg.show("error", Au.explain(err)); }
    });
  });
  return wrap;
}

// ---------- confirm email (landing page for the sign-up link) ----------
export function renderVerify() {
  if (!Au.accountsOn() || A.status === "error") return offPage();
  if (A.status === "loading") return waiting();
  const link = Au.pendingLink();
  if (link?.kind === "reset") { Au.go("/reset"); return waiting(); }
  if (link && !link.error) {
    const msg = message();
    const btn = h("button", { type: "button", class: "btn" }, "Confirm my email");
    btn.addEventListener("click", () => busy(btn, "Confirming…", async () => {
      try { await Au.useLink(link); toast("Email confirmed. You're signed in."); Au.go(Au.takeNext("/")); }
      catch (err) { msg.show("error", Au.explain(err)); btn.remove(); window.dispatchEvent(new Event("lic:rerender")); }
    }));
    return page("Account", "Confirm your email", null, box(h("p", {}, "Finish creating your account by confirming this email address."), msg.el, h("div", { class: "row" }, btn)));
  }
  if (link?.error) {
    return page("Account", "This link no longer works", null, box(
      A.status === "signedIn"
        ? [h("p", {}, "This confirmation link has expired or has already been used. Your account is confirmed and you're signed in."), h("a", { class: "btn", href: "#/", onclick: () => Au.dropLink() }, "Go to Overview")]
        : [h("p", {}, "This confirmation link has expired or has already been used. If you already confirmed, just ", h("a", { href: "#/login", onclick: () => Au.dropLink() }, "sign in"), "."),
           h("p", {}, "Otherwise, enter your email and we'll send a new link."), freshLinkForm("confirm")]));
  }
  if (A.status === "signedIn") return page("Account", "Your email is confirmed", null, box(h("p", {}, "You're signed in."), h("a", { class: "btn", href: "#/" }, "Go to Overview")));
  return page("Account", "Confirm your email", null, box(
    h("p", {}, "Open the confirmation link we emailed you. If it has expired, ask for a new one."), freshLinkForm("confirm")));
}

// ---------- forgot password ----------
export function renderForgot(route) {
  if (!Au.accountsOn() || A.status === "error") return offPage();
  const next = nextOf(route);
  const email = field("fp-email", "Email", { type: "email", autocomplete: "email", required: true, inputmode: "email", spellcheck: "false" });
  const msg = message();
  const btn = submit("Send reset link");
  const form = h("form", { class: "auth-form", novalidate: true }, msg.el, email.el, h("div", { class: "row" }, btn));
  const wrap = box(form, h("p", { class: "auth-switch" }, "Remembered it? ", h("a", { href: withNext("#/login", next) }, "Sign in")));
  form.addEventListener("submit", (e) => {
    e.preventDefault(); msg.hide();
    const em = email.input.value.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(em)) { msg.show("error", "Enter a valid email address."); return; }
    busy(btn, "Sending…", async () => {
      try { await Au.sendReset(em, next); wrap.replaceChildren(checkEmail(em, "reset")); wrap.querySelector("h2").focus(); }
      catch (err) { msg.show("error", Au.explain(err)); }
    });
  });
  return page("Account", "Reset your password", "Enter the email you signed up with. We'll send a link to choose a new password.", wrap);
}

// ---------- reset password (landing page for the reset link) ----------
const recovery = { passedFor: null, question: undefined, loadedFor: null };
export function renderReset() {
  if (!Au.accountsOn() || A.status === "error") return offPage();
  if (A.status === "loading") return waiting();
  const link = Au.pendingLink();
  if (link?.kind === "confirm") { Au.go("/verify"); return waiting(); }
  const expired = (lead) => page("Account", "This reset link no longer works", null, box(
    h("p", {}, lead || "This password reset link has expired or has already been used. Each link works once and only for an hour."),
    h("p", {}, "Enter your email and we'll send a new one."), freshLinkForm("reset")));

  if (link && link.error) return expired();
  if (link) {
    const msg = message();
    const btn = h("button", { type: "button", class: "btn" }, "Continue");
    btn.addEventListener("click", () => busy(btn, "Checking the link…", async () => {
      try { await Au.useLink(link); recovery.passedFor = null; recovery.loadedFor = null; window.dispatchEvent(new Event("lic:rerender")); }
      catch (err) { msg.show("error", Au.explain(err)); window.dispatchEvent(new Event("lic:rerender")); }
    }));
    return page("Account", "Reset your password", null, box(h("p", {}, "Continue to choose a new password for your account."), msg.el, h("div", { class: "row" }, btn)));
  }
  if (!(A.status === "signedIn" && Au.inRecovery())) {
    return page("Account", "Reset your password", null, box(
      h("p", {}, "To choose a new password, open the reset link from your email. If you don't have one, or it has expired, request a new link."),
      h("div", { class: "row" }, h("a", { class: "btn", href: "#/forgot" }, "Request a reset link"), A.status === "signedIn" ? h("a", { class: "btn btn-quiet", href: "#/account" }, "Change it in account settings") : null)));
  }

  // The email link was valid. If the student set a security question, ask it before the new password.
  const uid = A.user.id;
  const body = box(h("p", { class: "muted" }, "Checking your account…"));
  const out = page("Account", "Choose a new password", null, body);
  const showPassword = () => body.replaceChildren(newPasswordForm());
  if (recovery.passedFor === uid) { showPassword(); return out; }
  (async () => {
    try {
      if (recovery.loadedFor !== uid) { recovery.question = await Au.rpc("recovery_security_question"); recovery.loadedFor = uid; }
      if (!recovery.question) { recovery.passedFor = uid; showPassword(); return; }
      body.replaceChildren(questionForm(recovery.question, () => { recovery.passedFor = uid; showPassword(); body.querySelector("input")?.focus(); }));
    } catch (err) {
      if (/recovery_link_required/.test(err.message)) out.replaceWith(expired("This reset link has expired. Each link works for an hour."));
      else body.replaceChildren(h("p", { class: "form-msg error" }, Au.explain(err)));
    }
  })();
  return out;
}

function questionForm(question, onPass) {
  const ans = field("rq-answer", question, { type: "text", autocomplete: "off", required: true, spellcheck: "false" }, "Not case-sensitive.");
  const msg = message();
  const btn = submit("Check answer");
  const form = h("form", { class: "auth-form", novalidate: true },
    h("p", {}, "You set a security question for this account. Answer it to continue. This is an extra check after the email link, not a replacement for it."),
    msg.el, ans.el, h("div", { class: "row" }, btn));
  form.addEventListener("submit", (e) => {
    e.preventDefault(); msg.hide();
    if (!ans.input.value.trim()) { msg.show("error", "Enter your answer."); return; }
    busy(btn, "Checking…", async () => {
      try {
        const r = await Au.rpc("verify_security_answer", { answer_digest: await Au.answerDigest(ans.input.value) });
        ans.input.value = "";
        if (r.ok) { onPass(); return; }
        if (r.locked_until) {
          const out = h("button", { type: "button", class: "btn btn-quiet" }, "Sign out");
          out.addEventListener("click", () => Au.signOut().then(() => Au.go("/login")));
          form.replaceChildren(h("p", { class: "form-msg error", role: "alert" }, `Too many wrong answers. You can try again after ${new Date(r.locked_until).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}.`), h("div", { class: "row" }, out));
          return;
        }
        msg.show("error", `That answer doesn't match. ${r.remaining} ${r.remaining === 1 ? "try" : "tries"} left before a 15-minute pause.`);
        ans.input.focus();
      } catch (err) { msg.show("error", Au.explain(err)); }
    });
  });
  return form;
}

function newPasswordForm() {
  const pw = passwordField("np-password", "New password", "new-password", `At least ${MIN_PW} characters.`);
  const pw2 = passwordField("np-password2", "Confirm new password", "new-password");
  const msg = message();
  const btn = submit("Save new password");
  const form = h("form", { class: "auth-form", novalidate: true }, h("p", {}, "Signed in as ", h("strong", {}, A.user.email), "."), msg.el, pw.el, pw2.el, h("div", { class: "row" }, btn));
  form.addEventListener("submit", (e) => {
    e.preventDefault(); msg.hide();
    const problem = pwProblem(pw.input.value, pw2.input.value);
    if (problem) { msg.show("error", problem); return; }
    busy(btn, "Saving…", async () => {
      try { await Au.setNewPassword(pw.input.value); recovery.passedFor = null; toast("Password updated. You're signed in."); Au.go(Au.takeNext("/account")); }
      catch (err) { msg.show("error", Au.explain(err)); }
    });
  });
  return form;
}

// ---------- account settings ----------
const PRESET_QUESTIONS = [
  "What was the name of your first school?",
  "What city were you born in?",
  "What was the make of your first car or bike?",
  "What is the name of a street you grew up on?",
  "What was your childhood nickname?",
];

export function renderAccount() {
  if (!Au.accountsOn() || A.status === "error") return offPage();
  if (A.status === "loading") return waiting();
  if (A.status !== "signedIn") { location.replace("#/login?next=%2Faccount"); return waiting(); }
  const acct = A.account || {};
  const pageEl = page("Account", "Account settings", null,
    profileSection(acct), passwordSection(), questionSection(acct), progressSection(), sessionSection());
  return pageEl;
}

function profileSection(acct) {
  const name = field("ac-name", "Display name", { type: "text", autocomplete: "name", maxlength: 60, required: true, value: acct.display_name || "" });
  const msg = message();
  const btn = submit("Save name");
  const form = h("form", { class: "auth-form", novalidate: true }, msg.el, name.el, h("div", { class: "row" }, btn));
  form.addEventListener("submit", (e) => {
    e.preventDefault(); msg.hide();
    busy(btn, "Saving…", async () => {
      try { const n = await Au.rpc("set_display_name", { new_name: name.input.value }); await Au.refreshAccount(); name.input.value = n; msg.show("ok", "Name saved."); window.dispatchEvent(new Event("lic:account")); }
      catch (err) { msg.show("error", Au.explain(err)); }
    });
  });
  return h("section", { class: "auth-box card tone-blue", "aria-labelledby": "ac-profile" },
    h("h2", { class: "section-title", id: "ac-profile" }, "Profile"),
    h("dl", { class: "acct-facts" },
      h("dt", {}, "Email"), h("dd", {}, A.user.email),
      h("dt", {}, "Role"), h("dd", {}, tag(acct.role === "admin" ? "Admin" : "Student", acct.role === "admin" ? "tag-verified" : "")),
      acct.created_at ? [h("dt", {}, "Member since"), h("dd", {}, new Date(acct.created_at).toLocaleDateString(undefined, { year: "numeric", month: "long", day: "numeric" }))] : null),
    form);
}

function passwordSection() {
  const cur = passwordField("ac-cur", "Current password", "current-password");
  const pw = passwordField("ac-new", "New password", "new-password", `At least ${MIN_PW} characters.`);
  const pw2 = passwordField("ac-new2", "Confirm new password", "new-password");
  const msg = message();
  const btn = submit("Change password");
  const form = h("form", { class: "auth-form", novalidate: true }, msg.el, cur.el, pw.el, pw2.el, h("div", { class: "row" }, btn));
  form.addEventListener("submit", (e) => {
    e.preventDefault(); msg.hide();
    if (!cur.input.value) { msg.show("error", "Enter your current password."); cur.input.focus(); return; }
    const problem = pwProblem(pw.input.value, pw2.input.value);
    if (problem) { msg.show("error", problem); return; }
    busy(btn, "Saving…", async () => {
      try { await Au.changePassword(cur.input.value, pw.input.value); form.reset(); msg.show("ok", "Password changed."); }
      catch (err) { msg.show("error", err.code === "bad_current_password" ? err.message : Au.explain(err)); }
    });
  });
  return h("section", { class: "auth-box card tone-blue", "aria-labelledby": "ac-pw" }, h("h2", { class: "section-title", id: "ac-pw" }, "Password"),
    h("p", { class: "muted" }, "For your security, changing it asks for your current password."), form);
}

function questionSection(acct) {
  const has = !!acct.security_question;
  const sel = h("select", { id: "sq-pick" }, PRESET_QUESTIONS.map((q) => h("option", { value: q, selected: q === acct.security_question }, q)),
    h("option", { value: "__own", selected: has && !PRESET_QUESTIONS.includes(acct.security_question) }, "Write my own question…"));
  const own = field("sq-own", "Your question", { type: "text", maxlength: 200, value: has && !PRESET_QUESTIONS.includes(acct.security_question) ? acct.security_question : "" });
  const showOwn = () => { own.el.hidden = sel.value !== "__own"; };
  sel.addEventListener("change", showOwn); showOwn();
  const ans = field("sq-answer", "Answer", { type: "text", autocomplete: "off", required: true, spellcheck: "false" }, "At least 3 characters. Not case-sensitive. Pick something others can't look up.");
  const cur = passwordField("sq-cur", "Current password", "current-password");
  const msg = message();
  const save = submit(has ? "Update question" : "Save question");
  const remove = has ? h("button", { type: "button", class: "btn btn-danger" }, "Remove question") : null;
  const form = h("form", { class: "auth-form", novalidate: true }, msg.el,
    h("div", { class: "field auth-field" }, h("label", { for: "sq-pick" }, "Question"), sel), own.el, ans.el, cur.el,
    h("div", { class: "row" }, save, remove));
  const confirmPw = async () => {
    if (!cur.input.value) { const e = new Error("Enter your current password."); e.code = "bad_current_password"; throw e; }
    await Au.reauthenticate(cur.input.value);
  };
  form.addEventListener("submit", (e) => {
    e.preventDefault(); msg.hide();
    const q = (sel.value === "__own" ? own.input.value : sel.value).trim();
    if (q.length < 5) { msg.show("error", "Write a question of at least 5 characters."); return; }
    if (ans.input.value.trim().length < 3) { msg.show("error", "Use an answer of at least 3 characters."); return; }
    busy(save, "Saving…", async () => {
      try {
        await confirmPw();
        await Au.rpc("set_security_question", { question: q, answer_digest: await Au.answerDigest(ans.input.value) });
        await Au.refreshAccount(); toast("Security question saved."); window.dispatchEvent(new Event("lic:rerender"));
      } catch (err) { msg.show("error", err.code === "bad_current_password" ? err.message : Au.explain(err)); }
    });
  });
  remove?.addEventListener("click", () => {
    msg.hide();
    busy(remove, "Removing…", async () => {
      try { await confirmPw(); await Au.rpc("remove_security_question"); await Au.refreshAccount(); toast("Security question removed."); window.dispatchEvent(new Event("lic:rerender")); }
      catch (err) { msg.show("error", err.code === "bad_current_password" ? err.message : Au.explain(err)); }
    });
  });
  return h("section", { class: "auth-box card tone-blue", "aria-labelledby": "ac-sq" }, h("h2", { class: "section-title", id: "ac-sq" }, "Security question ", h("span", { class: "muted small" }, "(optional)")),
    h("p", {}, has ? h("span", {}, "Your question: ", h("strong", {}, acct.security_question)) : "You haven't set one."),
    h("p", { class: "muted" }, "If you set one, resetting your password asks it after you open the link we email you. It never replaces that email link, and it can't be used to sign in. We store only a scrambled (hashed) form of your answer; no one, including admins, can read it."),
    h("details", { class: "composer" }, h("summary", {}, has ? "Change or remove your question" : "Set a security question"), form));
}

function progressSection() {
  const status = h("p", { role: "status" });
  const paint = () => {
    const s = SYNC.state;
    status.replaceChildren(
      s === "saved" ? `Saved to your account${SYNC.at ? " · " + fmtDate(SYNC.at) : ""}.` :
      s === "saving" ? "Saving…" : s === "loading" ? "Loading your progress…" :
      s === "offline" ? "You're offline. Changes are kept here and saved when you reconnect." :
      s === "error" ? "Couldn't save just now. We'll try again on your next change." : "Not synced yet.");
  };
  paint();
  onSync(() => { if (status.isConnected) paint(); });
  const btn = h("button", { type: "button", class: "btn btn-quiet" }, "Save now");
  btn.addEventListener("click", () => busy(btn, "Saving…", () => syncNow()));
  return h("section", { class: "auth-box card tone-purple", "aria-labelledby": "ac-prog" }, h("h2", { class: "section-title", id: "ac-prog" }, "Your study progress"),
    h("p", {}, "Your notes, practice history, reviewed items, saved materials, case comparisons and submitted-deadline checkmarks are saved to your account, so you can pick up on another device. Only you can see them. Course admins can't."),
    SYNC.merged ? h("p", { class: "muted" }, "Progress you made in this browser before signing in was added to your account.") : null,
    status, h("div", { class: "row" }, btn));
}

function sessionSection() {
  const out = h("button", { type: "button", class: "btn btn-quiet" }, "Sign out");
  const all = h("button", { type: "button", class: "btn btn-danger" }, "Sign out of all devices");
  out.addEventListener("click", () => busy(out, "Signing out…", async () => { await Au.signOut(); toast("Signed out."); Au.go("/"); }));
  all.addEventListener("click", () => {
    if (!confirm("Sign out of this account on every device and browser?")) return;
    busy(all, "Signing out…", async () => { await Au.signOut({ everywhere: true }); toast("Signed out everywhere."); Au.go("/"); });
  });
  return h("section", { class: "auth-box card tone-gray", "aria-labelledby": "ac-sess" }, h("h2", { class: "section-title", id: "ac-sess" }, "Sign out"),
    h("p", { class: "muted" }, "Signing out removes your notes and progress from this browser. They stay in your account."),
    h("div", { class: "row" }, out, all));
}

