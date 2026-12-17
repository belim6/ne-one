// Tree and gap logic shared by the page, the server and the tests. No I/O here.

export const KINDS = ['term', 'mechanism', 'reference', 'frame'];
export const KIND_LABEL = { term: 'Term', mechanism: 'Mechanism', reference: 'Reference', frame: 'Frame' };
export const MAX_DEPTH = 3;
export const MAX_NODES = 24;

export function normalizeName(name) {
  return String(name ?? '').normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}

// Split into word and whitespace tokens that cover the text exactly.
export function tokenize(text) {
  const tokens = [];
  for (const match of String(text).matchAll(/\s+|\S+/gu)) {
    tokens.push({
      text: match[0],
      start: match.index,
      end: match.index + match[0].length,
      word: !/^\s/u.test(match[0]),
    });
  }
  return tokens;
}

// flagged holds the start offsets of flagged words. Neighbouring flagged words become one mark.
export function marksFromFlags(text, flagged) {
  const set = new Set(flagged);
  const marks = [];
  let open = null;
  for (const token of tokenize(text)) {
    if (!token.word) continue;
    if (set.has(token.start)) {
      if (open) open.end = token.end;
      else open = { start: token.start, end: token.end };
    } else if (open) {
      marks.push(open);
      open = null;
    }
  }
  if (open) marks.push(open);
  return marks.map(mark => ({ ...mark, text: text.slice(mark.start, mark.end) }));
}

export function flagsFromMarks(text, marks) {
  const flags = new Set();
  for (const token of tokenize(text)) {
    if (token.word && marks.some(mark => token.start < mark.end && mark.start < token.end)) flags.add(token.start);
  }
  return flags;
}

export function validateMarks(text, marks) {
  if (!Array.isArray(marks)) return [];
  const clean = [];
  for (const mark of marks.slice(0, 60)) {
    const start = Number(mark?.start);
    const end = Number(mark?.end);
    if (!Number.isInteger(start) || !Number.isInteger(end) || start < 0 || end > text.length || start >= end) continue;
    clean.push({ start, end, text: text.slice(start, end) });
  }
  return clean.sort((a, b) => a.start - b.start);
}

export function locate(text, span) {
  if (!span) return null;
  let start = text.indexOf(span);
  if (start < 0) start = text.toLowerCase().indexOf(span.toLowerCase());
  return start < 0 ? null : { start, end: start + span.length };
}

function clip(value, limit) {
  return typeof value === 'string' ? value.trim().replace(/\s+/gu, ' ').slice(0, limit) : '';
}

// The taxonomy path of a node: every category from the broad field down to the one that
// directly holds the node. The node itself is not part of its own path.
export function cleanPath(raw, name) {
  const steps = [];
  for (const entry of Array.isArray(raw) ? raw : []) {
    const step = clip(entry, 60);
    if (step && normalizeName(step) !== normalizeName(steps.at(-1))) steps.push(step);
  }
  while (steps.length && normalizeName(steps.at(-1)) === normalizeName(name)) steps.pop();
  return steps.slice(0, 7);
}

// Group entries that carry a path into a tree of categories. Entries without a path
// are returned separately so the page can say they are not placed yet.
export function buildTaxonomy(entries) {
  const root = { name: '', children: new Map(), entries: [], count: 0 };
  const unplaced = [];
  for (const entry of entries) {
    if (!entry.path?.length) { unplaced.push(entry); continue; }
    let branch = root;
    root.count++;
    for (const step of entry.path) {
      const key = normalizeName(step);
      if (!branch.children.has(key)) branch.children.set(key, { name: step, children: new Map(), entries: [], count: 0 });
      branch = branch.children.get(key);
      branch.count++;
    }
    branch.entries.push(entry);
  }
  const settle = branch => ({
    name: branch.name,
    count: branch.count,
    entries: branch.entries,
    children: [...branch.children.values()].sort((a, b) => a.name.localeCompare(b.name)).map(settle),
  });
  return { tree: settle(root), unplaced };
}

function cleanSources(list) {
  const seen = new Map();
  for (const entry of Array.isArray(list) ? list : []) {
    try {
      const url = new URL(entry?.url);
      if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password) continue;
      seen.set(url.href, { title: clip(entry.title, 200) || url.hostname, url: url.href });
    } catch { /* not a URL */ }
  }
  return [...seen.values()].slice(0, 10);
}

