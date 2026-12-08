// Learn: searchable knowledge base (concepts, cases, statutes, glossary) + case comparison.
import { D, get, REL, CITATION_TYPES, neighbors, casesForConcept, conceptsForCase, statutesForCase, modulesFor, search } from "../data.js?v=62";
import * as St from "../store.js?v=62";
import { setQuery } from "../router.js?v=62";
import { readingFor, courtListenerLink, CL_NOTE } from "./readings.js?v=62";
import { h, put, link, linkList, kicker, tag, basisTag, saveButton, reviewToggle, notesPanel, emptyState, select, moduleOptions, areaOptions, announce, toast, plural } from "../ui.js?v=62";

const SECTIONS = [
  { id: "concepts", type: "concept", label: "Concepts" },
  { id: "cases", type: "case", label: "Court Cases" },
  { id: "statutes", type: "statute", label: "Statutes" },
  { id: "glossary", type: "glossary", label: "Glossary" },
];
const secByType = Object.fromEntries(SECTIONS.map((s) => [s.type, s]));

export function renderLearn(route) {
  const sub = route.parts[1] || "concepts";
  if (sub === "compare") return page(route, "compare", renderCompare(route));
  const sec = SECTIONS.find((s) => s.id === sub);
  if (!sec) return page(route, "concepts", h("p", {}, "Unknown section. ", h("a", { href: "#/learn" }, "Go to Learn")));
  const id = route.parts[2];
  if (sec.type === "glossary") return page(route, sub, renderGlossary(route));
  const item = id && get(sec.type, id);
  const split = h("div", { class: `split ${item ? "has-detail" : ""}` });
  put(split, indexPanel(sec, route, item && item.id));
  if (item) { St.visit(sec.type, item.id); put(split, DETAIL[sec.type](item)); }
  else if (id) put(split, h("div", {}, h("h2", {}, "Not found"), h("p", {}, `No ${sec.label.toLowerCase()} entry with that ID.`)));
  else put(split, sectionIntro(sec));
  return page(route, sub, split, !!item);
}

function page(route, current, body, hasDetail = false) {
  const counts = { concepts: D.concepts.length, cases: D.cases.length, statutes: D.statutes.length, glossary: D.glossary.length };
  const q = route.query.get("q");
  const keep = q ? `?q=${encodeURIComponent(q)}` : "";
  return h("div", { class: "page" },
    h("header", { class: "page-head" }, kicker("Knowledge base"), hasDetail ? h("p", { class: "h1-like" }, h("a", { href: `#/learn/${current}` }, "Learn")) : h("h1", {}, "Learn"),
      h("p", { class: "meta" }, "Concepts, court cases, statutes, and terms from SI 519, linked to each other and to the modules.")),
    h("nav", { class: "subnav", "aria-label": "Learn sections" },
      SECTIONS.map((s) => h("a", { href: `#/learn/${s.id}${keep}`, "aria-current": current === s.id ? "page" : null }, s.label, " ", h("span", { class: "count" }, `(${counts[s.id]})`))),
      h("a", { href: "#/learn/compare", "aria-current": current === "compare" ? "page" : null }, "Compare cases", St.S.compare.length ? h("span", { class: "count" }, ` (${St.S.compare.length} selected)`) : null)),
    body);
}

// ---------- index (search + filters + list) ----------
function filtered(sec, f) {
  let items = Object.values(D.byType[sec.type]);
  if (f.q) { const hits = new Set(search(f.q, [sec.type]).map((r) => r.id)); items = items.filter((x) => hits.has(x.id)); if (f.q) items.sort((a, b) => [...hits].indexOf(a.id) - [...hits].indexOf(b.id)); }
  if (f.area) items = items.filter((x) => (x.areas || []).includes(f.area));
  if (f.module) items = items.filter((x) => (x.modules || []).includes(f.module));
  if (f.concept && sec.type === "case") { const ok = new Set(casesForConcept(f.concept)); items = items.filter((x) => ok.has(x.id)); }
  if (f.concept && sec.type === "statute") { const c = get("concept", f.concept); items = items.filter((x) => c.statutes.includes(x.id)); }
  if (f.case && sec.type === "concept") { const ok = new Set(conceptsForCase(f.case)); items = items.filter((x) => ok.has(x.id)); }
  if (f.case && sec.type === "statute") { const ok = new Set(statutesForCase(f.case)); items = items.filter((x) => ok.has(x.id)); }
  if (sec.type === "case" && !f.q) items.sort((a, b) => get("module", a.modules[0]).order - get("module", b.modules[0]).order);
  return items;
}

