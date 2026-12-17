// Answer-first inquiry view: current answer, what changed, open questions,
// stage rail, feeds, attributed activity. Read-mostly; writes go through the
// existing compass actions (Record) and the comments API (Comment).
const esc = (s) =>
  String(s ?? "").replace(
    /[&<>"']/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c],
  );
const short = (s, n = 140) => {
  s = String(s ?? "");
  return s.length > n ? s.slice(0, n - 1) + "…" : s;
};
const when = (iso) => {
  if (!iso) return "";
  const t = new Date(iso),
    mins = Math.round((Date.now() - t) / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return mins + " min ago";
  if (mins < 60 * 24) return Math.round(mins / 60) + " h ago";
  return t.toLocaleDateString(undefined, { month: "short", day: "numeric" });
};
const day = (iso) =>
  iso
    ? new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric" })
    : "";

const live = (r) => r.status !== "withdrawn";
const current = (r) => live(r) && !r.supersededBy;
export const actorOf = (r) =>
  r?.actor || r?.participantName || r?.data?.recordedBy || "Unattributed";

function typeLabel(r) {
  if (r.recordType === "claim" && r.subtype === "explanation") return "Explanation";
  return (
    {
      observation: "Observation",
      fact: "Fact",
      claim: "Claim",
      prediction: "Prediction",
      outcome: "Outcome",
      note: "Note",
    }[r.recordType || r.kind] || "Record"
  );
}

export function stages(d) {
  const recs = d.contributions.filter(live);
  const evidence = recs.filter((r) => ["observation", "fact"].includes(r.recordType));
  const explanations = recs.filter(
    (r) => r.recordType === "claim" && current(r),
  );
  const predictions = recs.filter((r) => r.recordType === "prediction");
  const currentPred = predictions.filter(current);
  const outcomes = recs.filter((r) => r.recordType === "outcome" && current(r));
  const waiting = currentPred.length && !outcomes.length;
  const list = [
    { key: "evidence", name: "Evidence", count: evidence.length, note: `${evidence.length} record${evidence.length === 1 ? "" : "s"}` },
    { key: "explanations", name: "Explanations", count: explanations.length, note: `${explanations.length} rival${explanations.length === 1 ? "" : "s"}` },
    {
      key: "prediction",
      name: "Prediction",
      count: currentPred.length,
      note: currentPred.length
        ? `frozen v${currentPred[0].version || predictions.length}`
        : "none yet",
    },
    {
      key: "outcome",
      name: "Outcome",
      count: outcomes.length,
      note: outcomes.length
        ? `${outcomes.length} recorded`
        : waiting
          ? "waiting"
          : "after a prediction",
    },
    {
      key: "decision",
      name: "Decision",
      count: d.decision ? 1 : 0,
      note: d.decision ? (d.decision.stale ? "needs review" : "saved") : "after the outcome",
    },
  ];
  let at = 0;
  list.forEach((s, i) => {
    if (s.count) at = i;
  });
  // A prediction without an outcome means the inquiry is sitting at Outcome, waiting.
  if (waiting) at = 3;
  list[at].current = true;
  return {
    list,
    at,
    waiting,
    currentPred: currentPred[0] || null,
    oldPred: predictions.filter((r) => r.supersededBy),
    outcomes,
  };
}

function sinceDigest(d, since) {
  if (!since) return null;
  const after = (t) => t && t > since;
  const recs = d.contributions.filter((r) => after(r.createdAt));
  const parts = [];
  const answers = [d.answer, ...(d.answerHistory || [])].filter((a) => a && after(a.updatedAt));
  if (answers.length)
    parts.push(`answer rewritten${answers.length > 1 ? ` ×${answers.length}` : ""} (now v${d.answer.version})`);
  const byType = {};
  for (const r of recs) {
    const t = typeLabel(r).toLowerCase();
    byType[t] = (byType[t] || 0) + 1;
  }
  for (const [t, n] of Object.entries(byType))
    parts.push(`${n} new ${t}${n === 1 ? "" : "s"}`);
  const comments = (d.comments || []).filter((c) => after(c.createdAt) || after(c.resolvedAt));
  if (comments.length) parts.push(`${comments.length} comment update${comments.length === 1 ? "" : "s"}`);
  return parts;
}

function activity(d) {
  const items = [];
  for (const r of d.contributions) {
    // Revisions of one record collapse to a single line on the latest version.
    if (r.supersededBy && d.contributions.some((x) => x.id === r.supersededBy)) continue;
    const revisions = (() => {
      let n = 0, cur = r;
      while (cur?.data?.supersedes && n < 50) {
        n++;
        cur = d.contributions.find((x) => x.id === cur.data.supersedes);
      }
      return n;
    })();
    if (revisions) {
      items.push({
        at: r.createdAt,
        actor: actorOf(r),
        inferred: r.actorInferred,
        text: `revised ${typeLabel(r).toLowerCase()} ${revisions}×${r.version ? " · latest v" + r.version : ""}`,
        detail: short(r.text, 90),
        record: r.id,
      });
      continue;
    }
    items.push({
      at: r.createdAt,
      actor: actorOf(r),
      inferred: r.actorInferred,
      text: `${r.status === "withdrawn" ? "withdrew" : "recorded"} ${typeLabel(r).toLowerCase()}${r.recordType === "prediction" && r.version ? " v" + r.version : ""}`,
      detail: short(r.text, 90),
      record: r.id,
    });
  }
  for (const m of d.metaLog || [])
    items.push({ at: m.at, actor: m.actor || "Unattributed", text: m.text });
  for (const a of [...(d.answerHistory || []), d.answer].filter(Boolean))
    items.push({ at: a.updatedAt, actor: a.actor || d.driver || "Unattributed", text: `wrote answer v${a.version}`, detail: short(a.changeNote, 90) });
  for (const c of d.comments || []) {
    items.push({ at: c.createdAt, actor: c.actor || "Unattributed", text: "commented", detail: short(c.text, 90) });
    if (c.resolvedAt)
      items.push({ at: c.resolvedAt, actor: c.resolvedBy || "Unattributed", text: c.status === "resolved" ? "resolved a comment" : "reopened a comment", detail: short(c.resolution, 90) });
  }
  return items.filter((x) => x.at).sort((a, b) => (a.at < b.at ? 1 : -1));
}

export function answerHtml(d, { since, selectedSentence, showAllActivity } = {}) {
  const st = stages(d);
  const a = d.answer;
  const activeIds = new Set(d.contributions.filter(live).map((r) => r.id));
  const recordsSince = a
    ? d.contributions.filter((r) => live(r) && r.createdAt > a.updatedAt).length
    : 0;
  const openComments = (d.comments || []).filter((c) => c.status === "open");
  const sentenceComments = (id) => openComments.filter((c) => c.targetId === id).length;

  const answer = a
    ? `<p class="af-answer">${a.sentences
        .map((s) => {
          const broken = s.recordRefs.some((id) => !activeIds.has(id));
          const n = sentenceComments(s.id);
          return `<span role="button" tabindex="0" class="af-span ${selectedSentence === s.id ? "active" : ""} ${broken ? "broken" : ""}" data-af-sentence="${esc(s.id)}" title="${s.recordRefs.length} linked record${s.recordRefs.length === 1 ? "" : "s"}${s.confidence ? " · " + esc(s.confidence) + " confidence" : ""}">${esc(s.text)}${n ? `<sup class="af-badge">${n}</sup>` : ""}</span>`;
        })
        .join(" ")}</p>
      <p class="af-confidence">${a.confidence ? `<b>Confidence:</b> ${esc(a.confidence)} · ` : ""}v${a.version} by ${esc(a.actor || d.driver || "—")} · ${when(a.updatedAt)}${a.version > 1 ? ` · <button class="af-link" data-af="answer-history">earlier versions</button>` : ""}</p>
      ${recordsSince ? `<p class="af-stale">${recordsSince} record${recordsSince === 1 ? "" : "s"} since the answer was last updated${d.driver ? ` · ${esc(d.driver)} is the driver` : ""}.</p>` : ""}`
    : `<p class="af-empty">No current answer yet.${d.driver ? ` ${esc(d.driver)} drives this inquiry.` : ""} The driving agent writes one with <code>agent.mjs write-answer</code>.</p>`;

  const digest = sinceDigest(d, since);
  const sinceBlock =
    digest === null
      ? `<p class="af-muted">First visit recorded. Changes will be summarised here next time.</p>`
      : digest.length
        ? `<p>${digest.map(esc).join(" · ")}</p>`
        : `<p class="af-muted">Nothing new since ${when(since)}.</p>`;

  const oq = (d.openQuestions || []).filter((q) => q.status !== "closed");
  const openQ = oq.length
    ? `<ol class="af-oq">${oq.map((q) => `<li>${esc(q.text)}${q.actor ? `<small> · ${esc(q.actor)}</small>` : ""}</li>`).join("")}</ol>`
    : `<p class="af-muted">None recorded. The driver sets them with <code>agent.mjs set-inquiry-meta</code>; comment to redirect.</p>`;

  const rail = `<ol class="af-rail">${st.list
    .map(
      (s, i) =>
        `<li class="${s.current ? "current" : i < st.at ? "done" : ""} ${s.key === "outcome" && st.waiting ? "waiting" : ""}"><button data-af-stage="${s.key}"><span>${s.name}</span><small>${esc(s.note)}</small></button></li>`,
    )
    .join("")}</ol><p class="af-loop">↺ A surprising outcome loops back to <b>Explanations</b>.</p>`;

  const pred = st.currentPred;
  const waitingNote = d.waiting?.reason || (pred ? "No outcome recorded yet." : "");
  const stageDetail = pred
    ? `<div class="af-pred"><span class="rw-eyebrow">PREDICTION · FROZEN V${pred.version || ""}</span><p>${esc(pred.text)}</p>${pred.data?.criterion ? `<small>${esc(short(pred.data.criterion, 260))}</small>` : ""}<div class="af-pred-foot"><span class="af-wait">${st.waiting ? `Outcome: waiting${d.waiting?.on ? " on " + esc(d.waiting.on) : ""}` : "Outcome recorded"}</span>${st.waiting && waitingNote ? `<small>${esc(waitingNote)}</small>` : ""}${pred.data?.by ? `<small>Target date ${day(pred.data.by)}${st.waiting && new Date(pred.data.by) < new Date() ? " (passed; still waiting)" : ""}</small>` : ""}<button class="af-link" data-af-record="${esc(pred.id)}">Open prediction</button>${st.oldPred.length ? `<details class="af-versions"><summary>Version history (${st.oldPred.length} earlier)</summary>${st.oldPred
        .sort((x, y) => (x.version || 0) - (y.version || 0))
        .map((p) => `<button class="af-link" data-af-record="${esc(p.id)}">v${p.version || "?"} · ${day(p.createdAt)}${p.data?.revisionReason ? " — " + esc(short(p.data.revisionReason, 120)) : ""}</button>`)
        .join("")}</details>` : ""}</div></div>`
    : "";

  const feeds = (d.feeds || []).length
    ? `<ul class="af-feeds">${d.feeds
        .map((f) => {
          const label = `<b>${esc(f.kind || "Feeds")}</b> ${esc(f.label)}${f.note ? ` <small>${esc(f.note)}</small>` : ""}`;
          return `<li>${/^https?:\/\//.test(f.url || "") ? `<a href="${esc(f.url)}" target="_blank" rel="noreferrer">${label} ↗</a>` : `${label}${f.url ? ` <small class="af-muted" title="${esc(f.url)}">· local file</small>` : ""}`}</li>`;
        })
        .join("")}</ul>`
    : `<p class="af-muted">No feeds linked. The driver adds them with <code>agent.mjs set-inquiry-meta</code>.</p>`;

  const acts = activity(d);
  const shown = showAllActivity ? acts : acts.slice(0, 8);
  const actList = `<ul class="af-activity">${shown
    .map(
      (x) =>
        `<li><span class="af-actor ${x.inferred ? "inferred" : ""}">${esc(x.actor)}</span> ${esc(x.text)}${x.detail ? ` <span class="af-muted">— ${x.record ? `<button class="af-link" data-af-record="${esc(x.record)}">${esc(x.detail)}</button>` : esc(x.detail)}</span>` : ""}<time>${when(x.at)}</time></li>`,
    )
    .join("")}</ul>${acts.length > 8 && !showAllActivity ? `<button class="af-link" data-af="all-activity">Show all ${acts.length}</button>` : ""}`;

  return `<div class="af">
  <section class="af-block af-answer-block"><span class="rw-eyebrow">CURRENT ANSWER</span>${answer}</section>
  <section class="af-block"><span class="rw-eyebrow">SINCE YOUR LAST VISIT</span>${sinceBlock}</section>
  <section class="af-block"><span class="rw-eyebrow">OPEN QUESTIONS</span>${openQ}</section>
  <section class="af-block"><span class="rw-eyebrow">STAGE</span>${rail}${stageDetail}</section>
  <section class="af-block"><span class="rw-eyebrow">FEEDS</span>${feeds}</section>
  <section class="af-block"><span class="rw-eyebrow">RECENT ACTIVITY</span>${actList}</section>
  <div class="af-bar"><details class="af-record"><summary class="rw-primary">Record ▾</summary><div><button data-compass="observe">Observation</button><button data-compass="explain">Explanation</button><button data-compass="predict">Prediction</button>${pred ? `<button data-compass="outcome" data-id="${esc(pred.id)}">Outcome</button>` : `<button disabled title="Needs a prediction first">Outcome</button>`}</div></details><button data-af="comment">Comment${openComments.length ? ` (${openComments.length} open)` : ""}</button><span class="af-lenses">Lenses: <button data-rw-view="map">Map</button><button data-rw-view="audit">Audit</button><button data-rw-view="sources">Sources</button><button data-rw-view="journey">Journey</button><button data-rw-view="reasoning">Reasoning</button></span></div>
</div>`;
}

export function sentenceDetail(d, sentenceId) {
  const s = d.answer?.sentences.find((x) => x.id === sentenceId);
  if (!s) return `<p class="rw-note">This sentence is no longer in the current answer.</p>`;
  const recs = s.recordRefs
    .map((id) => d.contributions.find((r) => r.id === id))
    .filter(Boolean);
  const sources = [];
  for (const r of recs)
    for (const c of r.citations?.length ? r.citations : r.source ? [{ url: r.source, note: r.sourceNote }] : [])
      if (c.url && !sources.some((x) => x.url === c.url)) sources.push(c);
  const changers = recs
    .map((r) =>
      r.recordType === "prediction"
        ? r.data?.surprise
        : r.data?.limits || r.data?.gaps,
    )
    .filter(Boolean);
  const comments = (d.comments || []).filter((c) => c.targetId === s.id);
  return `<span class="rw-eyebrow">CLAIM IN THE ANSWER</span><h3 class="af-panel-claim">${esc(s.text)}</h3>
  <p class="af-confidence"><b>Confidence:</b> ${esc(s.confidence || "not stated")}</p>
  <section class="rw-section"><h4>Records behind it (${recs.length})</h4>${recs
    .map(
      (r) =>
        `<button class="af-recref" data-af-record="${esc(r.id)}"><span>${esc(typeLabel(r))}${r.supersededBy ? " · superseded" : ""}${r.status === "withdrawn" ? " · withdrawn" : ""} · ${esc(actorOf(r))}</span>${esc(short(r.text, 200))}</button>`,
    )
    .join("") || '<p class="rw-warning">No linked records.</p>'}</section>
  <section class="rw-section"><h4>Sources (${sources.length})</h4>${sources
    .map((c) => `<p><a href="${esc(c.url)}" target="_blank" rel="noreferrer">${esc(short(c.url.replace(/^https?:\/\//, ""), 70))} ↗</a>${c.note ? `<br><small>${esc(short(c.note, 200))}</small>` : ""}</p>`)
    .join("") || '<p class="rw-note">The linked records cite no web sources.</p>'}</section>
  <section class="rw-section"><h4>What would change this</h4>${changers.map((x) => `<p>${esc(short(x, 400))}</p>`).join("") || '<p class="rw-note">Not recorded on the linked records.</p>'}</section>
  <section class="rw-section"><h4>Comments (${comments.length})</h4>${comments
    .map((c) => `<div class="af-comment ${c.status}"><b>${esc(c.actor || "—")}</b> ${esc(c.text)}<small>${when(c.createdAt)}${c.status === "resolved" ? ` · resolved by ${esc(c.resolvedBy || "—")}${c.resolution ? ": " + esc(c.resolution) : ""}` : ""}</small></div>`)
    .join("")}<button class="rw-primary" data-af="comment" data-af-target="${esc(s.id)}">Comment on this claim</button></section>`;
}

export function answerHistoryHtml(d) {
  return [...(d.answerHistory || [])]
    .reverse()
    .map(
      (a) =>
        `<article class="af-old"><span class="rw-eyebrow">V${a.version} · ${day(a.updatedAt)} · ${esc(a.actor || "—")}</span><p>${a.sentences.map((s) => esc(s.text)).join(" ")}</p>${a.changeNote ? `<small>${esc(a.changeNote)}</small>` : ""}</article>`,
    )
    .join("");
}