// Turn the model's answer into a tree the rest of the app can trust.
export function validateTree(raw, text) {
  if (!raw || !Array.isArray(raw.nodes)) throw new Error('The model returned a map that could not be read. Try again.');
  const byId = new Map();
  for (const entry of raw.nodes.slice(0, MAX_NODES * 2)) {
    const id = clip(entry?.id, 40);
    const name = clip(entry?.name, 80);
    if (!id || !name || byId.has(id)) continue;
    byId.set(id, {
      id,
      parent: clip(entry.parent, 40) || null,
      name,
      kind: KINDS.includes(entry.kind) ? entry.kind : 'term',
      recurs: entry.recurs !== false,
      span: typeof entry.span === 'string' ? entry.span : '',
      probe: clip(entry.probe, 300),
      explanation: clip(entry.explanation, 900),
      path: cleanPath(entry.path, name),
    });
  }
  const depthOf = id => {
    let depth = 1;
    let node = byId.get(id);
    while (node.parent) {
      node = byId.get(node.parent);
      if (!node || ++depth > MAX_DEPTH) return Infinity; // orphan, cycle or too deep
    }
    return depth;
  };
  const nodes = [];
  for (const node of byId.values()) {
    if (depthOf(node.id) === Infinity || nodes.length >= MAX_NODES) continue;
    const place = node.parent ? null : locate(text, node.span.trim());
    nodes.push({ ...node, span: place ? text.slice(place.start, place.end) : '' });
  }
  // A cap can cut a parent out from under a child. Keep only nodes whose parent survived.
  const kept = new Set(nodes.map(node => node.id));
  const tree = nodes.filter(node => !node.parent || kept.has(node.parent));
  if (!tree.some(node => !node.parent)) throw new Error('The model found nothing this sentence assumes. Try again, or add a note about where it came from.');
  return {
    nodes: tree,
    meaning: clip(raw.meaning, 700),
    needsContext: clip(raw.needsContext, 400) || null,
    sources: cleanSources(raw.sources),
  };
}

export const rootsOf = nodes => nodes.filter(node => !node.parent);
export const childrenOf = (nodes, id) => nodes.filter(node => node.parent === id);

// Roots are always shown. A node's children are shown only once it is marked nope.
export function visibleNodes(nodes, verdicts) {
  const out = [];
  const walk = list => {
    for (const node of list) {
      out.push(node);
      if (verdicts[node.id] === 'nope') walk(childrenOf(nodes, node.id));
    }
  };
  walk(rootsOf(nodes));
  return out;
}

// Drop verdicts on nodes that are no longer shown (their parent went back to got it) or are not valid.
export function cleanVerdicts(nodes, verdicts) {
  const clean = {};
  const walk = list => {
    for (const node of list) {
      const verdict = verdicts?.[node.id];
      if (verdict !== 'got' && verdict !== 'nope') continue;
      clean[node.id] = verdict;
      if (verdict === 'nope') walk(childrenOf(nodes, node.id));
    }
  };
  walk(rootsOf(nodes));
  return clean;
}

export function isComplete(nodes, verdicts) {
  return visibleNodes(nodes, verdicts).every(node => verdicts[node.id]);
}

// The gap is a nope that sits directly on things you do know.
export function findGaps(nodes, verdicts) {
  return visibleNodes(nodes, verdicts).filter(node =>
    verdicts[node.id] === 'nope' && childrenOf(nodes, node.id).every(child => verdicts[child.id] === 'got'));
}

// From a node up to the top-level assumption it serves.
export function routeFor(nodes, id) {
  const route = [];
  let node = nodes.find(entry => entry.id === id);
  while (node) {
    route.push(node);
    node = node.parent ? nodes.find(entry => entry.id === node.parent) : null;
  }
  return route;
}

// Compare where the reader fell off with where the sentence leans on something.
export function diffMarks(text, marks, nodes) {
  const placed = [];
  const whole = [];
  for (const node of rootsOf(nodes)) {
    const place = locate(text, node.span);
    if (place) placed.push({ node, ...place });
    else whole.push(node);
  }
  const overlaps = (a, b) => a.start < b.end && b.start < a.end;
  return {
    flagged: placed.filter(entry => marks.some(mark => overlaps(mark, entry))).map(entry => entry.node),
    unflagged: placed.filter(entry => !marks.some(mark => overlaps(mark, entry))).map(entry => entry.node),
    whole,
    stray: marks.filter(mark => !placed.some(entry => overlaps(mark, entry))),
  };
}