function indexPanel(sec, route, currentId) {
  const f = Object.fromEntries(["q", "area", "module", "concept", "case"].map((k) => [k, route.query.get(k) || ""]));
  const listEl = h("ul", { class: "index-list", id: "learn-list" });
  const status = h("p", { class: "muted", style: "font-size:.85rem;margin:.4rem 0", "aria-live": "polite" });
  const other = h("p", { style: "font-size:.85rem" });
  const qs = () => { const p = new URLSearchParams(); for (const [k, v] of Object.entries(f)) if (v) p.set(k, v); const s = p.toString(); return s ? "?" + s : ""; };
  const paint = () => {
    const items = filtered(sec, f);
    listEl.replaceChildren(...items.map((x) => h("li", {}, h("a", { href: `#/learn/${sec.id}/${x.id}${qs()}`, "aria-current": x.id === currentId ? "page" : null },
      h("span", { class: "t" }, sec.type === "case" ? x.shortName : sec.type === "statute" ? x.citation : x.name),
      h("span", { class: "s" }, sec.type === "case" ? `${x.citation}${x.verified === "opinion" ? " · opinion verified" : ""}` : sec.type === "statute" ? x.name : (x.areas || []).map((a) => get("area", a).name).join(", "))))));
    if (!items.length) put(listEl, h("li", { class: "empty" }, "Nothing matches these filters."));
    status.textContent = `${plural(items.length, "result")}`;
    other.replaceChildren();
    if (f.q) {
      const elsewhere = SECTIONS.filter((s) => s.type !== sec.type).map((s) => [s, search(f.q, [s.type]).length]).filter(([, n]) => n);
      if (elsewhere.length) other.append("Also matches in: ", ...elsewhere.flatMap(([s, n], i) => [i ? " · " : "", h("a", { href: `#/learn/${s.id}?q=${encodeURIComponent(f.q)}` }, `${s.label} (${n})`)]));
    }
  };
  const set = (k, v) => { f[k] = v; setQuery({ [k]: v }); paint(); };
  const qIn = h("input", { type: "search", id: "learn-q", value: f.q, placeholder: `Search ${sec.label.toLowerCase()}…`, autocomplete: "off" });
  qIn.addEventListener("input", () => set("q", qIn.value.trim()));
  const filters = h("div", { class: "filters", style: "grid-template-columns:1fr" },
    h("div", { class: "field" }, h("label", { for: "learn-q" }, "Keyword"), qIn),
    select("learn-area", "Area of law", areaOptions(), f.area, (v) => set("area", v)),
    select("learn-module", "Module", moduleOptions(), f.module, (v) => set("module", v)),
    sec.type !== "concept" ? select("learn-concept", "Concept", [["", "Any concept"], ...D.concepts.map((c) => [c.id, c.name])], f.concept, (v) => set("concept", v)) : null,
    sec.type !== "case" ? select("learn-case", "Case", [["", "Any case"], ...D.cases.map((c) => [c.id, c.shortName])], f.case, (v) => set("case", v)) : null);
  paint();
  return h("div", { class: "split-index", role: "search", "aria-label": `Search ${sec.label}` }, filters, status, other, listEl);
}

function sectionIntro(sec) {
  const text = {
    concept: "Core ideas that recur across the course. Each concept page separates what comes from the course materials from explanations written for this app.",
    case: "Every case in the course materials. Cases whose holdings were checked against an opinion supplied with the readings are marked; the rest follow the lecture slides and are flagged.",
    statute: "The statutes and constitutional provisions the course relies on, summarized in plain language with links to the authoritative text.",
  }[sec.type];
  const recent = St.S.recent.filter((r) => r.type === sec.type).slice(0, 5);
  return h("div", {}, h("h2", { style: "margin-top:0" }, sec.label), h("p", { class: "prose" }, text),
    h("p", { class: "muted" }, "Choose an item from the list, or narrow it with search and filters."),
    recent.length ? [h("h3", {}, "Recently viewed"), h("ul", {}, recent.map((r) => h("li", {}, link(r.type, r.id))))] : null);
}

