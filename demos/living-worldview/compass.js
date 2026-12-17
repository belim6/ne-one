import { deleteButton } from "./delete.js";
const esc = (v = "") =>
  String(v ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
const p = (text) => `<p class="rw-prose">${esc(text)}</p>`;
const short = (t = "", n = 100) => (t.length > n ? t.slice(0, n - 1) + "…" : t);
const labels = {
  narrow: "Narrow the question",
  clarify: "Clarify a meaning",
  observe: "Gather an observation",
  compare: "Compare explanations",
  predict: "Test a prediction",
  source: "Check a source",
  decide: "Make a decision",
  stop: "Stop for now",
};
const active = (r) => r.status !== "withdrawn" && !r.supersededBy;
const stamp = (s) =>
  new Date(s).toLocaleString(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  });
const local = (s) => {
  const d = new Date(s);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000)
    .toISOString()
    .slice(0, 19);
};
const iso = (s) => new Date(s).toISOString();
const field = (
  label,
  name,
  value = "",
  required = false,
  type = "textarea",
  hint = "",
) =>
  `<label class="field">${label}${type === "textarea" ? `<textarea name="${name}" ${required ? "required" : ""} maxlength="4000" placeholder="${esc(hint)}">${esc(value)}</textarea>` : `<input name="${name}" type="${type}" step="${type === "datetime-local" ? "1" : "any"}" ${required ? "required" : ""} maxlength="4000" value="${esc(value)}" placeholder="${esc(hint)}">`}</label>`;
const opt = (value, label, selected = false) =>
  `<option value="${esc(value)}" ${selected ? "selected" : ""}>${esc(label)}</option>`;
