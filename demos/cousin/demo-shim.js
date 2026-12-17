(() => {
  const realFetch = window.fetch.bind(window);
  let statePromise = null;
  let state = null;

  async function ensureState() {
    if (state) return state;
    if (!statePromise) {
      statePromise = realFetch('./demo-data.json')
        .then((r) => r.json())
        .then((d) => { state = d.state; return state; });
    }
    return statePromise;
  }

  function recompute(item) {
    if (!item.tree?.nodes) return;
    const nodes = item.tree.nodes;
    const byId = new Map(nodes.map((n) => [n.id, n]));
    const v = item.verdicts || {};
    item.complete = nodes.length > 0 && nodes.every((n) => ['know', 'shaky', 'lost'].includes(v[n.id]));
    item.gaps = nodes
      .filter((n) => {
        if (v[n.id] !== 'shaky' && v[n.id] !== 'lost') return false;
        const kids = (n.requires || []).map((id) => byId.get(id)).filter(Boolean);
        return kids.every((k) => v[k.id] === 'know');
      })
      .map((n) => n.id);
  }

  function jsonRes(obj, status = 200) {
    return new Response(JSON.stringify(obj), {
      status,
      headers: { 'Content-Type': 'application/json; charset=utf-8' },
    });
  }

  window.fetch = async (input, init = {}) => {
    const urlStr = typeof input === 'string' ? input : input?.url || '';
    const u = new URL(urlStr, location.href);
    const p = u.pathname;
    if (!p.startsWith('/api/')) return realFetch(input, init);

    const method = (init.method || 'GET').toUpperCase();
    const st = await ensureState();

    if (method === 'GET' && p === '/api/state') {
      return jsonRes({ state: st });
    }
    if (p === '/api/ping') return jsonRes({ ok: true });

    let body = {};
    try { if (init.body) body = JSON.parse(init.body); } catch {}

    const m = /^\/api\/items\/([a-z0-9]+)\/([a-z]+)$/i.exec(p);
    if (m) {
      const [, id, action] = m;
      const item = st.items.find((x) => x.id === id);
      if (!item) return jsonRes({ error: 'Item not found in demo.' }, 404);

      if (action === 'verdicts' && body.verdicts && typeof body.verdicts === 'object') {
        item.verdicts = { ...body.verdicts };
        recompute(item);
        return jsonRes({ state: st });
      }
      if (action === 'verdict' && body.nodeId) {
        item.verdicts = item.verdicts || {};
        if (body.verdict) item.verdicts[body.nodeId] = body.verdict;
        else delete item.verdicts[body.nodeId];
        recompute(item);
        return jsonRes({ state: st });
      }
      if (action === 'mark' && Array.isArray(body.marks)) {
        item.marks = body.marks;
        return jsonRes({ state: st });
      }
      if (action === 'guess' && typeof body.guess === 'string') {
        item.guess = body.guess;
        return jsonRes({ state: st });
      }
      if (action === 'archive') {
        item.archived = typeof body.archived === 'boolean' ? body.archived : !item.archived;
        return jsonRes({ state: st });
      }
      return jsonRes(
        { error: 'Demo mode: live Claude decoding & grading run locally. Click any of the 4 pre-decoded topics to explore trees, verdicts, and graded cousin tests.' },
        400,
      );
    }

    return jsonRes(
      { error: 'Demo mode: adding new captures and Anki export run in the local macOS app. Try clicking the pre-decoded concept trees!' },
      400,
    );
  };
})();
