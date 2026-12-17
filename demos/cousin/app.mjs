import {
  KIND_LABEL, buildTaxonomy, childrenOf, diffMarks, flagsFromMarks, locate, marksFromFlags, normalizeName, rootsOf, routeFor, tokenize,
} from './model.mjs';

const app = document.getElementById('app');
const drafts = new Map(); // text typed into fields, kept across re-renders
let state = null;
let flags = new Set();
let flagsFor = null;
let pending = null; // { key, since }
let failure = '';
let asleep = false;
let showArchived = false;
let includeKnownInAnki = false;
let showAll = false; // gap library: also list the pieces the reader already had

function h(tag, props, ...children) {
  const element = document.createElement(tag);
  for (const [key, value] of Object.entries(props ?? {})) {
    if (value === false || value == null) continue;
    if (key === 'class') element.className = value;
    else if (key.startsWith('on')) element.addEventListener(key.slice(2), value);
    else if (key in element) element[key] = value;
    else element.setAttribute(key, value === true ? '' : value);
  }
  for (const child of children.flat(Infinity)) {
    if (child == null || child === false) continue;
    element.append(child.nodeType ? child : String(child));
  }
  return element;
}

function route() {
  const [, name, id] = location.hash.split('/');
  if (name === 'item' && id) return { name: 'item', id };
  if (name === 'gaps') return { name: 'gaps' };
  return { name: 'inbox' };
}

async function call(path, payload, waitKey) {
  failure = '';
  if (waitKey) {
    pending = { key: waitKey, since: Date.now() };
    render();
  }
  try {
    const response = await fetch(path, payload === undefined ? undefined : {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || 'Cousin could not do that.');
    asleep = false;
    if (data.state) state = data.state;
    return true;
  } catch (error) {
    if (error instanceof TypeError) asleep = true; // the server is not there
    else failure = error.message;
    return false;
  } finally {
    if (waitKey) pending = null;
    render();
  }
}

function field(tag, key, props) {
  return h(tag, {
    ...props,
    value: drafts.get(key) ?? '',
    oninput: event => drafts.set(key, event.target.value),
  });
}

function waiting(key, message) {
  if (pending?.key !== key) return null;
  return h('p', { class: 'waiting', role: 'status' }, message, ' ', h('span', { 'data-since': String(pending.since) }, '0 s'));
}

const when = iso => new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
const plural = (count, word) => `${count} ${word}${count === 1 ? '' : 's'}`;
const libraryGap = name => state.gaps.find(gap => gap.key === normalizeName(name));

function itemStatus(item) {
  if (!item.tree) return item.working ? 'Mapping…' : 'New';
  if (!item.complete) return 'In progress';
  if (!item.gaps.length) return 'No gap found';
  const names = item.gaps.map(id => item.tree.nodes.find(node => node.id === id)?.name).filter(Boolean);
  return 'Missing: ' + names.join(', ');
}

// ---------- header ----------

function header(current) {
  const fresh = state.items.filter(item => !item.archived && !item.tree).length;
  return h('header', { class: 'bar' },
    h('h1', null, h('a', { href: '#/' }, 'Cousin')),
    h('nav', null,
      h('a', { href: '#/', class: current === 'inbox' ? 'here' : '' }, fresh ? `Inbox (${fresh})` : 'Inbox'),
      h('a', { href: '#/gaps', class: current === 'gaps' ? 'here' : '' }, `Gaps (${state.gaps.length})`)),
    h('button', { class: 'link small', title: 'Stop the Cousin server. Nothing is lost.', onclick: sleep }, 'Sleep'));
}

async function sleep() {
  await call('/api/quit', {});
  asleep = true;
  render();
}

function banners() {
  return [
    asleep && h('div', { class: 'banner bad', role: 'alert' },
      'Cousin is asleep. Start it again (double-click Cousin.command, or run node server.mjs), then reload this page.'),
    failure && h('div', { class: 'banner bad', role: 'alert' }, failure),
  ];
}

// Where a piece sits in its field: every category from the field down, in order.
function crumb(path) {
  return path?.length ? h('p', { class: 'crumb' }, path.join(' › ')) : null;
}

// Pieces mapped before the taxonomy existed can be filed with one model call.
function placeBanner(count = state.unplaced) {
  if (!count && !state.placing && pending?.key !== 'place') return null;
  const busy = pending?.key === 'place' || state.placing;
  return h('div', { class: 'banner' },
    h('p', null, `${plural(count, 'piece')} from earlier maps ${count === 1 ? 'has' : 'have'} no place in the taxonomy yet.`),
    h('button', { disabled: busy, onclick: () => call('/api/place', {}, 'place') }, 'Place them'),
    h('span', { class: 'small quiet' }, '  One model call, for all sentences.'),
    waiting('place', 'Filing them by field.'),
    state.placing && pending?.key !== 'place' && h('p', { class: 'waiting', role: 'status' }, 'Still filing them…'));
}

// ---------- inbox ----------

async function save() {
  const text = (drafts.get('capture') ?? '').trim();
  if (!text) return;
  if (await call('/api/capture', { text, note: drafts.get('note') ?? '' })) {
    drafts.delete('capture');
    drafts.delete('note');
    render();
  }
}

function inbox() {
  const shown = state.items.filter(item => showArchived || !item.archived);
  const archived = state.items.filter(item => item.archived).length;
  return [
    h('form', { onsubmit: event => { event.preventDefault(); save(); } },
      field('textarea', 'capture', {
        placeholder: 'Paste the sentence that lost you',
        'aria-label': 'Sentence that lost you',
        onkeydown: event => { if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) save(); },
      }),
      h('div', { class: 'row' },
        field('input', 'note', { type: 'text', class: 'grow', placeholder: 'Where is it from? (optional)', 'aria-label': 'Where it is from' }),
        h('button', { class: 'primary', type: 'submit' }, 'Save for later'))),
    h('h2', null, 'Inbox'),
    shown.length
      ? h('ul', { class: 'items' }, shown.map(item => h('li', null,
          h('a', { href: '#/item/' + item.id },
            h('div', { class: 'text' }, item.text),
            h('div', { class: 'meta' },
              h('span', null, when(item.at)),
              h('span', null, itemStatus(item)),
              item.archived && h('span', null, 'Archived'))))))
      : h('p', { class: 'quiet' }, 'Nothing here yet. Paste a post or a phrase you could not follow. Saving it calls no model.'),
    archived > 0 && h('p', { class: 'small' },
      h('button', { class: 'link', onclick: () => { showArchived = !showArchived; render(); } },
        showArchived ? 'Hide archived' : `Show archived (${archived})`)),
  ];
}

