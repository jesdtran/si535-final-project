// Entry point: loads data, routes hash URLs to views, and wires the shell.
import { loadData, D } from "./data.js?v=62";
import { S, save, storageOK } from "./store.js?v=62";
import { h, cardify } from "./ui.js?v=62";
import { parseRoute } from "./router.js?v=62";
import { renderOverview } from "./views/overview.js?v=62";
import { renderModules } from "./views/modules.js?v=62";
import { renderLearn } from "./views/learn.js?v=62";
import { renderConnections } from "./views/connections.js?v=62";
import { renderPractice } from "./views/practice.js?v=62";
import { renderNotes } from "./views/notes.js?v=62";
import { renderAbout } from "./views/about.js?v=62";
import { renderReadings } from "./views/readings.js?v=62";
import { renderSyllabus } from "./views/syllabus.js?v=62";
import { renderAssignment } from "./views/assignments.js?v=62";
import { initQuickNote } from "./quicknote.js?v=62";
import { A, initAuth, onAuth, accountsOn, isAdmin, currentRoute, signOut, go } from "./auth.js?v=62";
import "./sync.js?v=62";
import { renderLogin, renderSignup, renderVerify, renderForgot, renderReset, renderAccount } from "./views/account.js?v=62";
import { renderAdmin } from "./views/admin.js?v=62";

const view = document.getElementById("view");
const main = document.getElementById("main");

const ROUTES = { "": renderOverview, syllabus: renderSyllabus, modules: renderModules, learn: renderLearn, connections: renderConnections, practice: renderPractice, notes: renderNotes, about: renderAbout, readings: renderReadings, assignments: renderAssignment,
  login: renderLogin, signup: renderSignup, verify: renderVerify, forgot: renderForgot, reset: renderReset, account: renderAccount, admin: renderAdmin };
const AUTH_PAGES = new Set(["login", "signup", "verify", "forgot", "reset"]);

let lastPath = null;
function render() {
  const route = parseRoute();
  const tab = route.parts[0] || "";
  // Drop empty notes created with "New note" and never written, unless it's the one open now.
  const openNote = tab === "notes" ? route.parts[1] : null;
  const empty = S.notes.filter((n) => n.id !== openNote && !n.attach && n.title === "Untitled note" && !n.body.trim());
  if (empty.length && !route.query.get("new")) { S.notes = S.notes.filter((n) => !empty.includes(n)); save(); }
  const fn = ROUTES[tab];
  let node;
  try {
    node = fn ? fn(route) : h("div", { class: "page" }, h("h1", {}, "Page not found"), h("p", {}, h("a", { href: "#/" }, "Go to Overview")));
  } catch (err) {
    console.error(err);
    node = h("div", { class: "page" }, h("h1", {}, "Something went wrong"), h("p", {}, "This page could not be displayed. ", h("a", { href: "#/" }, "Return to Overview.")));
  }
  view.replaceChildren(node);
  cardify(node);
  if (A.expired && !AUTH_PAGES.has(tab)) view.prepend(h("p", { class: "banner" }, "Your session ended. ", h("a", { href: `#/login?next=${encodeURIComponent(currentRoute())}` }, "Sign in again"), " to keep saving your progress to your account."));
  if (!storageOK()) view.prepend(h("p", { class: "banner" }, "Your browser is blocking local storage, so progress and notes won't be saved after you close this page."));
  // Tab state in the sidebar.
  paintAccountNav(tab);
  document.querySelectorAll(".nav-list a, .sidebar-foot a").forEach((a) => {
    const on = a.dataset.tab === ({ assignments: "syllabus", signup: "login", forgot: "login", reset: "login", verify: "login" }[tab] || tab || "overview");
    if (on) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current");
  });
  const h1 = view.querySelector("h1");
  document.title = (h1 ? h1.textContent + " · " : "") + "Intellectual Property and Information Law";
  const path = route.parts.join("/");
  if (path !== lastPath) {
    if (lastPath !== null) { (h1 || main).setAttribute("tabindex", "-1"); (h1 || main).focus({ preventScroll: true }); window.scrollTo(0, 0); }
    lastPath = path;
  }
  closeMenu();
}

