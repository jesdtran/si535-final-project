// Admin: find users, see account status, change roles, disable or re-enable accounts.
// Every action is an admin_* database function that checks the caller is an active admin, so
// opening this page (or editing browser storage) without the admin role gets nothing.
import { h, kicker, tag, toast, fmtDate } from "../ui.js?v=62";
import * as Au from "../auth.js?v=62";

const { A } = Au;
const PAGE = 25;
const state = { q: "", skip: 0 };

const head = (...rest) => h("header", { class: "page-head" }, kicker("Course admin"), h("h1", {}, "Manage users"), ...rest);
const denied = (why) => h("div", { class: "page auth-page" }, head(), h("section", { class: "auth-box card tone-blue" },
  h("p", {}, why || "This page is for course admins. Your account doesn't have access."), h("a", { class: "btn btn-quiet", href: "#/" }, "Go to Overview")));

export function renderAdmin(route) {
  if (!Au.accountsOn() || A.status === "error") return denied("Accounts aren't set up on this copy of the site.");
  if (A.status === "loading") return h("div", { class: "page" }, head(), h("p", { class: "muted" }, "Checking your sign-in…"));
  if (A.status !== "signedIn") { location.replace("#/login?next=" + encodeURIComponent("/admin")); return h("div", { class: "page" }); }
  if (!Au.isAdmin()) return denied();

  state.q = route.query.get("q") || state.q;
  const search = h("input", { type: "search", id: "adm-q", value: state.q, placeholder: "Name or email", autocomplete: "off", spellcheck: "false" });
  const form = h("form", { class: "adm-search", role: "search" },
    h("div", { class: "field" }, h("label", { for: "adm-q" }, "Find users"), search),
    h("button", { type: "submit", class: "btn" }, "Search"));
  const summary = h("p", { class: "muted", role: "status" }, "Loading users…");
  const results = h("div", { class: "adm-results" });
  const pager = h("div", { class: "row adm-pager" });

  async function load() {
    summary.textContent = "Loading users…";
    try {
      const rows = await Au.rpc("admin_list_users", { search: state.q, max_rows: PAGE, skip: state.skip });
      const total = rows[0]?.total ?? 0;
      summary.textContent = total ? `${total} ${total === 1 ? "account" : "accounts"}${state.q ? ` matching “${state.q}”` : ""} · showing ${state.skip + 1}–${state.skip + rows.length}` : state.q ? `No accounts match “${state.q}”.` : "No accounts yet.";
      results.replaceChildren(rows.length ? table(rows) : "");
      pager.replaceChildren(
        state.skip > 0 ? btn("Previous", () => { state.skip = Math.max(0, state.skip - PAGE); load(); }) : "",
        state.skip + rows.length < total ? btn("Next", () => { state.skip += PAGE; load(); }) : "");
    } catch (err) {
      if (/admin_only/.test(err.message)) { results.closest(".page")?.replaceWith(denied()); return; }
      summary.textContent = Au.explain(err);
    }
  }
  form.addEventListener("submit", (e) => { e.preventDefault(); state.q = search.value.trim(); state.skip = 0; load(); });
  load();

  return h("div", { class: "page adm-page" },
    head(h("p", { class: "meta" }, "Find accounts, check their status, change roles and disable or re-enable accounts. Students' notes, progress and security answers aren't visible here.")),
    h("section", { class: "auth-box adm-box card tone-blue" }, form, summary, results, pager));
}

const btn = (text, fn, cls = "btn btn-quiet btn-small") => { const b = h("button", { type: "button", class: cls }, text); b.addEventListener("click", fn); return b; };

function status(u) {
  if (u.disabled) return tag("Disabled", "tag-flag");
  if (!u.email_confirmed_at) return tag("Email not confirmed", "");
  return tag("Active", "tag-verified");
}

function table(rows) {
  const me = A.user.id;
  return h("table", { class: "adm-table" },
    h("caption", { class: "visually-hidden" }, "Accounts"),
    h("thead", {}, h("tr", {}, ["Name", "Email", "Role", "Status", "Joined", "Last sign-in", "Account"].map((c) => h("th", { scope: "col" }, c)))),
    h("tbody", {}, rows.map((u) => row(u, u.id === me))));
}

function row(u, self) {
  const roleSel = h("select", { "aria-label": `Role for ${u.email}`, disabled: self || null },
    h("option", { value: "student", selected: u.role === "student" }, "Student"),
    h("option", { value: "admin", selected: u.role === "admin" }, "Admin"));
  roleSel.addEventListener("change", async () => {
    const to = roleSel.value;
    if (!confirm(`Make ${u.email} ${to === "admin" ? "an admin" : "a student"}?`)) { roleSel.value = u.role; return; }
    roleSel.disabled = true;
    try { await Au.rpc("admin_set_role", { target: u.id, new_role: to }); u.role = to; toast(`${u.email} is now ${to === "admin" ? "an admin" : "a student"}.`); }
    catch (err) { roleSel.value = u.role; toast(Au.explain(err)); }
    finally { roleSel.disabled = false; }
  });
  const statusCell = h("td", { "data-label": "Status" }, status(u));
  const toggle = self ? h("span", { class: "muted" }, "This is you")
    : btn(u.disabled ? "Enable" : "Disable", async () => {
      const to = !u.disabled;
      if (!confirm(to ? `Disable ${u.email}? They'll be signed out and can't use their account until it's re-enabled.` : `Re-enable ${u.email}?`)) return;
      toggle.disabled = true;
      try {
        await Au.rpc("admin_set_disabled", { target: u.id, value: to });
        u.disabled = to; statusCell.replaceChildren(status(u));
        toggle.textContent = to ? "Enable" : "Disable"; toggle.className = to ? "btn btn-quiet btn-small" : "btn btn-danger btn-small";
        toast(to ? `${u.email} is disabled.` : `${u.email} is enabled.`);
      } catch (err) { toast(Au.explain(err)); }
      finally { toggle.disabled = false; }
    }, u.disabled ? "btn btn-quiet btn-small" : "btn btn-danger btn-small");
  return h("tr", {},
    h("th", { scope: "row", "data-label": "Name" }, u.display_name || h("span", { class: "muted" }, "(no name)"), self ? h("span", { class: "muted" }, " (you)") : null),
    h("td", { "data-label": "Email" }, h("span", { class: "adm-email" }, u.email)),
    h("td", { "data-label": "Role" }, roleSel),
    statusCell,
    h("td", { "data-label": "Joined" }, u.created_at ? new Date(u.created_at).toLocaleDateString() : "—"),
    h("td", { "data-label": "Last sign-in" }, u.last_sign_in_at ? fmtDate(u.last_sign_in_at) : "Never"),
    h("td", { "data-label": "Account" }, toggle));
}
