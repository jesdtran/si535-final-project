// Connections: an explorable knowledge graph (custom SVG, no dependencies) with a table alternative.
import { D, get, REL, CITATION_TYPES, hrefOf, TYPE_LABEL } from "../data.js?v=62";
import { setQuery } from "../router.js?v=62";
import * as St from "../store.js?v=62";
import { h, put, svg, kicker, tag, basisTag, select, areaOptions, announce, plural } from "../ui.js?v=62";

const NODE_TYPES = ["concept", "case", "statute", "area", "module", "principle"];
const REL_GROUPS = [
  { label: "Case to case (from opinions)", types: CITATION_TYPES },
  { label: "Conceptual", types: ["illustrates", "governed-by", "related"] },
  { label: "Structural", types: ["belongs-to", "introduces"] },
];

// Session state survives re-renders (filters also live in the URL).
const G = { focus: null, expanded: new Set(), pos: new Map(), selected: null, view: "graph", nodeTypes: new Set(NODE_TYPES), relTypes: new Set(Object.keys(REL)), zoom: { k: 1, x: 0, y: 0 }, fit: true };

const typeOf = (id) => NODE_TYPES.find((t) => get(t, id));
const label = (t, id) => { const x = get(t, id); if (!x) return id; return t === "module" ? `Week ${x.week}` : t === "case" ? x.shortName : t === "statute" ? x.citation : x.name; };
const fullLabel = (t, id) => { const x = get(t, id); return t === "module" ? `Week ${x.week}: ${x.title}` : t === "case" ? x.name : t === "statute" ? `${x.citation} (${x.name})` : x.name; };
const summary = (t, x) => ({ concept: x.definition, case: x.holding, statute: x.purpose, area: null, module: x.summary, principle: x.summary }[t]);
const areasOf = (t, x) => t === "area" ? [x.id] : x.areas || [];

function computeGraph(area) {
  const nodes = new Map(); const edges = new Map();
  const ok = (id) => { const t = typeOf(id); if (!t || !G.nodeTypes.has(t)) return false; if (!area || id === G.focus) return true; return areasOf(t, get(t, id)).includes(area); };
  const addNode = (id) => { if (!nodes.has(id)) nodes.set(id, typeOf(id)); };
  const grow = (id) => {
    for (const e of D.edgesOf[id] || []) {
      if (!G.relTypes.has(e.type)) continue;
      const other = e.source === id ? e.target : e.source;
      if (!ok(other)) continue;
      addNode(other); edges.set(e.id, e);
    }
  };
  addNode(G.focus); grow(G.focus);
  for (const id of G.expanded) if (nodes.has(id)) grow(id);
  // Include edges among visible nodes so relationships between neighbors also show.
  for (const id of nodes.keys()) for (const e of D.edgesOf[id] || []) if (G.relTypes.has(e.type) && nodes.has(e.source) && nodes.has(e.target)) edges.set(e.id, e);
  return { nodes, edges: [...edges.values()] };
}