// ---------- one sentence ----------

function marking(item) {
  if (flagsFor !== item.id) {
    flags = flagsFromMarks(item.text, item.marks);
    flagsFor = item.id;
  }
  const key = 'decode:' + item.id;
  const busy = pending?.key === key || item.working;
  return [
    h('h2', null, 'Where did it lose you?'),
    h('p', { class: 'quiet small' }, 'Tap the words where you fell off, before seeing anything. Tap none if all of it lost you.'),
    h('p', { class: 'sentence' }, tokenize(item.text).map(token => token.word
      ? h('button', {
          class: flags.has(token.start) ? 'word flag' : 'word',
          'aria-pressed': flags.has(token.start) ? 'true' : 'false',
          disabled: busy,
          onclick: () => {
            if (flags.has(token.start)) flags.delete(token.start); else flags.add(token.start);
            render();
          },
        }, token.text)
      : token.text)),
    field('input', 'guess:' + item.id, {
      type: 'text', placeholder: 'What do you think you are missing? (optional)', 'aria-label': 'Your guess', disabled: busy,
    }),
    h('div', { class: 'row' },
      h('button', {
        class: 'primary',
        disabled: busy,
        onclick: () => call(`/api/items/${item.id}/decode`, {
          marks: marksFromFlags(item.text, flags),
          guess: drafts.get('guess:' + item.id) ?? '',
        }, key),
      }, 'Show what it assumes')),
    waiting(key, 'Claude is mapping what this sentence takes for granted. Usually 20 to 60 seconds.'),
    item.working && pending?.key !== key && h('p', { class: 'waiting', role: 'status' }, 'Still mapping this one…'),
  ];
}

