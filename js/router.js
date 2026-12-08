// Hash routing helpers: #/tab/sub/id?key=value
export function parseRoute() {
  const raw = location.hash.replace(/^#\/?/, "");
  const [path, qs] = raw.split("?");
  return { parts: path.split("/").filter(Boolean).map(decodeURIComponent), query: new URLSearchParams(qs || "") };
}

// Update query parameters in place (no re-render) so filters survive refresh and sharing.
export function setQuery(params) {
  const { parts, query } = parseRoute();
  for (const [k, v] of Object.entries(params)) { if (v == null || v === "" || v === false) query.delete(k); else query.set(k, v); }
  const qs = query.toString();
  history.replaceState(null, "", `#/${parts.join("/")}${qs ? "?" + qs : ""}`);
}

export const rerender = () => window.dispatchEvent(new Event("lic:rerender"));
