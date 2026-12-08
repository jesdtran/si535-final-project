// Modules: chronological list + module detail.
import { syllabusForModule } from "./syllabus.js?v=62";
import { D, get, materialsOf } from "../data.js?v=62";
import * as St from "../store.js?v=62";
import { watchFor, watchItem, WATCH_NOTE } from "../watch.js?v=62";
import { h, put, link, linkList, kicker, tag, basisTag, progressBar, saveButton, reviewToggle, reviewButton, notesPanel, emptyState, plural } from "../ui.js?v=62";

export function moduleProgress(m) {
  const mats = materialsOf(m);
  return { done: mats.filter((x) => St.isReviewed(x.key)).length, total: mats.length };
}

function indexList(currentId) {
  const items = [];
  const nonMods = D.course.nonModules || [];
  for (const m of D.modules) {
    // Insert non-module weeks (e.g., Thanksgiving) in order.
    for (const nm of nonMods) if (Number(nm.week) < Number(m.week) && !nm._placed) { items.push(h("li", { class: "muted" }, h("span", { class: "t", style: "padding:.5rem .4rem;display:block" }, `Week ${nm.week}: ${nm.title}`))); nm._placed = true; }
    const p = moduleProgress(m);
    items.push(h("li", {}, h("a", { href: `#/modules/${m.id}`, "aria-current": m.id === currentId ? "page" : null },
      h("span", { class: "s" }, `Week ${m.week}`), h("span", { class: "t" }, m.title),
      h("span", { class: "s" }, p.done ? `${p.done} of ${p.total} reviewed` : `${p.total} materials`))));
  }
  for (const nm of nonMods) if (!nm._placed) items.push(h("li", { class: "muted" }, h("span", { class: "t", style: "padding:.5rem .4rem;display:block" }, `Week ${nm.week}: ${nm.title}`)));
  nonMods.forEach((nm) => delete nm._placed);
  return h("nav", { class: "split-index", "aria-label": "Modules" }, h("p", { class: "kicker" }, "Course schedule"), h("ul", { class: "index-list" }, items));
}

export function renderModules(route) {
  const id = route.parts[1];
  const m = id && get("module", id);
  const wrap = h("div", { class: `page split ${m ? "has-detail" : ""}` });
  put(wrap, indexList(m && m.id));
  if (!m) {
    if (id) put(wrap, h("div", {}, h("h1", {}, "Module not found"), h("p", {}, h("a", { href: "#/modules" }, "Back to all modules"))));
    else put(wrap, courseIntro());
    return wrap;
  }
  St.visit("module", m.id);
  put(wrap, moduleDetail(m, route));
  const target = route.query.get("section") != null ? `section-${route.query.get("section")}` : route.query.get("part");
  if (target) setTimeout(() => document.getElementById(target)?.scrollIntoView({ block: "start" }), 50);
  return wrap;
}

function courseIntro() {
  const c = D.course;
  return h("div", { class: "detail" },
    h("header", { class: "page-head" }, kicker(`${c.code} · ${c.term}`), h("h1", {}, "Modules"), h("p", { class: "meta" }, c.title)),
    h("p", { class: "lede" }, "Each module follows a week of the course in order. Open one to see its objective, reading notes, concepts, cases, statutes, practice, and your notes."),
    h("h2", { class: "section-title" }, "The question running through the course"),
    h("p", { class: "prose" }, c.recurringQuestion),
    h("h2", { class: "section-title" }, "All modules"),
    h("ul", { class: "rule-list" }, D.modules.map((m) => {
      const p = moduleProgress(m);
      return h("li", {}, h("div", { class: "row spread" }, h("a", { href: `#/modules/${m.id}` }, `Week ${m.week}: ${m.title}`), h("span", { class: "muted" }, p.done ? `${p.done}/${p.total} reviewed` : "")), h("span", { class: "sub" }, m.summary));
    })));
}

