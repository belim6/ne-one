import { deleteButton } from "./delete.js";
import { createInquiry } from "./inquiry.js";
import { citationsFor } from "./reasoning.js";
const $ = (s) => document.querySelector(s);
const esc = (s = "") =>
  String(s).replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
const safeUrl = (s = "") => (/^https?:\/\//i.test(s) ? esc(s) : "#");
let state = { views: [], clashes: [], debates: [], events: [] },
  activeProfileId = localStorage.getItem("lw-profile") || "human",
  selected = { kind: "view", id: null },
  selectedDebate = null,
  mode = "network",
  zoom = 1,
  page = "map",
  query = "";
function toast(text) {
  const el = $("#toast");
  el.textContent = text;
  el.classList.add("show");
  setTimeout(() => el.classList.remove("show"), 2400);
}
async function api(url, options = {}) {
  const r = await fetch(url, {
    ...options,
    headers: { "content-type": "application/json", ...(options.headers || {}) },
  });
  const data = await r.json();
  if (!r.ok) throw new Error(data.error || "Something went wrong");
  return data;
}
function viewBy(id) {
  return state.views.find((v) => v.id === id);
}
function clashBy(id) {
  return state.clashes.find((c) => c.id === id);
}
function allClashes(id) {
  return state.clashes.filter((c) => c.viewId === id);
}
function hash(s = "") {
  let h = 2166136261;
  for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return h >>> 0;
}
function filteredViews() {
  return state.views.filter(
    (v) =>
      !query ||
      `${v.title} ${v.statement} ${v.scope} ${(v.tags || []).map((t) => `#${t}`).join(" ")}`
        .toLowerCase()
        .includes(query) ||
      state.clashes.some(
        (c) =>
          c.viewId === v.id &&
          `${c.claim} ${c.explanation} ${c.source}`
            .toLowerCase()
            .includes(query),
      ),
  );
}
function filteredClashes() {
  return state.clashes.filter(
    (c) =>
      !query ||
      `${c.claim} ${c.explanation} ${c.source} ${viewBy(c.viewId)?.title || ""}`
        .toLowerCase()
        .includes(query),
  );
}
function visibleClashes() {
  return filteredClashes().filter(
    (c) => !["dismissed", "resolved"].includes(c.status),
  );
}
function renderRail() {
  const views = filteredViews();
  $("#rail-count").textContent = String(views.length).padStart(2, "0");
  $("#case-count").textContent = views.length;
  $("#view-list").innerHTML = views.length
    ? views
        .map((v) => {
          const active = selected.kind === "view" && selected.id === v.id;
          const count = allClashes(v.id).filter(
            (c) => !["dismissed", "resolved"].includes(c.status),
          ).length;
          return `<button class="case-row ${active ? "selected" : ""} ${v.status !== "current" ? "draft-row" : ""}" data-select-view="${esc(v.id)}"><span class="row-index">${String(state.views.indexOf(v) + 1).padStart(2, "0")}</span><span class="row-copy"><strong>${esc(v.title)}</strong><small>${v.status === "current" ? "CURRENT VIEW" : "DRAFT"} · ${esc(v.confidence.toUpperCase())}</small></span><span class="row-count">${count ? String(count).padStart(2, "0") : "·"}</span></button>`;
        })
        .join("")
    : `<div class="rail-empty">${query ? "NO MATCHING CASES" : "NO CASE FILES YET"}<button data-create>+ RECORD A VIEW</button></div>`;
}
function nodePositions() {
  const views = filteredViews(),
    clashes = visibleClashes(),
    center = { x: 450, y: 350 },
    positions = new Map();
  const selectedView =
    selected.kind === "view"
      ? selected.id
      : selected.kind === "clash"
        ? clashBy(selected.id)?.viewId
        : null;
  views.forEach((v, i) => {
    const h = hash(v.id),
      angle = ((h % 360) / 180) * Math.PI + i * 2.399,
      radius =
        mode === "focus"
          ? v.id === selectedView
            ? 0
            : 252 + (h % 42)
          : views.length < 2
            ? 0
            : 148 + (h % 116);
    positions.set(`v:${v.id}`, {
      x: center.x + Math.cos(angle) * radius,
      y: center.y + Math.sin(angle) * radius * 0.73,
    });
  });
  for (const v of views) {
    const parent = positions.get(`v:${v.id}`);
    const children = clashes.filter((c) => c.viewId === v.id);
    children.forEach((c, i) => {
      const h = hash(c.id),
        angle = (h % 628) / 100 + i * 2.399,
        radius = mode === "focus" ? 132 + (h % 28) : 78 + (h % 46);
      positions.set(`c:${c.id}`, {
        x: parent.x + Math.cos(angle) * radius,
        y: parent.y + Math.sin(angle) * radius * 0.72,
      });
    });
  }
  return { views, clashes, positions, selectedView };
}
function renderMap() {
  const { views, clashes, positions, selectedView } = nodePositions(),
    svg = $("#map");
  const nodes = [];
  const edges = [];
  for (const c of clashes) {
    const a = positions.get(`v:${c.viewId}`),
      b = positions.get(`c:${c.id}`);
    if (a && b)
      edges.push(
        `<path class="map-edge ${c.status === "relevant" ? "relevant-edge" : ""}" d="M${a.x.toFixed(1)},${a.y.toFixed(1)} L${b.x.toFixed(1)},${b.y.toFixed(1)}"/>`,
      );
  }
  for (let i = 0; i < views.length; i++)
    for (let j = i + 1; j < views.length; j++) {
      const shared = (views[i].tags || []).filter((tag) =>
        (views[j].tags || []).includes(tag),
      );
      if (!shared.length) continue;
      const a = positions.get(`v:${views[i].id}`),
        b = positions.get(`v:${views[j].id}`);
      if (a && b)
        edges.push(
          `<path class="map-edge tag-edge" data-tags="${esc(shared.join(","))}" d="M${a.x.toFixed(1)},${a.y.toFixed(1)} L${b.x.toFixed(1)},${b.y.toFixed(1)}"><title>Shared categories: ${esc(shared.map((t) => "#" + t).join(" "))}</title></path>`,
        );
    }
  for (const v of views) {
    const p = positions.get(`v:${v.id}`),
      active = selected.kind === "view" && selected.id === v.id,
      focused = mode !== "focus" || !selectedView || v.id === selectedView;
    nodes.push(
      `<g class="map-node view-node ${v.status === "current" ? "current-node" : "draft-node"} ${active ? "active-node" : ""} ${focused ? "" : "faded-node"}" data-kind="view" data-id="${esc(v.id)}" role="button" tabindex="0" aria-label="View: ${esc(v.title)}"><circle class="node-halo" cx="${p.x}" cy="${p.y}" r="${active ? 23 : 17}"/><circle class="node-dot" cx="${p.x}" cy="${p.y}" r="${active ? 7 : 5}"/><text x="${p.x + 13}" y="${p.y + 4}">${esc(v.title.slice(0, 28))}</text></g>`,
    );
  }
  for (const c of clashes) {
    const p = positions.get(`c:${c.id}`),
      active = selected.kind === "clash" && selected.id === c.id,
      focused = mode !== "focus" || !selectedView || c.viewId === selectedView;
    if (!p) continue;
    nodes.push(
      `<g class="map-node clash-node ${c.status === "relevant" ? "relevant-node" : ""} ${active ? "active-node" : ""} ${focused ? "" : "faded-node"}" data-kind="clash" data-id="${esc(c.id)}" role="button" tabindex="0" aria-label="${c.status === "relevant" ? "For reconsideration" : "Possible clash"}: ${esc(c.claim)}"><circle class="node-halo" cx="${p.x}" cy="${p.y}" r="${active ? 20 : 14}"/><rect class="node-diamond" x="${p.x - 5}" y="${p.y - 5}" width="10" height="10" transform="rotate(45 ${p.x} ${p.y})"/><text x="${p.x + 12}" y="${p.y + 4}">${esc(c.claim.slice(0, 25))}</text></g>`,
    );
  }
  const vbw = 900 / zoom,
    vbh = 700 / zoom,
    vbx = 450 - vbw / 2,
    vby = 350 - vbh / 2;
  svg.setAttribute("viewBox", `${vbx} ${vby} ${vbw} ${vbh}`);
  svg.innerHTML = `<g class="map-links">${edges.join("")}</g><g class="map-nodes">${nodes.join("")}</g>`;
  const noData = !views.length && !clashes.length;
  $("#map-empty").hidden = !noData;
  svg.hidden = noData;
  $("#map-mode-label").textContent = `MAP / ${mode.toUpperCase()}`;
  $("#map-count").textContent =
    `${views.length + clashes.length} RECORD${views.length + clashes.length === 1 ? "" : "S"} · ${edges.length} LINK${edges.length === 1 ? "" : "S"}`;
  $("#zoom-label").textContent = `SCALE ${zoom.toFixed(2)}×`;
}
function sourceLink(source) {
  return /^https?:\/\//i.test(source || "")
    ? `<a href="${safeUrl(source)}" target="_blank" rel="noreferrer">${esc(source)}</a>`
    : `<span>${esc(source || "No source attached")}</span>`;
}
function clashCard(c, compact = false) {
  const status =
    c.status === "relevant"
      ? "FOR RECONSIDERATION"
      : c.status === "needs-review"
        ? "LEFT OPEN"
        : c.status.toUpperCase();
  return `<article class="dossier-clash ${c.status === "relevant" ? "is-relevant" : ""}"><div class="item-kicker"><span>${status}</span><time>${new Date(c.createdAt).toLocaleDateString()}</time></div><h3>${esc(c.claim)}</h3>${c.explanation ? `<p>${esc(c.explanation)}</p>` : ""}<div class="source-line"><span class="source-mark">↗</span>${sourceLink(c.source)}</div><div class="proposal-by">PROPOSED BY ${esc(c.proposer)}</div>${c.status === "pending" || c.status === "needs-review" ? `<div class="review-actions"><button data-resolve="relevant" data-id="${esc(c.id)}">THIS MATTERS</button><button data-resolve="dismissed" data-id="${esc(c.id)}">DISMISS</button><button data-resolve="needs-review" data-id="${esc(c.id)}">LEAVE OPEN</button></div>` : c.status === "relevant" ? `<div class="review-actions"><button data-resolve="resolved" data-id="${esc(c.id)}">MARK REVIEWED</button><button data-resolve="dismissed" data-id="${esc(c.id)}">DISMISS</button></div>` : c.status === "resolved" ? `<div class="resolved-note">REVIEWED BY OWNER</div>` : ""}</article>`;
}
function renderDossier() {
  const d = $("#dossier-body"),
    k = $("#dossier-kicker"),
    v = selected.kind === "view" ? viewBy(selected.id) : null,
    c = selected.kind === "clash" ? clashBy(selected.id) : null;
  if (v) {
    const clashes = allClashes(v.id).filter(
      (c) => !["dismissed"].includes(c.status),
    );
    k.textContent = `VIEW / ${v.status === "current" ? "CURRENT" : "DRAFT"}`;
    const proposals =
      state.viewProposals?.filter(
        (p) => p.viewId === v.id && p.status === "pending",
      ) || [];
    const activeProfile = state.profiles?.find(
      (p) => p.id === state.activeProfileId,
    );
    const tags = (v.tags || [])
      .map(
        (tag) =>
          `<button class="view-tag" data-tag="${esc(tag)}">#${esc(tag)}</button>`,
      )
      .join("");
    const origin = v.origin
      ? `<section class="dossier-section"><h2>IMPORTED FROM INQUIRY</h2><p>${esc(v.origin.participantName || "Agent")} · ${esc(v.origin.kind)} · ${esc(v.origin.debateQuestion)}</p><button ${v.origin.deleted ? "hidden" : ""} class="seed-inquiry-link" data-open-inquiry="${esc(v.origin.debateId)}" data-open-record="${esc(v.origin.recordId)}" data-open-kind="${esc(v.origin.kind)}">Open source record ↗</button>${v.origin.source ? `<p>${sourceLink(v.origin.source)}</p>` : ""}</section>`
      : "";
    const proposalMarkup = proposals.length
      ? `<section class="dossier-section"><h2>PROPOSED CHANGES TO THIS VIEW</h2>${proposals
          .map(
            (p) =>
              `<article class="view-proposal"><div class="proposal-by">FROM ${esc(p.profileName)}</div>${Object.entries(
                p.changes,
              )
                .map(
                  ([key, value]) =>
                    `<div class="proposal-diff"><span>${esc(key.toUpperCase())}</span><p>${esc(p.previous[key] || "(empty)")}</p><b>↓</b><p>${esc(value)}</p></div>`,
                )
                .join(
                  "",
                )}<p>${esc(p.reason || "No reason supplied.")}</p>${p.source ? `<p>${sourceLink(p.source)}</p>` : ""}<div class="review-actions"><button data-proposal-review="apply" data-id="${esc(p.id)}">APPLY</button><button data-proposal-review="dismiss" data-id="${esc(p.id)}">DISMISS</button></div></article>`,
          )
          .join("")}</section>`
      : "";
    d.innerHTML = `<div class="dossier-title"><span class="record-id">LW / ${String(state.views.indexOf(v) + 1).padStart(5, "0")}</span><h1>${esc(v.title)}</h1><span class="status-chip ${v.status === "current" ? "" : "muted-chip"}">${v.status === "current" ? "● CURRENT VIEW" : "○ DRAFT"}</span></div><div class="belief-statement">${esc(v.statement)}</div>${tags ? `<div class="view-tags">${tags}</div>` : ""}<div class="metric-pair"><div><span>CONFIDENCE</span><strong class="conf-${esc(v.confidence)}">${esc(v.confidence.toUpperCase())}</strong></div><div><span>RECORDED</span><strong>${new Date(v.createdAt).toLocaleDateString()}</strong></div></div><section class="dossier-section">${v.status !== "current" ? `<button class="lime-button" data-mark-current="${esc(v.id)}">${activeProfile?.kind === "agent" ? `Mark current in ${esc(activeProfile.name)} ↗` : "Mark as my current view ↗"}</button>` : ""}<button class="lime-button" data-investigate-view="${esc(v.id)}">Investigate this view ↗</button><p class="no-items">Start from this belief. Your view stays yours.</p>${state.debates
      .filter((d) => d.seedView?.viewId === v.id)
      .map(
        (d) =>
          `<button class="seed-inquiry-link" data-open-inquiry="${esc(d.id)}">${esc(d.question)} ↗</button>`,
      )
      .join(
        "",
      )}</section>${origin}${v.scope ? `<section class="dossier-section"><h2>SCOPE</h2><p>${esc(v.scope)}</p></section>` : ""}<section class="dossier-section"><h2>EVIDENCE / REASONS</h2><p>${esc(v.evidence || "Nothing recorded yet. The view is still valid as a record of what you currently think.")}</p></section><section class="dossier-section"><h2>UNCERTAINTY</h2><p>${esc(v.uncertainty || "No uncertainty note added.")}</p></section>${proposalMarkup}<section class="dossier-section"><div class="section-title-row"><h2>CLASH PROPOSALS</h2><span>${String(clashes.length).padStart(2, "0")}</span></div>${clashes.length ? clashes.map((c) => clashCard(c, true)).join("") : `<p class="no-items">No agent proposals against this view yet.</p>`}</section><div class="dossier-note">CURRENT VIEW IS YOUR STANCE, NOT A VERIFIED FACT. AGENTS CAN PROPOSE; ONLY YOU DECIDE.</div>`;
    d.innerHTML += deleteButton("view", v.id, "", "Delete view");
    return;
  }
  if (c) {
    const parent = viewBy(c.viewId);
    k.textContent = `CLASH / ${c.status === "relevant" ? "RECONSIDER" : "PROPOSED"}`;
    d.innerHTML = `<div class="dossier-title"><span class="record-id">CL / ${c.id.slice(0, 5).toUpperCase()}</span><h1>${c.status === "relevant" ? "For reconsideration" : "Possible clash"}</h1><span class="status-chip amber-chip">${esc(c.status.toUpperCase())}</span></div><div class="compared-view"><span class="tiny-label">AGAINST YOUR VIEW</span><button data-select-view="${esc(c.viewId)}">${esc(parent?.title || "Missing view")} ↗</button><p>${esc(parent?.statement || "")}</p></div><div class="dossier-section"><h2>CANDIDATE INFORMATION</h2><p class="belief-statement">${esc(c.claim)}</p></div>${c.explanation ? `<div class="dossier-section"><h2>WHY IT MAY CLASH</h2><p>${esc(c.explanation)}</p></div>` : ""}<div class="dossier-section"><h2>SOURCE</h2><div class="source-line">${sourceLink(c.source)}</div></div><div class="dossier-section"><h2>PROVENANCE</h2><p>Suggested by ${esc(c.proposer)} · ${new Date(c.createdAt).toLocaleString()}</p></div>${c.status === "pending" || c.status === "needs-review" ? `<div class="review-actions dossier-actions"><button data-resolve="relevant" data-id="${esc(c.id)}">THIS MATTERS</button><button data-resolve="dismissed" data-id="${esc(c.id)}">DISMISS</button><button data-resolve="needs-review" data-id="${esc(c.id)}">LEAVE OPEN</button></div>` : c.status === "relevant" ? `<div class="review-actions dossier-actions"><button data-resolve="resolved" data-id="${esc(c.id)}">MARK REVIEWED</button><button data-resolve="dismissed" data-id="${esc(c.id)}">DISMISS</button></div>` : `<p class="resolved-note">${c.status === "dismissed" ? "DISMISSED BY OWNER" : "REVIEWED BY OWNER"}</p>`}<div class="dossier-note">THIS IS AN AGENT PROPOSAL. IT HAS NOT BEEN ADDED TO YOUR VIEW.</div>`;
    d.innerHTML += deleteButton("clash", c.id, "", "Delete clash");
    return;
  }
  k.textContent = "INDEX / YOUR WORLDVIEW";
  d.innerHTML = `<div class="overview"><span class="record-id">LIVING WORLDVIEW / PERSONAL RECORD</span><h1>What you think.<br><em>Still open to change.</em></h1><p>Record a view before the evidence is complete. Keep it visible. Let agents bring you something that may challenge it.</p><button class="lime-button" data-create>+ RECORD YOUR FIRST VIEW</button></div><div class="overview-rule"></div><div class="overview-counts"><div><strong>${state.views.length}</strong><span>VIEWS</span></div><div><strong>${state.clashes.filter((c) => c.status === "pending" || c.status === "needs-review").length}</strong><span>OPEN PROPOSALS</span></div><div><strong>${state.clashes.filter((c) => c.status === "relevant").length}</strong><span>FOR REVIEW</span></div></div><div class="dossier-note">LOCAL BY DEFAULT. OWNER JUDGMENT STAYS WITH THE OWNER.</div>`;
}
function renderIndex() {
  const views = filteredViews();
  $("#index-count").textContent = String(views.length).padStart(2, "0");
  $("#index-grid").innerHTML = views.length
    ? views
        .map(
          (v) =>
            `<button class="index-card ${selected.kind === "view" && selected.id === v.id ? "selected" : ""}" data-select-view="${esc(v.id)}"><div class="item-kicker"><span>${v.status === "current" ? "● CURRENT VIEW" : "○ DRAFT"}</span><span>${esc(v.confidence.toUpperCase())} CONFIDENCE</span></div><h2>${esc(v.title)}</h2><p>${esc(v.statement)}</p><div class="view-tags">${(v.tags || []).map((tag) => `<span class="view-tag">#${esc(tag)}</span>`).join("")}</div><div class="index-card-foot"><span>${new Date(v.createdAt).toLocaleDateString()}</span><span>${allClashes(v.id).filter((c) => !["dismissed", "resolved"].includes(c.status)).length} OPEN CLASHES ↗</span></div></button>`,
        )
        .join("")
    : `<div class="index-empty">NO VIEWS MATCH THIS SEARCH.</div>`;
}
function render() {
  const profileSelect = $("#profile-select");
  if (profileSelect) {
    profileSelect.innerHTML = (state.profiles || [])
      .map((p) => `<option value="${esc(p.id)}">${esc(p.name)}</option>`)
      .join("");
    profileSelect.value = activeProfileId;
    $("#profile-create").hidden =
      state.profiles?.find((p) => p.id === activeProfileId)?.kind !== "human";
  }
  const selectedVisible =
    selected.kind === "view"
      ? filteredViews().some((v) => v.id === selected.id)
      : visibleClashes().some((c) => c.id === selected.id);
  if (!selected.id || !selectedVisible) {
    const first = filteredViews()[0];
    selected = first
      ? { kind: "view", id: first.id }
      : { kind: "view", id: null };
  }
  renderRail();
  renderMap();
  renderDossier();
  renderIndex();
  renderDebates();
}
let lastSnapshot = "";
async function refresh() {
  const next = await api(
      `/api/worldviews?profileId=${encodeURIComponent(activeProfileId)}`,
    ),
    snapshot = JSON.stringify(next);
  activeProfileId = next.activeProfileId || "human";
  localStorage.setItem("lw-profile", activeProfileId);
  if (snapshot !== lastSnapshot) {
    state = next;
    lastSnapshot = snapshot;
    render();
  }
}
function openDialog(seed = null) {
  const form = $("#view-form");
  form.reset();
  form.elements.profileId.value = activeProfileId;
  form.elements.current.checked =
    state.profiles?.find((p) => p.id === activeProfileId)?.kind === "human";
  form.elements.confidence.value = "low";
  form.elements.origin.value = seed
    ? JSON.stringify({ debateId: seed.debate.id, recordId: seed.recordId })
    : "";
  if (seed) {
    const record = seed.record,
      isSynthesis = seed.kind === "synthesis",
      isPosition = seed.kind === "position";
    const statement = isSynthesis
      ? record.summary
      : isPosition
        ? record.position
        : record.text;
    form.elements.statement.value = statement || "";
    form.elements.title.value = isSynthesis
      ? `Inquiry: ${seed.debate.question}`
      : isPosition
        ? `${record.name} — starting position`
        : String(statement || "").slice(0, 140);
    form.elements.scope.value = isPosition
      ? `Starting position in: ${seed.debate.question}`
      : seed.debate.question;
    form.elements.uncertainty.value = isSynthesis ? record.unknowns || "" : "";
    form.elements.evidence.value = isSynthesis
      ? [
          record.supported,
          record.disagreements,
          record.mindChanging,
          record.references,
        ]
          .filter(Boolean)
          .join("\n\n")
      : isPosition
        ? ""
        : citationsFor(record)
            .map((ref) =>
              [ref.url, ref.note, ref.excerpt].filter(Boolean).join("\n"),
            )
            .join("\n\n");
    form.elements.current.checked = false;
    $("#view-dialog-title").textContent = "Import as a draft view";
    $("#view-origin-note").hidden = false;
    $("#view-origin-note").innerHTML =
      `FROM INQUIRY · ${esc(seed.debate.question)} · ${esc(record.participantName || record.name || "Synthesis")}. Saving keeps this as a draft until you mark it current.`;
  } else {
    $("#view-dialog-title").textContent = "Record a view";
    $("#view-origin-note").hidden = true;
    $("#view-origin-note").textContent = "";
  }
  const d = $("#view-dialog");
  if (!d.open) d.showModal();
}
function setPage(next) {
  page = next;
  $("#search").placeholder =
    next === "debates" ? "Search this inquiry…" : "Search views and clashes…";
  $("#workspace").hidden = next !== "map";
  $("#index-page").hidden = next !== "index";
  $("#debates-page").hidden = next !== "debates";
  document.querySelectorAll("[data-page]").forEach((b) => {
    const active = b.dataset.page === next;
    b.classList.toggle("active", active);
    if (active) b.setAttribute("aria-current", "page");
    else b.removeAttribute("aria-current");
  });
  if (next === "debates") renderDebates();
}
function agentPrompt(debate, participant) {
  const cmd = `LW_URL='${location.origin}' node agent.mjs`;
  return `Investigate: ${debate.question}\nResearcher: ${participant.name}\nResearch lens / starting position: ${participant.position}\nProfile: ${activeProfileId}\n\nRead the complete reasoningInstructions and researchContext before researching:\n${cmd} debate-context --debate ${debate.id} --participant ${participant.id}\n\nDistinguish factual observations and attributed reports from inferential claims. Bundle exact citations with factual records. Claims must explain how evidence supports, challenges or qualifies a position. Use active record IDs in evidenceIds/relations. Report when the assigned perspective cannot be supported; do not force defense. Inspect sources for the specific subject and use, and record upstream dependence where known. Do not invent findings or sources.\n\nSubmit typed JSON from the project folder using a quoted heredoc:\n${cmd} contribute --debate ${debate.id} --stdin-json <<'JSON'\n{"participantId":"${participant.id}","kind":"fact","text":"A precise observation or attributed report","citations":[{"url":"https://source.example/document","note":"What this document establishes","excerpt":"","originUrl":""}]}\nJSON\n\nThen submit a claim with kind claim, text, reasoning and evidenceIds referencing the saved facts. Use create-followup or link-inquiry for difficult premises; do not start recursive model runs. Read AGENT-PROTOCOL.md for source inquiries and scoped assessments. Synthesis must use active recordRefs, preserve uncertainty, identify shared upstream sources and describe how the perspectives changed. Personal view adoption remains explicit.`;
}
function openInquiryForm(view = null) {
  const form = $("#debate-form");
  form.reset();
  form.elements.seedViewId.value = view?.id || "";
  form.elements.question.dataset.touched = "";
  form.elements.capture.value = view?.statement || "";
  const preview = $("#seed-view-preview");
  preview.hidden = !view;
  preview.innerHTML = view
    ? `<span class="eyebrow">SEEDED FROM YOUR VIEW</span><h3>${esc(view.title)}</h3><p>${esc(view.statement)}</p><p>A snapshot of your statement, scope, confidence, evidence and uncertainty will be saved when you create this inquiry. Your view will not change.</p><details><summary>Review carried context</summary><p><b>Scope:</b> ${esc(view.scope || "Not recorded.")}</p><p><b>Confidence:</b> ${esc(view.confidence)}</p><p><b>Evidence / reasons:</b> ${esc(view.evidence || "Not recorded.")}</p><p><b>Uncertainty:</b> ${esc(view.uncertainty || "Not recorded.")}</p></details>`
    : "";
  if (view) {
    form.elements.question.value = `What supports or challenges my view: “${view.title}”?`;
    form.elements.thesisName.value = "View investigator";
    form.elements.thesisPosition.value = view.statement;
    form.elements.antithesisName.value = "Critical investigator";
    form.elements.antithesisPosition.value =
      "Test the source view for counterevidence, alternative explanations and limits. Challenge its strongest version; do not assume it is false. Follow the evidence even if it supports the view.";
  }
  $("#debate-dialog").showModal();
}
const inquiry = createInquiry($("#debates-page"), {
  onSelect: (id) => {
    selectedDebate = id;
  },
  onNavigate: () => setPage("debates"),
  onRefresh: refresh,
  onRunCodex: (debateId, participantId) =>
    api(`/api/debates/${encodeURIComponent(debateId)}/codex-jobs`, {
      method: "POST",
      body: JSON.stringify({ participantId, profileId: activeProfileId }),
    }),
  onImportView: (debate, record, recordId, kind) => {
    setPage("map");
    history.pushState(null, "", "#map");
    openDialog({ debate, record, recordId, kind });
  },
  notify: toast,
});
function renderDebates() {
  inquiry.update(
    state.debates || [],
    selectedDebate,
    state.sources || [],
    activeProfileId,
  );
}
document.addEventListener("click", async (e) => {
  if (e.target.closest("#profile-create")) {
    $("#profile-dialog").showModal();
    return;
  }
  const closeProfile = e.target.closest("[data-close-profile]");
  if (closeProfile) {
    $("#profile-dialog").close();
    return;
  }
  const tag = e.target.closest("[data-tag]");
  if (tag) {
    query = `#${tag.dataset.tag}`.toLowerCase();
    $("#search").value = query;
    render();
    return;
  }
  const review = e.target.closest("[data-proposal-review]");
  if (review) {
    try {
      await api(
        `/api/view-proposals/${encodeURIComponent(review.dataset.id)}/review`,
        {
          method: "POST",
          body: JSON.stringify({ action: review.dataset.proposalReview }),
        },
      );
      await refresh();
      toast(
        review.dataset.proposalReview === "apply"
          ? "Proposal applied to your view."
          : "Proposal dismissed.",
      );
    } catch (err) {
      toast(err.message);
    }
    return;
  }
  const markCurrent = e.target.closest("[data-mark-current]");
  if (markCurrent) {
    try {
      await api(
        `/api/worldviews/${encodeURIComponent(markCurrent.dataset.markCurrent)}/current`,
        {
          method: "POST",
          body: JSON.stringify({ profileId: activeProfileId }),
        },
      );
      await refresh();
      toast("View marked current.");
    } catch (err) {
      toast(err.message);
    }
    return;
  }
  const create = e.target.closest(
    "[data-create],#new-open,#empty-create,#index-create",
  );
  if (create) {
    openDialog();
    return;
  }
  const close = e.target.closest("#dialog-close,#dialog-cancel");
  if (close) {
    $("#view-dialog").close();
    return;
  }
  const nav = e.target.closest("[data-page]");
  if (nav) {
    setPage(nav.dataset.page);
    if (
      nav.dataset.page !== "debates" &&
      location.hash !== "#" + nav.dataset.page
    )
      history.pushState(null, "", "#" + nav.dataset.page);
    else if (selectedDebate) inquiry.open(selectedDebate);
    return;
  }
  const investigate = e.target.closest("[data-investigate-view]");
  if (investigate) {
    const view = state.views.find(
      (v) => v.id === investigate.dataset.investigateView,
    );
    if (view) openInquiryForm(view);
    return;
  }
  const linkedInquiry = e.target.closest("[data-open-inquiry]");
  if (linkedInquiry) {
    selectedDebate = linkedInquiry.dataset.openInquiry;
    setPage("debates");
    const sourceId = linkedInquiry.dataset.openRecord,
      sourceKind = linkedInquiry.dataset.openKind;
    inquiry.open(
      selectedDebate,
      sourceId === "synthesis"
        ? "synthesis"
        : sourceId
          ? sourceKind === "position"
            ? `person:${sourceId}`
            : `claim:${sourceId}`
          : null,
    );
    return;
  }
  const createDebate = e.target.closest("#debate-create,[data-start-inquiry]");
  if (createDebate) {
    openInquiryForm();
    return;
  }
  const closeDebate = e.target.closest("#debate-close,#debate-cancel");
  if (closeDebate) {
    $("#debate-dialog").close();
    return;
  }
  const copyPrompt = e.target.closest("[data-copy-prompt]");
  if (copyPrompt) {
    const debate = (state.debates || []).find((x) => x.id === selectedDebate),
      participant = debate?.participants.find(
        (p) => p.id === copyPrompt.dataset.copyPrompt,
      );
    if (debate && participant) {
      try {
        await navigator.clipboard.writeText(agentPrompt(debate, participant));
        toast("Agent task copied. Paste it into a web-capable agent.");
      } catch {
        toast("Clipboard unavailable.");
      }
    }
    return;
  }
  const modeButton = e.target.closest("[data-mode]");
  if (modeButton) {
    mode = modeButton.dataset.mode;
    document
      .querySelectorAll("[data-mode]")
      .forEach((b) => b.classList.toggle("active", b.dataset.mode === mode));
    renderMap();
    return;
  }
  const selectView = e.target.closest("[data-select-view]");
  if (selectView) {
    document
      .querySelectorAll("dialog[open]")
      .forEach((dialog) => dialog.close());
    query = "";
    $("#search").value = "";
    selected = { kind: "view", id: selectView.dataset.selectView };
    if (page !== "map") {
      setPage("map");
      history.pushState(null, "", "#map");
    }
    render();
    return;
  }
  const zoomButton = e.target.closest("#zoom-in,#zoom-out,#zoom-reset");
  if (zoomButton) {
    zoom =
      zoomButton.id === "zoom-reset"
        ? 1
        : Math.min(
            2.2,
            Math.max(0.65, zoom + (zoomButton.id === "zoom-in" ? 0.15 : -0.15)),
          );
    renderMap();
    return;
  }
  const resolve = e.target.closest("[data-resolve]");
  if (resolve) {
    try {
      await api(
        `/api/clashes/${encodeURIComponent(resolve.dataset.id)}/resolve`,
        {
          method: "POST",
          body: JSON.stringify({ status: resolve.dataset.resolve }),
        },
      );
      selected = { kind: "clash", id: resolve.dataset.id };
      await refresh();
      toast(
        resolve.dataset.resolve === "relevant"
          ? "Flagged for reconsideration."
          : "Review state saved.",
      );
    } catch (err) {
      toast(err.message);
    }
    return;
  }
});
$("#profile-select").addEventListener("change", async (e) => {
  activeProfileId = e.target.value;
  localStorage.setItem("lw-profile", activeProfileId);
  query = "";
  $("#search").value = "";
  inquiry.search("");
  selected = { kind: "view", id: null };
  selectedDebate = null;
  lastSnapshot = "";
  try {
    await refresh();
  } catch (err) {
    toast(err.message);
  }
});
$("#profile-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const form = e.currentTarget,
    f = new FormData(form);
  try {
    const profile = await api("/api/profiles", {
      method: "POST",
      body: JSON.stringify(Object.fromEntries(f.entries())),
    });
    $("#profile-dialog").close();
    form.reset();
    activeProfileId = profile.id;
    localStorage.setItem("lw-profile", activeProfileId);
    lastSnapshot = "";
    await refresh();
    toast(`${profile.name} profile created.`);
  } catch (err) {
    toast(err.message);
  }
});
$("#map").addEventListener("click", (e) => {
  const node = e.target.closest("[data-kind]");
  if (!node) return;
  selected = { kind: node.dataset.kind, id: node.dataset.id };
  render();
});
$("#map").addEventListener("keydown", (e) => {
  if ((e.key === "Enter" || e.key === " ") && e.target.matches("[data-kind]")) {
    e.preventDefault();
    selected = { kind: e.target.dataset.kind, id: e.target.dataset.id };
    render();
  }
});
$("#view-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const form = e.currentTarget,
    f = new FormData(form),
    payload = Object.fromEntries(f.entries());
  payload.current = f.has("current");
  try {
    payload.origin = payload.origin ? JSON.parse(payload.origin) : null;
  } catch {
    payload.origin = null;
  }
  try {
    const created = await api("/api/worldviews", {
      method: "POST",
      body: JSON.stringify(payload),
    });
    form.reset();
    form.elements.current.checked = true;
    form.elements.confidence.value = "low";
    $("#view-dialog").close();
    selected = { kind: "view", id: created.id };
    await refresh();
    setPage("map");
    history.pushState(null, "", "#map");
    toast("View recorded.");
  } catch (err) {
    toast(err.message);
  }
});
$("#debate-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const form = e.currentTarget,
    f = new FormData(form);
  const participants = [
    { name: f.get("thesisName"), position: f.get("thesisPosition") },
    { name: f.get("antithesisName"), position: f.get("antithesisPosition") },
  ];
  if (
    String(f.get("synthesisName") || "").trim() ||
    String(f.get("synthesisPosition") || "").trim()
  )
    participants.push({
      name: f.get("synthesisName") || "Undecided agent",
      position:
        f.get("synthesisPosition") ||
        "No side assigned; assess the evidence on its merits.",
    });
  try {
    const d = await api("/api/inquiries", {
      method: "POST",
      body: JSON.stringify({
        workflow: "compass",
        purpose: f.get("purpose"),
        intent: f.get("intent"),
        question: f.get("question"),
        capture: f.get("capture"),
        participants: f.has("usePerspectives") ? participants : undefined,
        seedViewId: f.get("seedViewId") || undefined,
        profileId: activeProfileId,
      }),
    });
    form.reset();
    form.elements.thesisName.value = "Supporting investigator";
    form.elements.antithesisName.value = "Critical investigator";
    $("#debate-dialog").close();
    selectedDebate = d.id;
    await refresh();
    setPage("debates");
    inquiry.open(d.id);
    toast("Inquiry created. Start with what you noticed.");
  } catch (err) {
    toast(err.message);
  }
});
$("#debate-form").elements.capture.addEventListener("input", (e) => {
  const question = $("#debate-form").elements.question;
  if (question.dataset.touched !== "yes")
    question.value = e.target.value.trim().slice(0, 4000);
});
$("#debate-form").elements.question.addEventListener("input", (e) => {
  e.target.dataset.touched = "yes";
});
$("#search").addEventListener("input", (e) => {
  query = e.target.value.trim().toLowerCase();
  inquiry.search(query);
  if (page !== "debates") render();
});
window.addEventListener("keydown", (e) => {
  if (
    e.key === "/" &&
    !e.target.closest("input,textarea,select,[contenteditable]") &&
    !document.querySelector("dialog[open]")
  ) {
    e.preventDefault();
    $("#search").focus();
  }
});
window.addEventListener("hashchange", () => {
  if (location.hash === "#map" || location.hash === "#index")
    setPage(location.hash.slice(1));
  else if (!location.hash || location.hash === "#debates") setPage("debates");
});
$("#built-date").textContent = `DATA BUILT ${new Date().toLocaleDateString()}`;
setPage(
  location.hash === "#map"
    ? "map"
    : location.hash === "#index"
      ? "index"
      : "debates",
);
// Deep links name an inquiry, not a profile: switch to the owning profile first.
async function followInquiryLink() {
  const id = new URLSearchParams(location.hash.slice(1)).get("inquiry");
  if (!id) return false;
  const owner = await api(`/api/debates/${encodeURIComponent(id)}/owner`).catch(
    () => null,
  );
  if (!owner || owner.profileId === activeProfileId) return false;
  activeProfileId = owner.profileId;
  localStorage.setItem("lw-profile", activeProfileId);
  return true;
}
followInquiryLink()
  .then(() => refresh())
  .catch((err) => toast("Could not load the workspace. " + err.message));
window.addEventListener("hashchange", async () => {
  if (await followInquiryLink()) {
    await refresh();
    window.dispatchEvent(new HashChangeEvent("hashchange"));
  }
});

window.addEventListener("objects-deleted", async () => {
  await refresh();
  toast("Deleted. A local backup was kept.");
});

// Pick up UI changes without a manual hard reload: ES modules stay in memory for the
// life of a tab, so a hash navigation alone keeps running old code.
let uiVersion = null;
// Hold the reload while anything could lose typing: an open dialog, a focused field,
// or any textarea with text in it.
function unsavedInput() {
  const a = document.activeElement;
  return (
    !!document.querySelector("dialog[open]") ||
    !!(a && (a.matches("input,textarea,select") || a.isContentEditable)) ||
    [...document.querySelectorAll("textarea")].some((t) => t.value.trim())
  );
}
async function checkUiVersion() {
  try {
    const { ui } = await api("/api/version");
    if (uiVersion && ui !== uiVersion && !unsavedInput())
      location.reload();
    uiVersion ||= ui;
  } catch {}
}
checkUiVersion();
setInterval(() => !document.hidden && checkUiVersion(), 15000);
document.addEventListener("visibilitychange", () => !document.hidden && checkUiVersion());
