import { deleteButton } from "./delete.js";
import {
  project,
  recordType,
  citationsFor,
  cycleLinks,
  evidenceGroups,
  sourceHost,
  VERIFICATION_STATUSES,
  verificationLabel,
  verificationLog,
} from "./reasoning.js";
import { createCompass, compassDetail, compassAudit } from "./compass.js";
import { inquiryMarkdown } from "./inquiry-model.js";
import { answerHtml, sentenceDetail, answerHistoryHtml, stages } from "./answer.js";
const esc = (s = "") =>
  String(s).replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
const verificationHistoryHtml = (r) => {
  const log = verificationLog(r);
  if (log.length < 2) return "";
  return `<details class="rw-history"><summary>Verification history (${log.length})</summary><ol>${log
    .slice()
    .reverse()
    .map(
      (h) =>
        `<li><strong>${esc(verificationLabel(h.status))}</strong> <small>${h.at ? esc(new Date(h.at).toLocaleString(undefined, { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" })) : "Date not recorded"} · ${esc(h.actor && h.actor !== "unknown" ? h.actor : "Checker not recorded")}</small>${h.note ? `<p>${esc(h.note)}</p>` : ""}</li>`,
    )
    .join("")}</ol></details>`;
};
const short = (s = "", n = 100) => (s.length > n ? s.slice(0, n - 1) + "…" : s);
const date = (s) =>
  new Date(s).toLocaleDateString(undefined, {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
const wrap = (text, width = 36) => {
  const words = text.split(/\s+/),
    lines = [];
  let line = "";
  for (const w of words) {
    if (line.length + w.length + 1 > width && line) {
      lines.push(line);
      line = w;
      if (lines.length === 2) break;
    } else line = (line + " " + w).trim();
  }
  if (lines.length < 2 && line) lines.push(line);
  if (lines.join(" ").length < text.length && lines.length)
    lines[lines.length - 1] =
      short(lines[lines.length - 1], width - 1).replace(/…$/, "") + "…";
  return lines;
};
const prose = (s) => `<p class="rw-prose">${esc(s || "Not recorded.")}</p>`;
const url = (u) =>
  /^https?:\/\//i.test(u)
    ? `<a href="${esc(u)}" target="_blank" rel="noreferrer">${esc(sourceHost(u))} ↗</a>`
    : esc(u);
const names = {
  fact: "Fact",
  claim: "Claim",
  legacy: "Needs classification",
  position: "Position",
  observation: "Observation",
  prediction: "Prediction",
  outcome: "Outcome",
  note: "Clarification",
};
export function createInquiry(
  root,
  { onSelect, onNavigate, onRefresh, onRunCodex, onImportView, notify },
) {
  let debates = [],
    sources = [],
    profileId = "human",
    current = null,
    selected = null,
    sourceSelected = null,
    sourceSelectedId = null,
    view = "answer",
    answerSel = null,
    showAllActivity = false,
    query = "",
    author = "all",
    filterType = "all",
    job = null,
    focus = false,
    initial = true;
  root.classList.add("rw-workspace");
  root.innerHTML = `<div class="rw-shell"><aside class="rw-rail"><div class="rw-brand"><span class="rw-eyebrow">WORK IN PROGRESS</span><h1>Inquiries<span>.</span></h1><button class="rw-primary" id="debate-create">+ Investigate something</button></div><nav id="rw-rooms" aria-label="Inquiries"></nav><div class="rw-rail-foot">A question is enough to begin.<button data-rw="refresh">Refresh ↻</button></div></aside><main class="rw-main"><header id="rw-header"></header><nav class="rw-tabs" aria-label="Inquiry view">${[
    ["answer", "Answer"],
    ["journey", "Journey"],
    ["brief", "Findings"],
    ["reasoning", "Reasoning"],
    ["map", "Map"],
    ["sources", "Source notebook"],
    ["audit", "Audit"],
  ]
    .map(([v, n]) => `<button data-rw-view="${v}">${n}</button>`)
    .join(
      "",
    )}</nav><div id="rw-body"></div></main><aside class="rw-dossier" aria-label="Record dossier"><div class="rw-dossier-bar"><span>FOLLOW THE REASONING</span><button data-rw="overview" aria-label="Close record dossier">×</button></div><div id="rw-detail"></div></aside></div><dialog id="rw-dialog"><form id="rw-form"><div class="dialog-head"><h2 id="rw-dialog-title"></h2><button type="button" class="close-button" data-rw="close-dialog" aria-label="Close dialog">×</button></div><div id="rw-fields"></div><p id="rw-error" role="alert"></p><div class="dialog-actions"><button class="flat-button" type="button" data-rw="close-dialog">Cancel</button><button class="lime-button" type="submit">Save ↗</button></div></form></dialog><dialog class="rw-reader" id="rw-reader"><div class="rw-reader-tools"><button data-rw="export">Export Markdown ↓</button><button data-rw="close-reader">Close ×</button></div><article id="rw-paper"></article></dialog>`;
  const $ = (s) => root.querySelector(s);
  let action = null;
  const compass = createCompass(root, {
    getInquiry: () => current,
    request,
    onRefresh,
    notify,
    form,
    rerender: render,
    onView: (v) => {
      view = v;
      render();
    },
  });
  async function request(path, data) {
    const response = await fetch(path, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(data),
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || "Could not save.");
    return result;
  }
  function graph() {
    return current
      ? project(current)
      : { nodes: [], edges: [], byId: new Map() };
  }
  function route() {
    const p = new URLSearchParams(location.hash.slice(1));
    return { id: p.get("inquiry"), record: p.get("record") };
  }
  function writeRoute() {
    if (!current) return;
    const p = new URLSearchParams({ inquiry: current.id });
    if (selected) p.set("record", selected);
    const hash = "#" + p.toString();
    if (location.hash !== hash) history.pushState(null, "", hash);
  }
  function choose(id, record = null, write = true) {
    const d = debates.find((d) => d.id === id);
    if (!d) return;
    if (d.id !== current?.id) {
      view = "answer";
      answerSel = null;
      showAllActivity = false;
    }
    current = d;
    markSeen(d);
    if (record === "synthesis") {
      view = "brief";
      record = null;
    }
    selected = record;
    sourceSelected = record?.startsWith("source:") ? record.slice(7) : null;
    if (sourceSelected) {
      selected = null;
      sourceSelectedId = null;
    }
    focus = false;
    author = "all";
    filterType = "all";
    onSelect(d.id);
    onNavigate();
    render();
    if (write) writeRoute();
  }
  // Previous lastSeenAt per inquiry, frozen for this page session so the digest stays readable.
  const prevSeen = new Map();
  function markSeen(d) {
    if (prevSeen.has(d.id)) return;
    const recent = d.lastSeenAt && Date.now() - Date.parse(d.lastSeenAt) <= 30 * 60000;
    prevSeen.set(d.id, recent ? d.prevSeenAt || null : d.lastSeenAt || null);
    fetch(`/api/debates/${encodeURIComponent(d.id)}/seen`, { method: "POST" }).catch(() => {});
  }
  function select(id) {
    selected = id;
    sourceSelected = null;
    render();
    writeRoute();
    if (innerWidth < 1000) $(".rw-dossier").scrollIntoView({ block: "start" });
  }
  function sourceByUrl(u) {
    return sources.find((s) => s.url === u && s.kind === "document");
  }
  function findRecord(inquiryId, recordId) {
    return debates
      .find((d) => d.id === inquiryId)
      ?.contributions.find((c) => c.id === recordId);
  }
  function sourceAssessments(s) {
    return (s?.assessments || []).map((a) => ({
      ...a,
      stale:
        !debates.some((d) => d.id === a.inquiryId) ||
        a.evidence.some((e) => {
          const r = findRecord(a.inquiryId, e.recordId);
          return (
            !r ||
            r.status === "withdrawn" ||
            r.text !== e.text ||
            (r.verifiedAt &&
              Date.parse(r.verifiedAt) > Date.parse(a.createdAt)) ||
            (r.classificationHistory || []).some(
              (h) => Date.parse(h.at) > Date.parse(a.createdAt),
            ) ||
            (typeof e.reasoning === "string" &&
              (r.reasoning || "") !== e.reasoning) ||
            (e.recordType && recordType(r) !== e.recordType) ||
            (e.verification &&
              (r.verification || "reported") !== e.verification) ||
            JSON.stringify(citationsFor(r)) !== JSON.stringify(e.citations)
          );
        }),
    }));
  }
  function cite(ref) {
    const s = sourceByUrl(ref.url),
      judgments = sourceAssessments(s).filter(
        (a, i, list) =>
          list.findIndex(
            (x) => x.scope.toLowerCase() === a.scope.toLowerCase(),
          ) === i,
      );
    return `<div class="rw-citation"><div>${url(ref.url)} <button class="rw-text-button" data-source-url="${esc(ref.url)}">Source context ↗</button></div><small class="rw-source-url">${esc(ref.url)}</small>${ref.note ? prose(ref.note) : ""}${ref.excerpt ? `<blockquote>${esc(ref.excerpt)}</blockquote>` : ""}${ref.originUrl ? `<small>Recorded upstream origin: ${url(ref.originUrl)}</small>` : ""}${judgments.length ? judgments.map((a) => `<button class="rw-assessment-chip" data-source-url="${esc(ref.url)}">${esc(a.verdict)} for ${esc(a.scope)} · ${a.stale ? "evidence needs review" : date(a.createdAt)}</button>`).join("") : "<small>Suitability for this use has not been assessed.</small>"}</div>`;
  }
  function nodeButton(n) {
    if (!n) return "";
    return `<button class="rw-node-link" data-record="${esc(n.id)}"><span class="rw-type ${n.kind}">${names[n.kind]}</span><strong>${esc(short(n.text, 145))}</strong><span>↗</span></button>`;
  }
  function inquiryLinks() {
    if (!current) return "";
    const edges = debates.flatMap((d) =>
        (d.links || []).map((l) => ({
          from: d.id,
          to: l.targetInquiryId,
          ...l,
        })),
      ),
      cycles = new Set(cycleLinks(edges).map((e) => e.id));
    const links = (current.links || []).map((l) => ({
      ...l,
      direction: "out",
      inquiry: debates.find((d) => d.id === l.targetInquiryId),
    }));
    for (const d of debates)
      for (const l of d.links || [])
        if (l.targetInquiryId === current.id)
          links.push({ ...l, direction: "in", inquiry: d });
    return links.length
      ? `<section class="rw-section"><h3>Connected inquiries <span>${links.length}</span></h3>${links.map((l) => `<button class="rw-inquiry-link" data-room="${esc(l.inquiry?.id || "")}"><span>${l.direction === "in" ? "← Referenced by" : "↗ " + l.relation}${cycles.has(l.id) ? " · CIRCULAR DEPENDENCY" : ""}</span><strong>${esc(l.inquiry?.question || "Unavailable inquiry")}</strong><small>${esc(l.rationale || "No conclusion imported.")}</small></button>`).join("")}<p class="rw-note">Linked findings need review. A circular dependency supplies no independent evidence.</p></section>`
      : "";
  }
  function subjectBrief() {
    const s = current?.subject;
    if (!s) return "";
    return `<div class="rw-subject"><span class="rw-eyebrow">FOLLOW-UP / ${esc(s.type)} · ${esc(s.scope)}</span>${prose(s.snapshot)}${s.inquiryId ? `<button data-parent="${esc(s.inquiryId)}" data-parent-record="${esc(s.recordId || "")}">← Return to originating inquiry</button>` : ""}</div>`;
  }
  function render() {
    $("#rw-rooms").innerHTML = debates.length
      ? debates
          .map(
            (d, i) =>
              `<button class="rw-room ${current?.id === d.id ? "active" : ""}" data-room="${esc(d.id)}"><span>${String(i + 1).padStart(2, "0")} / ${d.subject?.type === "source" ? "SOURCE INQUIRY" : d.subject ? "FOLLOW-UP" : "INQUIRY"}</span><strong>${esc(short(d.question, 110))}</strong><small>${d.contributions.filter((c) => c.status !== "withdrawn").length} records · ${d.decision ? (d.decision.stale ? "decision needs review" : "decision saved") : d.synthesis ? "findings available" : "open"}</small></button>`,
          )
          .join("")
      : '<p class="rw-note">Your next question starts here.</p>';
    $(".rw-tabs").hidden = !!current && view === "answer";
    for (const b of root.querySelectorAll("[data-rw-view]")) {
      b.hidden = !current && b.dataset.rwView !== "sources";
      b.setAttribute("aria-pressed", String(b.dataset.rwView === view));
    }
    if (!current) {
      $("#rw-header").innerHTML =
        '<span class="rw-eyebrow">LIVING WORLDVIEW</span><h2>Something worth<br>thinking through.</h2>';
      $("#rw-body").innerHTML =
        '<div class="rw-empty"><p>Bring a question, a link, or a thought you cannot quite settle.</p><button class="rw-primary" data-start-inquiry>Investigate something ↗</button></div>';
      if (view === "sources") renderSources();
      if (sourceSelected) sourceDetail(sourceSelected);
      else
        $("#rw-detail").innerHTML =
          '<p class="rw-note">Facts, claims and positions will become inspectable here.</p>';
      return;
    }
    const g = graph(),
      counts = (type) => g.nodes.filter((n) => n.kind === type).length;
    $("#rw-header").innerHTML =
      `<span class="rw-eyebrow">${current.subject?.type === "source" ? "SOURCE INQUIRY" : "INQUIRY"} / ${current.synthesis?.status === "stale" ? "FINDINGS NEED REFRESH" : current.status === "synthesis" ? "FINDINGS AVAILABLE" : "OPEN QUESTION"}</span><h2>${esc(current.question)}</h2><div class="rw-counts">${current.workflow === "compass" ? `<span>${counts("observation")} observations</span><span>${current.contributions.filter((r) => r.status !== "withdrawn" && r.subtype === "explanation").length} explanations</span><span>${(() => { const st = stages(current), n = st.currentPred ? 1 : 0, old = st.oldPred.length; return `${n} prediction${n === 1 ? "" : "s"}${old ? ` · ${old} earlier version${old === 1 ? "" : "s"}` : ""}`; })()}</span>` : `<span>${counts("position")} positions</span><span>${counts("claim")} claims</span><span>${counts("fact")} facts</span>`}${counts("legacy") ? `<span class="rw-warning">${counts("legacy")} need classification</span>` : ""}${headerMeta()}<details class="af-menu"><summary aria-label="Inquiry actions">⋯</summary><div><button data-rw="report">Reading room ↗</button>${deleteButton("inquiry", current.id, "", "Delete inquiry")}</div></details></div>`;
    if (view === "answer")
      $("#rw-body").innerHTML = answerHtml(current, {
        since: prevSeen.get(current.id),
        selectedSentence: answerSel,
        showAllActivity,
      });
    else if (view === "journey") $("#rw-body").innerHTML = compass.html(current);
    else if (view === "brief") renderBrief(g);
    else if (view === "sources") renderSources();
    else if (view === "audit") renderAudit();
    else renderReasoning(g);
    detail(g);
    if (view === "answer" && answerSel && selected)
      $("#rw-detail").insertAdjacentHTML(
        "afterbegin",
        `<button class="af-link af-back" data-af-sentence="${esc(answerSel)}">← Back to the claim</button>`,
      );
  }
  function headerMeta() {
    const st = stages(current);
    const pred = st.currentPred;
    const badge = st.waiting
      ? "Waiting on outcome"
      : st.list[st.at].name === "Decision" && current.decision
        ? "Decision recorded"
        : "In progress: " + st.list[st.at].name;
    return `<span class="af-status ${st.waiting ? "waiting" : ""}">${esc(badge)}</span>${pred?.data?.by ? `<span>Target ${new Date(pred.data.by).toLocaleDateString(undefined, { month: "short", day: "numeric" })}</span>` : ""}${current.driver ? `<span>Driver: ${esc(current.driver)}</span>` : ""}`;
  }
  function renderBrief(g) {
    const s = current.synthesis,
      active = current.contributions.filter((c) => c.status !== "withdrawn"),
      groups = evidenceGroups(current),
      dependent = groups.filter((g) => g.explicit && g.documents.length > 1);
    $("#rw-body").innerHTML =
      `${subjectBrief()}${current.capture ? `<details class="rw-capture"><summary>Starting material</summary>${prose(current.capture)}</details>` : ""}${current.seedView ? `<details class="rw-capture"><summary>Seeded from your view: ${esc(current.seedView.title)}</summary>${prose(current.seedView.statement)}<button data-select-view="${esc(current.seedView.viewId)}">Open original view ↗</button></details>` : ""}<section class="rw-section rw-findings"><span class="rw-eyebrow">WHAT DOES THIS CHANGE?</span><h3>${s ? "Where the inquiry stands" : "The useful part comes next."}</h3>${
        s
          ? `${s.status === "stale" ? `<p class="rw-warning">Needs refresh: ${esc(s.staleReason)}</p>` : ""}${prose(s.summary)}<div class="rw-finding-grid">${[
              ["Supported findings", "supported"],
              ["What complicates it", "disagreements"],
              ["Still unresolved", "unknowns"],
              ["What would settle it", "mindChanging"],
            ]
              .map(
                ([label, key]) =>
                  `<section><h4>${label}</h4>${prose(s[key])}</section>`,
              )
              .join(
                "",
              )}</div>${s.positionNotes ? `<h4>How the perspectives changed</h4>${prose(s.positionNotes)}` : ""}${s.recordRefs?.length ? `<h4>Inspect the reasoning</h4>${s.recordRefs.map((id) => nodeButton(g.byId.get("claim:" + id)) || '<p class="rw-warning">A referenced record is no longer active.</p>').join("")}` : '<p class="rw-note">This summary has no recorded links to individual facts or claims. Inspect the reasoning before adopting it.</p>'}<div class="rw-actions"><button data-rw="compose-summary">Revise findings</button><button data-rw="add-record">+ Add fact or claim</button><button class="rw-primary" data-import="synthesis">Save synthesis as a draft view ↗</button></div>`
          : `<p>Start with an observation. Explain the inference. Look for what would change the answer.</p><div class="rw-actions"><button class="rw-primary" data-rw="add-record">+ Add fact or claim</button><button data-rw="compose-summary">Record findings</button></div><h4>Research questions</h4>${g.nodes
              .filter((n) => n.kind === "position")
              .map(nodeButton)
              .join("")}`
      }</section><section class="rw-section"><h3>Evidence perspective</h3><p>${active.length} active records cite ${new Set(active.flatMap((c) => citationsFor(c).map((r) => r.url))).size} documents. These counts do not establish independence or reliability.</p>${dependent.map((x) => `<p class="rw-warning">${x.documents.length} cited documents share a recorded upstream origin: ${url(x.url)}.</p>`).join("")}<button data-rw-view="sources">Inspect source context ↗</button></section>${inquiryLinks()}<section class="rw-section"><h3>A stopping point</h3>${current.decision ? `<span class="rw-decision">${esc(current.decision.action.toUpperCase())}${current.decision.stale ? " · NEEDS REVIEW" : ""}</span>${prose(current.decision.reason)}<small>${date(current.decision.createdAt)}</small>` : "<p>Keep your view, qualify it, change it, or leave a precise question open.</p>"}<button data-rw="decision">${current.decision ? "Revisit decision" : "Record my decision"} ↗</button><p class="rw-note">Your saved views change only when you explicitly adopt a draft or review a proposal.</p></section>`;
  }
  function renderReasoning(g) {
    let nodes = g.nodes
      .filter(
        (n) =>
          (author === "all" ||
            (n.record.participantId || n.record.id) === author) &&
          (filterType === "all" || n.kind === filterType),
      )
      .filter(
        (n) =>
          !query ||
          `${n.text} ${n.record.reasoning || ""} ${citationsFor(n.record)
            .map((c) => c.note)
            .join(" ")}`
            .toLowerCase()
            .includes(query),
      );
    let ids = new Set(nodes.map((n) => n.id));
    if (focus && selected) {
      const linked = new Set([selected]);
      g.edges
        .filter((e) => e.from === selected || e.to === selected)
        .forEach((e) => {
          linked.add(e.from);
          linked.add(e.to);
        });
      nodes = nodes.filter((n) => linked.has(n.id));
      ids = new Set(nodes.map((n) => n.id));
    }
    const cycles = cycleLinks(g.edges),
      toolbar = `<div class="rw-toolbar"><button class="rw-primary" data-rw="add-record">+ Fact or claim</button><button data-rw="focus" ${selected ? "" : "disabled"} aria-pressed="${focus}">◎ Focus connections</button><button data-rw="link-inquiry">Link an inquiry ↗</button><label class="rw-filter">Researcher<select id="rw-author">${option("all", "Everyone")}${current.participants.map((p) => `<option value="${esc(p.id)}" ${author === p.id ? "selected" : ""}>${esc(p.name)}</option>`).join("")}</select></label><label class="rw-filter">Records<select id="rw-type">${["all", "position", "claim", "fact", "observation", "prediction", "outcome", "note", "legacy"].map((k) => `<option value="${k}" ${filterType === k ? "selected" : ""}>${k === "all" ? "All records" : names[k]}</option>`).join("")}</select></label></div>${cycles.length ? '<p class="rw-warning">Circular reasoning is present. Follow the links; a loop is not independent support.</p>' : ""}`;
    const lanes =
      current.workflow === "compass"
        ? [
            ["position", "RESEARCH PERSPECTIVES"],
            ["claim", "EXPLANATIONS & CLAIMS"],
            ["fact", "FACTS & OBSERVATIONS"],
            ["prediction", "PREDICTIONS & OUTCOMES"],
          ].filter(
            ([k]) =>
              k !== "position" || nodes.some((n) => n.kind === "position"),
          )
        : [
            ["position", "01 / POSITIONS"],
            ["claim", "02 / CLAIMS"],
            ["fact", "03 / FACTS"],
            ...(nodes.some((n) =>
              ["observation", "prediction", "outcome", "note"].includes(n.kind),
            )
              ? [["prediction", "04 / JOURNEY RECORDS"]]
              : []),
          ];
    const inLane = (n, kind) =>
      n.kind === kind ||
      (kind === "claim" && ["legacy", "note"].includes(n.kind)) ||
      (kind === "fact" && n.kind === "observation") ||
      (kind === "prediction" && n.kind === "outcome");
    if (view === "reasoning") {
      $("#rw-body").innerHTML =
        toolbar +
        `<div class="rw-lanes" style="grid-template-columns:repeat(${lanes.length},minmax(220px,1fr))">${lanes
          .map(
            ([kind, label]) =>
              `<section><h3>${label}</h3>${
                nodes
                  .filter((n) => inLane(n, kind))
                  .map(
                    (n) =>
                      `<article class="rw-card ${n.kind} ${selected === n.id ? "selected" : ""}"><button class="rw-card-head" data-record="${esc(n.id)}"><span class="rw-type ${n.kind}">${names[n.kind]}</span><strong>${esc(short(n.text, 240))}</strong><small>${esc(n.record.participantName || n.record.name || "")} ${n.kind === "fact" ? " · " + esc(verificationLabel(n.record.verification)) : ""}</small></button>${citationsFor(
                        n.record,
                      )
                        .map(
                          (c) =>
                            `<div class="rw-card-source">${url(c.url)}<button data-source-url="${esc(c.url)}">Context ↗</button></div>`,
                        )
                        .join("")}</article>`,
                  )
                  .join("") || '<p class="rw-note">No matching records.</p>'
              }</section>`,
          )
          .join("")}</div>`;
      return;
    }
    const positions = new Map();
    for (const [col, [kind]] of lanes.entries()) {
      nodes
        .filter((n) => inLane(n, kind))
        .forEach((n, i) =>
          positions.set(n.id, {
            x: col * 340 + 25,
            y: 65 + i * 142,
            w: 270,
            h: 100,
          }),
        );
    }
    const height = Math.max(
      430,
      ...[...positions.values()].map((p) => p.y + 140),
    );
    const svgEdges = g.edges
      .filter((e) => ids.has(e.from) && ids.has(e.to))
      .map((e) => {
        const a = positions.get(e.from),
          b = positions.get(e.to);
        return `<g><path d="M${a.x + a.w / 2} ${a.y + a.h / 2} L${b.x + b.w / 2} ${b.y + b.h / 2}" class="${cycles.includes(e) ? "circular" : ""}"><title>${esc(e.kind + ": " + (e.rationale || ""))}</title></path></g>`;
      })
      .join("");
    const svgNodes = nodes
      .map((n) => {
        const p = positions.get(n.id);
        return `<g transform="translate(${p.x},${p.y})" role="button" tabindex="0" aria-label="${esc(names[n.kind] + ": " + n.text)}" data-record="${esc(n.id)}" class="rw-map-node ${n.kind} ${selected === n.id ? "selected" : ""}"><rect width="${p.w}" height="${p.h}" rx="5"/><text x="14" y="21" class="rw-map-kind">${esc(names[n.kind].toUpperCase())}</text>${wrap(
          n.text,
        )
          .map((t, i) => `<text x="14" y="${46 + i * 18}">${esc(t)}</text>`)
          .join(
            "",
          )}<text x="14" y="88" class="rw-map-kind">${citationsFor(n.record).length ? citationsFor(n.record).length + " bundled citations" : esc(n.record.name || n.record.participantName || "")}</text></g>`;
      })
      .join("");
    $("#rw-body").innerHTML =
      toolbar +
      `<p class="rw-note">Lines show recorded relations; select a card for the explanation. Citations stay attached.</p><div class="rw-map-scroll"><svg class="rw-map" width="${lanes.length * 340}" height="${height}" viewBox="0 0 ${lanes.length * 340} ${height}" aria-label="Recorded reasoning map">${lanes.map(([, t], i) => `<text x="${25 + i * 340}" y="30" class="rw-map-heading">${t}</text>`).join("")}<g class="rw-map-lines">${svgEdges}</g>${svgNodes}</svg></div>`;
  }
  function renderSources() {
    const visible = sources.filter(
      (s) =>
        !query ||
        `${s.url} ${s.name} ${(s.assessments || []).map((a) => a.scope).join(" ")}`
          .toLowerCase()
          .includes(query),
    );
    $("#rw-body").innerHTML =
      `<div class="rw-toolbar"><h3>Suitable for what?</h3><button data-rw="add-source">+ Add document or publisher</button></div><p class="rw-note">Assess a source for a specific area or use. A document judgment does not certify its publisher. Unknown dependence is still unknown.</p>${
        visible
          .map((s) => {
            const assessments = sourceAssessments(s);
            return `<article class="rw-source-card"><span class="rw-eyebrow">${esc(s.kind)} / ${assessments.length} scoped assessments</span><h3><button data-source-url="${esc(s.url)}" data-source-id="${esc(s.id)}">${esc(s.name || sourceHost(s.url))} ↗</button></h3>${url(s.url)}<small class="rw-source-url">${esc(s.url)}</small>${
              assessments
                .slice(0, 2)
                .map(
                  (a) =>
                    `<p>${esc(a.verdict)} for <b>${esc(a.scope)}</b> · ${a.stale ? "evidence needs review" : date(a.createdAt)}</p>`,
                )
                .join("") || "<p>No reliability assessment recorded.</p>"
            }</article>`;
          })
          .join("") ||
        '<p class="rw-empty">Sources will appear here as facts are recorded.</p>'
      }`;
  }
  function renderAudit() {
    $("#rw-body").innerHTML =
      `<h3>Preserve the correction.</h3>${
        current.contributions
          .filter((c) => c.status === "withdrawn")
          .map(
            (c) =>
              `<article class="rw-source-card"><span class="rw-warning">WITHDRAWN · ${esc(c.participantName)}</span>${prose(c.text)}${prose(c.withdrawalReason)}<small>${date(c.withdrawnAt)}</small></article>`,
          )
          .join("") || '<p class="rw-note">No withdrawn records.</p>'
      }` + compassAudit(current);
  }
  function detail(g) {
    if (sourceSelected) {
      sourceDetail(sourceSelected);
      return;
    }
    const n = g.byId.get(selected);
    if (!n && view === "answer" && answerSel) {
      $("#rw-detail").innerHTML = sentenceDetail(current, answerSel);
      return;
    }
    if (!n && view === "answer") {
      $("#rw-detail").innerHTML =
        `<div class="rw-detail-intro"><span class="rw-eyebrow">READ THE ANSWER</span><h3>Click any sentence<br>to see what carries it.</h3><p>Records, sources, confidence and what would change it open here. Comment on a sentence to redirect the driving agent.</p></div>`;
      return;
    }
    if (!n && view === "journey") {
      $("#rw-detail").innerHTML =
        `<div class="rw-detail-intro"><span class="rw-eyebrow">ONE REVEALING MOVE</span><h3>Keep the next step small.</h3><p>Follow a linked record to inspect what was noticed, inferred or committed. The guide proposes; you choose.</p><p class="rw-note">A clarification, source check or decision to stop can be enough.</p></div>`;
      return;
    }
    if (!n) {
      $("#rw-detail").innerHTML =
        `<div class="rw-detail-intro"><span class="rw-eyebrow">FROM OBSERVATION TO JUDGMENT</span><h3>Follow an inference.<br>Inspect what carries it.</h3><p>Select a position, claim or fact to inspect reasoning, citations and follow-up inquiries.</p><button class="rw-primary" data-rw="add-record">+ Add fact or claim</button></div>${current?.subject?.type === "source" ? '<button class="rw-primary" data-rw="assess-source">Record scoped source assessment ↗</button>' : ""}`;
      return;
    }
    const r = n.record;
    if (
      ["observation", "prediction", "outcome", "note"].includes(r.recordType)
    ) {
      $("#rw-detail").innerHTML = compassDetail(current, r);
      return;
    }
    const edges = g.edges.filter((e) => e.from === n.id || e.to === n.id);
    $("#rw-detail").innerHTML =
      `<span class="rw-type ${n.kind}">${names[n.kind]}</span><h3>${n.kind === "position" ? esc(r.name) : esc(n.kind === "fact" ? "A factual record" : n.kind === "claim" ? "An inference to evaluate" : "Review this older record")}</h3>${prose(n.text)}<p class="rw-note">${esc(r.participantName || r.name || "")}${r.createdAt ? " · " + date(r.createdAt) : ""}</p>${n.kind === "fact" ? `<span class="rw-decision">${esc(verificationLabel(r.verification))}</span>${r.verificationNote ? prose(r.verificationNote) : ""}${verificationHistoryHtml(r)}<button data-rw="verification">Record verification status</button><p class="rw-note">“Fact” describes a checkable statement. Its type does not establish its truth.</p>` : ""}${r.needsReview ? `<p class="rw-warning">${esc(r.reviewReason || "A dependency was deleted. Review this record.")}</p>` : ""}${r.reasoning ? `<h4>Reasoning / implication</h4>${prose(r.reasoning)}` : ""}${r.subtype === "explanation" ? `<span class="rw-eyebrow">TENTATIVE EXPLANATION</span><h4>Limits</h4>${prose(r.data?.limits)}` : ""}${n.kind === "legacy" ? '<p class="rw-warning">Original text preserved. This older record has not been classified as fact or inference.</p><button data-rw="classify">Classify this record</button>' : ""}${citationsFor(r).length ? `<section class="rw-section"><h4>Bundled evidence</h4>${citationsFor(r).map(cite).join("")}</section>` : ""}${n.kind === "position" ? `<section class="rw-section"><button class="rw-primary" data-run="${esc(r.id)}">Run with Codex ↗</button><button data-copy-prompt="${esc(r.id)}">Copy agent task ↗</button><p class="rw-note">Uses the signed-in Codex account, configured tools and plan quota. Only starts on your click.</p>${job?.participantId === r.id ? `<div role="status">${esc(job.stage)}${prose(job.note)}${job.status === "running" ? '<button data-rw="cancel-job">Cancel run</button>' : `${job.accepted || 0} records saved`}</div>` : ""}</section>` : ""}<div class="rw-actions">${n.kind !== "position" ? '<button data-rw="connect-record">Connect reasoning</button>' : ""}<button data-rw="followup">Investigate this ${n.kind === "legacy" ? "record" : n.kind} ↗</button><button data-rw="link-inquiry">Link existing inquiry</button><button data-import="${esc(n.id)}">Save as draft view</button></div><section class="rw-section"><h4>Recorded relationships</h4>${edges.map((e) => `<div class="rw-relation"><small>${e.from === n.id ? "→" : "←"} ${esc(e.kind)}</small>${nodeButton(g.byId.get(e.from === n.id ? e.to : e.from))}${e.rationale ? prose(e.rationale) : ""}</div>`).join("") || '<p class="rw-note">No reasoning links recorded yet.</p>'}</section>${(
        current.links || []
      )
        .filter((l) => l.recordId === n.rawId)
        .map(
          (l) =>
            `<button class="rw-inquiry-link" data-room="${esc(l.targetInquiryId)}"><span>${esc(l.relation)}</span><strong>${esc(debates.find((d) => d.id === l.targetInquiryId)?.question || "Linked inquiry")}</strong></button>`,
        )
        .join(
          "",
        )}${n.kind !== "position" ? '<button class="rw-danger" data-rw="withdraw">Withdraw record</button>' : ""}${deleteButton(n.kind === "position" ? "position" : "record", n.rawId, current.id, "Delete " + (n.kind === "position" ? "position" : "record"))}`;
  }
  function sourceDetail(u) {
    const s = sources.find((s) => s.id === sourceSelectedId) || sourceByUrl(u),
      assessments = sourceAssessments(s),
      originGroups = current
        ? evidenceGroups(current).filter((g) => g.documents.includes(u))
        : [];
    $("#rw-detail").innerHTML =
      `<span class="rw-eyebrow">SOURCE CONTEXT / ${esc(s?.kind || "document")}</span><h3>${esc(s?.name || sourceHost(u))}</h3>${url(u)}<p class="rw-source-url">${esc(u)}</p><p class="rw-note">Assessments apply to this exact ${esc(s?.kind || "document")} URL. They do not transfer automatically to other work by the publisher.</p><button class="rw-primary" data-rw="source-inquiry">Investigate suitability ↗</button>${s ? deleteButton("source", s.id, "", "Delete source entry") : ""}${originGroups
        .filter((g) => g.explicit)
        .map(
          (g) =>
            `<p class="rw-warning">Recorded upstream: ${url(g.url)} · ${g.documents.length} document(s). Repeated reports do not establish independent corroboration.</p>`,
        )
        .join(
          "",
        )}<section class="rw-section"><h4>Scoped judgments & history</h4>${assessments.map((a, i) => `<article class="rw-assessment"><span class="rw-decision">${esc(a.verdict)}${a.stale ? " · NEEDS REVIEW" : ""}</span><h4>${esc(a.scope)}</h4>${prose(a.rationale)}<small>${esc(a.assessor)} · ${date(a.createdAt)}${assessments.slice(0, i).some((x) => x.scope.toLowerCase() === a.scope.toLowerCase()) ? " · older assessment" : ""}</small><button data-room="${esc(a.inquiryId)}">Open assessment inquiry ↗</button>${a.evidence.map((e) => `<button class="rw-node-link" data-evidence-inquiry="${esc(a.inquiryId)}" data-evidence-record="${esc(e.recordId)}">${esc(short(e.text, 170))} ↗</button>`).join("")}</article>`).join("") || '<p class="rw-note">No scoped judgment recorded. This is an open research question.</p>'}</section>${debates
        .filter((d) => d.subject?.sourceId === s?.id)
        .map(
          (d) =>
            `<button class="rw-inquiry-link" data-room="${esc(d.id)}"><span>SOURCE INQUIRY / ${esc(d.subject.scope)}</span><strong>${esc(d.question)}</strong></button>`,
        )
        .join("")}`;
  }
  function form(title, fields, submit) {
    action = submit;
    $("#rw-form button[type=submit]").textContent = "Save ↗";
    $("#rw-dialog-title").textContent = title;
    $("#rw-fields").innerHTML = fields;
    $("#rw-error").textContent = "";
    $("#rw-dialog").showModal();
  }
  const field = (
    label,
    name,
    placeholder = "",
    value = "",
    required = false,
    area = false,
  ) =>
    `<label class="field">${label}${area ? `<textarea name="${name}" ${required ? "required" : ""} placeholder="${esc(placeholder)}" maxlength="4000">${esc(value)}</textarea>` : `<input name="${name}" ${required ? "required" : ""} placeholder="${esc(placeholder)}" value="${esc(value)}" maxlength="2000">`}</label>`;
  const option = (v, l) => `<option value="${esc(v)}">${esc(l)}</option>`;
  async function saved(path, data) {
    const result = await request(path, data);
    $("#rw-dialog").close();
    await onRefresh();
    notify("Saved.");
    return result;
  }
  function addRecord() {
    const g = graph();
    form(
      "Add a fact or claim",
      `<label class="field">RECORD TYPE<select name="recordType"><option value="fact">Fact · sourced statement or attributed report</option><option value="claim">Claim · conclusion or inference</option></select></label>${field("STATEMENT", "text", "One precise statement", "", true, true)}${field("REASONING / IMPLICATION", "reasoning", "For a claim: how does the evidence support the inference?", "", false, true)}<label class="field">RESEARCHER<select name="participantId">${current.participants.length ? current.participants.map((p) => option(p.id, p.name)).join("") : option("owner:" + profileId, "Me / profile owner")}</select></label>${field("CITATION URL", "citationUrl", "https://…")}${field("WHAT DOES THIS SOURCE ESTABLISH?", "note", "Distinguish a report’s conclusion from what you infer.", "", false, true)}${field("EXACT EXCERPT · OPTIONAL", "excerpt", "Quote only what supports the recorded statement.", "", false, true)}${field("UPSTREAM ORIGIN URL · IF KNOWN", "originUrl", "Original study/report relied on by this document")}<label class="field">DEPENDS ON THESE RECORDS · OPTIONAL<select name="evidenceIds" multiple size="4">${current.contributions
        .filter((c) => c.status !== "withdrawn")
        .map((c) => option(c.id, short(c.text, 95)))
        .join(
          "",
        )}</select></label><label class="field">BEARS ON · OPTIONAL<select name="relationTarget">${option("", "No direct relationship")}${g.nodes.map((n) => option(n.rawId, names[n.kind] + ": " + short(n.text, 85))).join("")}</select></label><label class="field">RELATIONSHIP<select name="relationKind">${["supports", "challenges", "qualifies", "depends-on"].map((k) => option(k, k)).join("")}</select></label><p class="rw-note">A factual record needs a citation and source note. A claim needs reasoning. A relation needs an explanation.</p>`,
      async (f) =>
        saved(`/api/inquiries/${current.id}/records`, {
          recordType: f.get("recordType"),
          text: f.get("text"),
          reasoning: f.get("reasoning"),
          participantId: f.get("participantId"),
          citations: f.get("citationUrl")
            ? [
                {
                  url: f.get("citationUrl"),
                  note: f.get("note"),
                  excerpt: f.get("excerpt"),
                  originUrl: f.get("originUrl"),
                },
              ]
            : [],
          evidenceIds: f.getAll("evidenceIds"),
          relations: f.get("relationTarget")
            ? [
                {
                  targetId: f.get("relationTarget"),
                  kind: f.get("relationKind"),
                  rationale: f.get("reasoning"),
                },
              ]
            : [],
        }),
    );
  }
  function followup(source = false) {
    const n = graph().byId.get(selected);
    if (!source && !n) return;
    form(
      source ? "Investigate this source" : "Investigate this premise",
      `${prose(source ? sourceSelected : n.text)}${field(source ? "AREA / INTENDED USE" : "SCOPE / WHAT NEEDS TO BE ESTABLISHED", "scope", source ? "e.g. reliability of reported casualty estimates" : "e.g. does the causal premise hold in this context?", "", true, true)}${field("QUESTION · OPTIONAL", "question", "Leave blank for an editable follow-up question")}`,
      async (f) => {
        const selectedSource =
          sources.find((s) => s.id === sourceSelectedId) ||
          sourceByUrl(sourceSelected);
        const path =
          source && (!current || view === "sources")
            ? `/api/sources/${selectedSource.id}/inquiries`
            : `/api/inquiries/${current.id}/followups`;
        const child = await saved(path, {
          scope: f.get("scope"),
          question: f.get("question"),
          ...(source
            ? {
                sourceUrl: sourceSelected,
                sourceId: sourceSelectedId || sourceByUrl(sourceSelected)?.id,
              }
            : { recordId: n.rawId }),
        });
        view = "brief";
        choose(child.id);
      },
    );
  }
  function linkInquiry() {
    if (debates.length < 2) {
      notify("Create another inquiry before linking it.");
      return;
    }
    const n = graph().byId.get(selected);
    form(
      "Connect an existing inquiry",
      `<label class="field">INQUIRY<select name="targetInquiryId" required>${debates
        .filter((d) => d.id !== current.id)
        .map((d) => option(d.id, d.question))
        .join(
          "",
        )}</select></label><label class="field">ITS FINDINGS<select name="relation">${["unresolved", "supports", "challenges", "qualifies"].map((k) => option(k, k)).join("")}</select></label>${field("WHY IS IT CONNECTED?", "rationale", "Describe the dependency or relevance.", "", true, true)}<p class="rw-note">Cycles are allowed and labeled. They do not add independent evidence.</p>`,
      (f) =>
        saved(`/api/inquiries/${current.id}/links`, {
          targetInquiryId: f.get("targetInquiryId"),
          relation: f.get("relation"),
          rationale: f.get("rationale"),
          recordId: n?.rawId || null,
        }),
    );
  }
  function assess() {
    const subject = current.subject,
      s = sources.find((s) => s.id === subject?.sourceId);
    if (!s) return;
    form(
      "Source suitability in this area",
      `<p class="rw-note">Judgment about ${esc(s.url)}. Preserve limitations and identify the evidence behind it.</p>${field("AREA / INTENDED USE", "scope", "Specific subject or use", subject.scope, true)}<label class="field">JUDGMENT<select name="verdict">${["unresolved", "suitable", "limited", "avoid"].map((k) => option(k, k)).join("")}</select></label>${field("REASONING AND LIMITS", "rationale", "What makes this source suitable or unsuitable here?", "", true, true)}<label class="field">CITED EVIDENCE IN THIS INQUIRY<select name="evidenceIds" multiple required size="5">${current.contributions
        .filter((c) => c.status !== "withdrawn" && citationsFor(c).length)
        .map((c) => option(c.id, short(c.text, 100)))
        .join("")}</select></label>`,
      (f) =>
        saved(`/api/sources/${s.id}/assessments`, {
          inquiryId: current.id,
          scope: f.get("scope"),
          verdict: f.get("verdict"),
          rationale: f.get("rationale"),
          evidenceIds: f.getAll("evidenceIds"),
        }),
    );
  }
  async function pollJob() {
    if (!job || job.status !== "running") return;
    try {
      const r = await fetch(`/api/codex-jobs/${job.id}`);
      job = await r.json();
      if (!r.ok) throw Error(job.error);
      if (job.status === "running") {
        detail(graph());
        setTimeout(pollJob, 1800);
      } else {
        await onRefresh();
        detail(graph());
        notify(job.note || job.stage);
      }
    } catch (e) {
      notify(e.message);
      job = null;
    }
  }
  root.addEventListener("click", async (e) => {
    const button = e.target.closest("button,[data-record],[data-af-sentence]");
    if (!button) return;
    try {
      if (button.dataset.afSentence) {
        answerSel = button.dataset.afSentence;
        selected = null;
        sourceSelected = null;
        render();
        if (innerWidth < 1000) $(".rw-dossier").scrollIntoView({ block: "start" });
        return;
      }
      if (button.dataset.afRecord) {
        select("claim:" + button.dataset.afRecord);
        return;
      }
      if (button.dataset.afStage) {
        view = ["evidence", "explanations"].includes(button.dataset.afStage) ? "reasoning" : "journey";
        render();
        return;
      }
      if (button.dataset.af === "all-activity") {
        showAllActivity = true;
        render();
        return;
      }
      if (button.dataset.af === "answer-history") {
        selected = null;
        answerSel = null;
        $("#rw-detail").innerHTML = `<span class="rw-eyebrow">EARLIER ANSWERS</span>${answerHistoryHtml(current)}`;
        return;
      }
      if (button.dataset.af === "comment") {
        const target = button.dataset.afTarget || "";
        const s = current.answer?.sentences.find((x) => x.id === target);
        form(
          s ? "Comment on this claim" : "Comment on this inquiry",
          `${s ? `<p class="rw-note">${esc(s.text)}</p>` : ""}${field("Comment", "text", "What should the driving agent look at or change?", "", true, true)}`,
          async (f) => {
            await saved(`/api/debates/${encodeURIComponent(current.id)}/comments`, {
              targetId: target || undefined,
              text: f.get("text"),
            });
          },
        );
        return;
      }
      if (button.dataset.rwView) {
        view = button.dataset.rwView;
        render();
        return;
      }
      if (button.dataset.room) {
        view = "answer";
        choose(button.dataset.room);
        return;
      }
      if (button.dataset.parent) {
        const s = current.subject;
        view = "reasoning";
        choose(
          button.dataset.parent,
          s?.recordId
            ? (s.type === "position" ? "person:" : "claim:") + s.recordId
            : null,
        );
        return;
      }
      if (button.dataset.evidenceInquiry) {
        view = "reasoning";
        choose(
          button.dataset.evidenceInquiry,
          "claim:" + button.dataset.evidenceRecord,
        );
        return;
      }
      if (button.dataset.record) {
        select(button.dataset.record);
        return;
      }
      if (button.dataset.sourceUrl) {
        sourceSelected = button.dataset.sourceUrl;
        sourceSelectedId = button.dataset.sourceId || null;
        selected = null;
        detail(graph());
        if (innerWidth < 1000)
          $(".rw-dossier").scrollIntoView({ block: "start" });
        return;
      }
      if (button.dataset.import) {
        const id = button.dataset.import,
          n = graph().byId.get(id);
        if (id === "synthesis")
          onImportView(current, current.synthesis, "synthesis", "synthesis");
        else if (n)
          onImportView(
            current,
            n.record,
            n.rawId,
            n.kind === "position" ? "position" : "contribution",
          );
        return;
      }
      if (button.dataset.run) {
        job = await onRunCodex(current.id, button.dataset.run);
        detail(graph());
        setTimeout(pollJob, 1500);
        return;
      }
      const a = button.dataset.rw;
      if (a === "close-dialog") {
        $("#rw-dialog").close();
        return;
      }
      if (a === "close-reader") {
        $("#rw-reader").close();
        return;
      }
      if (a === "refresh") {
        await onRefresh();
        notify("Up to date.");
        return;
      }
      if (a === "overview") {
        selected = null;
        sourceSelected = null;
        detail(graph());
        writeRoute();
        return;
      }
      if (a === "add-record") addRecord();
      if (a === "verification") {
        const n = graph().byId.get(selected);
        form(
          "Record verification status",
          `${prose(n.text)}<label class="field">STATUS<select name="status">${VERIFICATION_STATUSES.map((k) => option(k, verificationLabel(k))).join("")}</select></label><p class="rw-note">Quote confirmed: the words appear in the source. Independently tested: the finding itself was checked against other evidence.</p>${field("WHY / HOW WAS IT CHECKED?", "reason", "A source link alone does not verify the statement.", "", true, true)}<p class="rw-note">This is added to the record’s history. Earlier checks stay visible.</p>`,
          (f) =>
            saved(
              `/api/inquiries/${current.id}/records/${n.rawId}/verification`,
              { status: f.get("status"), reason: f.get("reason") },
            ),
        );
      }
      if (a === "connect-record") {
        const n = graph().byId.get(selected);
        form(
          "Connect this reasoning",
          `${prose(n.text)}<label class="field">TARGET<select name="targetId">${graph()
            .nodes.filter((x) => x.id !== n.id)
            .map((x) =>
              option(x.rawId, names[x.kind] + ": " + short(x.text, 100)),
            )
            .join(
              "",
            )}</select></label><label class="field">RELATION<select name="kind">${["supports", "challenges", "qualifies", "depends-on"].map((k) => option(k, k)).join("")}</select></label>${field("EXPLANATION", "rationale", "Why does this relation hold?", "", true, true)}`,
          (f) =>
            saved(`/api/inquiries/${current.id}/records/${n.rawId}/relations`, {
              targetId: f.get("targetId"),
              kind: f.get("kind"),
              rationale: f.get("rationale"),
            }),
        );
      }
      if (a === "followup") followup();
      if (a === "source-inquiry") followup(true);
      if (a === "link-inquiry") linkInquiry();
      if (a === "assess-source") assess();
      if (a === "focus") {
        focus = !focus;
        render();
      }
      if (a === "cancel-job" && job) {
        job = await request(`/api/codex-jobs/${job.id}`, {});
        detail(graph());
      }
      if (a === "add-source")
        form(
          "Add a source to investigate",
          `${field("SOURCE URL", "url", "https://…", "", true)}${field("NAME · OPTIONAL", "name", "Recognizable label")}<label class="field">SOURCE TYPE<select name="kind"><option value="document">Specific document</option><option value="publisher">Publisher / organization</option></select></label>`,
          (f) =>
            saved("/api/sources", {
              profileId,
              url: f.get("url"),
              name: f.get("name"),
              kind: f.get("kind"),
            }),
        );
      if (a === "classify") {
        const n = graph().byId.get(selected);
        form(
          "Review record classification",
          `${prose(n.text)}<label class="field">SEMANTIC FORM<select name="recordType"><option value="fact">Fact · reported observation or attribution</option><option value="claim">Claim · inference or conclusion</option></select></label>${field("REASONING · REQUIRED FOR A CLAIM", "reasoning", "Explain the inference without changing the original text.", "", false, true)}`,
          (f) =>
            saved(`/api/inquiries/${current.id}/records/${n.rawId}/classify`, {
              recordType: f.get("recordType"),
              reasoning: f.get("reasoning"),
            }),
        );
      }
      if (a === "withdraw") {
        const n = graph().byId.get(selected);
        form(
          "Withdraw this record",
          `${prose(n.text)}${field("CORRECTION / REASON", "reason", "The record remains in the audit trail.", "", true, true)}`,
          async (f) => {
            await saved(
              `/api/debates/${current.id}/contributions/${n.rawId}/retract`,
              { reason: f.get("reason") },
            );
            selected = null;
            render();
          },
        );
      }
      if (a === "decision")
        form(
          "Where do you stand now?",
          `<label class="field">DECISION<select name="action">${[
            ["open", "Leave a precise question open"],
            ["keep", "Keep my view"],
            ["qualify", "Qualify my view"],
            ["change", "Change my view"],
          ]
            .map(([v, l]) => option(v, l))
            .join(
              "",
            )}</select></label>${field("WHY / WHAT REMAINS OPEN", "reason", "What did the inquiry change or leave unresolved?", current.decision?.reason || "", true, true)}`,
          (f) =>
            saved(`/api/inquiries/${current.id}/decision`, {
              action: f.get("action"),
              reason: f.get("reason"),
            }),
        );
      if (a === "compose-summary")
        form(
          "Record inquiry findings",
          `${["summary", "supported", "disagreements", "unknowns", "mindChanging", "positionNotes"].map((k) => field({ summary: "SUMMARY", supported: "SUPPORTED FINDINGS", disagreements: "WHAT COMPLICATES IT", unknowns: "STILL UNRESOLVED", mindChanging: "WHAT WOULD SETTLE IT", positionNotes: "HOW THE PERSPECTIVES CHANGED" }[k], k, "", current.synthesis?.[k] || "", k === "summary", true)).join("")}<label class="field">RECORDS USED<select name="recordRefs" multiple size="5" ${current.contributions.some((c) => c.status !== "withdrawn") ? "required" : ""}>${current.contributions
            .filter((c) => c.status !== "withdrawn")
            .map(
              (c) =>
                `<option value="${esc(c.id)}" ${current.synthesis?.recordRefs?.includes(c.id) ? "selected" : ""}>${esc(short(c.text, 100))}</option>`,
            )
            .join("")}</select></label>`,
          (f) =>
            saved(`/api/debates/${current.id}/synthesis`, {
              participantId:
                current.participants.find((p) => p.role === "synthesis")?.id ||
                current.participants[0]?.id ||
                "owner:" + profileId,
              ...Object.fromEntries(
                [
                  "summary",
                  "supported",
                  "disagreements",
                  "unknowns",
                  "mindChanging",
                  "positionNotes",
                ].map((k) => [k, f.get(k)]),
              ),
              recordRefs: f.getAll("recordRefs"),
              references: current.contributions
                .filter((c) => f.getAll("recordRefs").includes(c.id))
                .flatMap((c) => citationsFor(c).map((ref) => ref.url))
                .join("\n"),
            }),
        );
      if (a === "report") {
        $("#rw-paper").innerHTML =
          `<span class="rw-eyebrow">INQUIRY / READING ROOM</span><h1>${esc(current.question)}</h1>${current.workflow === "compass" ? `<p>${esc(current.intent || current.purpose || "Understand something")}</p>${current.decision ? prose(current.decision.reason) : ""}${compassAudit(current)}` : prose(current.synthesis?.summary || "No synthesis recorded yet.")}${[
            ["Supported findings", "supported"],
            ["What complicates it", "disagreements"],
            ["Unresolved", "unknowns"],
            ["What would settle it", "mindChanging"],
          ]
            .map(
              ([label, key]) =>
                `<h2>${label}</h2>${prose(current.synthesis?.[key])}`,
            )
            .join(
              "",
            )}${current.synthesis?.status === "stale" ? '<p class="rw-warning">These findings need refresh.</p>' : ""}${subjectBrief()}`;
        $("#rw-reader").showModal();
      }
      if (a === "export") {
        const blob = new Blob(
            [
              inquiryMarkdown({
                ...current,
                sourceRecords: sources.map((s) => ({
                  ...s,
                  assessments: sourceAssessments(s),
                })),
              }),
            ],
            { type: "text/markdown" },
          ),
          a = document.createElement("a");
        a.href = URL.createObjectURL(blob);
        a.download = "inquiry-" + current.id + ".md";
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 1000);
      }
    } catch (err) {
      notify(err.message);
    }
  });
  root.addEventListener("change", (e) => {
    if (e.target.id === "rw-author") {
      author = e.target.value;
      render();
    }
    if (e.target.id === "rw-type") {
      filterType = e.target.value;
      render();
    }
  });
  $("#rw-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const b = e.submitter;
    b.disabled = true;
    try {
      await action(new FormData(e.currentTarget));
    } catch (err) {
      $("#rw-error").textContent = err.message;
    } finally {
      b.disabled = false;
    }
  });
  root.addEventListener("keydown", (e) => {
    if (["Enter", " "].includes(e.key) && e.target.matches("[data-af-sentence]")) {
      e.preventDefault();
      e.target.click();
    }
    if (["Enter", " "].includes(e.key) && e.target.matches("g[data-record]")) {
      e.preventDefault();
      select(e.target.dataset.record);
    }
  });
  window.addEventListener("hashchange", () => {
    const r = route();
    if (r.id && debates.some((d) => d.id === r.id)) {
      choose(r.id, r.record, false);
    }
  });
  const poll = setInterval(() => {
    if (!document.hidden && !root.hidden && !root.querySelector("dialog[open]"))
      onRefresh().catch((e) => notify(e.message));
  }, 15000);
  return {
    update(next, preferred, nextSources = [], activeProfile = "human") {
      debates = next;
      sources = nextSources;
      profileId = activeProfile;
      const r = initial ? route() : {};
      if (next.length) initial = false;
      const id = r.id || preferred || current?.id;
      const d = debates.find((d) => d.id === id) || debates[0] || null;
      if (d?.id !== current?.id) {
        view = "answer";
        selected = r.record === "synthesis" ? null : r.record || null;
        sourceSelected = null;
        if (r.record === "synthesis") view = "brief";
      }
      current = d;
      if (d) markSeen(d);
      render();
    },
    search(value) {
      query = value;
      if (current) render();
    },
    open(id, record = null) {
      if (record && record !== "synthesis") view = "reasoning";
      choose(id, record);
    },
    destroy() {
      clearInterval(poll);
      compass.destroy();
    },
  };
}