// ---------- detail pages ----------
const block = (title, basis, ...content) => h("section", { class: "block" }, h("div", { class: "block-head" }, h("h2", { class: "section-title" }, title), basis ? basisTag(basis) : null), ...content);
const listOf = (arr) => h("ul", {}, arr.map((t) => h("li", {}, t)));

function actions(type, id, extra) {
  const file = type === "case" ? readingFor(id) : null;
  // Without a course file, the opinion is offered from CourtListener instead.
  // A direct link (CourtListener, then Justia/CanLII) beats a CourtListener search.
  const k = type === "case" && !file ? get("case", id) : null;
  const cl = !k ? null : k.courtListener?.kind === "opinion" || !k.opinionUrl ? courtListenerLink(k, "btn")
    : h("a", { class: "btn", href: k.opinionUrl, target: "_blank", rel: "noopener" }, k.opinionUrlLabel, h("span", { class: "visually-hidden" }, " (opens in a new tab)"));
  return h("div", { class: "actions" }, file ? h("a", { class: "btn", href: `#/readings/${file.id}` }, file.kind === "case" ? "Read the opinion" : "Read the course reading") : cl,
    saveButton(type, id), reviewToggle(`${type}:${id}`, "Mark as reviewed"), extra || null,
    h("a", { class: "btn btn-quiet", href: `#/connections?focus=${type}:${id}` }, "See connections"));
}

function relationList(id, types) {
  const ns = neighbors(id, types);
  if (!ns.length) return null;
  return h("ul", { class: "rule-list" }, ns.map((n) => {
    const e = n.edge;
    const s = n.direction === "out";
    const me = h("strong", {}, titleText(id)); const other = link(n.type, n.id);
    return h("li", {}, h("span", { class: "rel-type" }, REL[e.type].label), " ", basisTag(e.basis === "opinion" ? "opinion" : "course"), h("br"),
      s ? [me, ` ${REL[e.type].label} `, other] : [other, ` ${REL[e.type].label} `, me],
      e.note ? h("span", { class: "sub" }, e.note) : null);
  }));
}
const titleText = (id) => { for (const t of ["case", "concept", "statute", "principle"]) { const x = get(t, id); if (x) return t === "case" ? x.shortName : x.name; } return id; };

function practiceLink(filterKey, id) {
  const n = D.practice.filter((q) => (filterKey === "concept" ? q.conceptIds : q.caseIds).includes(id)).length;
  return n ? h("p", {}, h("a", { href: `#/practice?${filterKey}=${id}` }, `Practice ${plural(n, "question")} on this`)) : h("p", { class: "muted" }, "No practice questions are linked to this yet.");
}

