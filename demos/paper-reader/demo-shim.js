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

  function cleanText(t) {
    return String(t || '').replace(/[*_`#>]+/g, '').replace(/\s+/g, ' ').trim();
  }

  async function sha1Hex(str) {
    const buf = new TextEncoder().encode(str);
    const digest = await crypto.subtle.digest('SHA-1', buf);
    return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
  }

  function jsonRes(obj, status = 200) {
    return new Response(JSON.stringify(obj), {
      status,
      headers: { 'Content-Type': 'application/json; charset=utf-8' },
    });
  }

  // Generate a tiny silent WAV buffer if the user jumps beyond the 24 pre-rendered neural audio clips
  function silentWavBlob(seconds = 1.6) {
    const rate = 8000, samples = Math.floor(rate * seconds);
    const buf = new ArrayBuffer(44 + samples * 2);
    const view = new DataView(buf);
    const ws = (off, s) => { for (let i = 0; i < s.length; i++) view.setUint8(off + i, s.charCodeAt(i)); };
    ws(0, 'RIFF'); view.setUint32(4, 36 + samples * 2, true); ws(8, 'WAVE');
    ws(12, 'fmt '); view.setUint32(16, 16, true); view.setUint16(20, 1, true);
    view.setUint16(22, 1, true); view.setUint32(24, rate, true); view.setUint32(28, rate * 2, true);
    view.setUint16(32, 2, true); view.setUint16(34, 16, true);
    ws(36, 'data'); view.setUint32(40, samples * 2, true);
    return new Blob([buf], { type: 'audio/wav' });
  }

  window.fetch = async (input, init = {}) => {
    const urlStr = typeof input === 'string' ? input : input?.url || '';
    const u = new URL(urlStr, location.href);
    const p = u.pathname;
    if (!p.startsWith('/api/')) return realFetch(input, init);

    const method = (init.method || 'GET').toUpperCase();
    const d = await ensureData();

    if (method === 'GET' && p === '/api/status') {
      return jsonRes({
        tts: { state: 'ready', engine: 'bundled-neural-demo' },
        voices: [d.voice],
        auth: { ok: true, mode: 'demo' },
      });
    }
    if (method === 'GET' && p === '/api/papers') {
      return jsonRes([{
        id: d.paper.id,
        name: d.paper.name,
        state: d.paper.state,
        sections: d.paper.sections.length,
        created: d.paper.created,
        position: d.paper.position,
      }]);
    }
    if (method === 'GET' && p === '/api/papers/' + d.paper.id) {
      return jsonRes(d.paper);
    }
    if (method === 'POST' && p === '/api/papers/' + d.paper.id + '/position') {
      try { d.paper.position = JSON.parse(init.body || '{}'); } catch {}
      return jsonRes({ ok: true });
    }
    if (method === 'POST' && p === '/api/tts') {
      let body = {};
      try { body = JSON.parse(init.body || '{}'); } catch {}
      const text = cleanText(body.text || '');
      const voice = body.voice || d.voice;
      const hash = await sha1Hex(voice + '|' + text);
      if (d.audioMap[hash]) {
        return realFetch(d.audioMap[hash]);
      }
      // Fallback for later sections or Q&A answers: speak via browser Web Speech API while keeping player advancing
      try {
        if (window.speechSynthesis && text) {
          window.speechSynthesis.cancel();
          const utt = new SpeechSynthesisUtterance(text);
          window.speechSynthesis.speak(utt);
        }
      } catch {}
      return new Response(silentWavBlob(Math.min(6, Math.max(1.5, text.length / 28))), {
        status: 200,
        headers: { 'Content-Type': 'audio/wav' },
      });
    }
    if (method === 'POST' && p.endsWith('/ask')) {
      let body = {};
      try { body = JSON.parse(init.body || '{}'); } catch {}
      const q = String(body.question || '').toLowerCase();
      const hit = d.sampleQA.find((item) => item.keywords.some((kw) => q.includes(kw)));
      const answer = hit
        ? hit.a
        : 'Demo mode covers pre-answered questions about PromptBridge (try the sample question pills in the top bar!). Locally, Paper Reader streams live multi-turn Q&A with Claude over any uploaded document.';
      const units = answer.split(/(?<=[.!?])s+/).filter(Boolean);
      return jsonRes({ answer, units });
    }
    if (method === 'POST' && p === '/api/papers') {
      return jsonRes({ detail: 'Demo mode: PDF upload runs locally. Open the bundled PromptBridge document to hear real neural narration!' }, 400);
    }
    if (method === 'DELETE' && p.startsWith('/api/papers/')) {
      return jsonRes({ detail: 'Demo mode: library is read-only.' }, 400);
    }
    return jsonRes({ ok: true });
  };

  window.addEventListener('DOMContentLoaded', async () => {
    await ensureData();
    // Auto-open the bundled paper once #library renders so visitors land directly inside the reader
    const tryOpen = (tries = 0) => {
      const card = document.querySelector('#library > *');
      if (card) { card.click(); return; }
      if (tries < 25) setTimeout(() => tryOpen(tries + 1), 80);
    };
    tryOpen();

    // Wire clickable sample Q&A chips in the top demo ribbon
    document.addEventListener('click', (ev) => {
      const btn = ev.target.closest('[data-demo-ask]');
      if (!btn) return;
      const q = btn.getAttribute('data-demo-ask');
      const input = document.getElementById('askText');
      const askForm = document.getElementById('askForm');
      if (input) {
        input.value = q;
        input.dispatchEvent(new Event('input', { bubbles: true }));
      }
      if (askForm && typeof askForm.requestSubmit === 'function') {
        askForm.requestSubmit();
      } else if (askForm) {
        askForm.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
      }
    });
  });
})();
