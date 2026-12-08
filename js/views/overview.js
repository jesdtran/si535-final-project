// Overview: a personal dashboard computed entirely from this browser's saved activity.
import { D, get, titleOf, hrefOf, materialsOf, TYPE_LABEL, QTYPE } from "../data.js?v=62";
import * as St from "../store.js?v=62";
import { h, put, kicker, progressBar, plural, pct, fmtDate, emptyState, itemTypeLabel } from "../ui.js?v=62";
import { moduleProgress } from "./modules.js?v=62";
import { openDeadlines, fmtDue, statusTag, submitToggle } from "./syllabus.js?v=62";

export function renderOverview() {
  const S = St.S;
  // ---- progress ----
  const allKeys = new Set(D.modules.flatMap((m) => materialsOf(m).map((x) => x.key)));
  const reviewedAll = [...allKeys].filter((k) => St.isReviewed(k)).length;
  const conceptsDone = D.concepts.filter((c) => St.isReviewed(`concept:${c.id}`)).length;
  const casesDone = D.cases.filter((c) => St.isReviewed(`case:${c.id}`)).length;
  const latest = St.latestAttempts();
  const attempted = Object.keys(latest).length;
  const correctLatest = Object.values(latest).filter((a) => a.correct).length;
  const missed = St.missedIds();
  const hasActivity = reviewedAll || attempted || S.notes.length || S.bookmarks.length || S.recent.length;

  const page = h("div", { class: "page" },
    h("header", { class: "page-head" }, kicker(`${D.course.code} · ${D.course.term}`), h("h1", {}, "Overview"),
      h("p", { class: "meta" }, hasActivity ? "Your progress, saved in this browser." : "Your dashboard fills in as you review materials, practice, and take notes. Nothing here is preset.")),
    h("div", { class: "stats", role: "list" },
      stat(`${pct(reviewedAll, allKeys.size)}%`, `of course materials reviewed (${reviewedAll}/${allKeys.size})`),
      stat(`${conceptsDone}/${D.concepts.length}`, "concepts reviewed"),
      stat(`${casesDone}/${D.cases.length}`, "cases reviewed"),
      stat(attempted ? `${correctLatest}/${attempted}` : "—", attempted ? "practice questions right on latest try" : "no practice yet"),
      stat(String(S.notes.length), S.notes.length === 1 ? "note written" : "notes written")));

  const left = h("div"), right = h("div");
  put(page, h("div", { class: "dash" }, left, right));

  // ---- coming up (from the syllabus) ----
  put(left, h("h2", { class: "section-title", "data-tone": "amber" }, "Coming up in class"));
  const comingSlot = h("div");
  const paintComing = () => {
    const open = openDeadlines();
    const overdue = open.filter((d) => d.days < 0), ahead = open.filter((d) => d.days >= 0).slice(0, 3);
    const row = (d) => h("li", {}, h("div", { class: "row spread" }, h("strong", {}, d.name), statusTag(d.name, d.iso)),
      h("div", { class: "row spread" }, h("span", { class: "sub" }, `Due ${fmtDue(d.iso)}`), submitToggle(d.name, paintComing)));
    comingSlot.replaceChildren(); put(comingSlot,
      overdue.length ? h("p", { class: "overdue-note" }, h("span", { class: "status status-overdue" }, `${overdue.length} overdue`), " ",
        overdue.length > 2 ? h("a", { href: "#/syllabus?part=deadlines" }, "Review past deadlines") : null) : null,
      h("ul", { class: "rule-list" }, [...overdue.slice(-2), ...ahead].map(row)),
      !overdue.length && !ahead.length ? h("p", {}, "You're all caught up.") : null);
  };
  paintComing();
  put(left, comingSlot);
  put(left, h("p", {}, h("a", { href: "#/syllabus?part=deadlines" }, "All deadlines"), " · ", h("a", { href: "#/syllabus?part=schedule" }, "Weekly schedule & readings"), " · ", h("a", { href: "#/syllabus?part=class-info" }, "Office hours")));

  // ---- continue learning ----
  put(left, h("h2", { class: "section-title", "data-tone": "blue" }, "Continue learning"));
  const last = S.recent[0];
  const nextMod = D.modules.find((m) => { const p = moduleProgress(m); return p.done < p.total; });
  if (last && get(last.type, last.id)) {
    put(left, h("div", { class: "continue" }, h("span", { class: "type-label" }, `Last viewed ${itemTypeLabel(last.type).toLowerCase()} · ${fmtDate(last.at)}`), h("a", { class: "title", href: hrefOf(last.type, last.id) }, titleOf(last.type, last.id))));
  }
  if (nextMod) {
    const p = moduleProgress(nextMod);
    put(left, h("p", {}, p.done ? "Pick up where you left off in " : "Next module to start: ", h("a", { href: `#/modules/${nextMod.id}` }, `Week ${nextMod.week}: ${nextMod.title}`), p.done ? ` (${p.done} of ${p.total} reviewed)` : ""));
  } else put(left, h("p", {}, "You've reviewed every module's materials."));

  // ---- recommendations ----
  put(left, h("h2", { class: "section-title", "data-tone": "olive" }, "Recommended next"));
  const recs = recommendations(latest, missed);
  put(left, recs.length ? h("ul", { class: "rule-list reco" }, recs.slice(0, 5).map((r) => h("li", {}, h("a", { href: r.href }, r.text), h("span", { class: "why" }, r.why)))) : emptyState("No recommendations yet.", "Start a module or try a few practice questions."));
  put(left, h("p", { class: "muted", style: "font-size:.82rem" }, "Recommendations follow simple rules based on your activity: missed questions, unfinished modules, concepts in modules you've reviewed, and areas where practice went less well."));

  // ---- module progress ----
  put(left, h("h2", { class: "section-title", "data-tone": "gray" }, "Progress by module"));
  put(left, h("div", {}, D.modules.map((m) => { const p = moduleProgress(m); return h("div", { class: "mod-progress" }, h("span", { class: "wk" }, `Week ${m.week}`), h("a", { href: `#/modules/${m.id}` }, m.title), progressBar(p.done, p.total, `Week ${m.week} progress`)); })));

  // ---- practice performance ----
  put(right, h("h2", { class: "section-title", "data-tone": "green" }, "Practice performance"));
  if (!attempted) put(right, emptyState("No practice attempts yet.", null, h("a", { href: "#/practice" }, "Start practicing")));
  else {
    const byArea = {};
    for (const [qid, a] of Object.entries(latest)) {
      const q = D.practice.find((x) => x.id === qid); if (!q) continue;
      for (const ar of get("module", q.module).areas.slice(0, 1)) { const r = (byArea[ar] ||= { n: 0, ok: 0 }); r.n++; if (a.correct) r.ok++; }
    }
    put(right, h("table", {}, h("caption", { class: "visually-hidden" }, "Practice results by area of law (latest attempt per question)"),
      h("thead", {}, h("tr", {}, h("th", { scope: "col" }, "Area"), h("th", { scope: "col" }, "Right"), h("th", { scope: "col" }, "Tried"))),
      h("tbody", {}, Object.entries(byArea).map(([ar, r]) => h("tr", {}, h("th", { scope: "row" }, get("area", ar).name), h("td", {}, String(r.ok)), h("td", {}, String(r.n)))))),
      h("p", { style: "margin-top:.6rem" }, missed.length ? h("a", { href: "#/practice?missed=1" }, `Revisit ${plural(missed.length, "missed question")}`) : "No missed questions to revisit."),
      h("p", { class: "muted", style: "font-size:.82rem" }, `${plural(S.attempts.length, "answer")} recorded in total. These numbers show how you did on specific questions, not how well you've mastered a topic.`));
  }

  // ---- recently viewed ----
  put(right, h("h2", { class: "section-title", "data-tone": "rust" }, "Recently viewed"));
  const rec = S.recent.filter((r) => get(r.type, r.id)).slice(0, 6);
  put(right, rec.length ? h("ul", { class: "rule-list" }, rec.map((r) => h("li", {}, h("a", { href: hrefOf(r.type, r.id) }, titleOf(r.type, r.id)), h("span", { class: "sub" }, `${itemTypeLabel(r.type)} · ${fmtDate(r.at)}`)))) : emptyState("Nothing viewed yet."));

  // ---- recent notes ----
  put(right, h("h2", { class: "section-title", "data-tone": "purple" }, "Recent notes"));
  const notes = [...S.notes].sort((a, b) => b.updated.localeCompare(a.updated)).slice(0, 4);
  put(right, notes.length ? h("ul", { class: "rule-list" }, notes.map((n) => h("li", {}, h("a", { href: `#/notes/${n.id}` }, n.title || "Untitled note"), h("span", { class: "sub" }, `${n.attach ? "On " + titleOf(n.attach.type, n.attach.id) + " · " : ""}edited ${fmtDate(n.updated)}`)))) : emptyState("No notes yet.", null, h("a", { href: "#/notes?new=1" }, "Write a note")));

  // ---- saved ----
  put(right, h("h2", { class: "section-title", "data-tone": "blue" }, "Saved materials"));
  const saved = S.bookmarks.filter((b) => get(b.type, b.id)).slice(0, 6);
  put(right, saved.length ? [h("ul", { class: "rule-list" }, saved.map((b) => h("li", {}, h("a", { href: hrefOf(b.type, b.id) }, titleOf(b.type, b.id)), h("span", { class: "sub" }, TYPE_LABEL[b.type])))), S.bookmarks.length > 6 ? h("p", {}, h("a", { href: "#/notes/saved" }, `All ${S.bookmarks.length} saved items`)) : null] : emptyState("Nothing saved yet.", "Use ☆ Save on any module, concept, case, or statute."));

  put(page, h("p", { class: "muted", style: "font-size:.82rem;margin-top:2.5rem;border-top:1px solid var(--rule);padding-top:.8rem" }, D.course.disclaimer));
  return page;
}