const DETAIL = {
  concept(c) {
    const cases = casesForConcept(c.id);
    return h("article", { class: "detail" },
      h("a", { href: "#/learn/concepts", class: "back-link" }, "← All concepts"),
      h("header", { class: "page-head" }, kicker(`Concept · ${c.areas.map((a) => get("area", a).name).join(" · ")}`), h("h1", {}, c.name), actions("concept", c.id)),
      h("p", { class: "muted", style: "font-size:.86rem" }, "Labels show where content comes from: ", basisTag("course"), " is drawn from the slides, readings, or statutes; ", basisTag("supplementary"), " was written for this app to explain the course material."),
      block("Definition", "course", h("p", { class: "lede" }, c.definition)),
      block("Explanation", "supplementary", h("p", {}, c.explanation)),
      block("Purpose", "supplementary", h("p", {}, c.purpose)),
      block("How it works", "supplementary", h("ol", {}, c.howItWorks.map((t) => h("li", {}, t)))),
      c.framework ? block(`Test or framework: ${c.framework.name}`, "course", h("ol", {}, c.framework.steps.map((t) => h("li", {}, t)))) : null,
      block("Limitations & exceptions", "course", listOf(c.limitations)),
      block("Examples", "course", listOf(c.examples)),
      block("Common misconceptions", "supplementary", c.misconceptions.map((m) => h("div", { class: "misconception" }, h("p", { class: "wrong" }, h("strong", {}, "Misconception: "), m.wrong), h("p", { class: "right" }, h("strong", {}, "Better: "), m.right)))),
      block("Cases", null, cases.length ? h("ul", { class: "rule-list" }, cases.map((id) => { const k = get("case", id); return h("li", {}, link("case", id, k.name), " ", basisTag(k.verified), h("span", { class: "sub" }, k.holding)); })) : h("p", { class: "muted" }, "None linked.")),
      block("Related concepts & principles", null, relationList(c.id, ["related"]) || h("p", { class: "muted" }, "None linked.")),
      block("Statutes & provisions", null, h("p", {}, linkList("statute", c.statutes, "None."))),
      block("Modules", null, h("p", {}, linkList("module", c.modules))),
      block("Sources", null, listOf(c.sources)),
      block("Practice", null, practiceLink("concept", c.id)),
      notesPanel("concept", c.id, c.modules[0]));
  },

  case(k) {
    const verified = k.verified === "opinion";
    const field = (label, val, basis) => val ? block(label, basis, Array.isArray(val) ? listOf(val) : h("p", {}, val)) : null;
    const notCovered = (label) => block(label, null, h("p", { class: "muted" }, "Not covered in the course materials for this case."));
    const cmpBtn = h("button", { type: "button", class: "btn btn-quiet", "aria-pressed": String(St.S.compare.includes(k.id)) });
    const paintCmp = () => { const on = St.S.compare.includes(k.id); cmpBtn.textContent = on ? "✓ Selected for comparison" : "Add to comparison"; cmpBtn.setAttribute("aria-pressed", String(on)); };
    cmpBtn.addEventListener("click", () => {
      const on = St.toggleCompare(k.id); paintCmp();
      const n = St.S.compare.length;
      announce(on ? (n === 2 ? "Two cases selected. Open Compare cases to see them side by side." : "Selected. Choose one more case to compare.") : "Removed from comparison.");
      if (on && n === 2) toast("Two cases selected. Open Compare cases.");
      document.querySelector('.subnav a[href="#/learn/compare"]')?.replaceChildren("Compare cases", h("span", { class: "count" }, n ? ` (${n} selected)` : ""));
    });
    paintCmp();
    const rel = relationList(k.id, CITATION_TYPES.concat(["related"]));
    return h("article", { class: "detail" },
      h("a", { href: "#/learn/cases", class: "back-link" }, "← All cases"),
      h("header", { class: "page-head" },
        kicker(`Court case · ${k.role === "assigned" ? "Assigned reading" : "Lecture example"}`),
        h("h1", {}, k.name),
        h("dl", { class: "dl", style: "margin-top:.6rem" }, h("dt", {}, "Citation"), h("dd", {}, k.citation), h("dt", {}, "Court"), h("dd", {}, k.court), k.year ? [h("dt", {}, "Year"), h("dd", {}, String(k.year))] : null, h("dt", {}, "Outcome"), h("dd", {}, k.outcome)),
        h("div", { class: "row" }, basisTag(k.verified)),
        actions("case", k.id, cmpBtn)),
      verified ? null : h("p", { class: "flag-note" }, "The opinion for this case was not among the supplied readings. This page follows the course slides. Details the slides don't cover, such as procedural history, are left out rather than guessed."),
      field("Facts", k.facts, "course"),
      k.proceduralHistory ? field("Procedural history", k.proceduralHistory, "course") : notCovered("Procedural history"),
      field("Legal question", k.issue, "course"),
      k.governingLaw ? field("Governing law", k.governingLaw, "course") : null,
      field("Holding", k.holding, verified ? "opinion" : "slides"),
      k.holdingSecondary ? field("Holding as taught in a later module", k.holdingSecondary, "slides") : null,
      field("Reasoning", k.reasoning, "course"),
      field("Significance", k.significance, "supplementary"),
      field("Course relevance", k.courseRelevance, "supplementary"),
      field("Nuances & common misreadings", k.nuances, "supplementary"),
      block("Related concepts", null, h("p", {}, linkList("concept", conceptsForCase(k.id), "No concept page links to this case yet."))),
      block("Related cases", null, rel || h("p", { class: "muted" }, "No case-to-case relationship is recorded. Relationships are added only when a supplied opinion shows one or the course compares the cases."),
        h("p", { class: "muted", style: "font-size:.85rem" }, "A citation does not necessarily mean the citing court agreed with the cited case.")),
      block("Statutes", null, h("p", {}, linkList("statute", statutesForCase(k.id), "None linked."))),
      block("Modules", null, h("p", {}, linkList("module", k.modules))),
      block("Source & original opinion", null,
        h("p", {}, `Course source: ${k.source}`),
        readingFor(k.id) ? h("p", {}, h("a", { href: `#/readings/${readingFor(k.id).id}` }, "Read the course file in this app")) : null,
        k.opinionUrl ? h("p", {}, h("a", { href: k.opinionUrl, target: "_blank", rel: "noopener" }, k.opinionUrlLabel, h("span", { class: "visually-hidden" }, " (opens in a new tab)"))) : null,
        k.courtListener ? h("p", {}, courtListenerLink(k, "")) : null,
        !k.opinionUrl && !k.courtListener ? h("p", { class: "muted" }, k.opinionNote || "No reliable link available.") : null,
        k.courtListener ? h("p", { class: "muted", style: "font-size:.85rem" }, CL_NOTE,
          k.courtListener.kind === "search" ? " This link opens a search, not the opinion itself, because a direct link couldn't be confirmed. Check that the result matches the court and year above." : "") : null),
      block("Practice", null, practiceLink("case", k.id)),
      notesPanel("case", k.id, k.modules[0]));
  },

  statute(s) {
    const concepts = D.concepts.filter((c) => c.statutes.includes(s.id)).map((c) => c.id);
    const cases = [...new Set(concepts.flatMap(casesForConcept))];
    return h("article", { class: "detail" },
      h("a", { href: "#/learn/statutes", class: "back-link" }, "← All statutes"),
      h("header", { class: "page-head" }, kicker(`Statute · ${s.areas.map((a) => get("area", a).name).join(" · ")}`), h("h1", {}, s.name), h("p", { class: "meta" }, s.citation), actions("statute", s.id)),
      h("p", { class: "flag-note" }, s.textNote),
      block("Purpose", "course", h("p", { class: "lede" }, s.purpose)),
      block("Key provisions (paraphrased)", "course", listOf(s.provisions)),
      block("Explanation", "supplementary", h("p", {}, s.explanation)),
      block("Concepts", null, h("p", {}, linkList("concept", concepts, "None linked."))),
      block("Cases", null, h("p", {}, linkList("case", cases, "None linked."))),
      block("Modules", null, h("p", {}, linkList("module", s.modules))),
      block("Authoritative text", null, h("p", {}, h("a", { href: s.url, target: "_blank", rel: "noopener" }, `Read ${s.citation}`, h("span", { class: "visually-hidden" }, " (opens in a new tab)")))),
      notesPanel("statute", s.id, s.modules[0]));
  },
};

