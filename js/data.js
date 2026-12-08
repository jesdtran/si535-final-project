// Loads data/*.json and builds lookup indexes shared by every view.
const FILES = ["course", "areas", "modules", "concepts", "cases", "statutes", "principles", "glossary", "practice", "relationships", "syllabus", "readings", "watch", "assignments"];

export const D = {};

export const TYPE_LABEL = {
  module: "Module", concept: "Concept", case: "Case", statute: "Statute", glossary: "Glossary term", principle: "Principle", area: "Area of law", note: "Note",
};

// Relationship vocabulary. Case-to-case labels follow the brief; only those verified in
// the supplied opinions appear in data/relationships.json.
export const REL = {
  illustrates: { label: "illustrates", group: "conceptual", text: "The case is a course example of the concept." },
  "governed-by": { label: "governed by", group: "conceptual", text: "The concept is grounded in this statute or constitutional provision." },
  related: { label: "related to", group: "conceptual", text: "A conceptual connection drawn in the course materials or this app's explanations. Not a citation." },
  "belongs-to": { label: "belongs to", group: "structural", text: "The item is part of this area of law." },
  introduces: { label: "introduces", group: "structural", text: "The module covers this item." },
  cites: { label: "cites", group: "citation", text: "One opinion cites the other. A citation does not necessarily mean agreement." },
  applies: { label: "applies", group: "citation", text: "The citing opinion applies a rule or standard from the cited case." },
  follows: { label: "follows", group: "citation", text: "The citing opinion adopts the cited case's reasoning as its own." },
  distinguishes: { label: "distinguishes", group: "citation", text: "The citing opinion explains why the cited case does not control." },
  clarifies: { label: "clarifies", group: "citation", text: "The citing opinion explains what the cited case did and did not decide." },
  narrows: { label: "narrows", group: "citation", text: "The citing opinion limits the cited case's reach." },
  criticizes: { label: "criticizes", group: "citation", text: "The citing opinion disagrees with part of the cited case's reasoning." },
  overrules: { label: "overrules", group: "citation", text: "A higher or same court expressly sets the cited case aside." },
};
export const CITATION_TYPES = ["cites", "applies", "follows", "distinguishes", "clarifies", "narrows", "criticizes", "overrules"];

export const QTYPE = { knowledge: "Knowledge check", hypothetical: "Hypothetical", "case-analysis": "Case analysis", compare: "Compare & contrast", misconception: "Misconception" };

export async function loadData() {
  const results = await Promise.all(FILES.map((f) => fetch(`data/${f}.json?v=62`).then((r) => {
    if (!r.ok) throw new Error(`Could not load data/${f}.json (${r.status})`);
    return r.json();
  })));
  FILES.forEach((f, i) => (D[f] = results[i]));
  index();
  return D;
}

function index() {
  const by = (arr) => Object.fromEntries(arr.map((x) => [x.id, x]));
  D.byType = {
    module: by(D.modules), concept: by(D.concepts), case: by(D.cases), statute: by(D.statutes),
    glossary: by(D.glossary), principle: by(D.principles), area: by(D.areas),
  };
  // Full edge list: stored relationships plus structural edges derived from fields.
  const edges = D.relationships.map((e) => ({ ...e }));
  const typeOfId = (id) => Object.keys(D.byType).find((t) => D.byType[t][id]);
  for (const e of edges) { e.sourceType = typeOfId(e.source); e.targetType = typeOfId(e.target); }
  const derive = (source, sourceType, target, targetType, type) => edges.push({ id: `${source}--${type}--${target}`, source, target, sourceType, targetType, type, basis: "structure", note: null });
  for (const t of ["concept", "case", "statute", "principle"]) for (const x of Object.values(D.byType[t])) for (const a of x.areas || []) derive(x.id, t, a, "area", "belongs-to");
  for (const m of D.modules) {
    for (const id of m.conceptIds) derive(m.id, "module", id, "concept", "introduces");
    for (const id of m.caseIds) derive(m.id, "module", id, "case", "introduces");
    for (const id of m.statuteIds) derive(m.id, "module", id, "statute", "introduces");
    for (const id of m.principleIds) derive(m.id, "module", id, "principle", "introduces");
  }
  D.edges = edges;
  D.edgesOf = {};
  for (const e of edges) { (D.edgesOf[e.source] ||= []).push(e); (D.edgesOf[e.target] ||= []).push(e); }
}

