// Syllabus: class information, deadlines, weekly schedule, assignments, grading, and policies,
// all from data/syllabus.json. Deadline status is computed from today's date in this browser.
import { D, get, hrefOf } from "../data.js?v=62";
import { h, put, kicker, announce } from "../ui.js?v=62";
import * as St from "../store.js?v=62";
import { setQuery } from "../router.js?v=62";
import { readingFor, readHereLink, extraReadingsForWeek } from "./readings.js?v=62";

const DAY = 86400000;
const localDate = (iso) => { const [y, m, d] = iso.split("-").map(Number); return new Date(y, m - 1, d); };
const today = () => { const n = new Date(); return new Date(n.getFullYear(), n.getMonth(), n.getDate()); };
export const fmtDue = (iso) => localDate(iso).toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" });

// Days from today until a due date (negative when past).
export const daysUntil = (iso) => Math.round((localDate(iso) - today()) / DAY);
export function dueLabel(iso) {
  const d = daysUntil(iso);
  if (d === 0) return "Due today";
  if (d === 1) return "Due tomorrow";
  if (d > 1) return `Due in ${d} days`;
  return "Past";
}
// Deadlines from today onward, soonest first.
export const upcoming = () => D.syllabus.due.filter(([, iso]) => daysUntil(iso) >= 0).map(([name, iso, ref]) => ({ name, iso, ref }));

// ---- Deadline status ----
// The app can't see Canvas, so "submitted" is the student's own mark, saved in this browser.
// Status: submitted, overdue (past and not marked), today, soon (1–3 days), week (4–7), later.
export function statusOf(name, iso) {
  const d = daysUntil(iso);
  if (St.isSubmitted(name)) return { kind: "done", text: "Submitted" };
  if (d < 0) return { kind: "overdue", text: d === -1 ? "Overdue · 1 day late" : `Overdue · ${-d} days late` };
  if (d === 0) return { kind: "today", text: "Due today" };
  if (d === 1) return { kind: "soon", text: "Due tomorrow" };
  if (d <= 3) return { kind: "soon", text: `${d} days left` };
  if (d <= 7) return { kind: "week", text: `${d} days left` };
  return { kind: "later", text: `${d} days left` };
}
export const statusTag = (name, iso) => { const s = statusOf(name, iso); return h("span", { class: `status status-${s.kind}` }, s.text); };

// Checkbox a student ticks once they've turned something in on Canvas.
export function submitToggle(name, onChange) {
  const id = "sub-" + name.toLowerCase().replace(/[^a-z0-9]+/g, "-");
  const box = h("input", { type: "checkbox", id, checked: St.isSubmitted(name) });
  box.addEventListener("change", () => { St.setSubmitted(name, box.checked); announce(box.checked ? `${name} marked submitted.` : `${name} marked not submitted.`); onChange?.(); });
  return h("label", { class: "check submit-check", for: id }, box, h("span", {}, "Submitted"));
}
// Deadlines that need attention: overdue first, then upcoming, skipping anything marked submitted.
export function openDeadlines() {
  return D.syllabus.due.filter(([name]) => !St.isSubmitted(name)).map(([name, iso, ref]) => ({ name, iso, ref, days: daysUntil(iso) }));
}

const dueHref = (ref) => (ref.startsWith("week") ? `#/syllabus?week=${ref}` : `#/syllabus?part=${ref}`);

// Course files for a week's topic that the syllabus doesn't list for that week.
function alsoInFiles(w) {
  const extra = extraReadingsForWeek(w);
  if (!extra.length) return null;
  return [h("p", { class: "label" }, "Also in the course files"),
    h("ul", {}, extra.map((r) => h("li", {}, h("a", { href: `#/readings/${r.id}` }, r.title)))),
    h("p", { class: "muted", style: "font-size:.85rem" }, "Shared in the course files for this week's topic. The syllabus doesn't list these as assigned readings.")];
}