// ---------- glossary ----------
function renderGlossary(route) {
  const f = { q: route.query.get("q") || "", module: route.query.get("module") || "" };
  const focus = route.query.get("term");
  const listEl = h("div");
  const status = h("p", { class: "muted", "aria-live": "polite" });
  const paint = () => {
    const ql = f.q.toLowerCase();
    const items = D.glossary.filter((g) => (!ql || (g.term + " " + g.definition).toLowerCase().includes(ql)) && (!f.module || g.modules.includes(f.module)));
    status.textContent = plural(items.length, "term");
    const groups = {};
    for (const g of items) (groups[g.term[0].toUpperCase()] ||= []).push(g);
    const conceptLink = (g) => {
      if (!g.conceptId) return null;
      const isP = g.conceptId.startsWith("p-");
      const target = get(isP ? "principle" : "concept", g.conceptId);
      if (!target) return null;
      return [h("a", { href: isP ? `#/connections?focus=principle:${g.conceptId}` : `#/learn/concepts/${g.conceptId}` }, `Go to ${isP ? "principle" : "concept"}: ${target.name}`), " · "];
    };
    const entry = (g) => [
      h("dt", { id: `g-${g.id}`, class: g.id === focus ? "hit" : null, tabindex: "-1" }, g.term),
      h("dd", {}, g.definition, h("span", { class: "sub" }, conceptLink(g), "Introduced in ", linkList("module", g.modules))),
    ];
    listEl.replaceChildren(...Object.entries(groups).map(([L, gs]) => h("section", {}, h("h2", { class: "letter" }, L), h("dl", { class: "glossary-list" }, gs.map(entry)))));
    if (!items.length) put(listEl, emptyState("No terms match.", "Try a shorter keyword."));
  };
  const qIn = h("input", { type: "search", id: "gl-q", value: f.q, placeholder: "Search terms and definitions…" });
  qIn.addEventListener("input", () => { f.q = qIn.value.trim(); setQuery({ q: f.q }); paint(); });
  paint();
  if (focus) setTimeout(() => { const el = document.getElementById(`g-${focus}`); el?.scrollIntoView({ block: "center" }); el?.focus(); }, 60);
  return h("div", {}, h("div", { class: "filters", role: "search", "aria-label": "Search glossary" },
    h("div", { class: "field" }, h("label", { for: "gl-q" }, "Keyword"), qIn),
    select("gl-module", "Module", moduleOptions(), f.module, (v) => { f.module = v; setQuery({ module: v }); paint(); })), status, listEl);
}

