import { deleteButton, deleteTargets } from "./delete.js";
const $ = (s) => document.querySelector(s);
const profileId = localStorage.getItem("lw-profile") || "human";
let entries = [],
  today = "",
  selected = new URLSearchParams(location.search).get("batch") || "",
  fingerprint = "",
  loading = false;
const esc = (v) =>
  String(v ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
const label = (v) => (v || "unchecked").replaceAll("_", " ");
const date = (v) =>
  v
    ? new Date(v.length === 10 ? v + "T12:00:00+03:00" : v).toLocaleString(
        undefined,
        v.length === 10
          ? {
              year: "numeric",
              month: "short",
              day: "numeric",
              timeZone: "Europe/Istanbul",
            }
          : {
              dateStyle: "medium",
              timeStyle: "short",
              timeZone: "Europe/Istanbul",
            },
      )
    : "Not set";
async function api(path, body) {
  const r = await fetch(
    path,
    body === undefined
      ? {}
      : {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ ...body, profileId }),
        },
  );
  const data = await r.json();
  if (!r.ok) throw new Error(data.error || "Request failed");
  return data;
}
function sources(result) {
  return result.sources?.length
    ? `<ul class="sources">${result.sources.map((s) => `<li><a href="${esc(s.url)}" target="_blank" rel="noopener noreferrer">${esc(s.title)}</a><small>${esc(s.finding)}</small></li>`).join("")}</ul>`
    : "";
}
function report(h) {
  return `<span class="badge ${esc(h.result?.verdict || h.status)}">${esc(label(h.result?.verdict || h.status))}</span> <small class="muted">${esc(date(h.finishedAt || h.startedAt || h.queuedAt))} · ${esc(h.trigger)} check</small>${h.result ? `<p>${esc(h.result.summary)}</p>${h.result.uncertainty ? `<p class="muted">${esc(h.result.uncertainty)}</p>` : ""}${sources(h.result)}` : `<p class="muted">${esc(h.error || (h.status === "queued" ? "Waiting for the available agent." : h.status === "running" ? "The agent is checking sources. You can leave this page." : "Check cancelled."))}</p>`}`;
}
function itemCount(items) {
  const counts = { claim: 0, question: 0, lookout: 0 };
  for (const item of items)
    if (item)
      counts[
        ["question", "lookout"].includes(item.type) ? item.type : "claim"
      ]++;
  return (
    Object.entries(counts)
      .filter(([, n]) => n)
      .map(([name, n]) => `${n} ${name}${n === 1 ? "" : "s"}`)
      .join(" · ") || "0 items"
  );
}
function card(e, c, i) {
  const question = c.type === "question",
    lookout = c.type === "lookout";
  const itemName = question ? "question" : lookout ? "lookout" : "claim";
  const t = e.tracking?.[i] || { history: [], nextCheckDate: null },
    history = t.history || [],
    last = history.at(-1),
    active = history.some((h) => ["queued", "running"].includes(h.status));
  return `<article class="claim-card" data-entry="${esc(e.id)}" data-index="${i}" id="claim-${esc(e.id)}-${i}"><div class="card-top"><label class="claim-select"><input type="checkbox" data-pick="${esc(e.id)}/${i}" ${checked.has(e.id + "/" + i) ? "checked" : ""} aria-label="Select ${itemName}"><span class="eyebrow">${lookout ? "Look out for" : question ? "Open question" : esc(c.type)} / ${esc(c.subject)}</span></label><span class="badge ${esc(last?.result?.verdict || last?.status || "")}">${esc(label(last?.result?.verdict || last?.status))}</span></div><h2>${esc(c.claim)}</h2><p class="muted">${esc(e.input.creator_handle)} · Posted ${esc(date(e.input.post_date))}</p><div class="criterion"><strong>${lookout ? "What to look for" : question ? "What would answer this?" : "What would settle this?"}</strong>${esc(c.success_criterion || "No observable test can settle this claim as written.")} ${c.resolution_date ? `<p class="muted">Resolution date: ${esc(date(c.resolution_date))}</p>` : ""}</div><details><summary>Original words${question || lookout ? "" : ` · ${esc(c.confidence_language)}`}</summary><blockquote>${esc(c.quote)}</blockquote></details><div class="actions"><button class="primary" data-action="check" ${active ? "disabled" : ""}>Check now</button>${active ? '<button data-action="cancel">Cancel check</button>' : ""}<form class="schedule"><label>Next checkup<input type="date" name="date" aria-label="Next checkup date" value="${esc(t.nextCheckDate || "")}" required></label><button type="submit">Schedule</button>${t.nextCheckDate ? '<button type="button" data-action="unschedule">Remove date</button>' : ""}</form></div><p class="schedule-note">${t.nextCheckDate ? `Automatic check ${esc(date(t.nextCheckDate))}${t.nextCheckDate <= today ? " · due, waiting for the agent" : ""}.` : "No automatic check scheduled."}${c.resolution_date ? " A checkup date does not change the resolution date." : ""}</p>${last ? `<div class="check-result">${report(last)}</div>` : ""}${
    history.length > 1
      ? `<details><summary>Earlier checks (${history.length - 1})</summary>${history
          .slice(0, -1)
          .reverse()
          .map((h) => `<div class="history-item">${report(h)}</div>`)
          .join("")}</details>`
      : ""
  }${deleteButton("extracted-claim", i, e.id, `Delete ${itemName}`)}</article>`;
}
const checked = new Set();
function render() {
  const all = entries.flatMap((e) =>
    e.claims
      .map((c, i) => ({
        e,
        c,
        i,
        t: e.tracking?.[i] || { history: [] },
      }))
      .filter((x) => x.c),
  );
  $("#counts").textContent =
    `${itemCount(all.map(({ c }) => c))} · ${all.filter((x) => x.t.nextCheckDate).length} scheduled · ${all.filter((x) => x.t.history.some((h) => h.status === "complete")).length} checked`;
  $("#batches").innerHTML =
    `<button class="batch" data-batch="" aria-pressed="${!selected}">All posts<small>${entries.length} saved</small></button>` +
    [...entries]
      .reverse()
      .map(
        (e) =>
          `<div class="batch-group"><button class="batch" data-batch="${esc(e.id)}" aria-pressed="${selected === e.id}">${esc(e.input.creator_handle)}<small>${esc(date(e.input.post_date))} · ${itemCount(e.claims)}</small></button><div class="batch-delete">${deleteButton("post", e.id, "", `Delete post by ${e.input.creator_handle}`, { icon: true })}</div></div>`,
      )
      .join("");
  $("#delete-selected").textContent = `Delete selected (${checked.size})`;
  $("#delete-selected").disabled = !checked.size;
  const search = $("#search"),
    q = search.value.toLowerCase(),
    filter = $("#filter").value,
    original = filter === "original";
  $("#claim-actions").hidden = original;
  search.placeholder = original
    ? "Find text in saved posts…"
    : "Find a claim, question, or lookout…";
  search.setAttribute("aria-label", search.placeholder.replace("…", ""));
  if (original) {
    const posts = entries.filter(
      ({ id, input }) =>
        (!selected || id === selected) &&
        `${input.creator_handle} ${input.transcript ?? ""}`
          .toLowerCase()
          .includes(q),
    );
    $("#claims").innerHTML =
      [...posts]
        .reverse()
        .map(
          ({ input }) =>
            `<details class="claim-card original-post" ${selected || posts.length === 1 ? "open" : ""}><summary>${esc(input.creator_handle)} · ${esc(date(input.post_date))}</summary><div class="original-transcript">${esc(input.transcript || "No original text is available for this post.")}</div></details>`,
        )
        .join("") ||
      '<p class="empty">No saved posts match this selection.</p>';
    return;
  }
  const shown = all.filter(
    ({ e, c, t }) =>
      (!selected || e.id === selected) &&
      `${c.claim} ${c.subject} ${e.input.creator_handle}`
        .toLowerCase()
        .includes(q) &&
      (filter === "all" ||
        (filter === "questions" && c.type === "question") ||
        (filter === "lookouts" && c.type === "lookout") ||
        (filter === "claims" && !["question", "lookout"].includes(c.type)) ||
        (filter === "scheduled" && t.nextCheckDate) ||
        (filter === "active" &&
          t.history.some((h) => ["queued", "running"].includes(h.status))) ||
        (filter === "checked" &&
          t.history.some((h) => h.status === "complete")) ||
        (filter === "unchecked" &&
          !t.history.some((h) => h.status === "complete"))),
  );
  const selectedPost = entries.find((e) => e.id === selected);
  $("#claims").innerHTML =
    shown.map(({ e, c, i }) => card(e, c, i)).join("") ||
    `<div class="empty">${selectedPost?.claims.length === 0 ? "This extraction found nothing worth checking or watching." : all.length ? "No items match this selection." : "No saved items yet. Paste a post to begin."} <a href="/extract.html">Paste a post →</a></div>`;
}
async function refresh(force = false) {
  if (loading) return;
  loading = true;
  try {
    const data = await api(
      "/api/claims?profileId=" + encodeURIComponent(profileId),
    );
    const next = JSON.stringify(data);
    // Do not replace a date field while the user is editing it.
    if (!force && document.activeElement?.closest(".schedule")) return;
    if (force || next !== fingerprint) {
      fingerprint = next;
      entries = data.extractions;
      today = data.today;
      const opened = [...document.querySelectorAll(".claim-card")].map((el) => [
        el.id,
        [...el.querySelectorAll("details")].map((d) => d.open),
      ]);
      render();
      for (const [id, states] of opened)
        document
          .getElementById(id)
          ?.querySelectorAll("details")
          .forEach((d, i) => (d.open = !!states[i]));
    }
  } catch (e) {
    $("#status").textContent = e.message;
  } finally {
    loading = false;
  }
}
$("#batches").addEventListener("click", (e) => {
  const b = e.target.closest("[data-batch]");
  if (!b) return;
  selected = b.dataset.batch;
  history.replaceState(
    null,
    "",
    selected ? "?batch=" + encodeURIComponent(selected) : location.pathname,
  );
  render();
});
$("#search").addEventListener("input", render);
$("#filter").addEventListener("change", render);
async function action(el, kind, data) {
  const card = el.closest(".claim-card");
  el.disabled = true;
  try {
    await api(
      `/api/claims/${encodeURIComponent(card.dataset.entry)}/${card.dataset.index}/${kind}`,
      data,
    );
    $("#status").textContent =
      kind === "check"
        ? "Check queued. A desktop notification will be requested when it finishes."
        : kind === "schedule"
          ? data.date
            ? "Checkup scheduled. It will run automatically."
            : "Scheduled date removed."
          : "Check cancelled.";
    await refresh(true);
  } catch (e) {
    $("#status").textContent = e.message;
  } finally {
    el.disabled = false;
  }
}
$("#claims").addEventListener("click", (e) => {
  const b = e.target.closest("[data-action]");
  if (!b) return;
  const k = b.dataset.action;
  action(
    b,
    k === "unschedule" ? "schedule" : k,
    k === "unschedule" ? { date: null } : {},
  );
});
$("#claims").addEventListener("submit", (e) => {
  e.preventDefault();
  action(e.target.querySelector('button[type="submit"]'), "schedule", {
    date: new FormData(e.target).get("date"),
  });
});
await refresh();
setInterval(() => refresh(), 2500);

$("#claims").addEventListener("change", (e) => {
  const pick = e.target.dataset.pick;
  if (!pick) return;
  if (e.target.checked) checked.add(pick);
  else checked.delete(pick);
  $("#delete-selected").textContent = `Delete selected (${checked.size})`;
  $("#delete-selected").disabled = !checked.size;
});
$("#select-visible").addEventListener("click", () => {
  const picks = [...document.querySelectorAll("[data-pick]")];
  const all = picks.every((p) => checked.has(p.dataset.pick));
  for (const p of picks) {
    if (all) checked.delete(p.dataset.pick);
    else checked.add(p.dataset.pick);
  }
  render();
});
$("#delete-selected").addEventListener("click", async () => {
  try {
    await deleteTargets(
      [...checked].map((key) => {
        const [parentId, id] = key.split("/");
        return { type: "extracted-claim", parentId, id };
      }),
    );
  } catch (e) {
    $("#status").textContent = e.message;
  }
});
window.addEventListener("objects-deleted", async (e) => {
  checked.clear();
  if (e.detail.some((t) => t.type === "post" && t.id === selected)) {
    selected = "";
    history.replaceState(null, "", location.pathname);
  }
  await refresh(true);
  $("#status").textContent = "Deleted. A local backup was kept.";
});