// ---- account area in the sidebar ----
const accountNav = document.getElementById("account-nav");
function paintAccountNav(tab = parseRoute().parts[0] || "") {
  if (!accountsOn()) { accountNav.hidden = true; return; }
  accountNav.hidden = false;
  const next = AUTH_PAGES.has(tab) ? "" : `?next=${encodeURIComponent(currentRoute())}`;
  if (A.status === "signedIn") {
    const out = h("button", { type: "button", class: "linklike" }, "Sign out");
    out.addEventListener("click", async () => { out.disabled = true; await signOut(); go("/"); });
    accountNav.replaceChildren(
      h("p", { class: "acct-who" }, h("span", { class: "muted" }, "Signed in as "), h("strong", {}, A.account?.display_name || A.user.email)),
      h("ul", { class: "acct-links" },
        h("li", {}, h("a", { href: "#/account", "data-tab": "account" }, "Account settings")),
        isAdmin() ? h("li", {}, h("a", { href: "#/admin", "data-tab": "admin" }, "Manage users")) : null,
        h("li", {}, out)));
  } else if (A.status === "signedOut") {
    accountNav.replaceChildren(h("ul", { class: "acct-links" },
      h("li", {}, h("a", { href: `#/login${next}`, "data-tab": "login", class: "acct-signin" }, "Sign in")),
      h("li", {}, h("a", { href: `#/signup${next}`, "data-tab": "signup" }, "Create an account"))));
  } else accountNav.replaceChildren(h("p", { class: "muted" }, A.status === "error" ? "Accounts unavailable" : "Checking sign-in…"));
}

// Re-render the page only when who is signed in (or their role/status) changes, not on every token refresh.
let authSig = null;
onAuth(() => {
  const sig = [A.status, A.user?.id, A.account?.role, A.account?.disabled, A.account?.display_name, A.expired].join("|");
  paintAccountNav();
  if (sig !== authSig && dataReady) render();
  authSig = sig;
});
window.addEventListener("lic:account", () => paintAccountNav());

// ---- shell: mobile menu & theme ----
const menuBtn = document.getElementById("menu-toggle");
const nav = document.getElementById("primary-nav");
function closeMenu() { menuBtn.setAttribute("aria-expanded", "false"); nav.classList.remove("open"); }
menuBtn.addEventListener("click", () => {
  const open = menuBtn.getAttribute("aria-expanded") !== "true";
  menuBtn.setAttribute("aria-expanded", String(open)); nav.classList.toggle("open", open);
});
document.addEventListener("keydown", (e) => { if (e.key === "Escape" && nav.classList.contains("open")) { closeMenu(); menuBtn.focus(); } });

// On small screens the header is pinned to the top; share its height so other pinned bars
// (like the schedule's week rail) sit just below it.
const sidebarEl = document.getElementById("sidebar");
function measureHeader() {
  if (nav.classList.contains("open")) return;
  const pinned = matchMedia("(max-width: 860px)").matches;
  document.documentElement.style.setProperty("--header-h", pinned ? `${sidebarEl.offsetHeight}px` : "0px");
}
window.addEventListener("resize", measureHeader);
measureHeader();

// Static, app-authored SVG icons for the theme button (monitor = system, sun = light, moon = dark).
const THEME_ICONS = {
  system: `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8M12 16v4"/></svg>`,
  light: `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>`,
  dark: `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/></svg>`,
};
const themeBtn = document.getElementById("theme-toggle");
function paintTheme() {
  if (S.theme === "light" || S.theme === "dark") document.documentElement.dataset.theme = S.theme; else delete document.documentElement.dataset.theme;
  const mode = ["light", "dark"].includes(S.theme) ? S.theme : "system";
  const next = { system: "light", light: "dark", dark: "system" }[mode];
  const label = `Theme: ${mode}. Switch to ${next}.`;
  themeBtn.innerHTML = THEME_ICONS[mode];
  themeBtn.setAttribute("aria-label", label);
  themeBtn.title = label;
}
themeBtn.addEventListener("click", () => {
  S.theme = { system: "light", light: "dark", dark: "system" }[S.theme] || "system"; save(); paintTheme();
});
paintTheme();

// Views sometimes re-render part of a page (practice feedback, filters); card those parts too.
new MutationObserver(() => cardify(view.firstElementChild)).observe(view, { childList: true, subtree: true });

let dataReady = false;
initAuth();   // reads any email link from the address bar before the first render
loadData().then(() => {
  dataReady = true;
  window.addEventListener("hashchange", render);
  window.addEventListener("lic:rerender", render);
  initQuickNote();
  render();
}).catch((err) => {
  console.error(err);
  view.replaceChildren(h("div", { class: "page" }, h("h1", {}, "Course data didn't load"),
    h("p", {}, "This site reads its content from the data folder, which browsers block when a page is opened directly from disk. Serve the folder over HTTP instead (for example, run ", h("code", {}, "python3 -m http.server"), " in the project folder) or use the published GitHub Pages site."),
    h("p", { class: "muted" }, String(err.message || err))));
});

