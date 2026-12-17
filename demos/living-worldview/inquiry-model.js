import {
  recordType,
  citationsFor,
  verificationLabel,
  verificationLog,
} from "./reasoning.js";
// An explicit projection of recorded relationships. A citation is not a truth verdict.
export const sourceId = (url) => `source:${url.trim()}`;
export function buildInquiry(debate) {
  const nodes = [],
    edges = [],
    byId = new Map(),
    edgeIds = new Set();
  const add = (n) => {
    if (!byId.has(n.id)) {
      nodes.push(n);
      byId.set(n.id, n);
    }
    return byId.get(n.id);
  };
  const edge = (from, to, kind) => {
    const id = `${from}|${kind}|${to}`;
    if (byId.has(from) && byId.has(to) && !edgeIds.has(id)) {
      edgeIds.add(id);
      edges.push({ id, from, to, kind });
    }
  };
  const active = debate.contributions.filter((c) => c.status !== "withdrawn");
  debate.participants.forEach((p) =>
    add({
      id: `person:${p.id}`,
      kind: "position",
      label: p.name,
      text: p.position,
      role: p.role,
      author: p.id,
      record: p,
    }),
  );
  active.forEach((c) =>
    add({
      id: `claim:${c.id}`,
      kind: c.kind,
      label: c.text,
      text: c.text,
      role: c.role,
      author: c.participantId,
      record: c,
      number: debate.contributions.indexOf(c) + 1,
    }),
  );
  for (const c of active) {
    const id = `claim:${c.id}`;
    edge(
      id,
      `person:${c.participantId}`,
      c.kind === "subbelief" ? c.positionImpact : "authored by",
    );
    if (c.targetId)
      edge(
        id,
        `claim:${c.targetId}`,
        c.kind === "challenge" ? "challenges" : "responds to",
      );
    if (c.source?.trim()) {
      add({
        id: sourceId(c.source),
        kind: "source",
        label: sourceName(c.source),
        text: c.source.trim(),
        record: { url: c.source.trim() },
      });
      edge(id, sourceId(c.source), "cites");
    }
  }
  if (debate.synthesis) {
    add({
      id: "synthesis",
      kind: "synthesis",
      label: "Inquiry synthesis",
      text: debate.synthesis.summary || "Findings from this inquiry",
      record: debate.synthesis,
      role: "synthesis",
    });
    for (const url of (debate.synthesis.references || "")
      .split(/\r?\n/)
      .map((s) => s.trim())
      .filter(Boolean)) {
      add({
        id: sourceId(url),
        kind: "source",
        label: sourceName(url),
        text: url,
        record: { url },
      });
      edge("synthesis", sourceId(url), "references");
    }
  }
  nodes
    .filter((n) => n.kind === "source")
    .forEach((n, i) => {
      n.number = i + 1;
    });
  return {
    nodes,
    edges,
    byId,
    withdrawn: debate.contributions.filter((c) => c.status === "withdrawn"),
  };
}
export function sourceName(url) {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}
export function neighborhood(graph, id) {
  const ids = new Set([id]);
  for (const e of graph.edges)
    if (e.from === id || e.to === id) {
      ids.add(e.from);
      ids.add(e.to);
    }
  return ids;
}
export function matchingNodes(
  graph,
  { query = "", kind = "all", author = "all" } = {},
) {
  const q = query.trim().toLowerCase();
  return graph.nodes.filter(
    (n) =>
      (kind === "all" ||
        n.kind === kind ||
        (kind === "claims" &&
          ["subbelief", "challenge", "response"].includes(n.kind))) &&
      (author === "all" || n.author === author) &&
      (!q ||
        `${n.label} ${n.text} ${n.record.sourceNote || ""} ${n.record.participantName || ""}`
          .toLowerCase()
          .includes(q)),
  );
}
export function layoutInquiry(graph) {
  const positions = new Map(),
    claims = graph.nodes.filter((n) =>
      ["subbelief", "challenge", "response"].includes(n.kind),
    );
  const people = graph.nodes.filter((n) => n.kind === "position"),
    sources = graph.nodes.filter((n) => n.kind === "source");
  // Contribution order is durable. No simulated forces or similarity-derived edges.
  claims.forEach((n, i) =>
    positions.set(n.id, { x: 330, y: 65 + i * 124, w: 270, h: 94 }),
  );
  people.forEach((p, i) =>
    positions.set(p.id, { x: 30, y: 65 + i * 140, w: 220, h: 100 }),
  );
  sources.forEach((n, i) =>
    positions.set(n.id, { x: 700, y: 65 + i * 112, w: 220, h: 84 }),
  );
  const height = Math.max(
    540,
    ...Array.from(positions.values(), (p) => p.y + p.h + 70),
  );
  if (graph.byId.has("synthesis"))
    positions.set("synthesis", { x: 30, y: height - 10, w: 220, h: 100 });
  return {
    positions,
    width: 950,
    height: graph.byId.has("synthesis") ? height + 135 : height,
  };
}
export function inquiryMarkdown(d) {
  const s = d.synthesis;
  const lines = [
    `# ${d.question}`,
    "",
    "Local inquiry record. Agent findings are separate from personal views.",
    "",
    `Status: ${s ? (s.status === "stale" ? "Synthesis needs refresh" : "Synthesis available") : "Research in progress"}`,
    "",
    "## Starting positions",
  ];
  if (d.seedView) {
    const seed = d.seedView;
    lines.splice(
      lines.length - 1,
      0,
      "## Source view snapshot",
      "",
      `View ID: ${seed.viewId}`,
      `Captured: ${seed.capturedAt}`,
      `Title: ${seed.title}`,
      `Status: ${seed.status}; confidence: ${seed.confidence}`,
      "Owner-authored context, not independently verified evidence.",
      "",
      seed.statement,
      "",
      `Scope: ${seed.scope || "Not recorded."}`,
      `Evidence / reasons: ${seed.evidence || "Not recorded."}`,
      `Uncertainty: ${seed.uncertainty || "Not recorded."}`,
      "",
    );
  }
  for (const p of d.participants)
    lines.push("", `### ${p.name} (${p.role})`, "", p.position);
  if (s) {
    lines.push("", "## Synthesis", "", s.summary || "");
    if (s.staleReason) lines.push("", `STALE: ${s.staleReason}`);
    for (const [label, key] of [
      ["Supported points", "supported"],
      ["Disagreements", "disagreements"],
      ["Unknowns", "unknowns"],
      ["What could change minds", "mindChanging"],
      ["Source references", "references"],
    ])
      lines.push("", `### ${label}`, "", s[key] || "Not recorded.");
  }
  lines.push("", "## Contribution record");
  for (const c of d.contributions)
    lines.push(
      "",
      `### ${recordType(c)} (${c.kind}) · ${c.participantName}${c.status === "withdrawn" ? " · WITHDRAWN" : ""}`,
      "",
      `ID: ${c.id}`,
      c.targetId ? `Target: ${c.targetId}` : "",
      c.text,
      c.source ? `Source: ${c.source}` : "",
      c.sourceNote || "",
      c.status === "withdrawn"
        ? `Withdrawal: ${c.withdrawalReason || "No reason recorded"}`
        : "",
    );
  if (d.capture) lines.push("", "## Starting material", "", d.capture);
  if (d.subject)
    lines.push(
      "",
      "## Follow-up subject",
      "",
      JSON.stringify(d.subject, null, 2),
    );
  lines.push("", "## Explicit reasoning");
  for (const c of d.contributions) {
    lines.push(
      "",
      `### ${c.id} · ${recordType(c)} · ${c.status}`,
      "",
      c.text,
      "",
      `Reasoning: ${c.reasoning || "Not recorded"}`,
    );
    if (recordType(c) === "fact") {
      lines.push(
        `Verification: ${verificationLabel(c.verification)} — ${c.verificationNote || "Not independently checked by the app"}`,
      );
      const log = verificationLog(c);
      if (log.length > 1)
        lines.push(
          "Verification history (oldest first):",
          ...log.map(
            (h) =>
              `- ${h.at || "date not recorded"} · ${verificationLabel(h.status)} · ${h.actor && h.actor !== "unknown" ? h.actor : "Checker not recorded"}${h.note ? ` — ${h.note}` : ""}`,
          ),
        );
    }
    for (const ref of citationsFor(c))
      lines.push(
        `Citation: ${ref.url}`,
        `Establishes: ${ref.note || "Not recorded"}`,
        ref.excerpt ? `Excerpt: ${ref.excerpt}` : "",
        ref.originUrl ? `Upstream origin: ${ref.originUrl}` : "",
      );
    if (c.data)
      lines.push(
        "",
        "Authored journey data / committed snapshots:",
        "```json",
        JSON.stringify(
          {
            version: c.version,
            seal: c.seal,
            supersededBy: c.supersededBy,
            ...c.data,
          },
          null,
          2,
        ),
        "```",
      );
    for (const rel of c.relations || [])
      lines.push(`Relation: ${rel.kind} → ${rel.targetId} — ${rel.rationale}`);
  }
  if (d.links?.length)
    lines.push(
      "",
      "## Connected inquiries",
      "",
      ...d.links.map(
        (l) => `${l.targetInquiryId}: ${l.relation} — ${l.rationale}`,
      ),
    );
  if (d.synthesis?.recordRefs?.length)
    lines.push(
      "",
      "Synthesis record references: " + d.synthesis.recordRefs.join(", "),
    );
  if (d.synthesis?.positionNotes)
    lines.push("", "Perspective changes: " + d.synthesis.positionNotes);
  if (d.decision)
    lines.push(
      "",
      "## Owner decision",
      "",
      `${d.decision.action}${d.decision.stale ? " — needs review" : ""}: ${d.decision.reason}`,
    );
  for (const source of d.sourceRecords || [])
    if (
      d.subject?.sourceId === source.id ||
      d.contributions.some((c) =>
        citationsFor(c).some((ref) => ref.url === source.url),
      )
    ) {
      lines.push(
        "",
        "## Source context: " + source.url,
        "",
        `Type: ${source.kind}. Scoped judgments, not universal credibility ratings.`,
      );
      for (const a of source.assessments || [])
        lines.push(
          "",
          `${a.verdict} for ${a.scope} — ${a.createdAt}${a.stale ? " — evidence needs review" : ""}`,
          a.rationale,
          ...a.evidence.map((e) => `Evidence ${e.recordId}: ${e.text}`),
        );
    }
  if (d.workflow === "compass")
    lines.push(
      "",
      "## Intended use",
      "",
      (d.purpose || "understand") + ": " + (d.intent || ""),
    );
  if (d.scopeHistory?.length)
    lines.push(
      "",
      "## Earlier questions",
      "",
      ...d.scopeHistory.map(
        (x) => x.question + " — " + x.reason + " (" + x.at + ")",
      ),
    );
  if (d.guideSuggestions?.length)
    lines.push(
      "",
      "## Guide proposals and owner reviews",
      "",
      "```json",
      JSON.stringify(d.guideSuggestions, null, 2),
      "```",
    );
  if (d.decision)
    lines.push(
      "",
      "Revisit condition: " + (d.decision.revisitCondition || "Not recorded"),
      "```json",
      JSON.stringify(
        { current: d.decision, history: d.decisionHistory || [] },
        null,
        2,
      ),
      "```",
    );
  return lines.join("\n");
}
