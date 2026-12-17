const esc = (v) =>
  String(v ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
export function deleteButton(
  type,
  id,
  parentId = "",
  label = "Delete",
  { icon = false } = {},
) {
  const trash =
    '<svg aria-hidden="true" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5m4-5v5"/></svg>';
  return `<button type="button" ${icon ? `aria-label="${esc(label)}" title="${esc(label)}"` : ""} class="delete-object${icon ? " trash-icon" : ""}" data-delete="${esc(JSON.stringify({ type, id: String(id), parentId }))}">${icon ? trash : esc(label)}</button>`;
}
const effects = {
  post: "This removes the post, all its claims, questions, schedules and check history.",
  "extracted-claim": "Its schedule and check history will also be removed.",
  view: "Attached clashes and proposals are removed. Inquiries and their original snapshots are kept.",
  inquiry:
    "Its positions, records, findings and decisions are removed. Separately saved views and follow-up inquiries are kept.",
  profile:
    "All views, inquiries, extracted posts and sources belonging to this profile are removed.",
  source:
    "The notebook entry and its assessments are removed. Citations already attached to records remain.",
  position: "The position is removed; records already authored by it remain.",
  record:
    "Dependent findings need review. Frozen historical snapshots are kept.",
};
export async function deleteTargets(targets) {
  const detail =
    targets.length === 1
      ? effects[targets[0].type] || "This removes the selected object."
      : "Selected items and their schedules and check history will be removed.";
  if (
    !confirm(
      `Delete ${targets.length === 1 ? (targets[0].type === "extracted-claim" ? "item" : targets[0].type.replaceAll("-", " ")) : targets.length + " selected items"}?\n\n${detail}\nA local backup is kept.`,
    )
  )
    return false;
  const response = await fetch("/api/objects/delete", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      targets,
      profileId: localStorage.getItem("lw-profile") || "human",
    }),
  });
  const result = await response.json();
  if (!response.ok) throw Error(result.error || "Deletion failed.");
  if (
    targets.some(
      (t) =>
        t.type === "profile" && t.id === localStorage.getItem("lw-profile"),
    )
  )
    localStorage.setItem("lw-profile", "human");
  window.dispatchEvent(new CustomEvent("objects-deleted", { detail: targets }));
  return true;
}
document.addEventListener(
  "click",
  async (e) => {
    const button = e.target.closest("[data-delete]");
    if (!button) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    button.disabled = true;
    try {
      await deleteTargets([JSON.parse(button.dataset.delete)]);
    } catch (error) {
      alert(error.message);
    } finally {
      button.disabled = false;
    }
  },
  true,
);