function reading(r) {
  const file = readingFor(r.reading || r.case);
  const read = file ? [h("span", { class: "muted" }, " · "), readHereLink(file)] : null;
  if (r.case && get("case", r.case)) return h("li", {}, h("a", { href: hrefOf("case", r.case) }, r.text), h("span", { class: "muted" }, " · case page in this app"), read);
  if (r.statute && get("statute", r.statute)) return h("li", {}, h("a", { href: hrefOf("statute", r.statute) }, r.text), read || (r.href ? [" · ", h("a", { href: r.href, rel: "noopener" }, "official text")] : null));
  if (r.href) return h("li", {}, h("a", { href: r.href, rel: "noopener" }, r.text), read);
  if (file) return h("li", {}, r.text, read);
  return h("li", {}, r.text, h("span", { class: "muted" }, " · on Canvas"));
}

export function renderSyllabus(route) {
  const Y = D.syllabus;
  const up = upcoming();
  const next = up[0];
  // One-line summary of what needs attention; repainted when a Submitted box changes.
  const deadlineSummary = h("p", { class: "lede", "aria-live": "polite" });
  const paintSummary = () => {
    const open = openDeadlines(); const overdue = open.filter((d) => d.days < 0); const nxt = open.find((d) => d.days >= 0);
    deadlineSummary.replaceChildren(); put(deadlineSummary,
      overdue.length ? [h("span", { class: "status status-overdue" }, `${overdue.length} overdue`), " "] : null,
      nxt ? ["Next: ", h("strong", {}, nxt.name), ` · ${fmtDue(nxt.iso)} `, statusTag(nxt.name, nxt.iso)] : (overdue.length ? "Nothing else is coming up." : "You're all caught up."));
  };
  paintSummary();
  // Students arriving mid-semester can clear the backlog in one step.
  const pastButton = h("button", { type: "button", class: "btn btn-quiet", style: "margin-top:.6rem" }, "Mark everything due before today as submitted");
  pastButton.addEventListener("click", () => {
    const past = Y.due.filter(([name, iso]) => daysUntil(iso) < 0 && !St.isSubmitted(name));
    if (!past.length) { announce("Nothing before today is left to mark."); return; }
    if (!confirm(`Mark ${past.length} past deadline${past.length === 1 ? "" : "s"} as submitted? You can untick any of them afterward.`)) return;
    past.forEach(([name]) => St.setSubmitted(name, true));
    window.dispatchEvent(new Event("lic:rerender"));
  });

  // Open or close every assignment at once.
  const expandAll = h("button", { type: "button", class: "link-button", style: "font-size:.88rem;margin-bottom:.6rem" }, "Expand all");
  expandAll.addEventListener("click", () => {
    const all = [...page.querySelectorAll("details.assignment")]; const open = !all.every((d) => d.open);
    all.forEach((d) => (d.open = open)); expandAll.textContent = open ? "Collapse all" : "Expand all";
  });

  // Week rail: jump straight to one week of the schedule. It stays pinned while scrolling the
  // schedule, and the week currently in view is highlighted.
  const weekId = (w) => (w.week === "15" ? "week15" : w.module || `week${w.week}`);
  const chips = Y.weeks.map((w) => {
    const id = weekId(w);
    const a = h("a", { href: `#/syllabus?week=${id}`, class: `week-chip${w.module ? "" : " is-break"}`, "data-week": id, title: `Week ${w.week}: ${w.title}` },
      h("span", { class: "visually-hidden" }, "Week "), h("span", { "aria-hidden": "true" }, "Wk "), w.week);
    a.addEventListener("click", (e) => {
      e.preventDefault();
      setQuery({ week: id, part: null });
      const el = document.getElementById(`sy-${id}`);
      if (el) { el.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" }); el.focus({ preventScroll: true }); }
      setActive(id);
    });
    return a;
  });
  // Scroll only the chip row (never the page) so the chosen week's chip is visible.
const revealChip = (c) => { const row = c.parentElement; if (!row) return;
  const l = c.offsetLeft - row.offsetLeft, r = l + c.offsetWidth;
  if (l < row.scrollLeft) row.scrollLeft = l - 8;
  else if (r > row.scrollLeft + row.clientWidth) row.scrollLeft = r - row.clientWidth + 8; };
const setActive = (id) => chips.forEach((c) => { if (c.dataset.week === id) { c.setAttribute("aria-current", "true"); revealChip(c); } else c.removeAttribute("aria-current"); });
  const weekRail = h("nav", { class: "week-rail", "aria-label": "Jump to a week" }, h("span", { class: "rail-label" }, "Jump to"), h("div", { class: "rail-chips" }, chips));
  // Highlight the week nearest the top of the screen as the student scrolls.
  requestAnimationFrame(() => {
    const secs = [...document.querySelectorAll(".syllabus section.week[id^='sy-week']")];
    if (!secs.length || !("IntersectionObserver" in window)) return;
    const io = new IntersectionObserver((entries) => {
      if (!weekRail.isConnected) { io.disconnect(); return; }
      const vis = entries.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0];
      if (vis) { chips.forEach((c) => (c.dataset.week === vis.target.id.slice(3) ? c.classList.add("in-view") : c.classList.remove("in-view"))); }
    }, { rootMargin: "-20% 0px -65% 0px" });
    secs.forEach((x) => io.observe(x));
  });

  const page = h("div", { class: "page prose syllabus", style: "max-width:860px" },
    h("header", { class: "page-head" }, kicker(`${D.course.code} · ${D.course.term}`), h("h1", {}, "Syllabus"),
      h("p", { class: "meta" }, Y.source)),
    h("nav", { class: "toc", "aria-label": "On this page" }, h("ul", {},
      [["class-info", "Class information"], ["deadlines", "Deadlines"], ["schedule", "Schedule & readings"], ["assignments", "Assignments"], ["grading", "Grading"], ["policies", "Policies"]]
        .map(([id, t]) => h("li", {}, h("a", { href: `#/syllabus?part=${id}` }, t))))),

    section("class-info", "Class information",
      h("dl", { class: "facts" },
        h("dt", {}, "Meets"), h("dd", {}, Y.info.meeting),
        h("dt", {}, "Location"), h("dd", {}, Y.info.location),
        Y.info.people.map((p) => [h("dt", {}, p.role), h("dd", {}, h("strong", {}, p.name), " · ", h("a", { href: `mailto:${p.email}` }, p.email), h("br"), "Office hours: ", p.hours, p.link ? [" ", h("a", { href: p.link.href, rel: "noopener" }, p.link.text)] : null)])),
      h("h3", {}, "Course description"), Y.description.map((t) => h("p", {}, t)),
      h("h3", {}, "Learning objectives"), h("p", {}, "By the end of this course, students will be able to:"), h("ol", {}, Y.objectives.map((t) => h("li", {}, t)))),

    section("deadlines", "Deadlines",
      deadlineSummary,
      h("p", { class: "muted" }, `${Y.submission} Tick “Submitted” once you've turned something in, so this page knows it's done. That mark is only saved in this browser; it doesn't submit anything or check Canvas. The syllabus doesn't list due times, so check Canvas for those.`),
      statusKey(),
      h("div", { class: "table-wrap" }, h("table", { class: "deadline-table" },
        h("caption", { class: "visually-hidden" }, "Assignment due dates and status"),
        h("thead", {}, h("tr", {}, h("th", { scope: "col" }, "Assignment"), h("th", { scope: "col" }, "Due"), h("th", { scope: "col" }, "Status"), h("th", { scope: "col" }, h("span", { class: "visually-hidden" }, "Mark as submitted")))),
        h("tbody", {}, Y.due.map(([name, iso, ref]) => {
          const cell = h("td", {}, statusTag(name, iso));
          const row = h("tr", { class: `st-${statusOf(name, iso).kind}` }, h("th", { scope: "row" }, h("a", { href: dueHref(ref) }, name)), h("td", {}, fmtDue(iso)), cell,
            h("td", {}, submitToggle(name, () => { cell.replaceChildren(statusTag(name, iso)); row.className = `st-${statusOf(name, iso).kind}`; paintSummary(); })));
          return row;
        })))),
      pastButton),

    section("schedule", "Schedule & readings",
      h("p", { class: "muted" }, "Complete the readings before the class they're listed under. Additional readings may be assigned with at least one week's notice. Choose a week below to jump to it. ", h("a", { href: "#/readings" }, "All course readings in one place")),
      weekRail,
      Y.weeks.map((w) => {
        const id = w.week === "15" ? "week15" : w.module || `week${w.week}`;
        const mod = w.module && get("module", w.module);
        return h("section", { class: "week", id: `sy-${id}`, tabindex: "-1" },
          h("h3", {}, `Week ${w.week}: ${w.title}`),
          w.guest ? h("p", {}, h("a", { href: w.guest.href, rel: "noopener" }, w.guest.text)) : null,
          w.about ? h("p", {}, w.about) : null,
          w.module ? [
            h("p", { class: "label" }, "Before class"),
            w.before.length ? h("ul", {}, w.before.map(reading)) : h("p", { class: "muted" }, w.beforeNote || "None listed."),
            alsoInFiles(w),
            h("p", { class: "label" }, "After class"),
            w.after.length ? h("ul", {}, w.after.map((t) => h("li", {}, t))) : h("p", { class: "muted" }, "None listed."),
            mod ? h("p", {}, h("a", { href: `#/modules/${mod.id}` }, `Study this week in the app: Week ${mod.week} module`)) : null] : null);
      })),

    section("assignments", "Assignments",
      h("p", {}, Y.submission),
      h("p", { class: "muted", style: "font-size:.88rem" }, "Select an assignment to see the full description, how it's evaluated, and when it's due."),
      expandAll,
      Y.assignments.map((a) => h("details", { class: "assignment", id: `sy-${a.id}`, tabindex: "-1" },
        h("summary", {},
          h("span", { class: "a-head" }, h("span", { class: "a-name" }, a.name), assignmentTag(a.id)),
          h("span", { class: "a-meta" }, `${a.points} points · ${a.length}`)),
        h("div", { class: "a-body" },
          a.paragraphs.map((t) => h("p", {}, t)),
          h("p", {}, h("strong", {}, "Evaluated on: "), a.criteria),
          a.rubric ? rubricTable(a) : null,
          D.assignments?.[a.id] ? h("div", { class: "actions a-read" },
            h("a", { class: "btn", href: `#/assignments/${a.id}` }, "Read the instructions", h("span", { class: "visually-hidden" }, ` for ${a.name}`)),
            h("a", { class: "btn btn-quiet", href: `#/assignments/${a.id}?view=rubric` }, "Read the grading rubric", h("span", { class: "visually-hidden" }, ` for ${a.name}`))) : null,
          a.files?.length ? h("p", { class: "muted", style: "font-size:.85rem" }, "From the Canvas pages printed Dec. 7, 2026. If Canvas has a newer version, follow Canvas. Printable PDFs: ",
            a.files.map((f, i) => [i ? ", " : "", h("a", { href: f.file, target: "_blank", rel: "noopener" }, i ? "rubric" : "instructions", h("span", { class: "visually-hidden" }, ` for ${a.name} (PDF, ${f.pages} pages)`))]), ".") : null,
          dueFor(a.id))))),

    section("grading", "Grading",
      h("div", { class: "two-col" },
        h("div", { class: "table-wrap" }, h("table", {},
          h("caption", {}, "Point breakdown"),
          h("thead", {}, h("tr", {}, h("th", { scope: "col" }, "Component"), h("th", { scope: "col", class: "num" }, "Points"))),
          h("tbody", {}, Y.points.map(([c, p]) => h("tr", {}, h("th", { scope: "row" }, c), h("td", { class: "num" }, String(p))))),
          h("tfoot", {}, h("tr", {}, h("th", { scope: "row" }, "Total"), h("td", { class: "num" }, String(Y.points.reduce((s, [, p]) => s + p, 0))))))),
        h("div", { class: "table-wrap" }, h("table", {},
          h("caption", {}, "Grading scale (points)"),
          h("thead", {}, h("tr", {}, h("th", { scope: "col" }, "Grade"), h("th", { scope: "col", class: "num" }, "Points"))),
          h("tbody", {}, Y.scale.map(([g, r]) => h("tr", {}, h("th", { scope: "row" }, g), h("td", { class: "num" }, r)))))))),

    section("policies", "Policies",
      Y.policies.map((p) => h("details", { class: "policy" }, h("summary", {}, p.title),
        p.items ? h("ul", {}, p.items.map((t) => h("li", {}, t))) : null,
        (p.paragraphs || []).map((t) => h("p", {}, t)),
        p.link ? h("p", {}, h("a", { href: p.link.href, rel: "noopener" }, p.link.text)) : null))));

  // Deep links: ?week=week05 or ?part=grading scroll to that section.
  const target = route.query.get("week") ? `sy-${route.query.get("week")}` : route.query.get("part");
  if (target) requestAnimationFrame(() => {
    const el = document.getElementById(target) || document.getElementById(`sy-${target}`);
    if (route.query.get("week")) setActive(route.query.get("week"));
    if (el) { if (el.tagName === "DETAILS") el.open = true; el.scrollIntoView({ block: "start" }); el.focus({ preventScroll: true }); }
  });
  return page;
}