function layout(nodes, edges) {
  const ids = [...nodes.keys()];
  // Seed new nodes near a placed neighbor.
  for (const id of ids) {
    if (G.pos.has(id)) continue;
    const nb = edges.find((e) => (e.source === id && G.pos.has(e.target)) || (e.target === id && G.pos.has(e.source)));
    const p = nb ? G.pos.get(nb.source === id ? nb.target : nb.source) : { x: 0, y: 0 };
    const a = Math.random() * Math.PI * 2;
    G.pos.set(id, { x: p.x + Math.cos(a) * 80, y: p.y + Math.sin(a) * 80 });
  }
  if (G.pos.has(G.focus)) G.pos.set(G.focus, { x: 0, y: 0 });
  const P = ids.map((id) => G.pos.get(id));
  const idx = new Map(ids.map((id, i) => [id, i]));
  const E = edges.map((e) => [idx.get(e.source), idx.get(e.target)]);
  const n = ids.length;
  for (let it = 0; it < 260; it++) {
    const cool = 1 - it / 260;
    const F = P.map(() => ({ x: 0, y: 0 }));
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
      let dx = P[i].x - P[j].x, dy = P[i].y - P[j].y; let d2 = dx * dx + dy * dy || 0.01;
      const f = 26000 / d2; const d = Math.sqrt(d2); dx /= d; dy /= d;
      F[i].x += dx * f; F[i].y += dy * f; F[j].x -= dx * f; F[j].y -= dy * f;
    }
    for (const [a, b] of E) {
      const dx = P[b].x - P[a].x, dy = P[b].y - P[a].y; const d = Math.sqrt(dx * dx + dy * dy) || 0.01;
      const f = (d - 150) * 0.04; F[a].x += (dx / d) * f; F[a].y += (dy / d) * f; F[b].x -= (dx / d) * f; F[b].y -= (dy / d) * f;
    }
    for (let i = 0; i < n; i++) {
      if (ids[i] === G.focus) continue;
      F[i].x -= P[i].x * 0.006; F[i].y -= P[i].y * 0.006;
      const m = Math.min(30 * cool + 1, Math.hypot(F[i].x, F[i].y));
      const len = Math.hypot(F[i].x, F[i].y) || 1;
      P[i].x += (F[i].x / len) * m; P[i].y += (F[i].y / len) * m;
    }
  }
}

function shape(t, focus) {
  const s = focus ? 1.35 : 1;
  const c = `node-shape n-${t}`;
  switch (t) {
    case "concept": return svg("circle", { r: 9 * s, class: c });
    case "case": return svg("rect", { x: -8 * s, y: -8 * s, width: 16 * s, height: 16 * s, class: c });
    case "statute": return svg("polygon", { points: [[0, -11], [11, 0], [0, 11], [-11, 0]].map(([x, y]) => `${x * s},${y * s}`).join(" "), class: c });
    case "area": return svg("polygon", { points: [0, 1, 2, 3, 4, 5].map((i) => `${Math.cos((Math.PI / 3) * i) * 11 * s},${Math.sin((Math.PI / 3) * i) * 11 * s}`).join(" "), class: c });
    case "module": return svg("rect", { x: -12 * s, y: -7 * s, width: 24 * s, height: 14 * s, rx: 2, class: c });
    case "principle": return svg("polygon", { points: [[0, -11], [10, 8], [-10, 8]].map(([x, y]) => `${x * s},${y * s}`).join(" "), class: c });
  }
}
const SHAPE_NAME = { concept: "circle", case: "square", statute: "diamond", area: "hexagon", module: "rectangle", principle: "triangle" };
const PLURAL = { concept: "Concepts", case: "Cases", statute: "Statutes", area: "Areas of law", module: "Modules", principle: "Principles" };
const groupOf = (type) => REL[type].group;

