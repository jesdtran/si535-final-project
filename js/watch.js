// "In the courts now": live CourtListener searches for course topics, newest first.
// Nothing here is a curated list or a claim about any case. Each topic is two links that run a
// search on CourtListener when clicked, so results are always current and need no upkeep.
// Topics and queries live in data/watch.json.
import { D, get, hrefOf } from "./data.js?v=62";
import { h } from "./ui.js?v=62";

const CL = "https://www.courtlistener.com/?";
const url = (params) => CL + new URLSearchParams(params).toString().replace(/\+/g, "%20");
// Sort values are CourtListener's own: "dateFiled desc" (newest opinions) and
// "entry_date_filed desc" (newest documents in federal dockets).
export const decisionsUrl = (t) => url({ q: t.q, type: "o", order_by: "dateFiled desc" });
export const filingsUrl = (t) => url({ q: t.q, type: "r", order_by: "entry_date_filed desc" });

export const WATCH_NOTE = "These are live CourtListener searches, sorted newest first. They are not a curated list: results include minor orders and cases that settle, and nobody on the course team has checked them. “Newest decisions” searches published opinions. “Newest filings” searches documents in federal cases that are still moving, but only ones someone has uploaded to CourtListener's RECAP archive, and state courts aren't included.";

const ext = (href, text, label) => h("a", { class: "btn btn-quiet btn-small", href, target: "_blank", rel: "noopener" },
  text, h("span", { class: "visually-hidden" }, ` for ${label} (opens CourtListener in a new tab)`));

export function watchItem(t, { showWeek = false } = {}) {
  const cases = (t.cases || []).map((id) => get("case", id)).filter(Boolean);
  const weeks = (t.modules || []).map((id) => get("module", id)).filter(Boolean);
  return h("li", { class: "watch-item" },
    h("div", { class: "row spread" },
      h("span", { class: "reading-title" }, t.title),
      h("span", { class: "watch-links" }, ext(decisionsUrl(t), "Newest decisions", t.title), ext(filingsUrl(t), "Newest filings", t.title))),
    h("span", { class: "sub" },
      showWeek && weeks.length ? [weeks.map((m, i) => [i ? ", " : "", h("a", { href: hrefOf("module", m.id) }, `Week ${m.week}`)]), cases.length ? " · " : ""] : null,
      cases.length ? ["Course cases: ", cases.map((k, i) => [i ? ", " : "", h("a", { href: hrefOf("case", k.id) }, k.shortName || k.name)])] : null),
    h("span", { class: "sub watch-q" }, "Search: ", h("code", {}, t.q)));
}

export function watchFor(moduleId) {
  return (D.watch || []).filter((t) => !moduleId || t.modules?.includes(moduleId));
}