// ---------- comparison ----------
function renderCompare(route) {
  let a = route.query.get("a") || St.S.compare[0] || "";
  let b = route.query.get("b") || St.S.compare[1] || "";
  const opts = [["", "Choose a case…"], ...D.cases.map((c) => [c.id, `${c.shortName} (${c.citation})`])];
  const out = h("div");
  const paint = () => {
    out.replaceChildren();
    const A = get("case", a), B = get("case", b);
    if (!A || !B || a === b) {
      put(out, emptyState(a && a === b ? "Pick two different cases." : "Pick two cases to compare.", "You can also use “Add to comparison” on any case page. Your selection is saved."));
      const sugg = D.modules.filter((m) => m.comparison?.caseIds?.length === 2);
      put(out, h("h2", { class: "section-title" }, "Comparisons from the course"), h("ul", { class: "rule-list" }, sugg.map((m) => h("li", {}, h("a", { href: `#/learn/compare?a=${m.comparison.caseIds[0]}&b=${m.comparison.caseIds[1]}` }, m.comparison.title), h("span", { class: "sub" }, `Week ${m.week}`)))));
      return;
    }
    St.S.compare = [a, b]; St.save();
    const cA = conceptsForCase(a), cB = conceptsForCase(b);
    const shared = cA.filter((x) => cB.includes(x));
    const direct = (D.edgesOf[a] || []).filter((e) => (e.source === a && e.target === b) || (e.source === b && e.target === a));
    const v = (x, f) => x[f] || h("span", { class: "muted" }, "Not covered in the course materials.");
    const rows = [
      ["Citation & court", (x) => `${x.citation} · ${x.court}`],
      ["Facts", (x) => x.facts], ["Legal question", (x) => x.issue], ["Governing law", (x) => v(x, "governingLaw")],
      ["Holding", (x) => [x.holding, " ", basisTag(x.verified)]], ["Reasoning", (x) => h("ul", {}, x.reasoning.map((t) => h("li", {}, t)))],
      ["Significance", (x) => v(x, "significance")], ["Outcome", (x) => x.outcome],
    ];
    const diffs = [];
    if (A.outcomeType !== B.outcomeType) diffs.push(`Opposite results on the main question: ${A.shortName}: ${A.outcome}; ${B.shortName}: ${B.outcome}.`);
    if (A.court !== B.court) diffs.push(`Different courts: ${A.court} vs. ${B.court}.`);
    if (A.year && B.year && A.year !== B.year) diffs.push(`Decided ${Math.abs(A.year - B.year)} years apart (${A.year} and ${B.year}).`);
    const onlyA = cA.filter((x) => !cB.includes(x)), onlyB = cB.filter((x) => !cA.includes(x));
    if (onlyA.length) diffs.push([`Concepts only ${A.shortName} illustrates: `, linkList("concept", onlyA)]);
    if (onlyB.length) diffs.push([`Concepts only ${B.shortName} illustrates: `, linkList("concept", onlyB)]);
    if (A.verified !== B.verified) diffs.push("One case's holding was checked against a supplied opinion; the other follows the slides.");
    const courseCmp = D.modules.find((m) => m.comparison?.caseIds?.includes(a) && m.comparison.caseIds.includes(b));
    put(out, 
      h("div", { class: "table-wrap" }, h("table", { class: "compare-table" },
        h("caption", {}, `${A.shortName} compared with ${B.shortName}`),
        h("thead", {}, h("tr", {}, h("th", { scope: "col" }, "Aspect"), h("th", { scope: "col" }, link("case", a, A.name)), h("th", { scope: "col" }, link("case", b, B.name)))),
        h("tbody", {}, rows.map(([label, f]) => h("tr", {}, h("th", { scope: "row" }, label), h("td", {}, f(A)), h("td", {}, f(B))))))),
      h("h2", { class: "section-title" }, "Shared concepts"),
      h("p", {}, shared.length ? linkList("concept", shared) : h("span", { class: "muted" }, "These cases don't illustrate a common concept page.")),
      h("h2", { class: "section-title" }, "Key differences"),
      diffs.length ? h("ul", {}, diffs.map((d) => h("li", {}, d))) : h("p", { class: "muted" }, "No structural differences detected; compare the reasoning above."),
      h("p", { class: "muted", style: "font-size:.85rem" }, "Differences above are computed from the case records (outcome, court, year, linked concepts). They are prompts for your own analysis, not legal conclusions."),
      h("h2", { class: "section-title" }, "Direct relationship"),
      direct.length ? h("ul", { class: "rule-list" }, direct.map((e) => h("li", {}, h("span", { class: "rel-type" }, REL[e.type].label), " ", basisTag(e.basis === "opinion" ? "opinion" : "course"), h("br"), `${titleText(e.source)} ${REL[e.type].label} ${titleText(e.target)}`, h("span", { class: "sub" }, e.note || "")))) : h("p", { class: "muted" }, "No direct citation between these cases is recorded in the supplied opinions."),
      courseCmp ? [h("h2", { class: "section-title" }, "The course's comparison"), h("p", {}, "Week ", courseCmp.week, " compares these cases in a table: ", h("a", { href: `#/modules/${courseCmp.id}?part=comparison` }, courseCmp.comparison.title), ".")] : null);
  };
  const pick = (which) => (val) => { if (which === "a") a = val; else b = val; setQuery({ a, b }); paint(); };
  const swap = h("button", { type: "button", class: "btn btn-quiet" }, "Swap");
  swap.addEventListener("click", () => { [a, b] = [b, a]; document.getElementById("cmp-a").value = a; document.getElementById("cmp-b").value = b; setQuery({ a, b }); paint(); });
  const clear = h("button", { type: "button", class: "btn btn-quiet" }, "Clear selection");
  clear.addEventListener("click", () => { a = b = ""; St.S.compare = []; St.save(); document.getElementById("cmp-a").value = ""; document.getElementById("cmp-b").value = ""; setQuery({ a: "", b: "" }); paint(); announce("Comparison cleared."); });
  paint();
  return h("div", {}, h("h2", { style: "margin-top:0" }, "Compare two cases"),
    h("div", { class: "filters" }, select("cmp-a", "First case", opts, a, pick("a")), select("cmp-b", "Second case", opts, b, pick("b")), h("div", { class: "row" }, swap, clear)), out);
}