// The sentence with the reader's flags underlined and the leaned-on parts shaded.
function annotated(item) {
  const text = item.text;
  const leans = rootsOf(item.tree.nodes).map(node => locate(text, node.span)).filter(Boolean);
  const cuts = new Set([0, text.length]);
  for (const range of [...item.marks, ...leans]) { cuts.add(range.start); cuts.add(range.end); }
  const points = [...cuts].sort((a, b) => a - b);
  const inside = (ranges, start, end) => ranges.some(range => range.start <= start && end <= range.end);
  const parts = [];
  for (let index = 0; index < points.length - 1; index++) {
    const [start, end] = [points[index], points[index + 1]];
    const classes = [inside(item.marks, start, end) && 'yours', inside(leans, start, end) && 'leans'].filter(Boolean).join(' ');
    parts.push(classes ? h('span', { class: classes }, text.slice(start, end)) : text.slice(start, end));
  }
  return h('p', { class: 'sentence' }, parts);
}

function comparison(item) {
  const diff = diffMarks(item.text, item.marks, item.tree.nodes);
  const names = nodes => nodes.map(node => node.name).join(', ');
  const lines = [];
  if (!item.marks.length) lines.push(`You flagged nothing. The sentence leans on ${plural(rootsOf(item.tree.nodes).length, 'thing')}.`);
  if (diff.flagged.length) lines.push(`You flagged, and the sentence does lean there: ${names(diff.flagged)}.`);
  if (diff.unflagged.length) lines.push(`${item.marks.length ? 'You did not flag' : 'It leans on'}: ${names(diff.unflagged)}.`);
  if (diff.whole.length) lines.push(`Carried by the sentence as a whole: ${names(diff.whole)}.`);
  if (diff.stray.length) lines.push(`Flagged, but nothing leans there: ${diff.stray.map(mark => `“${mark.text}”`).join(', ')}.`);
  return h('div', null,
    lines.map(line => h('p', { class: 'small' }, line)),
    item.guess && h('p', { class: 'small quiet' }, 'Your guess: ', item.guess),
    h('p', { class: 'small quiet legend' },
      h('span', null, h('span', { class: 'yours' }, 'underlined'), ' you flagged'),
      h('span', null, h('span', { class: 'leans' }, 'shaded'), ' the sentence leans here')));
}

function setVerdict(item, nodeId, verdict) {
  return call(`/api/items/${item.id}/verdicts`, { verdicts: { ...item.verdicts, [nodeId]: verdict } });
}

function ankiButton(id, label = "Send to Anki") {
  const status = state.anki?.[id]?.status;
  if (status === 'queued') return h('span', { class: 'chip', role: 'status' }, 'Waiting for Anki');
  if (status === 'sent') return h('span', { class: 'chip' }, 'In Anki');
  return h('button', {
    type: 'button', class: 'small link', disabled: Boolean(pending),
    title: status === 'failed' ? 'Anki could not import this card' : null,
    onclick: () => call('/api/anki', { id }, 'anki:' + id),
  }, status === 'failed' ? 'Import failed · Retry' : label);
}

const recallId = name => 'cousin:' + normalizeName(name);

function nodeCard(item, node) {
  const verdict = item.verdicts[node.id];
  const kids = childrenOf(item.tree.nodes, node.id);
  const isGap = item.gaps.includes(node.id);
  const known = libraryGap(node.name);
  const before = known ? known.seen.filter(entry => entry.item !== item.id).length : 0;
  return h('div', { class: ['node', verdict, isGap && 'gap'].filter(Boolean).join(' ') },
    crumb(node.path),
    h('div', { class: 'row' }, h('p', { class: 'name' }, node.name),
      verdict && ankiButton(recallId(node.name))),
    h('div', { class: 'chips' },
      h('span', { class: 'chip' }, KIND_LABEL[node.kind]),
      before > 0 && h('span', { class: 'chip ' + known.status }, `In your gaps, seen ${before}× before`)),
    h('p', { class: 'probe' }, node.probe),
    !verdict && h('div', { class: 'row' },
      h('button', { class: 'got', onclick: () => setVerdict(item, node.id, 'got') }, 'Got it'),
      h('button', { class: 'nope', onclick: () => setVerdict(item, node.id, 'nope') }, 'Nope')),
    verdict === 'got' && [
      h('p', { class: 'explain' }, node.explanation),
      h('p', { class: 'small quiet' }, 'Is that what you had in mind? ',
        h('button', { class: 'link', onclick: () => setVerdict(item, node.id, 'nope') }, 'Actually, nope')),
    ],
    verdict === 'nope' && [
      isGap
        ? h('p', { class: 'mark' }, kids.length ? 'This is the gap: you have everything it rests on.' : 'This is the gap.')
        : h('p', { class: 'label' }, 'You do not have this yet. It rests on:'),
      kids.length > 0 && h('div', { class: 'kids' }, kids.map(kid => nodeCard(item, kid))),
      h('p', { class: 'small quiet' },
        h('button', { class: 'link', onclick: () => setVerdict(item, node.id, 'got') }, `Actually, I have ${node.name}`)),
    ]);
}