// The rubric's point summary, from the grading rubric PDF.
function rubricTable(a) {
  const total = a.rubric.reduce((n, [, p]) => n + p, 0);
  return [h("div", { class: "table-wrap" }, h("table", { class: "rubric" },
      h("caption", {}, "How it's graded (from the grading rubric)"),
      h("thead", {}, h("tr", {}, h("th", { scope: "col" }, "Criterion"), h("th", { scope: "col", class: "num" }, "Points"))),
      h("tbody", {}, a.rubric.map(([c, p]) => h("tr", {}, h("th", { scope: "row" }, c), h("td", { class: "num" }, String(p))))),
      h("tfoot", {}, h("tr", {}, h("th", { scope: "row" }, "Total"), h("td", { class: "num" }, String(total)))))),
    a.rubricNote ? h("p", { class: "flag-note" }, a.rubricNote) : null];
}

const SECTION_TONE = { "class-info": "blue", deadlines: "amber", schedule: "green", assignments: "rust", grading: "purple", policies: "gray" };
function statusKey() {
  const k = (kind, text) => h("li", {}, h("span", { class: `status status-${kind}` }, text));
  return h("ul", { class: "status-key", "aria-label": "Status key" }, k("overdue", "Overdue"), k("today", "Due today"), k("soon", "1–3 days left"), k("week", "4–7 days left"), k("later", "Later"), k("done", "Submitted"));
}

