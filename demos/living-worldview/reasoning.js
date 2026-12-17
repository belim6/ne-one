// Semantic form and evidence status are distinct. Legacy records remain unclassified.
export const recordType = (r) =>
  r.recordType || (["fact", "claim"].includes(r.kind) ? r.kind : "legacy");
// Verification statuses a fact can be given today. "checked" is an older label:
// it stays readable on old records but cannot be written any more, because it
// did not say whether the quote was found or the finding itself was tested.
export const VERIFICATION_STATUSES = [
  "reported",
  "quote-confirmed",
  "independently-tested",
  "disputed",
];
const VERIFICATION_LABELS = {
  reported: "Reported",
  "quote-confirmed": "Quote confirmed",
  "independently-tested": "Independently tested",
  disputed: "Disputed",
  checked: "Checked (older label)",
};
export const verificationLabel = (s) =>
  VERIFICATION_LABELS[s || "reported"] || String(s);
// Every verification ever recorded on a fact, oldest first. The last entry is
// always the current status. Older records kept only the earlier states in
// verificationHistory and the current one in top-level fields; this joins them.
export function verificationLog(r) {
  const log = (r.verificationHistory || []).map((h) => ({ ...h }));
  const at = r.verifiedAt || r.createdAt || null;
  const last = log[log.length - 1];
  if (!log.length)
    log.push({
      status: r.verification || "reported",
      note: r.verificationNote || "",
      at,
      actor: r.verifiedBy || r.actor || null,
    });
  else if (r.verifiedAt && last.at !== r.verifiedAt)
    log.push({
      status: r.verification || "reported",
      note: r.verificationNote || "",
      at: r.verifiedAt,
      actor: r.verifiedBy || null,
    });
  return log;
}
export function citationsFor(r) {
  if (r.citations?.length) return r.citations;
  return r.source
    ? [{ url: r.source, note: r.sourceNote || "", excerpt: "", originUrl: "" }]
    : [];
}
export function project(d) {
  const nodes = d.participants.map((p) => ({
    id: "person:" + p.id,
    rawId: p.id,
    kind: "position",
    title: p.name,
    text: p.position,
    record: p,
  }));
  for (const r of d.contributions.filter((c) => c.status !== "withdrawn"))
    nodes.push({
      id: "claim:" + r.id,
      rawId: r.id,
      kind: recordType(r),
      title: r.text,
      text: r.text,
      record: r,
    });
  const ids = new Map(nodes.map((n) => [n.rawId, n.id])),
    edges = [];
  for (const n of nodes.filter((n) => n.kind !== "position")) {
    const r = n.record;
    for (const rel of r.relations || [])
      if (ids.has(rel.targetId))
        edges.push({
          from: n.id,
          to: ids.get(rel.targetId),
          kind: rel.kind,
          rationale: rel.rationale,
        });
    if (!r.relations?.length && r.targetId && ids.has(r.targetId))
      edges.push({
        from: n.id,
        to: ids.get(r.targetId),
        kind: r.kind === "challenge" ? "challenges" : "responds to",
        rationale: "",
      });
    if (n.kind === "legacy" && r.positionImpact && r.kind === "subbelief")
      edges.push({
        from: n.id,
        to: "person:" + r.participantId,
        kind: "legacy " + r.positionImpact,
        rationale: "",
      });
  }
  const byId = new Map(nodes.map((n) => [n.id, n]));
  return { nodes, edges: edges.filter((e) => byId.has(e.to)), byId };
}
export function cycleLinks(edges) {
  const next = new Map();
  for (const e of edges) {
    if (!next.has(e.from)) next.set(e.from, []);
    next.get(e.from).push(e.to);
  }
  const reaches = (a, b) => {
    const seen = new Set(),
      q = [a];
    while (q.length) {
      const n = q.pop();
      if (n === b) return true;
      if (seen.has(n)) continue;
      seen.add(n);
      q.push(...(next.get(n) || []));
    }
    return false;
  };
  return edges.filter((e) => reaches(e.to, e.from));
}
export function suggestQuestion(text) {
  const t = String(text || "").trim();
  if (/^https?:\/\/\S+$/i.test(t))
    return `What does this source establish, and what are its limits?`;
  return t.endsWith("?")
    ? t
    : `What supports or challenges this: ${t.slice(0, 650).replace(/[.!;:]+$/, "")}?`;
}
export function sourceHost(url) {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}
export function evidenceGroups(d) {
  const groups = new Map();
  for (const c of d.contributions.filter((c) => c.status !== "withdrawn"))
    for (const ref of citationsFor(c)) {
      const key = ref.originUrl || ref.url;
      if (!groups.has(key))
        groups.set(key, {
          url: key,
          records: new Set(),
          documents: new Set(),
          explicit: !!ref.originUrl,
        });
      const g = groups.get(key);
      g.records.add(c.id);
      g.documents.add(ref.url);
      g.explicit ||= !!ref.originUrl;
    }
  return [...groups.values()].map((g) => ({
    ...g,
    records: [...g.records],
    documents: [...g.documents],
  }));
}