function cousinBlock(item, node) {
  if (!node.recurs) {
    return h('div', { class: 'cousin' },
      h('p', { class: 'small quiet' }, 'No cousin test. This is news, so there are no other sentences to try it on. You caught up.'));
  }
  const shown = item.cousins[node.id];
  const makeKey = `cousin:${item.id}:${node.id}`;
  const checkKey = `answer:${item.id}:${node.id}`;
  const busy = pending?.key === makeKey || pending?.key === checkKey || item.working;
  const another = label => h('button', {
    disabled: busy, onclick: () => call(`/api/items/${item.id}/cousin`, { nodeId: node.id }, makeKey),
  }, label);
  if (!shown) {
    return h('div', { class: 'cousin' },
      h('p', { class: 'small' }, 'Does it transfer? Try a different sentence that leans on the same piece.'),
      another('Test it on a cousin'),
      waiting(makeKey, 'Writing a cousin.'));
  }
  const draft = `reading:${item.id}:${node.id}:${shown.at}`;
  if (!shown.grade) {
    return h('div', { class: 'cousin' },
      h('p', { class: 'label' }, 'A cousin. What does it say?'),
      h('blockquote', null, shown.sentence),
      field('textarea', draft, { placeholder: 'Write it in your own words.', 'aria-label': 'Your reading of the cousin', disabled: busy }),
      h('div', { class: 'row' },
        h('button', {
          class: 'primary', disabled: busy,
          onclick: () => call(`/api/items/${item.id}/answer`, { nodeId: node.id, reading: drafts.get(draft) ?? '' }, checkKey),
        }, 'Check my reading')),
      waiting(checkKey, 'Checking your reading.'));
  }
  return h('div', { class: 'cousin' },
    h('p', { class: 'label' }, 'The cousin'),
    h('blockquote', null, shown.sentence),
    h('p', { class: 'small' }, h('span', { class: 'quiet' }, 'Your reading: '), shown.reading),
    h('p', { class: 'verdict ' + (shown.grade.pass ? 'pass' : 'fail') },
      shown.grade.pass ? 'Passed. This gap is closed.' : 'Not yet. The gap stays open.'),
    h('p', null, shown.grade.feedback),
    h('p', { class: 'small' }, h('span', { class: 'quiet' }, 'What it says: '), shown.key),
    h('p', { class: 'small' }, h('span', { class: 'quiet' }, 'Where the piece does the work: '), shown.hinge),
    h('div', { class: 'row' }, another(shown.grade.pass ? 'Another cousin' : 'Try another cousin'),
      ankiButton(recallId(node.name) + ':' + shown.at, 'Send application card to Anki')),
    waiting(makeKey, 'Writing a cousin.'));
}

function result(item) {
  const nodes = item.tree.nodes;
  const gaps = item.gaps.map(id => nodes.find(node => node.id === id)).filter(Boolean);
  if (!gaps.length) {
    return [
      h('h2', null, 'No gap in this map'),
      h('p', null, 'You had every piece the map lists. If the sentence still does not land, the map missed what blocked you. Change a verdict above if one was generous.'),
      h('h2', null, 'What the sentence says'),
      h('p', { class: 'meaning' }, item.tree.meaning),
    ];
  }
  return [
    h('h2', null, 'You were missing'),
    gaps.map(node => {
      const above = routeFor(nodes, node.id).slice(1);
      // While a cousin waits for a reading, the answer must not sit right above it.
      const testing = item.cousins[node.id] && !item.cousins[node.id].grade;
      return h('article', { class: 'gap-card' },
        crumb(node.path),
        h('h3', null, node.name),
        h('div', { class: 'chips' },
          h('span', { class: 'chip' }, KIND_LABEL[node.kind]),
          h('span', { class: 'chip' }, node.recurs ? 'Reusable: other sentences lean on it' : 'Perishable: news, not a reusable piece')),
        testing
          ? h('p', { class: 'small quiet' }, 'The explanation is hidden until you have written your reading.')
          : [
              h('p', null, node.explanation),
              above.length > 0 && [
                h('p', { class: 'label' }, 'Which opens:'),
                h('ul', { class: 'route' }, above.map(step => h('li', null, h('strong', null, step.name), '. ', step.explanation))),
              ],
            ],
        cousinBlock(item, node));
    }),
    h('h2', null, 'What the sentence says'),
    h('p', { class: 'meaning' }, item.tree.meaning),
  ];
}