export const get = (type, id) => (D.byType[type] || {})[id];
export const titleOf = (type, id) => {
  const x = get(type, id);
  if (!x) return id;
  if (type === "module") return `Week ${x.week}: ${x.title}`;
  if (type === "case") return x.shortName || x.name;
  if (type === "glossary") return x.term;
  if (type === "statute") return `${x.citation} (${x.name})`;
  return x.name;
};
export const hrefOf = (type, id) => ({
  module: `#/modules/${id}`, concept: `#/learn/concepts/${id}`, case: `#/learn/cases/${id}`, statute: `#/learn/statutes/${id}`,
  glossary: `#/learn/glossary?term=${id}`, principle: `#/connections?focus=principle:${id}`, area: `#/learn/concepts?area=${id}`,
}[type] || "#/");

// Neighbors via edges, optionally filtered by edge types.
export function neighbors(id, types) {
  return (D.edgesOf[id] || []).filter((e) => !types || types.includes(e.type)).map((e) => {
    const out = e.source === id;
    return { edge: e, id: out ? e.target : e.source, type: out ? e.targetType : e.sourceType, direction: out ? "out" : "in" };
  });
}

export const casesForConcept = (cid) => neighbors(cid, ["illustrates"]).map((n) => n.id);
export const conceptsForCase = (id) => neighbors(id, ["illustrates"]).map((n) => n.id);
export const statutesForCase = (id) => [...new Set(conceptsForCase(id).flatMap((c) => get("concept", c).statutes))];
export const modulesFor = (id) => neighbors(id, ["introduces"]).map((n) => n.id);

// Materials a student can mark reviewed in a module. Keys for cases and concepts are global
// so reviewing Sony in Week 6 also counts in Week 7.
export function materialsOf(m) {
  const list = [];
  m.sections.forEach((s, i) => list.push({ key: `m:${m.id}:section:${i}`, kind: "Reading notes", label: s.heading, href: `#/modules/${m.id}?section=${i}` }));
  for (const id of m.conceptIds) list.push({ key: `concept:${id}`, kind: "Concept", label: get("concept", id).name, href: hrefOf("concept", id) });
  for (const id of m.caseIds) list.push({ key: `case:${id}`, kind: "Case", label: get("case", id).shortName, href: hrefOf("case", id) });
  if (m.comparison) list.push({ key: `m:${m.id}:comparison`, kind: "Comparison", label: m.comparison.title, href: `#/modules/${m.id}?part=comparison` });
  for (const ex of m.exercises) list.push({ key: `m:${m.id}:exercise:${ex.id}`, kind: "Exercise", label: ex.title, href: `#/modules/${m.id}?part=exercise-${ex.id}` });
  return list;
}

// Simple ranked keyword search over all Learn items.
export function search(q, types = ["concept", "case", "statute", "glossary"]) {
  const terms = q.toLowerCase().split(/\s+/).filter(Boolean);
  if (!terms.length) return [];
  const fields = {
    concept: (x) => [x.name, x.definition, x.explanation, (x.examples || []).join(" ")],
    case: (x) => [x.name + " " + x.shortName, x.holding + " " + x.issue, x.facts + " " + (x.reasoning || []).join(" ") + " " + (x.significance || "")],
    statute: (x) => [x.name + " " + x.citation, x.purpose, (x.provisions || []).join(" ") + " " + x.explanation],
    glossary: (x) => [x.term, x.definition, ""],
  };
  const out = [];
  for (const t of types) for (const x of Object.values(D.byType[t])) {
    const [title, mid, body] = fields[t](x).map((s) => (s || "").toLowerCase());
    let score = 0;
    for (const term of terms) {
      if (title.includes(term)) score += 5; else if (mid.includes(term)) score += 2; else if (body.includes(term)) score += 1; else { score = 0; break; }
    }
    if (score) out.push({ type: t, id: x.id, score });
  }
  return out.sort((a, b) => b.score - a.score);
}