function selectRecords(
  d,
  name,
  chosen = [],
  filter = () => true,
  label = "RECORDS BEHIND THIS STEP",
  required = false,
) {
  return `<label class="field">${label}<select name="${name}" multiple size="4" ${required ? "required" : ""}>${d.contributions
    .filter((r) => active(r) && filter(r))
    .map((r) => opt(r.id, short(r.text, 110), chosen.includes(r.id)))
    .join("")}</select></label>`;
}
function explanationRecords(d) {
  return d.contributions.filter(
    (r) => active(r) && r.subtype === "explanation",
  );
}
function recordRefs(d, ids = []) {
  return `<div class="cp-refs">${ids
    .map((id) => {
      const r = d.contributions.find((r) => r.id === id);
      return id === "inquiry:" + d.id
        ? '<button data-compass="input">Starting question ↗</button>'
        : r
          ? `<button data-record="claim:${esc(r.id)}">${esc(short(r.text, 90))} ↗</button>`
          : "<span>Referenced record unavailable</span>";
    })
    .join("")}</div>`;
}
function explanationCard(d, e, proposal = false) {
  return `<article class="cp-explanation"><span class="rw-eyebrow">${proposal ? "PROPOSED HYPOTHESIS" : "TENTATIVE EXPLANATION"}</span><h4>${esc(e.text)}</h4>${p(e.mechanism || e.data?.mechanism || e.reasoning)}<small>Limits: ${esc(e.limits || e.data?.limits)}</small>${recordRefs(d, e.recordRefs || (e.relations || []).map((x) => x.targetId))}${!proposal ? deleteButton("record", e.id, d.id, "Delete explanation") : ""}</article>`;
}
function testPreview(d, test) {
  return test
    ? `<section class="cp-test-preview"><span class="rw-eyebrow">A POSSIBLE TEST · NOT COMMITTED</span>${p(test.expectation)}<dl><dt>What would distinguish them?</dt><dd>${esc(test.discriminator)}</dd><dt>Observe</dt><dd>${esc(test.criterion)}</dd></dl>${test.rivalExpectations.map((x, i) => `<p><b>Rival ${i + 1} would lead us to expect:</b> ${esc(x.expected)}</p>`).join("")}<small>Proposed timeframe: ${esc(test.timeframe || "Choose before commitment")}</small></section>`
    : "";
}
function predictionCard(d, r) {
  const data = r.data;
  const outcomes = d.contributions.filter(
    (o) =>
      o.recordType === "outcome" && active(o) && o.data.predictionId === r.id,
  );
  return `<article class="cp-prediction"><div class="cp-label-row"><span class="rw-eyebrow">FROZEN PREDICTION / VERSION ${r.version || 1}</span><span>${r.supersededBy ? "Superseded" : outcomes.length ? "Outcome recorded" : "Awaiting an outcome"}</span></div><h4>${esc(r.text)}</h4><p>By ${stamp(data.by)} · ${esc(data.timezone)}</p><dl><dt>Observable criterion</dt><dd>${esc(data.criterion)}</dd><dt>Scope</dt><dd>${esc(data.scope)}</dd><dt>Why it distinguishes the rivals</dt><dd>${esc(data.discriminator)}</dd><dt>What would surprise you?</dt><dd>${esc(data.surprise)}</dd></dl>${data.rivalExpectations.map((x) => `<p><b>${esc(x.explanationSnapshot)}</b><br>${esc(x.expected)}</p>`).join("")}<small>Committed ${stamp(data.committedAt)}${data.revisionReason ? " · Revision: " + esc(data.revisionReason) : ""}. Original wording remains on record.</small><div class="rw-actions">${deleteButton("record", r.id, d.id, "Delete prediction")}${!r.supersededBy ? `<button data-compass="outcome" data-id="${esc(r.id)}">Record an outcome</button><button data-compass="revise-prediction" data-id="${esc(r.id)}">Make a new version</button>` : ""}</div>${outcomes.map((o) => `<div class="cp-outcome"><span class="rw-eyebrow">${esc(o.data.result)}${o.data.retrospective ? " · RETROSPECTIVE OBSERVATION" : ""}</span>${p(o.text)}<small>Observed ${stamp(o.data.observedAt)}. Checked by: ${esc(o.data.method)}</small>${p(o.data.reason)}${o.data.deviations ? `<p>Deviations: ${esc(o.data.deviations)}</p>` : ""}${recordRefs(d, o.data.observationIds)}<button data-compass="correct-outcome" data-id="${esc(o.id)}">Correct this outcome</button></div>`).join("")}</article>`;
}
export function compassDetail(d, r) {
  return (
    detailRecord(d, r) + deleteButton("record", r.id, d.id, "Delete record")
  );
}
function detailRecord(d, r) {
  if (r.recordType === "prediction") return predictionCard(d, r);
  if (r.recordType === "outcome") {
    return `<span class="rw-eyebrow">OUTCOME / OWNER COMPARISON</span><h3>Expectation and observation</h3><div class="cp-comparison"><section><h4>Expected · version ${r.data.predictionSnapshot.version}</h4>${p(r.data.predictionSnapshot.text)}<small>Committed ${stamp(r.data.predictionSnapshot.data.committedAt)}</small></section><section><h4>Observed · ${esc(r.data.result)}</h4>${p(r.text)}<small>${stamp(r.data.observedAt)}</small></section></div>${p(r.data.reason)}${r.data.retrospective ? '<p class="rw-warning">This observation predates the prediction commitment. It is retrospective evidence.</p>' : ""}<p>Checked by ${esc(r.data.method)}. ${esc(r.data.deviations || "No deviations recorded.")}</p>${recordRefs(d, r.data.observationIds)}`;
  }
  return `<span class="rw-eyebrow">${r.recordType === "observation" ? "PERSONAL OBSERVATION / AUTHORED REPORT" : "CLARIFICATION / OWNER NOTE"}</span><h3>${r.recordType === "observation" ? "What was noticed" : "What you mean"}</h3>${p(r.text)}${r.data?.observedAt ? `<dl><dt>Observed</dt><dd>${stamp(r.data.observedAt)}</dd><dt>Recorded</dt><dd>${stamp(r.createdAt)}</dd><dt>Observer / method</dt><dd>${esc(r.data.observer)} · ${esc(r.data.method)}</dd><dt>Context</dt><dd>${esc(r.data.context || "Not recorded")}</dd><dt>Known gaps</dt><dd>${esc(r.data.gaps || "Not recorded")}</dd></dl><p class="rw-note">A personal observation records what was noticed. It is not automatically a fact about other people or contexts.</p>${active(r) ? `<button data-compass="correct-observation" data-id="${esc(r.id)}">Correct with a reason</button>` : ""}` : ""}`;
}
export function compassAudit(d) {
  const records = d.contributions.filter((r) =>
    ["prediction", "outcome", "observation", "note"].includes(r.recordType),
  );
  return `<section class="rw-section"><h3>Earlier questions and intended use</h3>${(d.scopeHistory || []).map((x) => `<p>${esc(x.question)} · ${esc(x.reason)} · ${stamp(x.at)}</p>`).join("") || "<p>No scope revisions.</p>"}<h3>Journey history</h3>${records.map((r) => `<details class="cp-history"><summary>${esc(r.recordType)} · ${esc(short(r.text, 100))}${r.supersededBy ? " · superseded" : ""}${r.status === "withdrawn" ? " · withdrawn" : ""}</summary>${p(r.text)}<small>Recorded ${stamp(r.createdAt)} · ID ${esc(r.id)}</small>${r.recordType === "prediction" ? predictionCard(d, r) : r.recordType === "outcome" ? compassDetail(d, r) : compassDetail(d, r) + p(r.withdrawalReason || r.data?.correctionReason || "Original record retained.")}</details>`).join("") || '<p class="rw-note">No journey records yet.</p>'}</section>${guideHistory(d)}`;
}
function guideHistory(d) {
  return `<section class="rw-section"><h3>Guide suggestions & your reviews</h3>${
    [...(d.guideSuggestions || [])]
      .reverse()
      .map(
        (s) =>
          `<details class="cp-history"><summary>${esc(s.status)} · ${esc(s.proposal.title)} · ${stamp(s.createdAt)}</summary><span class="rw-eyebrow">ORIGINAL PROPOSAL</span>${p(s.proposal.why)}<p>Move: ${esc(labels[s.proposal.move])}</p>${s.proposal.explanations.map((e) => explanationCard(d, e, true)).join("")}${testPreview(d, s.proposal.test)}${s.acceptedPlan ? `<span class="rw-eyebrow">${s.status === "edited" ? "YOUR EDITED PLAN" : "ACCEPTED PLAN"}</span><h4>${esc(s.acceptedPlan.title)}</h4>${p(s.acceptedPlan.why)}<p>Move: ${esc(labels[s.acceptedPlan.move])}</p>${p(s.acceptedPlan.uncertainty)}${s.acceptedPlan.question ? p(s.acceptedPlan.question) : ""}${s.acceptedPlan.scopeSuggestion ? p(s.acceptedPlan.scopeSuggestion) : ""}${s.acceptedPlan.explanations.map((e) => explanationCard(d, e, true)).join("")}${testPreview(d, s.acceptedPlan.test)}` : ""}${p(s.reviewReason || "No review reason recorded.")}<small>${s.reviewedAt ? "Reviewed " + stamp(s.reviewedAt) : "Awaiting review"}</small><details><summary>Records supplied to the guide</summary>${p(s.inputSnapshot?.inquiry?.question || s.inputQuestion)}${s.inputSnapshot?.inquiry?.intent ? p(s.inputSnapshot.inquiry.intent) : ""}${(s.inputSnapshot?.records || []).map((r) => `<p>${esc(r.type)}: ${esc(r.text)}</p>`).join("") || recordRefs(d, s.inputRecordIds)}</details></details>`,
      )
      .join("") ||
    '<p class="rw-note">No guide task has run for this inquiry.</p>'
  }</section>`;
}
export function createCompass(
  root,
  { getInquiry, request, onRefresh, notify, form, rerender, onView },
) {
  const jobs = new Map(),
    recovered = new Set();
  let timers = [];
  const $ = (s) => root.querySelector(s);
  async function saved(path, data, message = "Saved.") {
    const result = await request(path, data);
    $("#rw-dialog").close();
    await onRefresh();
    notify(message);
    return result;
  }
  function show(title, fields, submit, label = "Save ↗") {
    form(title, fields, submit);
    root.querySelector('#rw-form button[type="submit"]').textContent = label;
  }
  function actionUrl(d, action) {
    return `/api/inquiries/${encodeURIComponent(d.id)}/${action}`;
  }
  function observationForm(d, prior = null) {
    const data = prior?.data || {};
    show(
      prior ? "Correct an observation" : "What did you notice?",
      `${field("OBSERVATION", "text", prior?.text || "", true, "textarea", "Describe what happened before explaining why.")}${field("WHEN DID YOU OBSERVE IT?", "observedAt", local(data.observedAt || new Date()), true, "datetime-local")}<details class="cp-more"><summary>Context and method</summary>${field("HOW WAS IT OBSERVED?", "method", data.method || "Personal observation / self-report", false, "text")}${field("CONTEXT", "context", data.context || "", false, "textarea", "Where, conditions, sleep, timing or other useful context.")}${field("KNOWN GAPS / UNCERTAINTY", "gaps", data.gaps || "")}${field("SOURCE URL · OPTIONAL", "sourceUrl", data.sourceUrl || "", false, "url")}</details>${prior ? field("WHY THIS CORRECTION?", "reason", "", true) : ""}`,
      (f) =>
        saved(
          actionUrl(
            d,
            prior ? `observations/${prior.id}/correct` : "observations",
          ),
          {
            text: f.get("text"),
            observedAt: iso(f.get("observedAt")),
            method: f.get("method"),
            context: f.get("context"),
            gaps: f.get("gaps"),
            sourceUrl: f.get("sourceUrl"),
            reason: f.get("reason"),
          },
          "Observation recorded with its context.",
        ),
    );
  }
  function explanationForm(d) {
    const obs = d.contributions.filter(
      (r) => active(r) && r.recordType === "observation",
    );
    show(
      "A possible explanation",
      `${field("EXPLANATION · TENTATIVE", "text", "", true)}${field("POSSIBLE MECHANISM / REASON", "mechanism", "", true)}${field("WHAT DOES IT NOT EXPLAIN?", "limits", "", true)}${selectRecords(
        d,
        "recordRefs",
        obs.map((r) => r.id),
        (r) => !["prediction", "outcome"].includes(r.recordType),
        "OBSERVATIONS OR RECORDS BEHIND IT",
        true,
      )}`,
      (f) =>
        saved(
          actionUrl(d, "explanations"),
          {
            text: f.get("text"),
            mechanism: f.get("mechanism"),
            limits: f.get("limits"),
            recordRefs: f.getAll("recordRefs"),
          },
          "Tentative explanation recorded.",
        ),
    );
  }
  function predictionForm(d, draft = null, prior = null) {
    const rivals = explanationRecords(d);
    if (rivals.length < 2) {
      notify(
        "A comparison needs two candidate explanations. Add a rival, or choose another move.",
      );
      explanationForm(d);
      return;
    }
    const data = prior?.data || draft || {},
      expectations = data.rivalExpectations || [];
    const future =
      Date.parse(data.by) > Date.now()
        ? data.by
        : new Date(Date.now() + 7 * 86400000).toISOString();
    show(
      prior ? "Make a new prediction version" : "Commit a revealing prediction",
      `<p class="rw-note">Review the rival expectations. Different wording alone does not make a discriminating test. You can cancel and choose another move.</p>${field("WHAT SHOULD HAPPEN?", "expectation", data.expectation || "", true)}${field("WHAT WILL COUNT AS OBSERVING IT?", "criterion", data.criterion || "", true)}${field("SCOPE / CONDITIONS", "scope", data.scope || "", true)}${[0, 1].map((i) => `<label class="field">RIVAL EXPLANATION ${i + 1}<select name="explanation${i}">${rivals.map((e, j) => opt(e.id, e.text, e.id === (expectations[i]?.explanationId || rivals[i].id))).join("")}</select></label>${field(`IF RIVAL ${i + 1} IS RIGHT, WHAT WOULD YOU EXPECT?`, "expected" + i, expectations[i]?.expected || "", true)}`).join("")}${field("WHY WOULD THIS DISTINGUISH THEM?", "discriminator", data.discriminator || "", true)}${field("WHAT WOULD SURPRISE YOU?", "surprise", data.surprise || "", true)}${field("BY WHEN? · " + Intl.DateTimeFormat().resolvedOptions().timeZone, "by", local(future), true, "datetime-local")}${prior ? field("WHY A NEW VERSION?", "reason", "", true) : ""}<p class="rw-note">Committing freezes this wording, criterion and rival expectations. Changes become new versions. No reminder is scheduled in this slice.</p>`,
      (f) =>
        saved(
          actionUrl(
            d,
            prior ? `predictions/${prior.id}/revise` : "predictions",
          ),
          {
            expectation: f.get("expectation"),
            criterion: f.get("criterion"),
            scope: f.get("scope"),
            discriminator: f.get("discriminator"),
            surprise: f.get("surprise"),
            by: iso(f.get("by")),
            timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
            rivalExpectations: [0, 1].map((i) => ({
              explanationId: f.get("explanation" + i),
              expected: f.get("expected" + i),
            })),
            reason: f.get("reason"),
          },
          "Prediction committed. Its original wording is frozen.",
        ),
      "Commit frozen prediction ↗",
    );
  }
  function outcomeForm(d, prediction, prior = null) {
    if (!prediction) return;
    const data = prior?.data || {};
    show(
      prior ? "Correct an outcome" : "What happened?",
      `<div class="cp-original"><span class="rw-eyebrow">ORIGINAL EXPECTATION / VERSION ${prediction.version}</span>${p(prediction.text)}<small>By ${stamp(prediction.data.by)} · Criterion: ${esc(prediction.data.criterion)}</small></div>${field("ACTUAL OUTCOME / WHAT REMAINS UNKNOWN", "text", prior?.text || "", true)}${field("WHEN WAS IT OBSERVED OR CHECKED?", "observedAt", local(data.observedAt || new Date()), true, "datetime-local")}${field("HOW WAS IT CHECKED?", "method", data.method || "", true)}<label class="field">YOUR COMPARISON WITH THE ORIGINAL EXPECTATION<select name="result">${[
        ["unknown", "Unknown / still awaiting evidence"],
        ["matched", "Matched the recorded criterion"],
        ["missed", "Missed the recorded criterion"],
        ["partial", "Partial / mixed result"],
        ["unmeasurable", "Could not be measured as planned"],
      ]
        .map(([value, label]) =>
          opt(value, label, (data.result || "unknown") === value),
        )
        .join(
          "",
        )}</select></label>${field("WHY THIS COMPARISON?", "reason", data.reason || "", true)}${field("DEVIATIONS FROM THE PLAN / CONFOUNDERS", "deviations", data.deviations || "")}${selectRecords(d, "observationIds", data.observationIds || [], (r) => r.recordType === "observation", "SUPPORTING OBSERVATIONS · OPTIONAL")}${prior ? field("WHY CORRECT THE OUTCOME?", "correctionReason", "", true) : ""}<p class="rw-note">A miss may reveal a flawed prediction or test. It does not automatically refute an explanation. Observations predating commitment will be labeled retrospective.</p>`,
      (f) =>
        saved(
          actionUrl(d, prior ? `outcomes/${prior.id}/correct` : "outcomes"),
          {
            predictionId: prediction.id,
            text: f.get("text"),
            observedAt: iso(f.get("observedAt")),
            method: f.get("method"),
            reason: f.get("reason"),
            result: f.get("result"),
            deviations: f.get("deviations"),
            observationIds: f.getAll("observationIds"),
            correctionReason: f.get("correctionReason"),
          },
          "Outcome saved beside the original expectation.",
        ),
    );
  }
  function reflectionForm(d) {
    const outcomes = d.contributions.filter(
        (r) => active(r) && r.recordType === "outcome",
      ),
      rivals = explanationRecords(d);
    const favored = d.decision?.favoredExplanationId || "uncertain";
    show(
      "What, if anything, changes?",
      `<p class="rw-note">You can stop with uncertainty. Recording a decision does not change a personal view.</p><label class="field">FOR NOW, I CHOOSE TO<select name="action">${[
        ["open", "Leave a precise question open"],
        ["try", "Try a bounded action"],
        ["keep", "Keep my view"],
        ["qualify", "Qualify it"],
        ["change", "Change my view"],
      ]
        .map(([v, t]) => opt(v, t, (d.decision?.action || "open") === v))
        .join(
          "",
        )}</select></label>${field("DECISION / REASON / REMAINING UNCERTAINTY", "reason", d.decision?.reason || "", true)}${rivals.length ? `<label class="field">WHICH EXPLANATION DO THE RECORDED RESULTS FAVOR?<select name="favoredExplanationId">${opt("uncertain", "Still uncertain", favored === "uncertain")}${opt("none", "Neither explanation adequately accounts for it", favored === "none")}${rivals.map((e) => opt(e.id, e.text, favored === e.id)).join("")}</select></label>` : ""}${outcomes.length ? selectRecords(d, "outcomeIds", d.decision?.outcomeIds || outcomes.map((o) => o.id), (r) => r.recordType === "outcome", "OUTCOMES CONSIDERED · OPTIONAL") : ""}${field("WHEN WOULD YOU REVISIT THIS?", "revisitCondition", d.decision?.revisitCondition || "", false, "textarea", "A new observation, a date, or a condition. This records your intention, not a scheduled reminder.")}`,
      (f) =>
        saved(
          actionUrl(d, "reflection"),
          {
            action: f.get("action"),
            reason: f.get("reason"),
            favoredExplanationId: f.get("favoredExplanationId") || "uncertain",
            outcomeIds: f.getAll("outcomeIds"),
            revisitCondition: f.get("revisitCondition"),
          },
          "Your provisional decision and revisit condition are recorded.",
        ),
    );
  }
  function scopeForm(d, plan) {
    show(
      "A smaller question",
      `${field("QUESTION TO WORK ON NOW", "question", plan?.scopeSuggestion || plan?.question || d.question, true)}${field("WHY THIS SCOPE?", "reason", plan?.why || "", true)}`,
      (f) =>
        saved(
          actionUrl(d, "scope"),
          { question: f.get("question"), reason: f.get("reason") },
          "Scope updated; the earlier question remains in history.",
        ),
    );
  }
  function clarificationForm(d, plan) {
    show(
      "Clarify the meaning",
      `${plan?.question ? p(plan.question) : ""}${field("WHAT DO YOU MEAN / HOW WOULD YOU RECOGNIZE IT?", "text", "", true)}${field("WHY DOES THIS DISTINCTION MATTER?", "reason", plan?.why || "")}`,
      (f) =>
        saved(
          actionUrl(d, "clarifications"),
          { text: f.get("text"), reason: f.get("reason") },
          "Clarification recorded.",
        ),
    );
  }
  function editSuggestion(d, s) {
    const a = s.proposal;
    show(
      "Edit the proposed move",
      `<p class="rw-note">Your edits are kept beside the original guide proposal. This saves a plan, not a committed prediction.</p><label class="field">THE MOVE WORTH MAKING<select name="move">${Object.entries(
        labels,
      )
        .map(([v, t]) => opt(v, t, a.move === v))
        .join(
          "",
        )}</select></label>${field("TITLE", "title", a.title, true)}${field("WHY THIS IS WORTH ATTENTION", "why", a.why, true)}${field("UNCERTAINTY / LIMITS", "uncertainty", a.uncertainty, true)}${field("NARROWER QUESTION / CLARIFICATION PROMPT", "question", a.question)}${field("SCOPE SUGGESTION", "scopeSuggestion", a.scopeSuggestion)}<details class="cp-more"><summary>Candidate explanations and possible test</summary>${a.explanations.length ? `<label class="current-check"><input type="checkbox" name="keepExplanations" checked><span>Keep the candidate explanations below</span></label>${a.explanations.map((e, i) => `${field("EXPLANATION " + (i + 1), "explanationText" + i, e.text, true)}${field("POSSIBLE MECHANISM", "mechanism" + i, e.mechanism, true)}${field("LIMITS", "limits" + i, e.limits, true)}`).join("")}` : ""}${a.test ? `<label class="current-check"><input type="checkbox" name="keepTest" checked><span>Keep the proposed test as an uncommitted draft</span></label>${["expectation", "criterion", "scope", "timeframe", "discriminator", "surprise"].map((k) => field(k.toUpperCase(), "test-" + k, a.test[k], true)).join("")}${a.test.rivalExpectations.map((r, i) => field("RIVAL " + (i + 1) + " EXPECTATION", "rival" + i, r.expected, true)).join("")}` : '<p class="rw-note">No test was proposed. You can choose a prediction manually once two explanations are recorded.</p>'}</details>${field("WHAT WAS WRONG OR WHAT DID YOU CHANGE?", "reviewReason", "")}`,
      async (f) => {
        const proposal = {
          ...a,
          move: f.get("move"),
          title: f.get("title"),
          why: f.get("why"),
          uncertainty: f.get("uncertainty"),
          question: f.get("question"),
          scopeSuggestion: f.get("scopeSuggestion"),
          explanations: f.has("keepExplanations")
            ? a.explanations.map((e, i) => ({
                ...e,
                text: f.get("explanationText" + i),
                mechanism: f.get("mechanism" + i),
                limits: f.get("limits" + i),
              }))
            : [],
          test: f.has("keepTest")
            ? {
                ...a.test,
                ...Object.fromEntries(
                  [
                    "expectation",
                    "criterion",
                    "scope",
                    "timeframe",
                    "discriminator",
                    "surprise",
                  ].map((k) => [k, f.get("test-" + k)]),
                ),
                rivalExpectations: a.test.rivalExpectations.map((r, i) => ({
                  ...r,
                  expected: f.get("rival" + i),
                })),
              }
            : null,
        };
        await saved(
          actionUrl(d, `guide-suggestions/${s.id}/review`),
          { action: "edit", proposal, reason: f.get("reviewReason") },
          "Your edited move is saved.",
        );
      },
      "Use my edited move ↗",
    );
  }
  async function poll(dId) {
    const j = jobs.get(dId);
    if (!j || j.status !== "running") return;
    try {
      const response = await fetch(`/api/codex-jobs/${j.id}`),
        next = await response.json();
      if (!response.ok)
        throw new Error(next.error || "Guide run could not be found.");
      jobs.set(dId, next);
      if (next.status === "running") {
        if (getInquiry()?.id === dId) rerender();
        timers.push(setTimeout(() => poll(dId), 1600));
      } else {
        localStorage.removeItem("lw-guide-job:" + dId);
        await onRefresh();
        if (getInquiry()?.id === dId) rerender();
        notify(
          next.status === "complete"
            ? "Guide suggestion ready for your review."
            : next.note || next.stage,
        );
      }
    } catch (e) {
      localStorage.removeItem("lw-guide-job:" + dId);
      jobs.set(dId, {
        status: "failed",
        stage: "Could not resume guide run",
        note: e.message,
      });
      rerender();
    }
  }
  async function ask(d) {
    const job = await request(actionUrl(d, "guide-jobs"), {
      profileId: d.profileId,
    });
    jobs.set(d.id, job);
    localStorage.setItem("lw-guide-job:" + d.id, job.id);
    rerender();
    timers.push(setTimeout(() => poll(d.id), 1000));
  }
  function recover(d) {
    const id = localStorage.getItem("lw-guide-job:" + d.id);
    if (!id || recovered.has(d.id) || jobs.has(d.id)) return;
    recovered.add(d.id);
    jobs.set(d.id, {
      id,
      status: "running",
      stage: "Checking previous guide run…",
    });
    timers.push(setTimeout(() => poll(d.id), 0));
  }
  function proposalHtml(d, s) {
    const a = s.proposal;
    return `<section class="cp-guide ${s.stale ? "stale" : ""}"><div class="cp-label-row"><span class="rw-eyebrow">GUIDE PROPOSAL / ${esc(labels[a.move])}</span><small>${stamp(s.createdAt)}</small></div><h3>${esc(a.title)}</h3>${p(a.why)}${recordRefs(d, a.recordRefs)}<p class="rw-note">Uncertainty: ${esc(a.uncertainty)}</p>${s.stale ? '<p class="rw-warning">The inquiry changed after this advice was prepared. Ask again or choose your own move.</p>' : ""}${a.explanations.length ? `<div class="cp-rivals">${a.explanations.map((e) => explanationCard(d, e, true)).join("")}</div>` : ""}${testPreview(d, a.test)}<div class="rw-actions">${!s.stale ? `<button class="rw-primary" data-compass="accept" data-id="${s.id}">Use this suggestion</button><button data-compass="edit" data-id="${s.id}">Edit first</button>` : '<button class="rw-primary" data-compass="ask">Ask again</button>'}<button data-compass="reject" data-id="${s.id}">Reject</button>${deleteButton("suggestion", s.id, d.id, "Delete suggestion")}</div><p class="rw-note">Using a suggestion saves a chosen move and tentative explanations. A prediction stays uncommitted until you review and freeze it.</p></section>`;
  }
  function html(d) {
    recover(d);
    const records = d.contributions.filter(active),
      obs = records.filter((r) => r.recordType === "observation"),
      research = records.filter(
        (r) =>
          !["observation", "note", "prediction", "outcome"].includes(
            r.recordType,
          ) && r.subtype !== "explanation",
      ),
      notes = records.filter((r) => r.recordType === "note"),
      hypotheses = explanationRecords(d),
      predictions = d.contributions.filter(
        (r) => r.recordType === "prediction" && r.status !== "withdrawn",
      ),
      outcomes = records.filter((r) => r.recordType === "outcome"),
      pending = [...(d.guideSuggestions || [])]
        .reverse()
        .find((s) => s.status === "pending"),
      accepted = [...(d.guideSuggestions || [])]
        .reverse()
        .find((s) => ["accepted", "edited"].includes(s.status)),
      latestOutcome = outcomes.at(-1),
      needsReflection =
        latestOutcome &&
        (!d.decision ||
          Date.parse(d.decision.createdAt) <
            Date.parse(latestOutcome.createdAt)),
      waiting = [...predictions]
        .reverse()
        .find(
          (r) =>
            !r.supersededBy &&
            !outcomes.some((o) => o.data.predictionId === r.id),
        ),
      job = jobs.get(d.id);
    let hero;
    if (pending) hero = proposalHtml(d, pending);
    else if (needsReflection)
      hero = `<section class="cp-guide"><span class="rw-eyebrow">FROM YOUR RECORD / OUTCOME RECEIVED</span><h3>What, if anything, does this change?</h3>${p(latestOutcome.text)}${recordRefs(d, [latestOutcome.data.predictionId, latestOutcome.id])}<p class="rw-note">Your comparison is ${esc(latestOutcome.data.result)}. Consider deviations and rival explanations before revising a view.</p><button class="rw-primary" data-compass="reflect">Reflect or stop for now ↗</button></section>`;
    else if (d.decision && !d.decision.stale)
      hero = `<section class="cp-guide"><span class="rw-eyebrow">YOUR STOPPING POINT / FOR NOW</span><h3>Enough to take the next small step.</h3>${p(d.decision.reason)}${d.decision.revisitCondition ? `<p>Revisit when: ${esc(d.decision.revisitCondition)}</p>` : "<p>You can return when a new observation or question makes this worth reopening.</p>"}<button data-compass="reflect">Revisit my decision ↗</button></section>`;
    else if (waiting)
      hero = `<section class="cp-guide"><span class="rw-eyebrow">FROM YOUR RECORD / EXPECTATION COMMITTED</span><h3>Return with what happened.</h3>${p(waiting.text)}<p>Deadline: ${stamp(waiting.data.by)}. ${Date.now() > Date.parse(waiting.data.by) ? "The date has passed; the result is still unknown until you record it." : "When you have evidence, compare it with the original criterion."}</p>${recordRefs(d, [waiting.id])}<button class="rw-primary" data-compass="outcome" data-id="${waiting.id}">Record an outcome ↗</button></section>`;
    else if (accepted && !accepted.stale) {
      const a = accepted.acceptedPlan;
      hero = `<section class="cp-guide"><span class="rw-eyebrow">YOUR CHOSEN MOVE / ${esc(labels[a.move])}</span><h3>${esc(a.title)}</h3>${p(a.why)}${recordRefs(d, a.recordRefs)}<p class="rw-note">${esc(a.uncertainty)}</p><button class="rw-primary" data-compass="perform" data-id="${accepted.id}">${esc({ narrow: "Review the smaller question", clarify: "Record the meaning", observe: "Record an observation", compare: a.test ? "Review a possible test" : "Add a rival explanation", predict: "Review and commit a prediction", source: "Open source notebook", decide: "Record my decision", stop: "I have enough for now" }[a.move])} ↗</button></section>`;
    } else
      hero = `<section class="cp-guide"><span class="rw-eyebrow">AN INQUIRY COMPASS</span><h3>${records.length ? "What would be revealing to do next?" : "Start with what you noticed."}</h3><p>${records.length ? "Ask the guide to propose one manageable move. You can accept, edit or reject its suggestion." : "Record an observation before explaining it, or ask the guide to help narrow or clarify the question."}</p><div class="rw-actions"><button class="rw-primary" data-compass="${records.length ? "ask" : "observe"}" ${records.length && job?.status === "running" ? "disabled" : ""}>${records.length ? "Ask the guide ↗" : "+ Record an observation"}</button>${!records.length ? '<button data-compass="ask">Ask the guide</button>' : ""}</div>${accepted?.stale ? '<p class="rw-note">The record changed after the earlier guide advice. Its original plan remains in history.</p>' : ""}</section>`;
    const guideBrief = accepted?.acceptedPlan?.brief || [];
    return `<div class="cp-purpose"><span>${esc({ understand: "Understand something", test: "Test a belief", decide: "Make a decision", note: "Keep a note" }[d.purpose] || "Understand something")}</span>${d.intent ? `<small>${esc(d.intent)}</small>` : ""}<button data-compass="purpose">What would make this useful? ↗</button></div>${hero}${job && (job.status !== "complete" || pending) ? `<div class="cp-job" role="status"><b>${esc(job.stage || job.status)}</b>${job.note ? p(job.note) : ""}${job.status === "running" ? '<button data-compass="cancel-guide">Cancel guide run</button>' : ""}</div>` : ""}<div class="cp-secondary"><button data-compass="observe">+ Observation</button><button data-compass="choose">Choose another move</button><button data-compass="ask" ${job?.status === "running" ? "disabled" : ""}>Ask the guide</button><button data-compass="reflect">I have enough for now</button></div><p class="cp-disclosure">Ask the guide sends this inquiry’s records and linked source/inquiry context to the Codex account configured on this Mac and uses its plan quota. Advice remains reviewable. No research or experiment starts automatically.</p><section class="rw-section cp-brief"><span class="rw-eyebrow">LIVE BRIEF / WHY THIS READING?</span><h3>Where the record stands</h3><p>${obs.length} personal observation${obs.length === 1 ? "" : "s"}, ${hypotheses.length} tentative explanation${hypotheses.length === 1 ? "" : "s"}, ${predictions.filter((x) => !x.supersededBy).length} current prediction${predictions.filter((x) => !x.supersededBy).length === 1 ? "" : "s"}.</p>${
      obs.length
        ? recordRefs(
            d,
            obs.slice(-3).map((r) => r.id),
          )
        : recordRefs(d, ["inquiry:" + d.id])
    }${research.length ? `<p>${research.length} additional research records remain available in <button data-rw-view="brief">Findings</button> and <button data-rw-view="reasoning">Reasoning</button>.</p>` : ""}${notes.length ? `<div class="cp-clarification"><span class="rw-eyebrow">YOUR LATEST CLARIFICATION</span>${p(notes.at(-1).text)}${recordRefs(d, [notes.at(-1).id])}</div>` : ""}${latestOutcome ? `<p>You recorded a ${esc(latestOutcome.data.result)} comparison${latestOutcome.data.retrospective ? " using a retrospective observation" : ""}. This is an authored comparison, not an automatic causal verdict.</p>${recordRefs(d, [latestOutcome.data.predictionId, latestOutcome.id])}` : ""}${guideBrief.length ? `<div class="cp-interpretation"><span class="rw-eyebrow">OWNER-REVIEWED GUIDE INTERPRETATION${accepted.stale ? " / RECORD CHANGED SINCE" : ""}</span>${guideBrief.map((a) => `<article><small>${esc(a.kind)}</small>${p(a.text)}${recordRefs(d, a.recordRefs)}</article>`).join("")}</div>` : ""}${d.decision ? `<div class="cp-reflection"><span class="rw-eyebrow">YOUR DECISION / ${esc(d.decision.action)}${d.decision.stale ? " / NEEDS REVIEW" : ""}</span>${p(d.decision.reason)}${d.decision.revisitCondition ? `<p>Revisit when: ${esc(d.decision.revisitCondition)}</p>` : ""}${recordRefs(d, d.decision.outcomeIds || [])}<button data-compass="reflect">Revisit the decision</button></div>` : ""}</section><details class="cp-records"><summary>The record · observations, explanations, tests and outcomes</summary><section><h3>Observations</h3>${obs.map((r) => `<article class="cp-observation"><div class="cp-label-row"><span class="rw-eyebrow">PERSONAL OBSERVATION</span><small>${stamp(r.data.observedAt)}</small></div>${p(r.text)}<small>${esc(r.data.method)}${r.data.context ? " · " + esc(r.data.context) : ""}</small>${recordRefs(d, [r.id])}<button data-compass="correct-observation" data-id="${r.id}">Correct with a reason</button>${deleteButton("record", r.id, d.id, "Delete observation")}</article>`).join("") || '<p class="rw-note">No personal observations yet.</p>'}<button data-compass="observe">+ Record an observation</button></section>${notes.length ? `<section><h3>Clarifications</h3>${notes.map((r) => `<article>${p(r.text)}${recordRefs(d, [r.id])}</article>`).join("")}</section>` : ""}<section><h3>Candidate explanations</h3><div class="cp-rivals">${hypotheses.map((e) => explanationCard(d, e)).join("")}</div><button data-compass="explain">+ Add a possible explanation</button></section><section><h3>Predictions and outcomes</h3>${predictions.map((r) => predictionCard(d, r)).join("") || '<p class="rw-note">No prediction is required. Use one when a bounded test could separate explanations.</p>'}<button data-compass="predict">Make a prediction</button></section></details><details class="cp-records"><summary>Guide history and your edits / rejections</summary>${guideHistory(d)}</details>`;
  }
  root.addEventListener("click", async (e) => {
    const b = e.target.closest("[data-compass]");
    if (!b) return;
    e.preventDefault();
    const d = getInquiry();
    if (!d) return;
    const a = b.dataset.compass,
      id = b.dataset.id,
      r = d.contributions.find((r) => r.id === id),
      suggestion = (d.guideSuggestions || []).find((s) => s.id === id);
    try {
      if (a === "observe") observationForm(d);
      if (a === "correct-observation" && r) observationForm(d, r);
      if (a === "explain") explanationForm(d);
      if (a === "predict") predictionForm(d);
      if (a === "revise-prediction" && r) predictionForm(d, null, r);
      if (a === "outcome" && r) outcomeForm(d, r);
      if (a === "correct-outcome" && r)
        outcomeForm(
          d,
          d.contributions.find((p) => p.id === r.data.predictionId),
          r,
        );
      if (a === "reflect") reflectionForm(d);
      if (a === "ask") {
        b.disabled = true;
        try {
          await ask(d);
        } finally {
          b.disabled = false;
        }
      }
      if (a === "cancel-guide") {
        const j = jobs.get(d.id);
        if (j?.status === "running") {
          jobs.set(d.id, await request(`/api/codex-jobs/${j.id}`, {}));
          localStorage.removeItem("lw-guide-job:" + d.id);
          rerender();
        }
      }
      if (a === "accept" && suggestion) {
        b.disabled = true;
        try {
          await request(actionUrl(d, `guide-suggestions/${id}/review`), {
            action: "accept",
          });
          await onRefresh();
          notify(
            "Chosen move saved. Any prediction still needs your commitment.",
          );
        } finally {
          b.disabled = false;
        }
      }
      if (a === "edit" && suggestion) editSuggestion(d, suggestion);
      if (a === "reject" && suggestion)
        show(
          "Why is this move unhelpful?",
          `<label class="field">REASON<select name="reason">${["Too broad", "Too obvious", "Too burdensome", "Premature", "Irrelevant to my purpose", "Other"].map((t) => opt(t, t)).join("")}</select></label>${field("DETAIL · OPTIONAL", "detail", "")}`,
          (f) =>
            saved(
              actionUrl(d, `guide-suggestions/${id}/review`),
              {
                action: "reject",
                reason:
                  f.get("reason") +
                  (f.get("detail") ? ": " + f.get("detail") : ""),
              },
              "Rejection recorded. The next guide request can use this feedback.",
            ),
        );
      if (a === "perform" && suggestion) {
        const plan = suggestion.acceptedPlan;
        switch (plan.move) {
          case "narrow":
            scopeForm(d, plan);
            break;
          case "clarify":
            clarificationForm(d, plan);
            break;
          case "observe":
            observationForm(d);
            break;
          case "compare":
            if (plan.test) predictionForm(d, plan.test);
            else explanationForm(d);
            break;
          case "predict":
            predictionForm(d, plan.test);
            break;
          case "source":
            onView("sources");
            break;
          default:
            reflectionForm(d);
        }
      }
      if (a === "choose")
        show(
          "Which move is useful now?",
          `<label class="field">NEXT MOVE<select name="move">${Object.entries(
            labels,
          )
            .map(([v, l]) => opt(v, l))
            .join(
              "",
            )}</select></label><p class="rw-note">You can choose a small action or stop. Predictions are optional.</p>`,
          async (f) => {
            $("#rw-dialog").close();
            switch (f.get("move")) {
              case "narrow":
                scopeForm(d);
                break;
              case "clarify":
                clarificationForm(d);
                break;
              case "observe":
                observationForm(d);
                break;
              case "compare":
                explanationForm(d);
                break;
              case "predict":
                predictionForm(d);
                break;
              case "source":
                onView("sources");
                break;
              default:
                reflectionForm(d);
            }
          },
          "Choose move ↗",
        );
      if (a === "purpose")
        show(
          "What would make this useful now?",
          `<label class="field">PURPOSE<select name="purpose">${[
            ["understand", "Understand something"],
            ["test", "Test a belief"],
            ["decide", "Make a decision"],
            ["note", "Keep a note"],
          ]
            .map(([v, l]) => opt(v, l, (d.purpose || "understand") === v))
            .join(
              "",
            )}</select></label>${field("WHAT WOULD HELP / WHAT DECISION IS AT STAKE?", "intent", d.intent || "", false, "textarea", "A smaller uncertainty, a routine to try, a choice and deadline…")}`,
          (f) =>
            saved(
              actionUrl(d, "purpose"),
              { purpose: f.get("purpose"), intent: f.get("intent") },
              "The intended use is recorded.",
            ),
        );
      if (a === "input")
        show(
          "What you brought",
          `${p(d.capture || d.question)}${d.seedView ? `<h4>Source view snapshot</h4>${p(d.seedView.statement)}<p class="rw-note">Owner-authored context · ${esc(d.seedView.capturedAt)}</p>` : ""}<p class="rw-note">${esc(d.intent || "No additional purpose recorded.")}</p>`,
          async () => {
            $("#rw-dialog").close();
          },
          "Close",
        );
    } catch (err) {
      notify(err.message);
    }
  });
  return {
    html,
    destroy() {
      timers.forEach(clearTimeout);
    },
  };
}