function decoded(item) {
  const tree = item.tree;
  const loose = tree.nodes.filter(node => !node.path.length).length;
  return [
    annotated(item),
    loose > 0 && placeBanner(),
    tree.needsContext && h('div', { class: 'banner' }, 'Something was not pasted: ', tree.needsContext),
    comparison(item),
    h('h2', null, 'What it takes for granted'),
    h('p', { class: 'quiet small' }, 'Answer the question in your head, then say whether you have it. Only a nope opens what is underneath.'),
    rootsOf(tree.nodes).map(node => nodeCard(item, node)),
    item.complete && result(item),
    tree.sources.length > 0 && [
      h('h2', null, 'Checked against'),
      h('ul', { class: 'plain small' }, tree.sources.map(source =>
        h('li', null, h('a', { href: source.url, target: '_blank', rel: 'noreferrer noopener' }, source.title)))),
    ],
    !tree.sources.length && h('p', { class: 'small quiet' }, item.searched
      ? 'The model searched the web for this map.'
      : 'The model did not search the web for this map. It worked from what it already knew.'),
  ];
}

function itemView(id) {
  const item = state.items.find(entry => entry.id === id);
  if (!item) return [h('p', null, 'That sentence is not here. ', h('a', { href: '#/' }, 'Back to the inbox'))];
  return [
    h('p', { class: 'small' }, h('a', { href: '#/' }, '← Inbox'),
      item.note && h('span', { class: 'quiet' }, '  ·  ', item.note)),
    item.tree ? decoded(item) : marking(item),
    h('footer', { class: 'tail' },
      h('button', {
        class: 'link small',
        onclick: async () => {
          if (await call(`/api/items/${item.id}/archive`, { archived: !item.archived }) && !item.archived) location.hash = '#/';
        },
      }, item.archived ? 'Bring back from archive' : 'Archive this sentence')),
  ];
}

// ---------- gap library ----------

const statusLabel = { open: 'Open', closed: 'Closed', 'caught-up': 'Caught up' };

const verdictLabel = { got: 'Had it', nope: 'Did not have' };

function gapEntry(gap) {
  const passed = gap.tests.filter(test => test.pass).length;
  const failed = gap.tests.length - passed;
  return h('article', { class: 'node' },
    h('div', { class: 'row' }, h('p', { class: 'name' }, gap.name), ankiButton(recallId(gap.name))),
    h('div', { class: 'chips' },
      h('span', { class: 'chip' }, KIND_LABEL[gap.kind] ?? 'Term'),
      h('span', { class: 'chip ' + gap.status }, statusLabel[gap.status] ?? gap.status),
      h('span', { class: 'chip' }, `Seen ${gap.seen.length}×`),
      gap.tests.length > 0 && h('span', { class: 'chip' }, `Cousins: ${passed} passed, ${failed} failed`)),
    h('p', null, gap.explanation),
    gap.seen.length > 0 && [
      h('p', { class: 'label' }, 'Seen in'),
      h('ul', { class: 'plain small' }, gap.seen.map(entry => {
        const item = state.items.find(candidate => candidate.id === entry.item);
        return item && h('li', null, h('a', { href: '#/item/' + item.id }, item.text.length > 110 ? item.text.slice(0, 110) + '…' : item.text));
      })),
    ]);
}

// A piece from a map that is not a gap: one the reader had, or one the walk never reached.
function pieceEntry({ node, item, verdict }) {
  return h('article', { class: 'node piece' },
    h('div', { class: 'row' }, h('p', { class: 'name' }, node.name),
      verdict && ankiButton(recallId(node.name))),
    h('div', { class: 'chips' },
      h('span', { class: 'chip' }, KIND_LABEL[node.kind] ?? 'Term'),
      h('span', { class: 'chip' }, verdictLabel[verdict] ?? 'Not reached')),
    h('details', null, h('summary', { class: 'small' }, 'What it is'), h('p', { class: 'explain' }, node.explanation)),
    h('p', { class: 'small' }, h('a', { href: '#/item/' + item.id }, 'From: ' + (item.text.length > 90 ? item.text.slice(0, 90) + '…' : item.text))));
}