export function renderConnections(route) {
  const fq = route.query.get("focus");
  const [ft, fid] = fq ? fq.split(":") : ["concept", "fair-use"];
  const focusId = get(ft, fid) ? fid : "fair-use";
  if (G.focus !== focusId) { G.focus = focusId; G.expanded = new Set(); G.pos = new Map(); G.selected = { kind: "node", id: focusId }; G.fit = true; }
  const area = route.query.get("area") || "";
  G.view = route.query.get("view") === "list" ? "list" : "graph";

  const panel = h("aside", { class: "panel", "aria-label": "Details" });
  const stage = h("div");
  const counts = h("p", { class: "muted", style: "font-size:.85rem;margin:.4rem 0", "aria-live": "polite" });

  // ---- controls ----
  const allNodes = NODE_TYPES.flatMap((t) => Object.values(D.byType[t]).map((x) => ({ t, id: x.id, l: fullLabel(t, x.id) })));
  const searchIn = h("input", { type: "search", id: "g-search", list: "g-nodes", placeholder: "Type a concept, case, statute…", autocomplete: "off" });
  const dl = h("datalist", { id: "g-nodes" }, allNodes.map((n) => h("option", { value: n.l })));
  const go = () => { const v = searchIn.value.trim().toLowerCase(); if (!v) return; const hit = allNodes.find((n) => n.l.toLowerCase() === v) || allNodes.find((n) => n.l.toLowerCase().includes(v)); if (!hit) { announce("No match. Try another name."); return; } setFocus(hit.t, hit.id); };
  const searchForm = h("form", { class: "field", role: "search", "aria-label": "Find a node" }, h("label", { for: "g-search" }, "Start from"), h("div", { class: "row", style: "flex-wrap:nowrap" }, searchIn, h("button", { type: "submit", class: "btn" }, "Go")), dl);
  searchForm.addEventListener("submit", (e) => { e.preventDefault(); go(); });

  const checks = (legendText, items, set, labelFn) => h("fieldset", {}, h("legend", {}, legendText), h("div", { class: "checks" }, items.map((v) => {
    const id = `gf-${v}`; const box = h("input", { type: "checkbox", id, checked: set.has(v) });
    box.addEventListener("change", () => { box.checked ? set.add(v) : set.delete(v); paint(); });
    return h("label", { class: "check", for: id }, box, h("span", {}, labelFn(v)));
  })));
  const presentRel = new Set(D.edges.map((e) => e.type));
  const filters = h("details", { class: "graph-filters" },
    h("summary", {}, "Filters: show or hide types of items and connections"),
    h("div", { class: "filters", style: "border:0;padding-top:.4rem" },
      checks("Node types", NODE_TYPES, G.nodeTypes, (t) => `${PLURAL[t]} (${SHAPE_NAME[t]})`),
      select("g-area", "Area of law", areaOptions(), area, (v) => { setQuery({ area: v }); window.dispatchEvent(new Event("lic:rerender")); }),
      ...REL_GROUPS.map((g) => checks(g.label, g.types.filter((t) => presentRel.has(t)), G.relTypes, (t) => REL[t].label))));

  const viewBtn = (v, text) => { const b = h("button", { type: "button", class: "btn btn-quiet", "aria-pressed": String(G.view === v) }, text); b.addEventListener("click", () => { G.view = v; setQuery({ view: v === "list" ? "list" : "" }); paint(); viewBtns.forEach((x) => x.setAttribute("aria-pressed", String(x === b))); }); return b; };
  const viewBtns = [viewBtn("graph", "Graph view"), viewBtn("list", "Table view")];

  function setFocus(t, id) {
    G.focus = id; G.expanded = new Set(); G.pos = new Map(); G.selected = { kind: "node", id }; G.fit = true;
    setQuery({ focus: `${t}:${id}` }); paint(); announce(`Now centered on ${fullLabel(t, id)}.`);
  }
  function expand(id) { G.expanded.add(id); G.fit = true; paint(); document.querySelector(`.node[data-id="${CSS.escape(id)}"]`)?.focus(); announce(`Showing connections of ${fullLabel(typeOf(id), id)}.`); }

  // ---- render ----
  let graph;
  function paint() {
    graph = computeGraph(area);
    counts.textContent = `Now showing ${plural(graph.nodes.size, "item")} and ${plural(graph.edges.length, "connection")} around ${fullLabel(typeOf(G.focus), G.focus).replace(/\.$/, "")}.`;
    stage.replaceChildren(...(G.view === "graph" ? [graphView()] : [tableIntro(), tableView()]));
    paintPanel();
  }

  function graphView() {
    layout(graph.nodes, graph.edges);
    const W = 900, H = 620;
    const world = svg("g", {});
    const applyZoom = () => world.setAttribute("transform", `translate(${W / 2 + G.zoom.x} ${H / 2 + G.zoom.y}) scale(${G.zoom.k})`);
    const sel = G.selected;
    const hood = new Set();
    if (sel?.kind === "node") { hood.add(sel.id); for (const e of graph.edges) if (e.source === sel.id || e.target === sel.id) { hood.add(e.source); hood.add(e.target); } }
    const defs = svg("defs", {}, svg("marker", { id: "arrow", viewBox: "0 0 10 10", refX: 19, refY: 5, markerWidth: 7, markerHeight: 7, orient: "auto-start-reverse" }, svg("path", { d: "M0,0 L10,5 L0,10 z", class: "arrow" })));
    const edgeLayer = svg("g", {}), nodeLayer = svg("g", {});
    for (const e of graph.edges) {
      const a = G.pos.get(e.source), b = G.pos.get(e.target);
      const grp = groupOf(e.type);
      const dim = sel?.kind === "node" ? !(e.source === sel.id || e.target === sel.id) : sel?.kind === "edge" ? sel.id !== e.id : false;
      const g = svg("g", { class: `edge ${grp} ${dim ? "dim" : ""} ${sel?.kind === "edge" && sel.id === e.id ? "selected" : ""}` },
        svg("line", { x1: a.x, y1: a.y, x2: b.x, y2: b.y, class: "edge-line", "marker-end": grp === "citation" ? "url(#arrow)" : null }),
        svg("line", { x1: a.x, y1: a.y, x2: b.x, y2: b.y, class: "edge-hit" }),
        grp !== "structural" ? svg("text", { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 - 3, "text-anchor": "middle", class: "edge-label" }, REL[e.type].label) : null);
      g.addEventListener("click", (ev) => { ev.stopPropagation(); G.selected = { kind: "edge", id: e.id }; paint(); });
      edgeLayer.append(g);
    }
    for (const [id, t] of graph.nodes) {
      const p = G.pos.get(id);
      const isF = id === G.focus;
      const deg = (D.edgesOf[id] || []).length;
      const g = svg("g", { class: `node ${isF ? "is-focus" : ""} ${sel?.kind === "node" && sel.id === id ? "selected" : ""} ${sel?.kind === "node" && !hood.has(id) ? "dim" : ""}`, transform: `translate(${p.x} ${p.y})`, tabindex: 0, role: "button",
        "aria-label": `${TYPE_LABEL[t]}: ${fullLabel(t, id).replace(/\.$/, "")}. ${deg} connections in total.${isF ? " Current starting point." : ""}` },
        shape(t, isF), svg("text", { y: isF ? 26 : 22, "text-anchor": "middle", class: "node-label" }, label(t, id).length > 30 ? label(t, id).slice(0, 29) + "…" : label(t, id)));
      const choose = () => { G.selected = { kind: "node", id }; paint(); document.querySelector(`.node[data-id="${CSS.escape(id)}"]`)?.focus(); };
      g.dataset.id = id;
      g.addEventListener("click", (ev) => { ev.stopPropagation(); choose(); });
      g.addEventListener("dblclick", (ev) => { ev.stopPropagation(); expand(id); });
      g.addEventListener("keydown", (ev) => { if (ev.key === "Enter" || ev.key === " ") { ev.preventDefault(); choose(); } else if (ev.key === "+" || ev.key === "e") { ev.preventDefault(); expand(id); } });
      nodeLayer.append(g);
    }
    world.append(edgeLayer, nodeLayer);
    if (G.fit) {
      const pts = [...graph.nodes.keys()].map((id) => G.pos.get(id));
      const xs = pts.map((p) => p.x), ys = pts.map((p) => p.y);
      const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);
      const k = Math.min(1.5, (W - 160) / Math.max(1, maxX - minX), (H - 90) / Math.max(1, maxY - minY));
      G.zoom = { k, x: -((minX + maxX) / 2) * k, y: -((minY + maxY) / 2) * k };
    }
    applyZoom();
    const root = svg("svg", { class: "graph-svg", viewBox: `0 0 ${W} ${H}`, role: "group", "aria-label": `Knowledge graph centered on ${fullLabel(typeOf(G.focus), G.focus)}. Use Tab to move between items and Enter to select one. The table view lists the same connections.` }, defs, world);
    // Pan & zoom. Dragging pans the map from anywhere, including on an item or a line;
    // a press that doesn't move still counts as a click. Two fingers pinch to zoom.
    const pts = new Map();
    let drag = null, pinch = null, justDragged = false;
    const scale = () => W / root.getBoundingClientRect().width;
    root.addEventListener("pointerdown", (e) => {
      if (e.button !== 0 && e.pointerType === "mouse") return;
      pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pts.size === 2) {
        const [a, b] = [...pts.values()];
        pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), k: G.zoom.k }; drag = null; return;
      }
      drag = { id: e.pointerId, x: e.clientX, y: e.clientY, ox: G.zoom.x, oy: G.zoom.y, moved: false, onItem: !!e.target.closest(".node, .edge") };
    });
    root.addEventListener("pointermove", (e) => {
      if (!pts.has(e.pointerId)) return;
      pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pinch && pts.size === 2) {
        const [a, b] = [...pts.values()];
        G.fit = false; G.zoom.k = Math.min(3, Math.max(0.3, pinch.k * Math.hypot(a.x - b.x, a.y - b.y) / (pinch.d || 1))); applyZoom(); return;
      }
      if (!drag || drag.id !== e.pointerId) return;
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      if (!drag.moved && Math.hypot(dx, dy) < 5) return;
      if (!drag.moved) { drag.moved = true; root.setPointerCapture(e.pointerId); root.classList.add("dragging"); }
      const s = scale(); G.fit = false; G.zoom.x = drag.ox + dx * s; G.zoom.y = drag.oy + dy * s; applyZoom();
    });
    const release = (e) => {
      pts.delete(e.pointerId);
      if (pts.size < 2) pinch = null;
      if (drag && drag.id === e.pointerId) {
        if (drag.moved) { justDragged = true; setTimeout(() => (justDragged = false), 0); }
        else if (!drag.onItem && e.type === "pointerup" && G.selected) { G.selected = null; paint(); }
        drag = null; root.classList.remove("dragging");
      }
    };
    root.addEventListener("pointerup", release); root.addEventListener("pointercancel", release);
    // After a drag, swallow the click so the item under the pointer isn't selected.
    root.addEventListener("click", (e) => { if (justDragged) { e.stopPropagation(); e.preventDefault(); } }, true);
    root.addEventListener("wheel", (e) => { e.preventDefault(); G.fit = false; G.zoom.k = Math.min(3, Math.max(0.3, G.zoom.k * (e.deltaY < 0 ? 1.12 : 0.89))); applyZoom(); }, { passive: false });
    // Arrow keys pan the map while an item on it has focus.
    root.addEventListener("keydown", (e) => {
      const step = { ArrowLeft: [60, 0], ArrowRight: [-60, 0], ArrowUp: [0, 60], ArrowDown: [0, -60] }[e.key];
      if (!step) return;
      e.preventDefault(); G.fit = false; G.zoom.x += step[0]; G.zoom.y += step[1]; applyZoom();
    });
    const zb = (text, aria, fn) => { const b = h("button", { type: "button", "aria-label": aria }, text); b.addEventListener("click", () => { fn(); applyZoom(); }); return b; };
    const tools = h("div", { class: "graph-tools" },
      zb("+", "Zoom in", () => { G.fit = false; G.zoom.k = Math.min(3, G.zoom.k * 1.2); }),
      zb("−", "Zoom out", () => { G.fit = false; G.zoom.k = Math.max(0.3, G.zoom.k / 1.2); }),
      zb("←", "Move map left", () => { G.fit = false; G.zoom.x += 80; }),
      zb("↑", "Move map up", () => { G.fit = false; G.zoom.y += 80; }),
      zb("↓", "Move map down", () => { G.fit = false; G.zoom.y -= 80; }),
      zb("→", "Move map right", () => { G.fit = false; G.zoom.x -= 80; }),
      zb("Reset", "Reset view and collapse expanded items", () => { G.fit = true; G.expanded = new Set(); G.selected = { kind: "node", id: G.focus }; paint(); announce("View reset."); }));
    return h("div", { class: "graph-frame" }, root, tools, h("p", { class: "graph-hint" }, "Click and drag anywhere to move around · Scroll, pinch, or +/− to zoom · Click an item or line for details · Double-click an item to expand it"));
  }

  function tableView() {
    const rows = graph.edges.slice().sort((a, b) => groupOf(a.type).localeCompare(groupOf(b.type)) || a.type.localeCompare(b.type));
    return h("div", {},
      h("div", { class: "table-wrap" }, h("table", {},
        h("caption", {}, `Connections around ${fullLabel(typeOf(G.focus), G.focus)}`),
        h("thead", {}, h("tr", {}, ["From", "Relationship", "To", "Basis", "Explanation"].map((t) => h("th", { scope: "col" }, t)))),
        h("tbody", {}, rows.map((e) => h("tr", {},
          h("td", {}, nodeLink(e.sourceType, e.source)),
          h("th", { scope: "row" }, REL[e.type].label),
          h("td", {}, nodeLink(e.targetType, e.target)),
          h("td", {}, basisText(e)),
          h("td", {}, e.note || REL[e.type].text)))))),
      h("p", { class: "muted", style: "font-size:.85rem" }, "Each row is one connection on the map. Click a name to open its page, or “Center here” to make it the new starting point."));
  }
  function tableIntro() {
    return h("p", { class: "muted", style: "font-size:.88rem;margin:.2rem 0 .6rem" }, "The table lists the same connections as the map, one per row. It works well with a keyboard or screen reader.");
  }
  const nodeLink = (t, id) => h("span", {}, h("a", { href: hrefOf(t, id) }, fullLabel(t, id)), " ", h("span", { class: "type-label" }, TYPE_LABEL[t]), " ", (() => { const b = h("button", { type: "button", class: "link-button", style: "font-size:.82rem" }, "Center here"); b.addEventListener("click", () => setFocus(t, id)); return b; })());
  const basisText = (e) => e.basis === "opinion" ? basisTag("opinion") : e.basis === "course" ? tag("Course connection") : tag("Course structure");

  function paintPanel() {
    panel.replaceChildren();
    const sel = G.selected;
    if (sel?.kind === "edge") {
      const e = D.edges.find((x) => x.id === sel.id);
      if (!e) return;
      put(panel, h("p", { class: "panel-hint" }, "You selected a line. It explains why these two items are linked and where that link comes from."), kicker("Connection"), h("h2", {}, `${label(e.sourceType, e.source)} ${REL[e.type].label} ${label(e.targetType, e.target)}`),
        h("p", {}, basisText(e)),
        h("p", {}, e.note || REL[e.type].text),
        h("p", { class: "muted", style: "font-size:.88rem" }, h("strong", {}, `What “${REL[e.type].label}” means: `), REL[e.type].text),
        e.basis === "opinion" ? h("p", { class: "muted", style: "font-size:.85rem" }, "Checked in the citing opinion's text. A citation alone doesn't mean the court agreed.") : e.basis === "course" ? h("p", { class: "muted", style: "font-size:.85rem" }, "A conceptual link from the course materials, not a citation between opinions.") : null,
        h("ul", {}, h("li", {}, h("a", { href: hrefOf(e.sourceType, e.source) }, `Open ${fullLabel(e.sourceType, e.source)}`)), h("li", {}, h("a", { href: hrefOf(e.targetType, e.target) }, `Open ${fullLabel(e.targetType, e.target)}`))));
      return;
    }
    const id = sel?.kind === "node" ? sel.id : G.focus;
    const t = typeOf(id); const x = get(t, id);
    const conns = (D.edgesOf[id] || []).filter((e) => G.relTypes.has(e.type));
    const exp = h("button", { type: "button", class: "btn", disabled: G.expanded.has(id) || id === G.focus }, G.expanded.has(id) || id === G.focus ? "Neighbors shown" : "Show its connections");
    exp.addEventListener("click", () => expand(id));
    const center = h("button", { type: "button", class: "btn btn-quiet", disabled: id === G.focus }, "Center here");
    center.addEventListener("click", () => setFocus(t, id));
    const s = summary(t, x);
    put(panel, h("p", { class: "panel-hint" }, id === G.focus ? "This is your starting point. Click any other item on the map to read about it here." : "You selected this item. “Show its connections” adds its neighbors to the map; “Center here” starts a new map from it."),
      kicker(`${TYPE_LABEL[t]}${id === G.focus ? " · starting point" : ""}`), h("h2", {}, fullLabel(t, id)),
      t === "case" ? h("p", {}, basisTag(x.verified)) : null,
      s ? h("p", {}, s) : null,
      h("div", { class: "row" }, exp, center),
      t !== "principle" && t !== "area" ? h("p", { style: "margin-top:.6rem" }, h("a", { href: hrefOf(t, id) }, t === "module" ? "Open this module →" : "Open in Learn →")) : t === "area" ? h("p", { style: "margin-top:.6rem" }, h("a", { href: `#/learn/cases?area=${id}` }, "Browse cases in this area →")) : h("p", { class: "muted", style: "font-size:.88rem" }, "Principles come from the Week 1 materials. ", h("a", { href: "#/modules/week01" }, "Open Week 1 →")),
      h("h3", {}, `Connections (${conns.length})`),
      conns.length ? h("p", { class: "muted", style: "font-size:.85rem;margin:0 0 .3rem" }, "Click one to see what the link means.") : null,
      conns.length ? h("ul", { class: "rule-list" }, conns.slice(0, 40).map((e) => {
        const out = e.source === id; const ot = out ? e.targetType : e.sourceType; const oid = out ? e.target : e.source;
        const b = h("button", { type: "button", class: "link-button" }, out ? `${REL[e.type].label} ${label(ot, oid)}` : `${label(ot, oid)} ${REL[e.type].label} this`);
        b.addEventListener("click", () => { if (!graph.nodes.has(oid)) G.expanded.add(id); G.selected = { kind: "edge", id: e.id }; paint(); });
        return h("li", {}, b, h("span", { class: "sub" }, TYPE_LABEL[ot]));
      })) : h("p", { class: "muted" }, "No connections with the current filters."));
  }

  // ---- legend ----
  const legend = h("details", { class: "legend", open: true }, h("summary", {}, "Key: what the shapes and lines mean"),
    h("p", { class: "label" }, "Item types (shape and label)"),
    h("ul", {}, NODE_TYPES.map((t) => h("li", {}, svg("svg", { width: 26, height: 26, viewBox: "-13 -13 26 26", "aria-hidden": "true" }, shape(t, false)), `${TYPE_LABEL[t]} (${SHAPE_NAME[t]})`))),
    h("p", { class: "label" }, "Connection styles"),
    h("ul", {},
      h("li", {}, svg("svg", { width: 40, height: 10, "aria-hidden": "true" }, svg("line", { x1: 0, y1: 5, x2: 40, y2: 5, style: "stroke:var(--text);stroke-width:2" })), "Solid with arrow: one opinion cites another (labeled cites, applies, follows, clarifies, criticizes)"),
      h("li", {}, svg("svg", { width: 40, height: 10, "aria-hidden": "true" }, svg("line", { x1: 0, y1: 5, x2: 40, y2: 5, style: "stroke:var(--muted);stroke-width:1.5;stroke-dasharray:6 4" })), "Dashed: conceptual link from the course (illustrates, governed by, related)"),
      h("li", {}, svg("svg", { width: 40, height: 10, "aria-hidden": "true" }, svg("line", { x1: 0, y1: 5, x2: 40, y2: 5, style: "stroke:var(--rule-strong);stroke-width:1.5;stroke-dasharray:1.5 4;stroke-linecap:round" })), "Dotted: course structure (belongs to an area, introduced in a module)")),
    h("p", { class: "muted", style: "font-size:.82rem" }, "No case in the supplied opinions was verified as distinguishing, narrowing, or overruling another, so those labels don't appear."));

  // ---- how to use ----
  const STARTS = [
    ["concept", "fair-use", "Which cases illustrate fair use?"],
    ["case", "grokster", "How does Grokster relate to Sony and Cox?"],
    ["statute", "usc47-230", "What depends on Section 230?"],
    ["module", "week08", "What does Week 8 (Generative AI) cover?"],
  ].filter(([t, id]) => get(t, id));
  const help = h("details", { class: "card tone-amber how-to", open: St.S.graphHelp },
    h("summary", {}, "How to use this page"),
    h("p", {}, "This page is a map of how the course fits together. Each shape is an item from the course (a concept, case, statute, area of law, module, or principle), and each line is a relationship between two items, such as a case that ", h("em", {}, "illustrates"), " a concept or an opinion that ", h("em", {}, "cites"), " another case."),
    h("ol", { class: "steps" },
      h("li", {}, h("strong", {}, "Pick a starting point. "), "Type a name in “Start from” and press Go, or choose a question below. The map shows that item in the center with everything directly linked to it."),
      h("li", {}, h("strong", {}, "Click an item "), "to read about it in the details panel (beside the map, or below it on smaller screens). Items not linked to it fade so you can see its neighbors."),
      h("li", {}, h("strong", {}, "Click a line "), "to see why two items are connected and whether the link comes from a court opinion or from the course materials."),
      h("li", {}, h("strong", {}, "Move around. "), "Click and drag anywhere on the map to move it, and scroll (or pinch on a phone or trackpad) to zoom. The arrow and +/− buttons in the corner do the same."),
      h("li", {}, h("strong", {}, "Grow the map. "), "Select an item and press “Show its connections” (or double-click it) to add its neighbors. Press “Center here” to start over from that item."),
      h("li", {}, h("strong", {}, "Narrow it down. "), "Use Filters to hide item or connection types, or limit the map to one area of law. Reset puts the map back to its starting view.")),
    h("p", { class: "label" }, "Try a question"),
    h("div", { class: "row quick-starts" }, STARTS.map(([t, id, q]) => { const b = h("button", { type: "button", class: "btn btn-quiet" }, q); b.addEventListener("click", () => setFocus(t, id)); return b; })),
    h("p", { class: "muted", style: "font-size:.85rem;margin-top:.7rem" }, "Using a keyboard or screen reader? Choose “Table view” for the same connections as a list, or press Tab to move between items on the map, Enter to select one, E to expand it, and the arrow keys to move the map."));
  help.addEventListener("toggle", () => { St.S.graphHelp = help.open; St.save(); });

  paint();
  return h("div", { class: "page" },
    h("header", { class: "page-head" }, kicker("How the course fits together"), h("h1", {}, "Connections"),
      h("p", { class: "meta" }, "See how concepts, cases, statutes, and modules relate, and why. Useful for reviewing a topic, comparing cases, or planning an analysis.")),
    help,
    h("div", { class: "graph-layout" },
      h("div", {}, h("div", { class: "row spread", style: "align-items:end;margin-bottom:.4rem" }, searchForm, h("div", { class: "row", role: "group", "aria-label": "Display" }, viewBtns)), filters, counts, stage, legend),
      panel));
}