function stat(num, label) { return h("div", { class: "stat", role: "listitem" }, h("div", { class: "stat-num" }, num), h("div", { class: "stat-label" }, label)); }

function recommendations(latest, missed) {
  const recs = [];
  if (missed.length) {
    const q = D.practice.find((x) => x.id === missed[missed.length - 1]);
    recs.push({ href: "#/practice?missed=1", text: `Revisit ${plural(missed.length, "missed question")}`, why: `Your latest answer was incorrect${q ? `, most recently a ${QTYPE[q.type].toLowerCase()} from Week ${get("module", q.module).week}` : ""}.` });
    const c = q && q.conceptIds[0] && get("concept", q.conceptIds[0]);
    if (c && !St.isReviewed(`concept:${c.id}`)) recs.push({ href: `#/learn/concepts/${c.id}`, text: `Review the concept: ${c.name}`, why: "It's linked to a question you missed and you haven't marked it reviewed." });
  }
  const started = D.modules.filter((m) => { const p = moduleProgress(m); return p.done > 0 && p.done < p.total; });
  for (const m of started.slice(0, 2)) { const p = moduleProgress(m); recs.push({ href: `#/modules/${m.id}`, text: `Finish Week ${m.week}: ${m.title}`, why: `${p.done} of ${p.total} materials reviewed.` }); }
  for (const m of D.modules) {
    const p = moduleProgress(m);
    if (!p.done) continue;
    const c = m.conceptIds.find((id) => !St.isReviewed(`concept:${id}`));
    if (c) { recs.push({ href: `#/learn/concepts/${c}`, text: `Review the concept: ${get("concept", c).name}`, why: `You've started Week ${m.week}, which introduces it.` }); break; }
  }
  // Area with the lowest share right (at least two tries).
  const byArea = {};
  for (const [qid, a] of Object.entries(latest)) { const q = D.practice.find((x) => x.id === qid); if (!q) continue; const ar = get("module", q.module).areas[0]; const r = (byArea[ar] ||= { n: 0, ok: 0 }); r.n++; if (a.correct) r.ok++; }
  const weak = Object.entries(byArea).filter(([, r]) => r.n >= 2 && r.ok / r.n < 0.75).sort((x, y) => x[1].ok / x[1].n - y[1].ok / y[1].n)[0];
  if (weak) recs.push({ href: `#/practice?area=${weak[0]}`, text: `More practice in ${get("area", weak[0]).name}`, why: `${weak[1].ok} of ${weak[1].n} right on your latest attempts in this area.` });
  if (St.S.compare.length === 1) recs.push({ href: "#/learn/cases", text: "Choose a second case to compare", why: `You selected ${get("case", St.S.compare[0])?.shortName} for comparison.` });
  if (!recs.length && !St.S.recent.length) recs.push({ href: `#/modules/${D.modules[0].id}`, text: `Start with Week ${D.modules[0].week}: ${D.modules[0].title}`, why: "It sets up the course's recurring question." });
  if (!recs.length) { const m = D.modules.find((x) => moduleProgress(x).done === 0); if (m) recs.push({ href: `#/modules/${m.id}`, text: `Start Week ${m.week}: ${m.title}`, why: "It's the next module you haven't started." }); }
  return recs;
}
