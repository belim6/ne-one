(() => {
  const realFetch = window.fetch.bind(window);
  let dataPromise = null;
  let data = null;

  async function ensureData() {
    if (data) return data;
    if (!dataPromise) {
      dataPromise = realFetch('./demo-data.json').then((r) => r.json()).then((d) => { data = d; return d; });
    }
    return dataPromise;
  }

  // Ensure first-time visitors land on the richest public profile instead of an empty draft view
  try {
    const cur = localStorage.getItem('lw-profile');
    if (!cur || cur === 'human') {
      localStorage.setItem('lw-profile', "8c35942a-8f3f-4c2c-ac2c-f668a2d4c7ae");
    }
  } catch {}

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
    const d = await ensureData();

    if (method === 'GET' && p === '/api/version') return jsonRes(d.version);
    if (method === 'GET' && p === '/api/profiles') return jsonRes(d.profiles);
    if (method === 'GET' && p === '/api/worldviews') {
      const pid = u.searchParams.get('profileId') || d.defaultProfileId;
      const wv = d.worldviewsByProfile[pid] || d.worldviewsByProfile[d.defaultProfileId];
      return jsonRes(wv);
    }
    if (method === 'GET' && p === '/api/debates') {
      const pid = u.searchParams.get('profileId') || d.defaultProfileId;
      const wv = d.worldviewsByProfile[pid] || d.worldviewsByProfile[d.defaultProfileId];
      return jsonRes(wv?.debates || []);
    }
    if (method === 'GET' && /^\/api\/debates\/[^/]+\/owner$/.test(p)) {
      const id = decodeURIComponent(p.split('/')[3]);
      return d.debateOwners[id] ? jsonRes(d.debateOwners[id]) : jsonRes({ error: 'Not found' }, 404);
    }
    if (method === 'GET' && p === '/api/claims') {
      const pid = u.searchParams.get('profileId') || d.defaultProfileId;
      return jsonRes(d.claimsByProfile[pid] || { today: '', claims: [], due: [] });
    }
    if (method === 'GET' && p === '/api/checkups/due') {
      const pid = u.searchParams.get('profileId') || d.defaultProfileId;
      return jsonRes({ due: d.claimsByProfile[pid]?.due || [] });
    }
    if (method === 'GET' && p === '/api/objects') {
      return jsonRes({ objects: [] });
    }
    if (method === 'POST' && /^\/api\/debates\/[^/]+\/seen$/.test(p)) {
      return jsonRes({ ok: true });
    }

    return jsonRes(
      { error: 'Viewing-only public mirror: editing, deleting, and live web checkup agents run locally.' },
      403,
    );
  };
})();