function moduleDetail(m, route) {
  const p = moduleProgress(m);
  const progressSlot = h("div", {}, progressBar(p.done, p.total, `Module progress for Week ${m.week}`));
  const refresh = () => { const q = moduleProgress(m); progressSlot.replaceChildren(progressBar(q.done, q.total, `Module progress for Week ${m.week}`)); };
  const rt = (key, label) => reviewToggle(key, label, refresh);
  // "Reviewed" sits at the end of each section, where a student finishes reading it.
  const reviewFoot = (toggle) => h("div", { class: "review-foot" }, toggle);
  const areas = (m.areas || []).map((a) => get("area", a)?.name).filter(Boolean);

  const el = h("article", { class: "detail" },
    h("a", { href: "#/modules", class: "back-link" }, "← All modules"),
    h("header", { class: "page-head" },
      kicker(`Week ${m.week}${areas.length ? " · " + areas.join(" · ") : ""}`),
      h("h1", {}, m.title),
      h("p", { class: "lede", style: "margin-top:.5rem" }, m.question),
      h("div", { class: "actions" }, saveButton("module", m.id), h("a", { class: "btn btn-quiet", href: `#/practice?module=${m.id}` }, `Practice (${m.practiceIds.length})`), h("a", { class: "btn btn-quiet", href: `#/connections?focus=module:${m.id}` }, "See connections"))),
    h("h2", { class: "section-title" }, "Overview"),
    h("p", { class: "prose" }, m.summary),
    h("h3", {}, "Learning objective"),
    h("p", { class: "prose" }, m.objective),
    h("h2", { class: "section-title" }, "From the syllabus"),
    syllabusForModule(m),
    h("h2", { class: "section-title" }, "Your progress"),
    progressSlot,
    h("p", { class: "muted", style: "font-size:.88rem" }, "Mark each item reviewed when you've worked through it. Concepts and cases count in every module that covers them."),
    h("ul", { class: "rule-list" }, materialsOf(m).map((x) => h("li", { class: "material" }, h("span", { class: "kind" }, x.kind), h("a", { href: x.href }, x.label), reviewButton(x.key, refresh)))),
  );

  // Reading notes
  put(el, h("h2", { class: "section-title" }, "Reading notes"));
  m.sections.forEach((s, i) => put(el, h("section", { class: "reading-section", id: `section-${i}`, tabindex: "-1" },
    h("h3", {}, s.heading),
    (s.paragraphs || []).map((t) => h("p", {}, t)),
    s.points ? [s.pointsLabel ? h("p", { class: "label" }, s.pointsLabel) : null, h("ul", {}, s.points.map((t) => h("li", {}, t)))] : null,
    reviewFoot(reviewButton(`m:${m.id}:section:${i}`, refresh)))));

  // Concepts, terms
  put(el, h("h2", { class: "section-title" }, "Key concepts"));
  if (m.conceptIds.length) put(el, h("ul", { class: "rule-list" }, m.conceptIds.map((cid) => { const c = get("concept", cid); return h("li", {}, link("concept", cid), h("span", { class: "sub" }, c.definition)); })));
  else put(el, h("p", { class: "muted" }, "This module has no concept page yet. Its key terms are below."));
  put(el, h("h3", {}, "Key terms"),
    h("dl", { class: "glossary-list" }, m.glossaryIds.map((gid) => { const g = get("glossary", gid); return [h("dt", {}, g.conceptId && get("concept", g.conceptId) ? h("a", { href: `#/learn/concepts/${g.conceptId}` }, g.term) : g.term), h("dd", {}, g.definition)]; })));

  // Cases & statutes
  put(el, h("h2", { class: "section-title" }, "Cases"));
  if (m.caseIds.length) put(el, h("ul", { class: "rule-list" }, m.caseIds.map((cid) => { const c = get("case", cid); return h("li", {}, h("div", { class: "row spread" }, h("span", {}, link("case", cid, c.name), " ", h("span", { class: "muted" }, c.citation)), basisTag(c.verified)), h("span", { class: "sub" }, c.holding)); })));
  else put(el, h("p", { class: "muted" }, "No cases are assigned in this module's materials."));
  put(el, h("h2", { class: "section-title" }, "Statutes & provisions"));
  if (m.statuteIds.length) put(el, h("ul", { class: "rule-list" }, m.statuteIds.map((sid) => { const s = get("statute", sid); return h("li", {}, h("a", { href: `#/learn/statutes/${sid}` }, `${s.citation}: ${s.name}`), h("span", { class: "sub" }, s.purpose)); })));
  else put(el, h("p", { class: "muted" }, "None identified for this module."));

  // Comparison
  if (m.comparison) {
    const c = m.comparison;
    put(el, h("section", { id: "comparison", tabindex: "-1" },
      h("div", { class: "block-head" }, h("h2", { class: "section-title" }, `Comparison: ${c.title}`)),
      h("div", { class: "table-wrap" }, h("table", {},
        h("thead", {}, h("tr", {}, h("th", { scope: "col" }, c.rowHeader || ""), c.columns.map((col) => h("th", { scope: "col" }, col)))),
        h("tbody", {}, c.rows.map((r) => h("tr", {}, h("th", { scope: "row" }, r[0]), r.slice(1).map((v) => h("td", {}, v))))))),
      c.prompt ? h("p", { class: "prose", style: "margin-top:1rem" }, h("strong", {}, "Think about it: "), c.prompt) : null,
      c.answer ? h("details", { class: "prose" }, h("summary", {}, "Show the course's answer"), h("p", {}, c.answer)) : null,
      c.caseIds?.length === 2 ? h("p", {}, h("a", { href: `#/learn/compare?a=${c.caseIds[0]}&b=${c.caseIds[1]}` }, "Open these cases in the comparison tool")) : null,
      h("p", { class: "muted", style: "font-size:.85rem" }, `Source: ${c.source}`),
      reviewFoot(reviewButton(`m:${m.id}:comparison`, refresh))));
  }

  // Exercises
  if (m.exercises.length) {
    put(el, h("h2", { class: "section-title" }, "Practice exercises"));
    for (const ex of m.exercises) {
      put(el, h("section", { class: "exercise", id: `exercise-${ex.id}`, tabindex: "-1" },
        h("h3", { style: "margin:0" }, ex.title),
        ex.fictional ? tag("Fictional scenario") : null,
        h("p", { class: "scenario", style: "margin-top:.5rem" }, ex.scenario),
        h("p", {}, h("strong", {}, ex.prompt)),
        ex.factChanges?.length ? h("details", {}, h("summary", {}, "What if the facts change?"), h("ul", {}, ex.factChanges.map((f) => h("li", {}, h("strong", {}, f.change), " ", f.effect)))) : null,
        ex.model ? h("details", {}, h("summary", {}, "Show a model analysis"),
          h("h4", {}, "Relevant facts"), h("ul", {}, ex.model.relevantFacts.map((t) => h("li", {}, t))),
          h("h4", {}, "Arguments"), ex.model.arguments.map((a) => [h("p", { class: "label" }, a.side), h("ul", {}, a.points.map((t) => h("li", {}, t)))]),
          h("h4", {}, "Uncertainty"), h("p", {}, ex.model.uncertainty),
          h("h4", {}, "Takeaway"), h("p", {}, ex.model.takeaway)) : null,
        h("p", { class: "muted", style: "font-size:.85rem" }, `Source: ${ex.source}`),
        reviewFoot(reviewButton(`m:${m.id}:exercise:${ex.id}`, refresh))));
    }
  }

  // Quick review
  put(el, h("h2", { class: "section-title" }, "Quick review"),
    h("p", {}, `${plural(m.practiceIds.length, "practice question")} for this module. `, h("a", { href: `#/practice?module=${m.id}` }, "Practice this module")),
    m.flashcards.length ? h("details", {}, h("summary", {}, `Flashcards (${m.flashcards.length})`), h("ul", { class: "flashcards" }, m.flashcards.map((f) => h("li", {}, h("details", {}, h("summary", {}, f.front), h("p", {}, f.back)))))) : null);

  // Sources & connections
  put(el, h("h2", { class: "section-title" }, "Readings & sources"),
    h("ul", { class: "rule-list" }, m.sources.map((s) => h("li", {}, s.title, h("span", { class: "sub" }, s.detail)))),
    h("p", { class: "muted", style: "font-size:.88rem" }, "Course readings live on the course site. This app links to public sources and summarizes; it does not reproduce assigned readings."));

  const topics = watchFor(m.id);
  if (topics.length) put(el, h("h2", { class: "section-title" }, "In the courts now"),
    h("p", {}, "Follow new and ongoing cases on this week's topics. Each link runs a fresh CourtListener search, newest first."),
    h("ul", { class: "rule-list reading-list" }, topics.map((t) => watchItem(t))),
    h("p", { class: "muted", style: "font-size:.88rem" }, WATCH_NOTE, " ", h("a", { href: "#/readings" }, "All topics on the Readings page"), "."));

  put(el, h("h2", { class: "section-title" }, "Connections"),
    m.related.length ? h("ul", { class: "rule-list" }, m.related.map((r) => h("li", {}, link("module", r.id), h("span", { class: "sub" }, r.why)))) : null,
    h("nav", { class: "row spread", "aria-label": "Previous and next module", style: "margin-top:1rem" },
      m.prev ? h("a", { href: `#/modules/${m.prev}` }, `← Week ${get("module", m.prev).week}: ${get("module", m.prev).title}`) : h("span", {}),
      m.next ? h("a", { href: `#/modules/${m.next}` }, `Week ${get("module", m.next).week}: ${get("module", m.next).title} →`) : h("span", {})));

  put(el, notesPanel("module", m.id, m.id));
  return el;
}