function libraryEntries() {
  const entries = state.gaps.map(gap => ({ key: gap.key, path: gap.path, gap }));
  if (!showAll) return entries;
  const listed = new Set(entries.map(entry => entry.key));
  for (const item of state.items) {
    for (const node of item.tree?.nodes ?? []) {
      const key = normalizeName(node.name);
      if (listed.has(key)) continue;
      listed.add(key);
      entries.push({ key, path: node.path, piece: { node, item, verdict: item.verdicts[node.id] } });
    }
  }
  return entries;
}

const entryView = entry => entry.gap ? gapEntry(entry.gap) : pieceEntry(entry.piece);

function branchView(branch, depth) {
  return h('section', { class: 'branch' },
    h(depth === 0 ? 'h3' : 'p', { class: 'cat' }, branch.name, ' ', h('span', { class: 'count' }, String(branch.count))),
    h('div', { class: 'under' },
      branch.entries.map(entryView),
      branch.children.map(child => branchView(child, depth + 1))));
}

function gapsView() {
  const mapped = state.items.some(item => item.tree);
  const { tree, unplaced } = buildTaxonomy(libraryEntries());
  const cards = Object.values(state.anki ?? {});
  const selected = cards.filter(card => card.eligible || (includeKnownInAnki && card.known));
  const unsent = selected.filter(card => ['unsent', 'failed'].includes(card.status)).length;
  const waiting = cards.filter(card => card.status === 'queued').length;
  const failed = cards.filter(card => card.status === 'failed').length;
  return [
    h('h2', null, 'Gaps by field'),
    mapped && h('div', { class: 'row' },
      h('button', { disabled: !unsent || Boolean(pending),
        onclick: () => call('/api/anki', { includeKnown: includeKnownInAnki }, 'anki:all') },
        'Send to Anki (' + unsent + ')'),
      h('label', { class: 'small' }, h('input', { type: 'checkbox', checked: includeKnownInAnki,
        onchange: event => { includeKnownInAnki = event.target.checked; render(); } }),
        ' Include pieces I had'),
      waiting > 0 && h('span', { class: 'small', role: 'status' }, 'Waiting for Anki (' + waiting + ')'),
      failed > 0 && h('span', { class: 'small', role: 'alert' }, 'Import failed (' + failed + ')')),
    placeBanner(),
    mapped && h('p', { class: 'small' }, h('label', null,
      h('input', { type: 'checkbox', checked: showAll, onchange: event => { showAll = event.target.checked; render(); } }),
      ' Also show the pieces you already had')),
    !tree.children.length && !unplaced.length && h('p', { class: 'quiet' },
      'No gaps yet. Decode a sentence and the piece you were missing lands here, filed under its field.'),
    h('div', { class: 'tax' }, tree.children.map(branch => branchView(branch, 0))),
    unplaced.length > 0 && [h('h2', null, 'Not placed yet'), unplaced.map(entryView)],
  ];
}

// ---------- shell ----------

function render() {
  if (!state) {
    app.replaceChildren(...[banners(), !asleep && h('p', { class: 'quiet' }, 'Loading…')].flat().filter(Boolean));
    return;
  }
  const current = route();
  const body = current.name === 'item' ? itemView(current.id) : current.name === 'gaps' ? gapsView() : inbox();
  app.replaceChildren(header(current.name === 'item' ? 'inbox' : current.name), ...[banners(), body].flat(Infinity).filter(Boolean));
}

window.addEventListener('hashchange', () => { failure = ''; render(); window.scrollTo(0, 0); });

setInterval(() => {
  for (const element of document.querySelectorAll('[data-since]')) {
    element.textContent = Math.round((Date.now() - Number(element.dataset.since)) / 1000) + ' s';
  }
}, 1000);

// Keep the server awake only while this page is actually in view.
setInterval(async () => {
  if (document.visibilityState !== 'visible' || !state) return;
  const was = asleep;
  try {
    const response = await fetch('/api/ping', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
    asleep = !response.ok;
  } catch {
    asleep = true;
  }
  if (was !== asleep) render();
}, 30_000);

// A map requested before a reload keeps running on the server. Pick it up when it lands.
setInterval(() => {
  if (!pending && !asleep && (state?.placing || (state?.items.some(item => item.working) || Object.values(state?.anki ?? {}).some(card => card.status === 'queued')))) call('/api/state');
}, 3000);

call('/api/state');
