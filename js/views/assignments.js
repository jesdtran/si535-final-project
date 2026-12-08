// Assignment reader: the full instructions and grading rubric for a graded assignment, readable
// on the site (no PDF download needed). Content comes from data/assignments.json; text is built
// with text nodes only, and links are limited to http(s).
import { D } from "../data.js?v=62";
import { h, kicker } from "../ui.js?v=62";

const safeHref = (u) => (/^https?:\/\//.test(u || "") ? u : null);

// One run of inline text: [text, {b, i, href}].
function run([text, f = {}]) {
  if (text === "\n") return h("br");
  let node = document.createTextNode(text);
  if (f.i) node = h("em", {}, node);
  if (f.b) node = h("strong", {}, node);
  const href = safeHref(f.href);
  if (href) node = h("a", { href, target: "_blank", rel: "noopener" }, node, h("span", { class: "visually-hidden" }, " (opens in a new tab)"));
  return node;
}
const runs = (rs) => (rs || []).map(run);

function block(b) {
  if (b.t === "h3") return h("h2", { class: "asg-h" }, runs(b.x));
  if (b.t === "h4") return h("h3", { class: "asg-h4" }, runs(b.x));
  if (b.t === "p") return h("p", {}, runs(b.x));
  if (b.t === "ul" || b.t === "ol") return h(b.t, {}, b.x.map((item) => h("li", {}, runs(item))));
  if (b.t === "table") return h("div", { class: "table-wrap" }, h("table", {},
    b.head ? h("thead", {}, h("tr", {}, b.head.map((c, i) => h("th", { scope: "col", class: i ? "num" : null }, c)))) : null,
    h("tbody", {}, b.x.map((row) => h("tr", {}, row.map((cell, i) => i ? h("td", { class: "num" }, runs(cell)) : h("th", { scope: "row" }, runs(cell))))))));
  return null;
}

function rubric(a, data) {
  const total = data.rubric.reduce((n, c) => n + c.points, 0);
  return [
    h("p", {}, `${data.rubric.length} criteria, ${total} points in all. Each criterion is scored at one of six levels, from Excellent to No Credit.`),
    a.rubricNote ? h("p", { class: "flag-note" }, a.rubricNote) : null,
    h("nav", { class: "asg-toc", "aria-label": "Rubric criteria" }, h("ol", {}, data.rubric.map((c, i) => h("li", {}, h("a", { href: `#/assignments/${a.id}?view=rubric&c=${i + 1}`, "data-crit": String(i + 1) }, `${c.title} (${c.points})`))))),
    data.rubric.map((c, i) => h("section", { class: "rubric-crit", id: `crit-${i + 1}`, tabindex: "-1" },
      h("h2", { class: "asg-h" }, `${i + 1}. ${c.title}`, h("span", { class: "crit-pts" }, ` · ${c.points} points`)),
      c.about ? h("p", {}, c.about) : null,
      h("div", { class: "table-wrap" }, h("table", { class: "levels" },
        h("caption", { class: "visually-hidden" }, `${c.title}: performance levels`),
        h("thead", {}, h("tr", {}, h("th", { scope: "col" }, "Level"), h("th", { scope: "col" }, "Points"), h("th", { scope: "col" }, "Description"))),
        h("tbody", {}, c.levels.map(([lv, pts, desc]) => h("tr", {}, h("th", { scope: "row" }, lv), h("td", { class: "pts" }, pts), h("td", {}, desc)))))))),
  ];
}

export function renderAssignment(route) {
  const id = route.parts[1];
  const a = (D.syllabus?.assignments || []).find((x) => x.id === id);
  const data = D.assignments?.[id];
  if (!a || !data) return h("div", { class: "page" }, h("h1", {}, "Assignment not found"), h("p", {}, h("a", { href: "#/syllabus?part=assignments" }, "See all assignments")));
  const view = route.query.get("view") === "rubric" ? "rubric" : "instructions";
  const tab = (v, label) => h("a", { class: "seg", href: `#/assignments/${id}${v === "rubric" ? "?view=rubric" : ""}`, "aria-current": v === view ? "page" : null }, label);
  const pdf = a.files?.[view === "rubric" ? 1 : 0];
  const page = h("div", { class: "page asg-page" },
    h("a", { href: `#/syllabus?part=${id}`, class: "back-link" }, "← Assignments in the syllabus"),
    h("header", { class: "page-head" },
      kicker(`SI 519 · Assignment · ${a.points} points`),
      h("h1", {}, view === "rubric" ? `${a.name}: Grading rubric` : `${a.name}: Instructions`),
      h("nav", { class: "seg-group asg-tabs", "aria-label": "Assignment documents" }, tab("instructions", "Instructions"), tab("rubric", "Grading rubric"))),
    h("article", { class: "asg-body" }, view === "rubric" ? rubric(a, data) : data.instructions.map(block)),
    h("p", { class: "muted asg-source" }, data.source, " If Canvas has a newer version, follow Canvas.",
      pdf ? [" ", h("a", { href: pdf.file, target: "_blank", rel: "noopener" }, "Printable PDF"), ` (${pdf.pages} pages).`] : null));
  // ?c=N jumps to a rubric criterion.
  const c = route.query.get("c");
  if (view === "rubric" && c) requestAnimationFrame(() => { const el = page.querySelector(`#crit-${c}`); if (el) { el.scrollIntoView({ block: "start" }); el.focus({ preventScroll: true }); } });
  return page;
}