function section(id, title, ...kids) { return h("section", { id, tabindex: "-1", "data-tone": SECTION_TONE[id] }, h("h2", { class: "section-title" }, title), kids); }

// Status of an assignment's next deadline that isn't marked submitted (or Submitted if none are left).
function assignmentTag(ref) {
  const rows = D.syllabus.due.filter(([, , r]) => r === ref || (ref === "reflections" && r.startsWith("week")));
  if (!rows.length) return null;
  const open = rows.filter(([name]) => !St.isSubmitted(name));
  if (!open.length) return statusTag(rows[rows.length - 1][0], rows[rows.length - 1][1]);
  const overdue = open.filter(([, iso]) => daysUntil(iso) < 0);
  if (ref === "reflections" && overdue.length > 1) return h("span", { class: "status status-overdue" }, `${overdue.length} overdue`);
  const [name, iso] = open[0];
  return statusTag(name, iso);
}

function dueFor(ref) {
  const rows = D.syllabus.due.filter(([, , r]) => r === ref || (ref === "reflections" && r.startsWith("week")));
  if (!rows.length) return null;
  if (ref === "reflections") return h("p", {}, h("a", { href: "#/syllabus?part=deadlines" }, `${rows.length} reflections, due weekly from ${fmtDue(rows[0][1])} to ${fmtDue(rows[rows.length - 1][1])}`));
  return h("p", {}, h("strong", {}, "Due: "), rows.map(([n, iso], i) => [i ? "; " : "", `${n}, ${fmtDue(iso)}`]));
}

// Syllabus details for one module page: readings and after-class work.
export function syllabusForModule(m) {
  const weeks = (D.syllabus?.weeks || []).filter((w) => w.module === m.id);
  if (!weeks.length) return null;
  return h("div", { class: "syllabus-box" },
    weeks.map((w) => [
      weeks.length > 1 ? h("h3", {}, `Week ${w.week}`) : null,
      h("p", { class: "label" }, "Before class"),
      w.before.length ? h("ul", {}, w.before.map(reading)) : h("p", { class: "muted" }, w.beforeNote || "None listed."),
      alsoInFiles(w),
      h("p", { class: "label" }, "After class"),
      w.after.length ? h("ul", {}, w.after.map((t) => h("li", {}, t))) : h("p", { class: "muted" }, "None listed.")]),
    h("p", {}, h("a", { href: `#/syllabus?week=${m.id}` }, "See this week in the syllabus")));
}
