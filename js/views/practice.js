// Practice: filtered question sets with per-option feedback and a saved history.
import { D, get, QTYPE } from "../data.js?v=62";
import * as St from "../store.js?v=62";
import { setQuery } from "../router.js?v=62";
import { h, put, kicker, select, moduleOptions, areaOptions, linkList, announce, plural, emptyState, fmtDate, link } from "../ui.js?v=62";

const session = { sig: null, order: [], pos: 0, answers: {} }; // answers: qid -> chosen index (this visit)

function pool(f) {
  const missed = new Set(St.missedIds());
  return D.practice.filter((q) =>
    (!f.module || q.module === f.module) &&
    (!f.area || get("module", q.module).areas.includes(f.area)) &&
    (!f.concept || q.conceptIds.includes(f.concept)) &&
    (!f.case || q.caseIds.includes(f.case)) &&
    (!f.type || q.type === f.type) &&
    (!f.missed || missed.has(q.id)));
}

export function renderPractice(route) {
  const f = Object.fromEntries(["module", "area", "concept", "case", "type", "missed"].map((k) => [k, route.query.get(k) || ""]));
  const sig = JSON.stringify(f);
  if (session.sig !== sig) { session.sig = sig; session.order = pool(f).map((q) => q.id); session.pos = 0; session.answers = {}; }

  const setF = (k, v) => { setQuery({ [k]: v }); window.dispatchEvent(new Event("lic:rerender")); };
  const missedCount = St.missedIds().length;
  const filters = h("div", { class: "filters", role: "group", "aria-label": "Filter practice questions" },
    select("pq-module", "Module", moduleOptions(), f.module, (v) => setF("module", v)),
    select("pq-area", "Area of law", areaOptions(), f.area, (v) => setF("area", v)),
    select("pq-concept", "Concept", [["", "Any concept"], ...D.concepts.map((c) => [c.id, c.name])], f.concept, (v) => setF("concept", v)),
    select("pq-case", "Case", [["", "Any case"], ...D.cases.filter((c) => D.practice.some((q) => q.caseIds.includes(c.id))).map((c) => [c.id, c.shortName])], f.case, (v) => setF("case", v)),
    select("pq-type", "Question type", [["", "All types"], ...Object.entries(QTYPE)], f.type, (v) => setF("type", v)),
    h("div", { class: "field" }, h("span", { class: "label", id: "pq-missed-l" }, "History"),
      (() => { const id = "pq-missed"; const box = h("input", { type: "checkbox", id, checked: !!f.missed, disabled: !missedCount && !f.missed }); box.addEventListener("change", () => setF("missed", box.checked ? "1" : "")); return h("label", { class: "check", for: id }, box, h("span", {}, `Only missed (${missedCount})`)); })()));

  const main = h("div");
  const side = h("aside", { "aria-label": "Practice session and history" });
  const pageEl = h("div", { class: "page" },
    h("header", { class: "page-head" }, kicker("Check your understanding"), h("h1", {}, "Practice"),
      h("p", { class: "meta" }, `${D.practice.length} multiple-choice questions drawn from the course materials. Feedback explains why each answer choice is right or wrong.`)),
    filters, h("div", { class: "practice-layout" }, main, side));

  const paintSide = () => {
    side.replaceChildren();
    const latest = St.latestAttempts();
    const inSet = session.order.filter((id) => latest[id]);
    put(side, h("h2", { class: "section-title", style: "margin-top:0" }, "This set"),
      h("p", {}, `${plural(session.order.length, "question")}. `, `${inSet.filter((id) => latest[id].correct).length} right and ${inSet.filter((id) => !latest[id].correct).length} missed on your latest tries.`));
    const shuffle = h("button", { type: "button", class: "btn btn-quiet" }, "Shuffle order");
    shuffle.addEventListener("click", () => { for (let i = session.order.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [session.order[i], session.order[j]] = [session.order[j], session.order[i]]; } session.pos = 0; session.answers = {}; paintQ(); paintSide(); announce("Questions shuffled."); });
    put(side, h("div", { class: "row" }, shuffle));
    put(side, h("h2", { class: "section-title" }, "Recent answers"));
    const recent = [...St.S.attempts].reverse().slice(0, 8);
    put(side, recent.length ? h("ul", { class: "rule-list history-list" }, recent.map((a) => {
      const q = D.practice.find((x) => x.id === a.qid);
      return h("li", {}, h("strong", {}, a.correct ? "Right" : "Missed"), ` · Week ${get("module", q.module).week}, ${QTYPE[q.type]}`, h("span", { class: "sub" }, `${q.question.slice(0, 80)}${q.question.length > 80 ? "…" : ""} · ${fmtDate(a.at)}`));
    })) : h("p", { class: "muted" }, "Your answers will appear here."));
    put(side, h("p", { class: "muted", style: "font-size:.82rem" }, "A correct answer shows recall of one point, not mastery of a topic. Hypotheticals in particular can support more than one argument."));
  };

  const paintQ = () => {
    main.replaceChildren();
    if (!session.order.length) {
      put(main, emptyState(f.missed ? "No missed questions match these filters." : "No questions match these filters.", "Try removing a filter.", h("a", { href: "#/practice" }, "Clear all filters")));
      return;
    }
    if (session.pos >= session.order.length) {
      const latest = St.latestAttempts();
      const ok = session.order.filter((id) => latest[id]?.correct).length;
      const again = h("button", { type: "button", class: "btn" }, "Start this set again");
      again.addEventListener("click", () => { session.pos = 0; session.answers = {}; paintQ(); });
      put(main, h("h2", { tabindex: "-1", id: "set-done" }, "End of this set"), h("p", {}, `${ok} of ${session.order.length} right on your latest attempts.`),
        h("div", { class: "row" }, again, St.missedIds().length ? h("a", { class: "btn btn-quiet", href: "#/practice?missed=1" }, "Review missed questions") : null, h("a", { class: "btn btn-quiet", href: "#/" }, "Back to Overview")));
      setTimeout(() => document.getElementById("set-done")?.focus(), 0);
      return;
    }
    put(main, questionView(D.practice.find((q) => q.id === session.order[session.pos])));
  };

  function questionView(q) {
    const m = get("module", q.module);
    const chosen = session.answers[q.id];
    const answered = chosen != null;
    const name = `opt-${q.id}`;
    const fs = h("fieldset", { class: "options" }, h("legend", { class: "stem" }, q.question),
      q.options.map((o, i) => {
        const input = h("input", { type: "radio", name, id: `${name}-${i}`, value: String(i), checked: chosen === i, disabled: answered });
        input.addEventListener("change", () => (submit.disabled = false));
        const cls = answered ? (o.correct ? "is-correct" : i === chosen ? "is-wrong" : "") : "";
        return h("label", { class: `option ${cls}`, for: `${name}-${i}` }, input, h("span", { class: "txt" }, o.text),
          answered && (o.correct || i === chosen) ? h("span", { class: "verdict" }, o.correct ? "Correct answer" : "Your answer") : null);
      }));
    const submit = h("button", { type: "submit", class: "btn", disabled: true }, "Check answer");
    const form = h("form", { class: "question" },
      h("p", { class: "kicker" }, `Question ${session.pos + 1} of ${session.order.length} · Week ${m.week} · ${QTYPE[q.type]}`),
      q.scenario ? h("p", { class: "scenario" }, q.scenario) : null, fs, answered ? null : h("div", { class: "row" }, submit));
    form.addEventListener("submit", (e) => {
      e.preventDefault();
      const sel = form.querySelector(`input[name="${name}"]:checked`);
      if (!sel) return;
      const i = Number(sel.value);
      session.answers[q.id] = i;
      St.recordAttempt(q.id, i, !!q.options[i].correct);
      paintQ(); paintSide();
      const fb = document.getElementById("fb-head"); fb?.focus();
      announce(q.options[i].correct ? "Correct." : "Not quite. See the explanation.");
    });
    if (!answered) return form;

    const right = q.options.find((o) => o.correct);
    const mine = q.options[chosen];
    const ok = !!mine.correct;
    const next = h("button", { type: "button", class: "btn" }, session.pos + 1 < session.order.length ? "Next question" : "Finish set");
    next.addEventListener("click", () => { session.pos++; paintQ(); paintSide(); (main.querySelector("input[type=radio]") || main.querySelector("h2"))?.focus(); });
    const retry = h("button", { type: "button", class: "btn btn-quiet" }, "Try this question again");
    retry.addEventListener("click", () => { delete session.answers[q.id]; paintQ(); main.querySelector("input")?.focus(); });
    const fb = h("section", { class: "feedback", "aria-labelledby": "fb-head" },
      h("p", { class: `result ${ok ? "ok" : "bad"}`, id: "fb-head", tabindex: "-1" }, ok ? "✓ Correct" : "✗ Not quite"),
      h("h3", {}, "Why the correct answer is right"), h("p", {}, right.feedback || q.explanation),
      ok ? null : [h("h3", {}, "Why your answer isn't right"), h("p", {}, mine.feedback || "No note was written for this specific choice. Compare it with the reasoning above.")],
      right.feedback && right.feedback !== q.explanation ? [h("h3", {}, "Course explanation"), h("p", {}, q.explanation)] : null,
      q.open ? h("p", { class: "flag-note" }, "This hypothetical is open to argument. The marked answer is the strongest one under the course materials, not a settled legal outcome.") : null,
      h("h3", {}, "Review"),
      h("ul", {},
        q.conceptIds.length ? h("li", {}, "Concepts: ", linkList("concept", q.conceptIds)) : null,
        q.caseIds.length ? h("li", {}, "Cases: ", linkList("case", q.caseIds)) : null,
        q.statuteIds.length ? h("li", {}, "Statutes: ", linkList("statute", q.statuteIds)) : null,
        h("li", {}, "Module: ", link("module", q.module))),
      h("p", { class: "muted", style: "font-size:.85rem" }, `Source: ${q.source}`),
      h("div", { class: "row" }, next, retry));
    return h("div", {}, form, fb);
  }

  paintQ(); paintSide();
  return pageEl;
}
