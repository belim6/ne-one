const IS_STATIC = Boolean(window.__NEONE_STATIC__);

const state = {
  view: 'home',
  publicMode: true,
  publicConfirmArmed: false,
  wireFilter: 'all',
  ledgerTab: 'lab',
  deskFilter: 'all',
  showDecidedDesk: false,
  showTriageDesk: false,
  sourceKindFilter: 'all',
  showAddSource: false,
  showCancelledProjects: false,
  appetitePasses: '1',
  appetiteTokens: '2000000',
  appetiteMinutes: '45',
  openProjectId: null,
  pollTimer: null,
  data: null,
  replays: [],
  replayIndex: 0,
  replayStep: 0,
  replayPhase: 'idle',
  replayPlaying: false,
  replaySpeed: 1,
};

function esc(str) {
  return String(str ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

function safeHref(url) {
  const s = String(url ?? '').trim();
  if (/^\.\/[a-zA-Z0-9._/-]*$/.test(s)) return s;
  try {
    const u = new URL(s);
    return u.protocol === 'http:' || u.protocol === 'https:' ? u.href : '#';
  } catch {
    return '#';
  }
}

function fmtNum(n) {
  return typeof n === 'number' ? n.toLocaleString('en-US') : String(n ?? '—');
}

function fmtTok(n) {
  const v = Number(n) || 0;
  if (v >= 1_000_000) return `${(v / 1_000_000).toFixed(2)}M`;
  if (v >= 1_000) return `${Math.round(v / 1_000)}k`;
  return String(v);
}

function fmtUsdFromMicros(micros) {
  if (typeof micros !== 'number') return null;
  return `$${(micros / 1_000_000).toFixed(2)}`;
}

function statusChip(status) {
  const raw = String(status || 'recorded');
  const label = raw.replaceAll('_', ' ');
  const s = raw.toLowerCase();
  if (s === 'approved' || s === 'held' || s === 'verified' || s === 'go' || s === 'pursuing' || s === 'active') {
    return `<span class="chip go">${esc(label)}</span>`;
  }
  if (s.includes('cancel') || s.includes('abandon') || s.includes('nogo') || s.includes('park') || s === 'not_held' || s === 'blocked' || s === 'error') {
    return `<span class="chip nogo">${esc(label)}</span>`;
  }
  if (s.includes('hold') || s.includes('inconclusive') || s.includes('deferred') || s.includes('mixed') || s === 'paused' || s === 'needs_input') {
    return `<span class="chip warn">${esc(label)}</span>`;
  }
  return `<span class="chip info">${esc(label)}</span>`;
}

function goalLabel(branchId, goalId) {
  const b = state.data?.goals?.[branchId];
  const list = b?.goals || b?.categories || [];
  const found = list.find((g) => g.id === goalId);
  return found ? found.name : goalId || 'General';
}

let roomLinks = [];
function trialLinks(id) {
  return roomLinks.filter(x => (x.project === id || x.id === id) && /^experiment-\d+$/.test(x.id))
    .map(x => `<p><a class="app-link-btn" href="http://127.0.0.1:4317/station.html?id=${esc(x.id)}" target="_blank" rel="noopener noreferrer">Experiment ${esc(x.id.slice(11))} · Inspect ${esc(x.count)} trial logs in Room ↗</a></p>`).join('');
}

function showToast(message, { kind = 'info', title = '', duration = 6500 } = {}) {
  const region = document.getElementById('toast-region');
  if (!region) return;
  const el = document.createElement('div');
  el.className = `toast ${kind}`;
  el.setAttribute('role', kind === 'error' ? 'alert' : 'status');
  el.innerHTML = `
    <div class="toast-body">
      ${title ? `<div class="toast-title">${esc(title)}</div>` : ''}
      <div>${esc(message)}</div>
    </div>
    <button type="button" class="toast-close" aria-label="Dismiss">✕</button>
  `;
  const remove = () => { if (el.parentNode) el.remove(); };
  el.querySelector('.toast-close').onclick = remove;
  region.appendChild(el);
  if (duration > 0) setTimeout(remove, duration);
}

function autoSizeTextarea(el) {
  if (!el || el.tagName !== 'TEXTAREA') return;
  el.style.height = 'auto';
  el.style.height = `${Math.min(240, Math.max(44, el.scrollHeight))}px`;
}

const pendingUploads = new Map(); // slotKey -> Array<{ id, name, relPath, url, mimeType, mediaType, bytes, caption, kind }>
const ACCEPT_MEDIA_ATTR = 'image/*,.pdf,.md,.markdown,text/markdown,application/pdf';

function detectMediaType(item) {
  if (item?.mediaType === 'url' || item?.sourceUrl) return 'url';
  if (item?.mediaType === 'pdf' || item?.mediaType === 'markdown' || item?.mediaType === 'image') return item.mediaType;
  const src = String(item?.name || item?.relPath || item?.url || '').toLowerCase();
  const mime = String(item?.mimeType || '').toLowerCase();
  if (mime === 'application/pdf' || src.endsWith('.pdf')) return 'pdf';
  if (mime.includes('markdown') || src.endsWith('.md') || src.endsWith('.markdown')) return 'markdown';
  return 'image';
}

function isBareHttpUrl(text) {
  const s = String(text || '').trim();
  if (!/^https?:\/\/\S+$/i.test(s) || s.length > 1000) return false;
  try {
    const u = new URL(s);
    return (u.protocol === 'http:' || u.protocol === 'https:') && Boolean(u.hostname);
  } catch {
    return false;
  }
}

function isSupportedUploadFile(f) {
  if (!f) return false;
  const t = String(f.type || '').toLowerCase();
  const n = String(f.name || '').toLowerCase();
  return (
    t.startsWith('image/') ||
    t === 'application/pdf' ||
    t.includes('markdown') ||
    /\.(png|jpe?g|webp|gif|svg|pdf|md|markdown)$/i.test(n)
  );
}

function fmtBytes(n) {
  const v = Number(n) || 0;
  if (!v) return '';
  if (v >= 1048576) return `${(v / 1048576).toFixed(1)} MB`;
  if (v >= 1024) return `${Math.round(v / 1024)} KB`;
  return `${v} B`;
}

function renderSimpleMarkdown(md) {
  const inline = (s) =>
    esc(s)
      .replace(/`([^`]+)`/g, '<code>$1</code>')
      .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
      .replace(/\*([^*]+)\*/g, '<em>$1</em>')
      .replace(/\[([^\]]+)\]\((https?:\/\/[^)]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>');
  const lines = String(md || '').replace(/\r\n/g, '\n').split('\n');
  const out = [];
  let inCode = false;
  let codeBuf = [];
  let listTag = null;
  let tableBuf = [];

  const closeList = () => { if (listTag) { out.push(`</${listTag}>`); listTag = null; } };
  const closeTable = () => {
    if (!tableBuf.length) return;
    const rows = tableBuf.filter((r) => !/^\|?[\s:-]+(?:\|[\s:-]+)+\|?$/.test(r.trim()));
    if (rows.length) {
      const cells = (r) => r.trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim());
      const head = cells(rows[0]);
      const body = rows.slice(1).map(cells);
      out.push(
        `<table><thead><tr>${head.map((c) => `<th>${inline(c)}</th>`).join('')}</tr></thead>` +
        `<tbody>${body.map((r) => `<tr>${r.map((c) => `<td>${inline(c)}</td>`).join('')}</tr>`).join('')}</tbody></table>`,
      );
    }
    tableBuf = [];
  };

  for (const raw of lines) {
    if (raw.trim().startsWith('```')) {
      closeList();
      closeTable();
      if (inCode) {
        out.push(`<pre><code>${esc(codeBuf.join('\n'))}</code></pre>`);
        inCode = false;
        codeBuf = [];
      } else {
        inCode = true;
      }
      continue;
    }
    if (inCode) { codeBuf.push(raw); continue; }
    if (/^\s*\|.+\|\s*$/.test(raw)) { closeList(); tableBuf.push(raw); continue; }
    closeTable();
    const tr = raw.trim();
    if (!tr) { closeList(); continue; }
    if (/^---+$/.test(tr)) { closeList(); out.push('<hr>'); continue; }
    const h = tr.match(/^(#{1,4})\s+(.+)$/);
    if (h) { closeList(); out.push(`<h${h[1].length}>${inline(h[2])}</h${h[1].length}>`); continue; }
    const bq = tr.match(/^>\s*(.+)$/);
    if (bq) { closeList(); out.push(`<blockquote>${inline(bq[1])}</blockquote>`); continue; }
    const ul = tr.match(/^[-*]\s+(.+)$/);
    if (ul) {
      if (listTag && listTag !== 'ul') closeList();
      if (!listTag) { out.push('<ul>'); listTag = 'ul'; }
      out.push(`<li>${inline(ul[1])}</li>`);
      continue;
    }
    const ol = tr.match(/^\d+\.\s+(.+)$/);
    if (ol) {
      if (listTag && listTag !== 'ol') closeList();
      if (!listTag) { out.push('<ol>'); listTag = 'ol'; }
      out.push(`<li>${inline(ol[1])}</li>`);
      continue;
    }
    closeList();
    out.push(`<p>${inline(tr)}</p>`);
  }
  if (inCode) out.push(`<pre><code>${esc(codeBuf.join('\n'))}</code></pre>`);
  closeList();
  closeTable();
  return out.join('\n');
}

function getPendingUploads(slotKey) {
  return pendingUploads.get(slotKey) || [];
}

function setPendingUploads(slotKey, list) {
  if (list && list.length) pendingUploads.set(slotKey, list);
  else pendingUploads.delete(slotKey);
  refreshComposerStrip(slotKey);
}

function fileToDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error(`Could not read ${file.name}`));
    reader.readAsDataURL(file);
  });
}

async function uploadImageFile(file, { projectId = '', caption = '' } = {}) {
  const dataBase64 = await fileToDataUrl(file);
  const res = await fetch('/api/media/upload', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: file.name || `paste-${Date.now()}.png`,
      mimeType: file.type || '',
      dataBase64,
      caption,
      ...(projectId ? { projectId } : {}),
    }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.image) {
    throw new Error(data.error || `File upload failed (HTTP ${res.status})`);
  }
  return data.image;
}

async function attachUrlRequest(rawUrl, { projectId = '', branch = '', captureScreenshot, caption = '' } = {}) {
  const res = await fetch('/api/media/url', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      url: rawUrl,
      ...(projectId ? { projectId } : {}),
      ...(branch ? { branch } : {}),
      ...(typeof captureScreenshot === 'boolean' ? { captureScreenshot } : {}),
      ...(caption ? { caption } : {}),
    }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.image) {
    throw new Error(data.error || `URL attach failed (HTTP ${res.status})`);
  }
  return data.image;
}

function renderPendingChips(slotKey) {
  const list = getPendingUploads(slotKey);
  if (!list.length) return '';
  return list
    .map((img, idx) => {
      const mt = detectMediaType(img);
      const extraAttrs = `${img.sourceUrl ? ` data-lightbox-source-url="${esc(img.sourceUrl)}"` : ''}${img.screenshotUrl ? ` data-lightbox-screenshot-url="${esc(img.screenshotUrl)}"` : ''}`;
      const preview =
        mt === 'image'
          ? `<img src="${esc(img.url)}" alt="${esc(img.name)}" data-lightbox-url="${esc(img.url)}" data-lightbox-type="image" data-lightbox-name="${esc(img.name)}" data-lightbox-caption="${esc(img.caption || '')}">`
          : mt === 'url' && img.screenshotUrl
            ? `<img src="${esc(img.screenshotUrl)}" alt="${esc(img.name)}" data-lightbox-url="${esc(img.url)}" data-lightbox-type="url" data-lightbox-name="${esc(img.name)}" data-lightbox-caption="${esc(img.caption || '')}"${extraAttrs}>`
            : `<span class="media-chip-badge ${mt === 'pdf' ? 'is-pdf' : mt === 'url' ? 'is-url' : 'is-md'}" data-lightbox-url="${esc(img.url)}" data-lightbox-type="${mt}" data-lightbox-name="${esc(img.name)}" data-lightbox-caption="${esc(img.caption || '')}"${extraAttrs}>${mt === 'pdf' ? 'PDF' : mt === 'url' ? 'URL' : 'MD'}</span>`;
      return `
    <span class="media-chip-thumb">
      ${preview}
      <span class="media-chip-name" title="${esc(img.sourceUrl || img.name)}">${esc(img.name)}${img.screenshotUrl ? ' · 📷' : ''}</span>
      <button type="button" class="media-chip-remove" data-image-remove-slot="${esc(slotKey)}" data-image-remove-idx="${idx}" aria-label="Remove ${esc(img.name)}">✕</button>
    </span>`;
    })
    .join('');
}

function refreshComposerStrip(slotKey) {
  const strip = document.querySelector(`[data-image-strip="${CSS.escape(slotKey)}"]`);
  if (strip) strip.innerHTML = renderPendingChips(slotKey);
}

function renderUrlInlineBar(slotKey, { projectId = '', branch = '' } = {}) {
  const autoShot = String(branch || '').toLowerCase() === 'design';
  return `
    <div class="media-url-bar" data-url-bar-slot="${esc(slotKey)}" hidden>
      <input type="url" class="field-input media-url-input" data-url-input-slot="${esc(slotKey)}" ${projectId ? `data-url-project-id="${esc(projectId)}"` : ''} ${branch ? `data-url-branch="${esc(branch)}"` : ''} placeholder="https://… (or paste a bare URL straight into the text box)">
      <label class="mono-muted media-url-shot-label" title="Capture a 1280×800 visual screenshot via local headless Chrome (automatic for Design)">
        <input type="checkbox" data-url-shot-slot="${esc(slotKey)}" ${autoShot ? 'checked' : ''}> Screenshot
      </label>
      <button type="button" class="mini-action approve" data-url-submit-slot="${esc(slotKey)}" ${projectId ? `data-url-project-id="${esc(projectId)}"` : ''} ${branch ? `data-url-branch="${esc(branch)}"` : ''}>Attach</button>
    </div>`;
}

function renderImageComposerBar(slotKey, { projectId = '', branch = '', hint = 'Drop or ⌘V paste images, PDF, .md, or a bare URL' } = {}) {
  if (IS_STATIC) return '';
  return `
    <div class="media-composer-row">
      <button type="button" class="mini-action" data-image-pick-slot="${esc(slotKey)}">+ Attach file</button>
      <button type="button" class="mini-action" data-url-toggle-slot="${esc(slotKey)}">+ Attach URL</button>
      <span class="mono-muted">${esc(hint)}</span>
      <input type="file" accept="${ACCEPT_MEDIA_ATTR}" multiple hidden data-image-file-slot="${esc(slotKey)}" ${projectId ? `data-image-project-id="${esc(projectId)}"` : ''}>
    </div>
    ${renderUrlInlineBar(slotKey, { projectId, branch })}
    <div class="media-strip" data-image-strip="${esc(slotKey)}">${renderPendingChips(slotKey)}</div>`;
}

function renderImageGallery(images, { compact = false } = {}) {
  const list = (images || []).filter((img) => img && img.url);
  if (!list.length) return '';
  return `
    <div class="media-gallery ${compact ? 'compact' : ''}">
      ${list
        .map((img) => {
          const mt = detectMediaType(img);
          const sizeTxt = fmtBytes(img.bytes);
          const extraAttrs = `${img.sourceUrl ? ` data-lightbox-source-url="${esc(img.sourceUrl)}"` : ''}${img.screenshotUrl ? ` data-lightbox-screenshot-url="${esc(img.screenshotUrl)}"` : ''}`;
          const visual =
            mt === 'image'
              ? `<img src="${esc(img.url)}" alt="${esc(img.caption || img.name || 'Visual')}" loading="lazy">`
              : mt === 'url' && img.screenshotUrl
                ? `<div class="media-url-shot-wrap">
                     <img src="${esc(img.screenshotUrl)}" alt="${esc(img.name || 'Webpage screenshot')}" loading="lazy">
                     <span class="media-doc-badge is-url media-url-shot-badge">URL · 📷</span>
                   </div>`
                : `<div class="media-doc-tile">
                     <span class="media-doc-badge ${mt === 'pdf' ? 'is-pdf' : mt === 'url' ? 'is-url' : 'is-md'}">${mt === 'pdf' ? 'PDF' : mt === 'url' ? 'URL' : 'MD'}</span>
                     <span class="media-doc-size">${esc(mt === 'url' ? img.domain || 'Web snapshot' : sizeTxt || (mt === 'pdf' ? 'PDF document' : 'Markdown doc'))}</span>
                   </div>`;
          return `
        <button type="button" class="media-card ${mt !== 'image' && !(mt === 'url' && img.screenshotUrl) ? 'is-doc' : ''}" data-lightbox-url="${esc(img.url)}" data-lightbox-type="${mt}" data-lightbox-name="${esc(img.name || 'File')}" data-lightbox-caption="${esc(img.caption || img.stepLabel || '')}"${extraAttrs}>
          ${visual}
          <div class="media-card-foot">
            <span class="media-card-title">${esc(img.name || 'File')}</span>
            ${img.caption || img.stepLabel ? `<span class="media-card-cap">${esc(img.caption || img.stepLabel)}</span>` : ''}
          </div>
        </button>`;
        })
        .join('')}
    </div>`;
}

async function attachUrlForSlot(slotKey, rawUrl, { projectId = '', branch = '', captureScreenshot } = {}) {
  if (IS_STATIC) return;
  const cleanUrl = String(rawUrl || '').trim();
  if (!isBareHttpUrl(cleanUrl)) {
    showToast('Enter a valid http(s) URL (e.g. https://example.com)', { kind: 'error', title: 'Attach URL' });
    return;
  }
  const effectiveBranch =
    branch || (slotKey === 'idea' ? document.getElementById('idea-branch-input')?.value || '' : '');
  const shotBox = document.querySelector(`[data-url-shot-slot="${CSS.escape(slotKey)}"]`);
  const wantShot =
    typeof captureScreenshot === 'boolean'
      ? captureScreenshot
      : shotBox
        ? Boolean(shotBox.checked)
        : effectiveBranch === 'design';

  let hostLabel = cleanUrl;
  try { hostLabel = new URL(cleanUrl).hostname.replace(/^www\./i, ''); } catch { /* ignore */ }
  showToast(`Snapshotting ${hostLabel}${wantShot ? ' + visual screenshot' : ''}…`, { kind: 'info', title: 'Attach URL', duration: 2800 });

  beginUserAction();
  try {
    const att = await attachUrlRequest(cleanUrl, {
      projectId: slotKey.startsWith('proj-direct:') ? slotKey.slice('proj-direct:'.length) : projectId,
      branch: effectiveBranch,
      captureScreenshot: wantShot,
    });
    if (slotKey.startsWith('proj-direct:')) {
      const pid = slotKey.slice('proj-direct:'.length);
      if (state.openProjectId === pid) await openProjectDrawer(pid);
    } else {
      const next = [...getPendingUploads(slotKey), att];
      setPendingUploads(slotKey, next);
    }
    showToast(
      `Attached "${att.name}" (${att.renderMode}${att.screenshotUrl ? ' + screenshot' : ''}).`,
      { kind: att.renderMode === 'js-shell' && !att.screenshotUrl ? 'warn' : 'go', title: 'URL Attached' },
    );
  } catch (err) {
    showToast(err.message || 'Could not attach URL', { kind: 'error', title: 'Attach URL' });
  } finally {
    endUserAction();
  }
}

async function uploadImageFilesForSlot(slotKey, files, { projectId = '' } = {}) {
  if (IS_STATIC) return;
  const mediaFiles = [...(files || [])].filter(isSupportedUploadFile);
  if (!mediaFiles.length) return;
  beginUserAction();
  try {
    const uploaded = [];
    for (const f of mediaFiles.slice(0, 8)) {
      const img = await uploadImageFile(f, { projectId });
      uploaded.push(img);
    }
    const next = [...getPendingUploads(slotKey), ...uploaded];
    setPendingUploads(slotKey, next);
  } catch (err) {
    showToast(err.message || 'File upload failed', { kind: 'error', title: 'File upload' });
  } finally {
    endUserAction();
  }
}

let lightboxRawMd = '';
let lightboxMdRawMode = false;
let lightboxUrlCtx = null; // { sourceUrl, name, screenshotUrl, showingShot }

async function openImageLightbox(url, name = 'File', caption = '', mediaType = '', { sourceUrl = '', screenshotUrl = '' } = {}) {
  const box = document.getElementById('image-lightbox');
  const img = document.getElementById('lightbox-img');
  const pdf = document.getElementById('lightbox-pdf');
  const mdEl = document.getElementById('lightbox-md');
  const mdToggle = document.getElementById('lightbox-md-toggle');
  const shotToggle = document.getElementById('lightbox-shot-toggle');
  const srcLink = document.getElementById('lightbox-source-link');
  const radarBtn = document.getElementById('lightbox-add-radar');
  const nameEl = document.getElementById('lightbox-name');
  const capEl = document.getElementById('lightbox-caption');
  const openEl = document.getElementById('lightbox-open');
  const dlEl = document.getElementById('lightbox-download');
  if (!box) return;

  const mt = mediaType || detectMediaType({ url, name, sourceUrl });
  if (nameEl) nameEl.textContent = name || 'File';
  if (capEl) capEl.textContent = caption || '';
  if (openEl) openEl.href = url;
  if (dlEl) {
    dlEl.href = url;
    dlEl.setAttribute('download', name || 'file');
  }
  if (img) { img.hidden = true; img.removeAttribute('src'); }
  if (pdf) { pdf.hidden = true; pdf.removeAttribute('src'); }
  if (mdEl) { mdEl.hidden = true; mdEl.innerHTML = ''; }
  if (mdToggle) mdToggle.hidden = true;
  if (shotToggle) shotToggle.hidden = true;
  if (srcLink) { srcLink.hidden = true; srcLink.href = '#'; }
  if (radarBtn) radarBtn.hidden = true;
  lightboxRawMd = '';
  lightboxMdRawMode = false;
  lightboxUrlCtx = sourceUrl ? { sourceUrl, name, screenshotUrl, showingShot: false } : null;

  if (sourceUrl && srcLink) {
    srcLink.href = safeHref(sourceUrl);
    srcLink.hidden = false;
  }
  if (sourceUrl && radarBtn && !IS_STATIC) {
    radarBtn.hidden = false;
  }

  if (mt === 'pdf' && pdf) {
    pdf.src = url;
    pdf.hidden = false;
  } else if ((mt === 'markdown' || mt === 'url') && mdEl) {
    if (screenshotUrl && shotToggle) {
      shotToggle.hidden = false;
      shotToggle.textContent = 'Screenshot';
    }
    mdEl.innerHTML = '<div class="mono-muted">Loading snapshot…</div>';
    mdEl.hidden = false;
    box.hidden = false;
    try {
      const r = await fetch(url);
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      lightboxRawMd = await r.text();
      mdEl.innerHTML = renderSimpleMarkdown(lightboxRawMd);
      if (mdToggle) {
        mdToggle.hidden = false;
        mdToggle.textContent = 'Raw .md';
      }
    } catch (err) {
      mdEl.innerHTML = `<div class="mono-muted">Could not load document: ${esc(err.message)}</div>`;
    }
    return;
  } else if (img) {
    img.src = url;
    img.alt = caption || name;
    img.hidden = false;
  }
  box.hidden = false;
}

function closeImageLightbox() {
  const box = document.getElementById('image-lightbox');
  const img = document.getElementById('lightbox-img');
  const pdf = document.getElementById('lightbox-pdf');
  const mdEl = document.getElementById('lightbox-md');
  const mdToggle = document.getElementById('lightbox-md-toggle');
  const shotToggle = document.getElementById('lightbox-shot-toggle');
  const srcLink = document.getElementById('lightbox-source-link');
  const radarBtn = document.getElementById('lightbox-add-radar');
  if (box) box.hidden = true;
  if (img) { img.hidden = true; img.removeAttribute('src'); }
  if (pdf) { pdf.hidden = true; pdf.removeAttribute('src'); }
  if (mdEl) { mdEl.hidden = true; mdEl.innerHTML = ''; }
  if (mdToggle) mdToggle.hidden = true;
  if (shotToggle) shotToggle.hidden = true;
  if (srcLink) srcLink.hidden = true;
  if (radarBtn) radarBtn.hidden = true;
  lightboxRawMd = '';
  lightboxMdRawMode = false;
  lightboxUrlCtx = null;
}

function isProjectDone(p) {
  if (!p) return false;
  if (p.status === 'completed') return true;
  if (p.cadence === 'long_term' || p.status === 'watching') return false;
  const lp = p.workingLoop || [];
  return lp.length > 0 && lp.every((s) => s.status === 'done') && p.status !== 'cancelled';
}

function isProjectRunning(p) {
  if (!p) return false;
  const live = state.data?.liveRunner?.projects?.[p.id];
  return live?.state === 'running' || (p.workingLoop || []).some((s) => s.status === 'running');
}

function projectListRank(p) {
  if (isProjectRunning(p)) return 0;
  if (p.status === 'active' && !isProjectDone(p)) return 1;
  if (p.status === 'on_hold') return 2;
  if (p.status === 'watching') return 3;
  if (isProjectDone(p)) return 4;
  return 5;
}

function sortProjectsRunningFirst(list) {
  return [...(list || [])].sort((a, b) => projectListRank(a) - projectListRank(b));
}

function isLongTermProject(p) {
  return Boolean(p && (p.cadence === 'long_term' || p.status === 'watching'));
}

function daysUntilIso(isoDate) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(isoDate || ''))) return null;
  const todayStr = new Date().toISOString().slice(0, 10);
  const diffMs = Date.parse(`${isoDate}T00:00:00Z`) - Date.parse(`${todayStr}T00:00:00Z`);
  return Math.round(diffMs / 86400000);
}

function formatWatchTrigger(p) {
  const w = p.watch || {};
  const due = Boolean(p.watchDue);
  if (p.status === 'active') {
    const num = (p.checkIns || []).length + 1;
    return { badge: `Awake · Check-In #${num}`, cls: 'go', sub: 'Queued in Active Projects — press GO to run' };
  }
  if (due) {
    return { badge: 'Due now', cls: 'warn', sub: `Check-in due ${w.nextCheckAt}${w.triggerCondition ? ` · ${w.triggerCondition}` : ''}` };
  }
  if (w.nextCheckAt) {
    const days = daysUntilIso(w.nextCheckAt);
    const rel = days === 0 ? 'today' : days === 1 ? 'tomorrow' : days > 1 ? `in ${days}d` : `${Math.abs(days)}d overdue`;
    const cad = w.triggerType === 'cadence' && w.intervalDays ? ` · every ${w.intervalDays}d` : '';
    return {
      badge: `${w.nextCheckAt} (${rel})`,
      cls: 'info',
      sub: `${w.triggerCondition || 'Scheduled check-in'}${cad}`,
    };
  }
  return {
    badge: 'Event · Manual wake',
    cls: 'info',
    sub: w.triggerCondition || 'Wake whenever a real-world milestone or new model lands',
  };
}

function renderWatchCard(p) {
  const w = p.watch || {};
  const trig = formatWatchTrigger(p);
  const checkIns = p.checkIns || [];
  const metrics = (w.metrics || []).slice(0, 3);
  const lastDelta = w.lastDelta || checkIns[checkIns.length - 1]?.delta || p.summary || '';
  const isAwake = p.status === 'active';
  return `
    <div class="watch-card ${p.watchDue ? 'is-due' : isAwake ? 'is-awake' : ''}">
      <div class="proj-meta-row">
        <div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap;">
          <span class="chip">${esc(p.branch)}</span>
          <span class="chip ${trig.cls}">${esc(trig.badge)}</span>
          <span class="mono-muted">${checkIns.length} check-in${checkIns.length === 1 ? '' : 's'} · 0 tok idle</span>
        </div>
      </div>
      <button class="proj-clickable" data-open-project="${esc(p.id)}">
        <div class="proj-title">${esc(p.title)}</div>
        ${lastDelta ? `<div class="idea-plan">${esc(lastDelta)}</div>` : ''}
      </button>
      ${
        metrics.length
          ? `<div class="watch-metrics">${metrics
              .map((m) => `<span class="watch-metric-pill">${esc(m.label)}: <strong>${esc(m.value)}</strong></span>`)
              .join('')}</div>`
          : ''
      }
      <div class="proj-foot-row">
        <span class="mono-muted">${esc(trig.sub.slice(0, 74))}</span>
        <div class="idea-actions">
          ${
            !isAwake && !IS_STATIC
              ? `<button class="mini-action approve" data-watch-wake="${esc(p.id)}">Wake Check-In</button>`
              : ''
          }
          ${
            !isAwake && !IS_STATIC && (p.watchDue || w.nextCheckAt)
              ? `<button class="mini-action" data-watch-snooze="${esc(p.id)}" data-snooze-days="30">Snooze 30d</button>`
              : ''
          }
          <button class="mini-action pursue" data-open-project="${esc(p.id)}">Timeline →</button>
        </div>
      </div>
    </div>`;
}

function renderBranchWatches(dept) {
  const watches = (dept?.projects || []).filter(
    (p) => isLongTermProject(p) && p.status !== 'cancelled' && p.status !== 'completed',
  );
  if (!watches.length) return '';
  const dueCount = watches.filter((p) => p.watchDue).length;
  return `
    <section class="watch-strip">
      <div class="widget-head">
        <div>
          <h2 class="widget-title">Long-Term Watches (${watches.length})</h2>
          <div class="mono-muted" style="margin-top:2px;">Sleeping at 0 tokens between check-ins · excluded from weekly scatter${dueCount ? ` · ${dueCount} due now` : ''}</div>
        </div>
      </div>
      <div class="watch-grid">
        ${watches.map(renderWatchCard).join('')}
      </div>
    </section>`;
}

function collectPastPurposes(projects, preferred = '') {
  const counts = new Map();
  const seenLower = new Map();
  const addPurpose = (raw, weight = 1) => {
    const val = String(raw || '').trim();
    if (!val || val.toLowerCase() === 'uncategorized') return;
    const low = val.toLowerCase();
    const canonical = seenLower.get(low) || val;
    seenLower.set(low, canonical);
    counts.set(canonical, (counts.get(canonical) || 0) + weight);
  };
  for (const wp of state.data?.weeks?.currentWeek?.purposes || []) {
    addPurpose(wp?.text, 3);
  }
  for (const aw of state.data?.weeks?.archive || []) {
    for (const wp of aw?.purposes || []) addPurpose(wp?.text, 1);
  }
  for (const p of projects || []) {
    addPurpose(p.purpose, 1);
  }
  const list = [...counts.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .map(([name]) => name);
  const pref = String(preferred || '').trim();
  if (pref && list.includes(pref)) {
    return [pref, ...list.filter((x) => x !== pref)];
  }
  return list;
}

function renderPurposePicks(purposes, targetInputId, currentVal = '') {
  if (!purposes.length) return '';
  const cur = String(currentVal || '').trim().toLowerCase();
  return purposes
    .slice(0, 12)
    .map(
      (name) =>
        `<button type="button" class="purpose-pick-btn ${name.toLowerCase() === cur ? 'active' : ''}" data-pick-purpose="${esc(name)}" data-purpose-target="${esc(targetInputId)}">${esc(name)}</button>`,
    )
    .join('');
}

function syncPurposeDatalist(projects) {
  const dl = document.getElementById('purpose-options');
  if (!dl) return;
  const purposes = collectPastPurposes(projects);
  dl.innerHTML = purposes.map((p) => `<option value="${esc(p)}"></option>`).join('');
}

function buildLineageMap(projects) {
  const list = projects || [];
  const byId = new Map(list.map((p) => [p.id, p]));
  const rootOf = (proj) => {
    const seen = new Set([proj.id]);
    let cur = proj;
    while (cur) {
      const parentId = cur.origin?.projectId;
      if (!parentId || seen.has(parentId)) break;
      seen.add(parentId);
      const parent = byId.get(parentId);
      if (!parent) return parentId;
      cur = parent;
    }
    return cur.seriesRootId && byId.has(cur.seriesRootId) ? cur.seriesRootId : cur.id;
  };

  const families = new Map();
  for (const p of list) {
    if (p.status === 'cancelled') continue;
    const rId = rootOf(p);
    if (!families.has(rId)) families.set(rId, []);
    families.get(rId).push(p);
  }

  const infoById = new Map();
  for (const [rId, members] of families.entries()) {
    if (members.length < 2) continue;
    const dateKey = (p) => String(p.createdAt || p.origin?.at || '9999-99-99').slice(0, 10);
    const sortStamp = (p) => String(p.origin?.at || `${p.createdAt || '9999-99-99'}T00:00:00Z`);
    const sorted = [...members].sort((a, b) => {
      if (a.id === rId) return -1;
      if (b.id === rId) return 1;
      const dCmp = dateKey(a).localeCompare(dateKey(b));
      if (dCmp !== 0) return dCmp;
      const tCmp = sortStamp(a).localeCompare(sortStamp(b));
      if (tCmp !== 0) return tCmp;
      return a.id.localeCompare(b.id);
    });
    const stepIndex = new Map(sorted.map((p, idx) => [p.id, idx + 1]));
    const rootProj = byId.get(rId) || sorted[0];
    const dates = sorted.map((p) => p.completedAt || p.createdAt).filter(Boolean).sort();
    const startDates = sorted.map((p) => p.createdAt).filter(Boolean).sort();
    const dateStart = startDates[0] || '';
    const dateEnd = dates[dates.length - 1] || dateStart;
    const dateRange = dateStart && dateEnd && dateStart !== dateEnd ? `${dateStart} → ${dateEnd}` : dateStart;

    for (const p of sorted) {
      const parentId = p.origin?.projectId || null;
      infoById.set(p.id, {
        rootId: rId,
        rootTitle: rootProj?.title || p.origin?.title || p.title,
        stepNum: stepIndex.get(p.id),
        total: sorted.length,
        parentId,
        parentStepNum: parentId ? stepIndex.get(parentId) || null : null,
        parentTitle: parentId ? (byId.get(parentId)?.title || p.origin?.title || '') : '',
        dateStart,
        dateEnd,
        dateRange,
        members: sorted.map((m) => ({
          project: m,
          stepNum: stepIndex.get(m.id),
          parentStepNum: m.origin?.projectId ? stepIndex.get(m.origin.projectId) || null : null,
        })),
      });
    }
  }
  return infoById;
}

let officeFetchSeq = 0;
let officePollController = null;
let officePollInFlight = false;
let lastOfficeFingerprint = '';
let activeMutations = 0;

function cancelBackgroundPoll() {
  officeFetchSeq += 1;
  if (officePollController) {
    try { officePollController.abort(); } catch { /* ignore */ }
    officePollController = null;
  }
  officePollInFlight = false;
}

function beginUserAction() {
  activeMutations += 1;
  cancelBackgroundPoll();
}

function endUserAction() {
  activeMutations = Math.max(0, activeMutations - 1);
}

function hasDirtyDrafts(root) {
  if (!root) return false;
  const draftSelectors = [
    '#idea-text-input',
    '#idea-desc-input',
    '[data-desk-note-for]',
    '#close-week-reflection',
    '#close-week-next-headline',
    '#ghost-name-input',
    '#ghost-spec-input',
    '#watch-wake-focus',
    '#lead-chat-input',
    '#source-url-input',
    '#source-watch-input',
    '[data-source-delta-input]',
    '[data-source-hunch]',
    '[data-url-input-slot]',
    '[data-req-search]',
    '[data-week-purpose-input]',
  ];
  for (const sel of draftSelectors) {
    for (const el of root.querySelectorAll(sel)) {
      if (String(el.value || '').trim().length > 0) return true;
    }
  }
  return false;
}

function isUserInteracting(root) {
  if (!root) return false;
  const active = document.activeElement;
  if (active && root.contains(active) && ['INPUT', 'TEXTAREA', 'SELECT'].includes(active.tagName)) {
    return true;
  }
  if (hasDirtyDrafts(root)) return true;
  if (pendingUploads.size > 0) return true;
  if (root.querySelector('[data-armed="1"]')) return true;
  if (root.querySelector('details[open] form')) return true;
  return false;
}

function captureViewDrafts(root) {
  const drafts = [];
  if (!root) return drafts;
  const byId = [
    'idea-text-input',
    'idea-desc-input',
    'idea-branch-input',
    'close-week-reflection',
    'close-week-next-headline',
    'ghost-name-input',
    'ghost-spec-input',
  ];
  for (const id of byId) {
    const el = root.querySelector(`#${id}`);
    if (el && (el.tagName === 'SELECT' || String(el.value || '').length > 0)) {
      drafts.push({ selector: `#${id}`, prop: 'value', val: el.value });
    }
  }
  for (const el of root.querySelectorAll('[data-desk-note-for]')) {
    if (el.value) drafts.push({ selector: `[data-desk-note-for="${CSS.escape(el.dataset.deskNoteFor)}"]`, prop: 'value', val: el.value });
  }
  for (const el of root.querySelectorAll('[data-desk-branch-for]')) {
    if (el.value) drafts.push({ selector: `[data-desk-branch-for="${CSS.escape(el.dataset.deskBranchFor)}"]`, prop: 'value', val: el.value });
  }
  for (const el of root.querySelectorAll('[data-desk-new-root-for]')) {
    if (el.checked) drafts.push({ selector: `[data-desk-new-root-for="${CSS.escape(el.dataset.deskNewRootFor)}"]`, prop: 'checked', val: true });
  }
  return drafts;
}

function restoreViewDrafts(root, drafts) {
  if (!root || !drafts?.length) return;
  for (const d of drafts) {
    const el = root.querySelector(d.selector);
    if (!el) continue;
    el[d.prop] = d.val;
    if (el.classList?.contains('smart-textarea')) autoSizeTextarea(el);
  }
}

function patchLiveIndicatorsOnly() {
  const d = state.data;
  if (!d) return;
  renderMasthead();
  const rt = d.runtime || {};
  const liveRunner = d.liveRunner || {};
  const ledger = d.tokenLedger || {};
  const isRunning = Boolean(liveRunner.runningGlobal || rt.running);
  const wipMax = d.methodology?.maxActiveProjects || 3;
  const dot = document.querySelector('.go-state-dot');
  if (dot) dot.classList.toggle('running', isRunning);
  const statusEl = document.querySelector('.go-bar-status');
  if (statusEl) statusEl.textContent = `${isRunning ? 'Running' : 'Standby'} · ${fmtNum(d.runPlan?.length || 0)} ready · up to ${wipMax} branches`;
  const noteEl = document.querySelector('.go-bar-note');
  if (noteEl) noteEl.textContent = rt.lastActionNote || '';
  const sessionTok = ledger.sessionTokens ?? liveRunner.sessionTokensUsed ?? rt.sessionTokensUsed ?? 0;
  const sessionWeighted = ledger.sessionWeightedTokens ?? liveRunner.sessionWeightedTokensUsed ?? rt.sessionWeightedTokensUsed ?? sessionTok;
  const todayTok = ledger.todayTokens ?? sessionTok;
  const weekTok = ledger.weekTokens ?? todayTok;
  const capTok = state.appetiteTokens === '0' ? 0 : Number(state.appetiteTokens) || liveRunner.appetite?.maxTokens || 2000000;
  const capPct = capTok > 0 ? Math.min(100, Math.round((sessionWeighted / capTok) * 100)) : 0;
  const meterTop = document.querySelector('.token-meter-top');
  if (meterTop) {
    meterTop.innerHTML = `<span>Run <strong>${fmtTok(sessionWeighted)}</strong>${capTok > 0 ? ` / ${fmtTok(capTok)} w-tok` : ' w-tok (no cap)'}</span><span>Today <strong>${fmtTok(todayTok)}</strong></span><span>7d <strong>${fmtTok(weekTok)}</strong></span>`;
  }
  const meterFill = document.querySelector('.token-meter-fill');
  if (meterFill) meterFill.style.width = `${capPct}%`;
}

async function fetchWithRetry(url, { signal = null, retries = 2, baseDelayMs = 650, timeoutMs = 20000 } = {}) {
  let lastErr;
  for (let attempt = 0; attempt <= retries; attempt++) {
    const attemptCtrl = new AbortController();
    const timer = timeoutMs > 0 ? setTimeout(() => attemptCtrl.abort(new Error('Request timed out')), timeoutMs) : null;
    const onParentAbort = () => attemptCtrl.abort(signal?.reason);
    if (signal) {
      if (signal.aborted) {
        if (timer) clearTimeout(timer);
        const abortErr = new Error('Aborted');
        abortErr.name = 'AbortError';
        throw abortErr;
      }
      signal.addEventListener('abort', onParentAbort, { once: true });
    }
    try {
      const res = await fetch(url, { signal: attemptCtrl.signal, cache: 'no-store' });
      if (res.ok || (res.status >= 400 && res.status < 500)) return res;
      lastErr = new Error(`HTTP ${res.status}`);
    } catch (err) {
      if (signal?.aborted) throw err;
      lastErr = err?.name === 'AbortError' ? new Error('Connection timed out') : err;
    } finally {
      if (timer) clearTimeout(timer);
      if (signal) signal.removeEventListener('abort', onParentAbort);
    }
    if (attempt < retries) {
      await new Promise((r) => setTimeout(r, baseDelayMs * (attempt + 1)));
    }
  }
  throw lastErr || new Error('Failed to fetch');
}

let officeLoadFailed = false;

function ensureHomeContainers() {
  const vh = document.getElementById('view-home');
  if (!vh) return null;
  if (!document.getElementById('return') || !document.getElementById('home-work')) {
    vh.innerHTML = '<div id="return"></div><div id="home-work"></div>';
  }
  return vh;
}

function renderOfficeConnectionError(err) {
  officeLoadFailed = true;
  ensureHomeContainers();
  const host = location.hostname || 'NE·ONE';
  const isTailscale = /\.ts\.net$|^100\./.test(host);
  const hw = document.getElementById('home-work');
  if (!hw) return;
  hw.innerHTML = `
    <div class="panel" style="max-width:560px;margin:24px auto;padding:20px;">
      <div style="font-weight:700;font-size:1.05rem;margin-bottom:8px;">Cannot reach NE·ONE right now</div>
      <div class="mono-muted" style="margin-bottom:12px;">${esc(err?.message || 'Network error')} · <code>${esc(host)}</code></div>
      <p style="margin:0 0 14px;line-height:1.5;">
        ${isTailscale
          ? 'On mobile, this almost always means <strong>Tailscale VPN</strong> was paused or put to sleep by Android. Open Tailscale to confirm it is connected, then switch back — NE·ONE will reconnect automatically.'
          : 'Check your network connection or whether the NE·ONE server is running, then retry.'}
      </p>
      <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;">
        <button type="button" class="mini-action approve" id="btn-retry-office">Retry now ↻</button>
        <span class="mono-muted" id="retry-office-status">Auto-retrying when connection returns…</span>
      </div>
    </div>
  `;
  const btn = document.getElementById('btn-retry-office');
  if (btn) {
    btn.addEventListener('click', () => {
      btn.disabled = true;
      btn.textContent = 'Reconnecting…';
      bootOffice();
    });
  }
}

async function fetchOffice({ polling = false } = {}) {
  if (polling) {
    if (officePollInFlight || activeMutations > 0) return;
    officePollInFlight = true;
  } else {
    cancelBackgroundPoll();
  }
  const mySeq = ++officeFetchSeq;
  const controller = polling ? new AbortController() : null;
  if (polling) officePollController = controller;
  const signal = controller?.signal;

  try {
    if (!IS_STATIC && !polling && ['localhost', '127.0.0.1'].includes(location.hostname)) {
      try {
        const index = await fetch('/room-links.json', { cache: 'no-cache' });
        if (index.ok) roomLinks = await index.json();
      } catch { /* The optional local index can be offline. */ }
    }
    const officeUrl = IS_STATIC ? './data/office.json' : `/api/office?public=${state.publicMode ? '1' : '0'}`;
    const res = await fetchWithRetry(officeUrl, {
      signal,
      retries: polling ? 0 : 2,
      baseDelayMs: 700,
      timeoutMs: polling ? 15000 : 22000,
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const nextData = await res.json();
    officeLoadFailed = false;
    ensureHomeContainers();
    if (IS_STATIC && state.replays.length === 0) {
      try {
        const rr = await fetch('./data/replays.json');
        if (rr.ok) {
          const rj = await rr.json();
          state.replays = Array.isArray(rj.replays) ? rj.replays : [];
        }
      } catch { /* replays optional */ }
    }
    if (mySeq !== officeFetchSeq) return; // Stale response: discard so newer user actions are never reverted

    const fingerprint = JSON.stringify({ ...nextData, generatedAt: null });
    state.data = nextData;
    syncPurposeDatalist(state.data.projects || []);

    if (polling && fingerprint === lastOfficeFingerprint) return;
    lastOfficeFingerprint = fingerprint;

    const modalOpen = !document.getElementById('intake-modal')?.hidden || !document.getElementById('focus-modal')?.hidden || !document.getElementById('program-modal')?.hidden;
    const activeViewEl = document.getElementById(`view-${state.view}`);
    if (polling && (modalOpen || state.publicConfirmArmed || isUserInteracting(activeViewEl))) {
      patchLiveIndicatorsOnly();
      return;
    }

    const drafts = captureViewDrafts(activeViewEl);
    renderAll();
    restoreViewDrafts(document.getElementById(`view-${state.view}`), drafts);
  } catch (err) {
    if (err?.name === 'AbortError') return;
    throw err;
  } finally {
    if (polling) {
      if (officePollController === controller) officePollController = null;
      officePollInFlight = false;
    }
  }
}

function renderMasthead() {
  const d = state.data;
  if (d) {
    document.getElementById('company-name').textContent = d.company?.name || 'NE·ONE';
    const openDesk = d.desk?.openCount ?? 0;
    document.getElementById('nav-desk-count').textContent = String(openDesk);
    const mobDesk = document.getElementById('mobile-desk-count');
    if (mobDesk) {
      mobDesk.textContent = String(openDesk);
      mobDesk.hidden = openDesk === 0;
    }
  }
  const themeMeta = document.getElementById('meta-theme-color');
  if (themeMeta) {
    const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
    themeMeta.setAttribute('content', isDark ? '#151412' : '#f5f2eb');
  }

  const pubBtn = document.getElementById('btn-public');
  if (IS_STATIC) {
    pubBtn.className = 'pill-btn public-on';
    const synced = (d?.showcase?.lastActivityAt || d?.generatedAt || '').slice(0, 10);
    document.getElementById('public-label').textContent = synced ? `Viewing Only · ${synced}` : 'Viewing Only';
    pubBtn.title = 'Static public showcase for viewing only — not the live interactive NE·ONE app';
  } else if (state.publicMode && state.publicConfirmArmed) {
    pubBtn.className = 'pill-btn public-off';
    document.getElementById('public-label').textContent = 'Confirm Local Full?';
    pubBtn.title = 'Click again within 5s to unmask local paths and private items';
  } else {
    pubBtn.className = `pill-btn ${state.publicMode ? 'public-on' : 'public-off'}`;
    document.getElementById('public-label').textContent = state.publicMode ? 'Public Safe' : 'Local Full';
    pubBtn.title = 'Toggle Public Safe / Local Full mode';
  }
}

function renderRostockWidget(lab) {
  const exp6 = (lab.experiments || []).find((e) => e.number === 6);
  if (!exp6) return '';

  const findBase = (needle) => (exp6.baselines || []).find((b) => b.name.toLowerCase().includes(needle))?.right;
  const findRun = (variant, prompt) => (exp6.runs || []).find((r) => r.variant === variant && r.prompt === prompt);
  const sumCost = (variant) => {
    const micros = (exp6.runs || [])
      .filter((r) => r.variant === variant && typeof r.costUsdMicros === 'number')
      .reduce((acc, r) => acc + r.costUsdMicros, 0);
    return micros > 0 ? fmtUsdFromMicros(micros) : 'api';
  };

  const rows = [
    { label: 'Category Lookup', sub: 'rule', random: findBase('lookup, random') ?? 18, hard: findBase('lookup, hard') ?? 0, isBaseline: true },
    { label: 'Geo kNN-3', sub: 'zero-LLM', random: findBase('knn-3, random') ?? 19, hard: findBase('knn-3, hard') ?? 9, isBaseline: true },
    {
      label: 'Claude Sonnet 5.5',
      sub: sumCost('sonnet'),
      random: findRun('sonnet', 'random-set')?.measures?.right?.right ?? 14,
      hard: findRun('sonnet', 'hard-set')?.measures?.right?.right ?? 10,
      isBaseline: false,
    },
    {
      label: 'Claude Opus 5.5',
      sub: sumCost('opus'),
      random: findRun('opus', 'random-set')?.measures?.right?.right ?? 19,
      hard: findRun('opus', 'hard-set')?.measures?.right?.right ?? 9,
      isBaseline: false,
    },
  ];

  return `
    <button class="bench-box" data-open-type="experiment" data-open-id="${esc(exp6.id)}">
      <div class="bench-head">
        <span class="bench-title">Exp 6 · Rostock Civic Ticket Routing (33 offices, CC0 data)</span>
        <span class="chip info">Probe</span>
      </div>
      <p class="bench-takeaway">
        A 30-line geographic baseline (<strong>kNN-3</strong>) tied <strong>Opus 5.5</strong> without reading a single word of citizen text.
      </p>
      <div class="bar-rows">
        ${rows
          .map(
            (r) => `
          <div class="bar-row">
            <div class="bar-label">${esc(r.label)} <small>${esc(r.sub)}</small></div>
            <div class="bar-tracks">
              <div class="bar-track"><div class="bar-fill random" style="width:${(r.random / 20) * 100}%"></div></div>
              <div class="bar-track"><div class="bar-fill ${r.isBaseline ? 'baseline' : 'hard'}" style="width:${(r.hard / 20) * 100}%"></div></div>
            </div>
            <div class="bar-nums">${r.random}/20 rnd · ${r.hard}/20 hrd</div>
          </div>`,
          )
          .join('')}
      </div>
      <div class="bar-legend">
        <span><span class="legend-dot" style="background:var(--info-ink);opacity:0.78"></span>Random 20</span>
        <span><span class="legend-dot" style="background:var(--warn-ink)"></span>Hard 20 (Baseline)</span>
        <span><span class="legend-dot" style="background:var(--go-ink)"></span>Hard 20 (LLM)</span>
      </div>
    </button>
  `;
}

function renderProjectCard(p) {
  const live = state.data?.liveRunner?.projects?.[p.id];
  const isPaused = Boolean(live?.paused);
  const isRunning = live?.state === 'running';
  const loop = p.workingLoop || [];
  const doneSteps = loop.filter((s) => s.status === 'done').length;
  const activeAgent = (live?.agents || [])[0];
  const isCompleted = isProjectDone(p);
  const allProjects = state.data?.projects || [];
  const lineage = buildLineageMap(allProjects).get(p.id);
  const unmetDeps = (p.dependsOn || [])
    .map((depId) => allProjects.find((x) => x.id === depId))
    .filter((x) => x && !isProjectDone(x));
  const linkCount = new Set([...(p.dependsOn || []), ...(p.linkedProjects || [])]).size;
  const modelName = p.modelProfile === 'largeScale'
    ? state.data?.models?.largeScale || 'claude-sonnet-5-5'
    : state.data?.models?.defaultWorker || 'claude-opus-5-6';

  return `
    <div class="proj-card status-${esc(isCompleted ? 'completed' : p.status)}">
      <div class="proj-meta-row">
        <div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap;">
          <span class="chip">${esc(p.branch)}</span>
          ${isLongTermProject(p) ? `<span class="chip info">Long-Term</span>` : ''}
          <span class="mono-muted">${esc(p.purpose || goalLabel(p.branch, p.goalId))}</span>
          ${lineage ? `<span class="lineage-pill" title="Series starting ${esc(lineage.dateStart)}: ${esc(lineage.rootTitle)}">Series #${lineage.stepNum}/${lineage.total}${lineage.dateRange ? ` · ${esc(lineage.dateRange)}` : ''}</span>` : ''}
          ${linkCount > 0 ? `<span class="mono-muted" title="Connected across projects">⛓ ${linkCount}</span>` : ''}
          ${
            isCompleted
              ? `<span class="chip go">Completed ✓</span>`
              : isRunning
                ? `<span class="chip info">Running ●</span>`
                : unmetDeps.length > 0
                  ? `<span class="chip warn" title="Waiting on ${esc(unmetDeps.map((u) => u.title).join(', '))}">Waiting on ${esc(unmetDeps[0].branch.toUpperCase())}</span>`
                  : isPaused
                    ? `<span class="chip warn">Paused</span>`
                    : ''
          }
        </div>
        ${
          !IS_STATIC
            ? `<div class="status-seg" role="group" aria-label="Project status">
                <button class="seg-btn ${p.status === 'active' ? 'on-active' : ''}" data-proj-id="${esc(p.id)}" data-proj-status="active">Active</button>
                <button class="seg-btn ${p.status === 'on_hold' ? 'on-hold' : ''}" data-proj-id="${esc(p.id)}" data-proj-status="on_hold">On Hold</button>
                <button class="seg-btn ${p.status === 'cancelled' ? 'on-cancel' : ''}" data-proj-id="${esc(p.id)}" data-proj-status="cancelled">Cancel</button>
              </div>`
            : ''
        }
      </div>
      <button class="proj-clickable" data-open-project="${esc(p.id)}">
        <div class="proj-title">${esc(p.title)}</div>
        ${lineage?.parentTitle ? `<div class="lineage-sub">↳ Follows #${lineage.parentStepNum || '?'} · ${esc(lineage.parentTitle.slice(0, 72))}${p.createdAt ? ` · ${esc(p.createdAt)}` : ''}</div>` : ''}
        ${p.summary ? `<div class="idea-plan">${esc(p.summary)}</div>` : ''}
      </button>
      ${
        !IS_STATIC && !state.publicMode && Array.isArray(p.targetRequirements) && p.targetRequirements.length
          ? `<div class="req-pill-row" title="Linked Compressed Requirements (:4335 — hidden in Public Safe)">
              ${p.targetRequirements
                .slice(0, 8)
                .map(
                  (r) =>
                    `<span class="req-pill" title="${esc(r.label || r.id)}${r.jobCount ? ` · ${r.jobCount} jobs (${r.unresolvedCount ?? 0} unresolved)` : ''}">${esc(r.id || r.label)}</span>`,
                )
                .join('')}
              ${p.targetRequirements.length > 8 ? `<span class="mono-muted">+${p.targetRequirements.length - 8}</span>` : ''}
            </div>`
          : ''
      }
      <div class="proj-foot-row">
        <span class="mono-muted">
          ${loop.length ? `${doneSteps}/${loop.length} steps` : 'No loop yet'} · ${esc(modelName.replace('claude-', ''))}
          ${(state.data?.tokenLedger?.byProject?.[p.id] || 0) > 0 ? ` · ${fmtTok(state.data.tokenLedger.byProject[p.id])} tok` : ''}
          ${activeAgent ? ` · ${esc(activeAgent.currentAction.slice(0, 44))}` : ''}
        </span>
        <div class="idea-actions">
          ${
            !IS_STATIC && p.status === 'active'
              ? isPaused
                ? `<button class="mini-action approve" data-proj-resume="${esc(p.id)}">Resume</button>`
                : `<button class="mini-action" data-proj-pause="${esc(p.id)}">Pause</button>`
              : ''
          }
          <button class="mini-action pursue" data-open-project="${esc(p.id)}">${IS_STATIC ? 'Inspect Dossier →' : 'Inspect / Lead →'}</button>
        </div>
      </div>
    </div>
  `;
}

function renderPlateBar(dept) {
  if (!dept) return '';
  const liveProjects = state.data?.liveRunner?.projects || {};
  const openProjects = (dept.projects || []).filter((p) => p.status !== 'cancelled' && p.status !== 'watching' && !isProjectDone(p));
  const watchingCount = (dept.projects || []).filter((p) => p.status === 'watching').length;
  const activeList = sortProjectsRunningFirst(openProjects.filter((p) => p.status === 'active'));
  const holdList = openProjects.filter((p) => p.status === 'on_hold');

  const anyRunning = activeList.some((p) => liveProjects[p.id]?.state === 'running');
  const anyNeedsInput = activeList.some(
    (p) => liveProjects[p.id]?.state === 'needs_input' || (p.workingLoop || []).some((s) => s.status === 'needs_input'),
  );
  const anyBlocked = activeList.some(
    (p) => liveProjects[p.id]?.state === 'blocked' || (p.workingLoop || []).some((s) => s.status === 'blocked'),
  );

  const plateStatus = anyRunning
    ? 'Running'
    : anyNeedsInput
      ? 'needs_input'
      : anyBlocked
        ? 'blocked'
        : activeList.length > 0
          ? `Active (${activeList.length})`
          : holdList.length > 0
            ? `On Hold (${holdList.length})`
            : watchingCount > 0
              ? `Watching (${watchingCount})`
              : dept.plate?.status || 'Idle';

  const renderPlateItems = (items) =>
    `<div class="plate-list">${items
      .map((p) => {
        const lp = p.workingLoop || [];
        const done = lp.filter((s) => s.status === 'done').length;
        const lv = liveProjects[p.id];
        const dotCls = lv?.state === 'running' ? 'active' : p.status;
        const stepLabel = lv?.state === 'running' && lv.currentStepLabel ? ` · ${lv.currentStepLabel.slice(0, 32)}` : '';
        return `<button class="plate-item-btn" data-open-project="${esc(p.id)}" title="${esc(p.title)}">
          <span class="purpose-dot ${esc(dotCls)}"></span>
          <span class="plate-item-title">${esc(p.title)}</span>
          <span class="plate-item-meta">${lp.length ? `${done}/${lp.length}` : '0/0'}${esc(stepLabel)}</span>
        </button>`;
      })
      .join('')}</div>`;

  const nowHtml = activeList.length
    ? renderPlateItems(activeList)
    : `<div class="plate-col-text">${esc(dept.plate?.now || 'No active projects right now.')}</div>`;

  const nextHtml = holdList.length
    ? renderPlateItems(holdList)
    : `<div class="plate-col-text">${esc(dept.plate?.next || '—')}</div>`;

  return `
    <div class="plate-bar">
      <div>
        <div class="plate-col-label">Status</div>
        ${statusChip(plateStatus)}
      </div>
      <div>
        <div class="plate-col-label">On Their Plate Now${activeList.length > 1 ? ` (${activeList.length})` : ''}</div>
        ${nowHtml}
      </div>
      <div>
        <div class="plate-col-label">${holdList.length ? `On Hold / Up Next (${holdList.length})` : 'Up Next'}</div>
        ${nextHtml}
      </div>
    </div>
  `;
}

function fmtPurposeDate(iso) {
  const s = String(iso || '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  const dt = new Date(`${s}T12:00:00Z`);
  if (Number.isNaN(dt.getTime())) return s;
  return dt.toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
}

function todayLocalIso() {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function groupProjectsByPurpose(projects, weekPurposes = []) {
  const map = new Map();
  const keyByLower = new Map();
  for (const p of projects || []) {
    const key = (p.purpose || 'Uncategorized').trim();
    const low = key.toLowerCase();
    const canonical = keyByLower.get(low) || key;
    keyByLower.set(low, canonical);
    if (!map.has(canonical)) {
      map.set(canonical, { purpose: canonical, items: [], weekPurposeId: null, date: null, done: false });
    }
    map.get(canonical).items.push(p);
  }
  for (const wp of weekPurposes || []) {
    const key = String(wp?.text || '').trim();
    if (!key) continue;
    const low = key.toLowerCase();
    const canonical = keyByLower.get(low) || key;
    keyByLower.set(low, canonical);
    if (!map.has(canonical)) {
      map.set(canonical, {
        purpose: canonical,
        items: [],
        weekPurposeId: wp.id || null,
        date: wp.date || null,
        done: Boolean(wp.done),
      });
    } else {
      const entry = map.get(canonical);
      if (!entry.weekPurposeId) entry.weekPurposeId = wp.id || null;
      if (!entry.date && wp.date) entry.date = wp.date;
      if (entry.items.length === 0) entry.done = Boolean(wp.done);
    }
  }
  return [...map.values()]
    .map((entry) => ({
      ...entry,
      branches: [...new Set(entry.items.map((i) => i.branch))],
      isActive: entry.items.length > 0 || !entry.done,
    }))
    .sort((a, b) => {
      if (a.isActive !== b.isActive) return a.isActive ? -1 : 1;
      if (b.items.length !== a.items.length) return b.items.length - a.items.length;
      return String(b.date || '').localeCompare(String(a.date || ''));
    });
}

function scatterMeta(activePurposeCount) {
  if (activePurposeCount === 0) return { label: 'Quiet · 0 purposes', cls: 'info' };
  if (activePurposeCount <= 2) return { label: `Focused · ${activePurposeCount} purpose${activePurposeCount === 1 ? '' : 's'}`, cls: 'go' };
  if (activePurposeCount === 3) return { label: 'Stretched · 3 purposes', cls: 'warn' };
  return { label: `Scattered · ${activePurposeCount} purposes`, cls: 'nogo' };
}

function renderWeekPurposeForm(scope = 'home') {
  if (state.publicMode || IS_STATIC) return '';
  return `
    <form class="week-purpose-form" data-week-purpose-form="${esc(scope)}">
      <input
        type="text"
        class="idea-input week-purpose-text"
        data-week-purpose-input="${esc(scope)}"
        maxlength="140"
        list="purpose-options"
        placeholder="Add a purpose for this week…"
        aria-label="Add a purpose for this week"
        required
      >
      <input
        type="date"
        class="idea-select week-purpose-date"
        data-week-purpose-date="${esc(scope)}"
        value="${esc(todayLocalIso())}"
        aria-label="Purpose date"
        required
      >
      <button type="submit" class="btn-secondary week-purpose-add-btn">+ Add</button>
    </form>`;
}

function renderPurposeClusterList(clusters, allProjects, { editable = false } = {}) {
  if (!clusters.length) {
    return '<div class="mono-muted">No active purposes this week.</div>';
  }
  const byId = new Map((allProjects || []).map((p) => [p.id, p]));
  return `
    <div class="purpose-list">
      ${clusters
        .map(
          (c) => `
        <div class="purpose-cluster ${c.done && !c.items.length ? 'done' : ''}">
          <div class="purpose-head">
            <div class="purpose-title-wrap">
              ${
                editable && c.weekPurposeId
                  ? `<button type="button" class="purpose-check-btn ${c.done ? 'checked' : ''}" data-week-purpose-toggle="${esc(c.weekPurposeId)}" data-week-purpose-done="${c.done ? '1' : '0'}" title="${c.done ? 'Mark active' : 'Mark done'}">${c.done ? '✓' : '○'}</button>`
                  : ''
              }
              <strong class="purpose-name">${esc(c.purpose)}</strong>
              ${c.date ? `<span class="chip purpose-date-chip" title="${esc(c.date)}">${esc(fmtPurposeDate(c.date))}</span>` : ''}
            </div>
            <div class="purpose-week-actions">
              ${c.branches.map((b) => `<span class="chip">${esc(b)}</span>`).join('')}
              ${c.items.length ? `<span class="mono-muted">${c.items.length}</span>` : ''}
              ${
                editable && c.weekPurposeId
                  ? `<button type="button" class="mini-action" data-week-purpose-delete="${esc(c.weekPurposeId)}" title="Remove purpose from this week">×</button>`
                  : ''
              }
            </div>
          </div>
          ${
            c.items.length
              ? `<div class="purpose-items">
                  ${c.items
                    .map((p) => {
                      const deps = (p.dependsOn || []).map((id) => byId.get(id)).filter(Boolean);
                      return `
                    <button class="purpose-item-btn" data-open-project="${esc(p.id)}">
                      <span class="purpose-dot ${esc(p.status)}"></span>
                      <span class="purpose-item-title">${esc(p.title)}</span>
                      ${deps.length ? `<span class="mono-muted">↳ after ${esc(deps[0].branch.toUpperCase())}</span>` : ''}
                    </button>`;
                    })
                    .join('')}
                </div>`
              : ''
          }
        </div>`,
        )
        .join('')}
    </div>`;
}

function renderRunPlan(projects, plan) {
  const rows = plan.flatMap(entry => {
    const p = projects.find(p => p.id === entry.id);
    if (!p) return [];
    const step = p.workingLoop?.find(s => ['queued', 'pending'].includes(s.status));
    const requested = p.nextAction?.match(/save (?:a )?v(\d+)\b/i);
    const arena = state.data.departments.press?.inquiries?.find(i => i.id.startsWith('5443c235'));
    const stale = requested && /AutoResearch Arena/i.test(p.title) && arena?.answerVersion >= Number(requested[1]);
    return [`<div class="run-row">
      <span class="chip ${entry.next ? 'info' : ''}">${entry.next ? 'Next' : 'Later'} · ${esc(p.branch)}</span>
      <button class="run-title" data-open-project="${esc(p.id)}">${esc(p.title)}
        <small>${esc(step?.owner)} · ${esc(step?.label || p.nextAction)}</small>
        ${stale ? `<small class="version-warning">Review before running · Task requests v${Number(requested[1])}, Worldview has v${Number(arena.answerVersion)}. Later passes can still run this.</small>` : ''}
      </button>
      <button class="mini-action approve" data-only-step="${esc(entry.key)}">Run only this step</button>
    </div>`];
  });
  return `<section class="run-plan">
    <strong>${rows.length ? 'First pass' : 'Nothing ready to run'}</strong>
    <span class="mono-muted">${rows.length ? 'GO takes one step per branch. Later passes recheck the queue. Workers can edit their apps.' : 'Check the Desk and projects on hold.'}</span>
    ${rows.join('')}
  </section>`;
}

function renderReplicationTest(groups = 4) {
  const outcomes = 7 ** groups;
  const passes = outcomes - 7;
  return `<section class="run-plan experiment">
    <div class="mono-muted">PRESS × LAB &nbsp; / &nbsp; AutoResearch Arena · March checkup</div>
    <h2>Could random winners pass our replication test?</h2>
    <p>Our rule passes if no single framework wins every group. Imagine drawing a winner from seven equally likely frameworks for each group, independently, with no ties.</p>
    <div class="test-knobs">Groups ${[2,3,4,5].map(n => `<button class="mini-action ${groups === n ? 'approve' : ''}" aria-pressed="${groups === n}" data-groups="${n}">${n}${n === 4 ? ' · current rule' : ''}</button>`).join('')}</div>
    <div aria-live="polite"><strong class="test-result">${(100 * passes / outcomes).toFixed(2)}%</strong> pass by chance · ${fmtNum(passes)} of ${fmtNum(outcomes)} possible winner sequences</div>
    <p>Only seven clean sweeps fail. Adding groups makes this test easier. For a stronger check, freeze the original rankings and measure how closely a rerun matches them against shuffled rankings. This calculation tests the rule, not the paper.</p>
  </section>`;
}

// Keep the editor mounted during runner polling. Drafts stay in this browser
// until Deniz explicitly promotes one to the office's shared Ideas list.
function renderReturn(projects) {
  const box = document.getElementById('return');
  const cards = projects.filter(p => p.returnQuestion && p.status !== 'cancelled')
    .sort((a,b) => b.returnQuestion.at.localeCompare(a.returnQuestion.at));
  if (!cards.length) { box.replaceChildren(); delete box.dataset.key; return; }
  const key = p => 'neone.return.' + p.id + '.' + p.returnQuestion.at;
  const read = k => { try { return localStorage.getItem(k); } catch { return null; } };
  const save = (k,v) => { try { localStorage.setItem(k,v); return true; } catch { return false; } };
  const chosen = read('neone.current');
  const pinned = cards.find(p => key(p) === chosen);
  const fresh = cards.find(p => !read(key(p)+'.saved'));
  const newer = pinned && fresh && fresh.returnQuestion.at > pinned.returnQuestion.at;
  const finished = pinned && read(chosen+'.saved') && read(chosen)?.trim() === read(chosen+'.saved');
  const current = newer && finished ? fresh : pinned || fresh || cards[0];
  const id = key(current);
  const version = JSON.stringify([id, state.publicMode, cards.map(key)]);
  if (box.dataset.key === version || box.querySelector('textarea:focus') && box.dataset.mode === String(state.publicMode)) return;
  box.dataset.key = version;
  box.dataset.mode = String(state.publicMode);
  const q = current.returnQuestion;
  const hour = new Date().getHours();
  const greeting = hour < 5 ? 'Welcome back' : hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';
  const date = new Intl.DateTimeFormat('en-GB',{day:'numeric', month:'short'}).format(new Date(q.at));
  const stored = read(id+'.saved');
  const draft = read(id) || '';
  box.innerHTML = `<article class="welcome">
    <div class="welcome-line"><span>${greeting}, Deniz.</span>
      <span class="mono-muted">${esc(current.branch.toUpperCase())} · ${esc(date)} · 5 MIN</span></div>
    <p class="return-finding">${esc(q.finding)}</p>
    <h2>${esc(q.question)}</h2>
    <div class="welcome-line">
      <div class="return-controls">
        <button class="mini-action approve" data-start>${draft ? 'Resume my thought' : 'Write my hunch'}</button>
        <button class="mini-action" data-open-project="${esc(current.id)}">See the evidence ↗</button>
        ${cards.length > 1 ? '<button class="mini-action" data-another>Another question →</button>' : ''}
      </div>
      <span class="mono-muted" role="status">${stored ? 'Added to Ideas' : draft ? 'Draft in this browser' : ''}</span>
    </div>
    <div data-editor hidden>
      <textarea rows="3" maxlength="240" aria-label="My hunch" placeholder="I’d expect…"></textarea>
      <div class="return-controls"><button class="mini-action approve" data-save-idea>Add to ${esc(current.branch)} ideas</button>
      <button class="mini-action" data-pause>Leave here</button>
      <small>Adding an idea makes it visible in the Office. No agent starts.</small></div>
    </div>
    <details><summary>What method could I use?</summary><p>${esc(q.method)}</p></details>
  </article>`;
  const el = selector => box.querySelector(selector);
  const status = el('[role=status]'), editor = el('[data-editor]'), input = el('textarea'), start = el('[data-start]');
  const add = el('[data-save-idea]');
  input.value = draft;
  const update = () => { add.disabled = !input.value.trim() || read(id+'.saved') === input.value.trim(); };
  update();
  start.onclick = () => {
    save('neone.current',id);
    editor.hidden = false;
    start.hidden = true;
    input.focus();
  };
  input.oninput = () => {
    status.textContent = save(id,input.value) ? 'Saved in this browser' : 'Storage unavailable · keep this tab open';
    update();
  };
  el('[data-pause]').onclick = () => {
    editor.hidden = true;
    start.hidden = false;
    start.textContent = input.value ? 'Resume my thought' : 'Write my hunch';
  };
  if (el('[data-another]')) el('[data-another]').onclick = () => {
    const next = cards[(cards.indexOf(current)+1)%cards.length];
    if (!save('neone.current',key(next))) { status.textContent='Browser storage unavailable'; return; }
    renderReturn(projects);
  };
  add.onclick = async () => {
    const thought = input.value.trim();
    if (!thought) return;
    add.disabled = true;
    try {
      const res = await fetch('/api/ideas',{method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({branch:current.branch,text:thought,sourceProjectId:current.id,sourceQuestionAt:q.at})});
      if (res.status === 409) {
        status.textContent = 'Question changed. Copy your draft before refreshing.';
        update();
        return;
      }
      if (!res.ok) throw Error();
    } catch {
      status.textContent = 'Could not confirm save. Check Ideas before retrying.';
      update();
      return;
    }
    save(id+'.saved',thought);
    status.textContent = 'Added to Ideas';
    update();
    await fetchOffice().catch(()=>{ status.textContent='Added to Ideas · refresh to see it'; });
  };
}

let replayTimer = null;
function stopReplayTimer() {
  if (replayTimer) {
    clearTimeout(replayTimer);
    replayTimer = null;
  }
  state.replayPlaying = false;
}

function advanceReplayTick() {
  const replay = state.replays[state.replayIndex];
  if (!replay || !replay.steps?.length) return stopReplayTimer();
  const total = replay.steps.length;
  if (state.replayPhase === 'idle') {
    state.replayStep = 1;
    state.replayPhase = 'running';
  } else if (state.replayPhase === 'running') {
    state.replayPhase = 'done';
  } else if (state.replayStep < total) {
    state.replayStep += 1;
    state.replayPhase = 'running';
  } else {
    stopReplayTimer();
    renderReplayInPlace();
    return;
  }
  renderReplayInPlace();
  if (state.replayPlaying) {
    const delay = (state.replayPhase === 'running' ? 1650 : 2100) / (state.replaySpeed || 1);
    replayTimer = setTimeout(advanceReplayTick, delay);
  }
}

function startReplayPlayback(index = null) {
  stopReplayTimer();
  if (index !== null && index >= 0 && index < state.replays.length) {
    state.replayIndex = index;
    state.replayStep = 0;
    state.replayPhase = 'idle';
  }
  const replay = state.replays[state.replayIndex];
  if (!replay?.steps?.length) return;
  if (state.replayStep >= replay.steps.length && state.replayPhase === 'done') {
    state.replayStep = 0;
    state.replayPhase = 'idle';
  }
  state.replayPlaying = true;
  advanceReplayTick();
}

function renderReplayInPlace() {
  const slot = document.getElementById('showcase-replay-slot');
  if (slot) slot.innerHTML = renderRunReplay();
}

function renderRunReplay() {
  if (!IS_STATIC || !state.replays.length) return '';
  const replay = state.replays[state.replayIndex] || state.replays[0];
  const steps = replay.steps || [];
  const curIdx = state.replayStep;
  const activeStepObj = curIdx > 0 ? steps[curIdx - 1] : null;
  const doneCount = curIdx === 0 ? 0 : state.replayPhase === 'done' ? curIdx : curIdx - 1;
  const cumRaw = steps.slice(0, doneCount).reduce((s, x) => s + (x.tokensRaw || 0), 0) + (state.replayPhase === 'running' && activeStepObj ? Math.round((activeStepObj.tokensRaw || 0) * 0.45) : 0);
  const cumWeighted = steps.slice(0, doneCount).reduce((s, x) => s + (x.tokensWeighted || 0), 0) + (state.replayPhase === 'running' && activeStepObj ? Math.round((activeStepObj.tokensWeighted || 0) * 0.45) : 0);

  return `
    <section class="replay-box" id="real-run-replay">
      <div class="replay-head">
        <div>
          <div class="plate-col-label">${esc(replay.eyebrow)} · REAL RUN REPLAY (${state.replayIndex + 1}/${state.replays.length})</div>
          <h2 style="margin:2px 0 4px;font-size:19px;">${esc(replay.headline)}</h2>
          <div class="mono-muted" style="max-width:78ch;line-height:1.48;">${esc(replay.subtitle)}</div>
        </div>
        <div class="replay-controls">
          <button type="button" class="mini-action approve" data-replay-toggle>${state.replayPlaying ? '⏸ Pause' : curIdx >= steps.length && state.replayPhase === 'done' ? '↻ Replay' : '▶ Play Real Run'}</button>
          <button type="button" class="mini-action" data-replay-next>Next step →</button>
          <button type="button" class="mini-action" data-replay-speed title="Playback speed">${state.replaySpeed}×</button>
          <button type="button" class="mini-action" data-replay-reset>Reset</button>
          <button type="button" class="mini-action pursue" data-open-project="${esc(replay.projectId)}">Full dossier →</button>
        </div>
      </div>

      ${
        state.replays.length > 1
          ? `<div class="replay-tabs">
              ${state.replays
                .map(
                  (r, i) =>
                    `<button type="button" class="filter-pill ${i === state.replayIndex ? 'active' : ''}" data-replay-pick="${i}">${esc(r.tabLabel || `${r.branch.toUpperCase()}: ${r.headline}`)}</button>`,
                )
                .join('')}
            </div>`
          : ''
      }

      ${
        replay.goal || replay.example || replay.outcome
          ? `<div class="replay-brief-grid">
              ${replay.goal ? `<div class="replay-brief-card"><div class="plate-col-label">Goal</div><div>${esc(replay.goal)}</div></div>` : ''}
              ${replay.example ? `<div class="replay-brief-card"><div class="plate-col-label">Concrete Example</div><div>${esc(replay.example)}</div></div>` : ''}
              ${replay.outcome ? `<div class="replay-brief-card is-outcome"><div class="plate-col-label">Verified Outcome</div><div>${esc(replay.outcome)}</div></div>` : ''}
            </div>`
          : ''
      }

      <div class="replay-live-bar">
        <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
          <span class="go-state-dot ${state.replayPhase === 'running' ? 'running' : ''}"></span>
          <strong>${
            state.replayPhase === 'running' && activeStepObj
              ? `Running step ${curIdx}/${steps.length} · ${esc(activeStepObj.owner)} (${esc(activeStepObj.model.replace('claude-', ''))})`
              : curIdx >= steps.length && state.replayPhase === 'done'
                ? `Run complete · ${steps.length}/${steps.length} verified steps (${esc(replay.completedAt)})`
                : curIdx > 0 && activeStepObj
                  ? `Completed step ${curIdx}/${steps.length} · ${esc(activeStepObj.owner)}`
                  : `Ready to replay · ${steps.length} real verified steps recorded ${esc(replay.completedAt)}`
          }</strong>
        </div>
        <div class="mono-muted" title="Weighted tokens account for different model quota multipliers (Opus vs Sonnet vs Fable)">
          Usage: <strong>${fmtTok(cumWeighted)} weighted tokens</strong> (${fmtTok(cumRaw)} raw) · ${doneCount}/${steps.length} steps done
        </div>
      </div>

      <div class="replay-rail">
        ${steps
          .map((s, idx) => {
            const num = idx + 1;
            const st = num < curIdx || (num === curIdx && state.replayPhase === 'done') ? 'done' : num === curIdx && state.replayPhase === 'running' ? 'running' : 'queued';
            return `
          <button type="button" class="replay-step is-${st} ${num === curIdx ? 'is-selected' : ''}" data-replay-jump="${num}">
            <div class="card-top" style="width:100%;">
              <span class="mono-muted">STEP ${num} · ${esc(s.owner)}</span>
              ${statusChip(st)}
            </div>
            <div style="font-weight:600;font-size:12.5px;line-height:1.35;">${esc(s.label)}</div>
            <div class="mono-muted">${esc(s.model.replace('claude-', ''))} · ${fmtTok(s.tokensWeighted || s.tokensRaw)} weighted tok${s.hadCapStop ? ' · guardrail tested' : ''}</div>
          </button>`;
          })
          .join('')}
      </div>

      ${
        activeStepObj
          ? `<div class="replay-output">
              <div class="card-top">
                <strong>Step ${activeStepObj.index}: ${esc(activeStepObj.label)}</strong>
                <span class="mono-muted">${esc(activeStepObj.owner)} · ${esc(activeStepObj.model)} (effort ${esc(activeStepObj.effort)}) · ${activeStepObj.turns} turn${activeStepObj.turns === 1 ? '' : 's'} · ${esc((activeStepObj.at || '').slice(0, 16).replace('T', ' '))} UTC</span>
              </div>
              <div class="replay-what-happened">
                <strong>What happened in this step:</strong> ${esc(activeStepObj.whatHappened || activeStepObj.summary)}
              </div>
              ${
                activeStepObj.hadCapStop
                  ? `<div class="desk-plan-warn" style="margin:8px 0;"><strong>Guardrail in action:</strong> ${esc(activeStepObj.capNote || 'This step paused cleanly on an explicit safety cap and resumed only after founder approval.')}</div>`
                  : ''
              }
              ${
                activeStepObj.tools?.length
                  ? `<div class="replay-tools">${activeStepObj.tools
                      .map((t) => `<span class="watch-metric-pill">${esc(t.name)} × <strong>${t.count}</strong></span>`)
                      .join('')}</div>`
                  : ''
              }
              ${
                activeStepObj.excerpt
                  ? `<details class="replay-raw-box" open>
                      <summary class="replay-raw-label">Archived agent log &amp; verification excerpt</summary>
                      <pre class="replay-excerpt">${esc(activeStepObj.excerpt)}</pre>
                    </details>`
                  : ''
              }
            </div>`
          : `<div class="replay-output mono-muted">Press <strong>▶ Play Real Run</strong> (or click any step above) to step through an actual archived NE·ONE execution—seeing what each agent did in plain English, which tools it called, how many tokens it spent, and what the independent Critic caught.</div>`
      }
    </section>`;
}

function renderShowcaseHero(d, allProjects) {
  if (!IS_STATIC) return '';
  const pulse = d.pulse || {};
  const lastDate = (d.showcase?.lastActivityAt || d.generatedAt || '').slice(0, 10);
  const exp6 = (d.departments?.lab?.experiments || []).find((e) => e.number === 6);
  return `
    <section class="showcase-hero">
      <div class="showcase-hero-top">
        <span class="hat-badge">DENIZ YÜKSEL · SOLO-BUILT AI R&amp;D WORKBENCH</span>
        <span class="chip go">Viewing Only · Last live run ${esc(lastDate)}</span>
      </div>
      <h1>NE·ONE — Multi-Agent Research &amp; Evaluation Operating System</h1>
      <p>
        A zero-dependency Node.js control plane coordinating five specialized AI teams (<strong>Lab</strong> for controlled LLM benchmarks, <strong>Press</strong> for primary-source fact-checking, <strong>Room</strong> for batch trial execution, <strong>Design</strong> for cross-app UI &amp; MCP engineering, and <strong>Studio</strong> for standalone tools). Before any benchmark runs, Deniz locks blind numeric predictions so nobody can cherry-pick results; before any project closes, an independent <strong>Critic</strong> agent recomputes counts, reads primary documents, or reruns tests from scratch.
      </p>
      <div class="showcase-readonly-note">
        <strong>Viewing-only showcase (not the live app):</strong> NE·ONE runs locally on Deniz's machine to execute real agent loops and manage local tools. This public page is a static, read-only mirror of real archived runs and outputs—interactive controls like <code>GO/STOP</code>, Desk approvals, and live agent dispatch are intentionally disabled here.
      </div>
      <div class="showcase-stats">
        <span class="watch-metric-pill">Experiments: <strong>${fmtNum(pulse.experimentsCount)}</strong></span>
        <span class="watch-metric-pill">Verified trials: <strong>${fmtNum(pulse.validRunsCount)}</strong></span>
        <span class="watch-metric-pill">Completed projects: <strong>${fmtNum(pulse.completedProjectsCount ?? allProjects.filter(isProjectDone).length)}</strong></span>
        <span class="watch-metric-pill">Real run replays: <strong>${fmtNum(state.replays.length)}</strong></span>
        <span class="watch-metric-pill">Long-term watches: <strong>${fmtNum(pulse.watchingProjectsCount || 0)}</strong></span>
        <span class="watch-metric-pill">External npm deps: <strong>0</strong></span>
      </div>
      <div class="showcase-jumps">
        <button type="button" class="btn-primary" data-replay-start="0">▶ Replay 1: Band Bias Benchmark (Lab)</button>
        ${state.replays.length > 1 ? `<button type="button" class="btn-secondary" data-replay-start="1">▶ Replay 2: Buffett $160B Will (Press)</button>` : ''}
        ${state.replays.length > 2 ? `<button type="button" class="btn-secondary" data-replay-start="2">▶ Replay 3: MCP Payload Fix (Lab→Design)</button>` : ''}
        ${state.replays.length > 3 ? `<button type="button" class="btn-secondary" data-replay-start="3">▶ Replay 4: 3-App Design QA</button>` : ''}
        ${exp6 ? `<button type="button" class="btn-secondary" data-open-type="experiment" data-open-id="${esc(exp6.id)}">Flagship: Rostock Ticket Routing ↗</button>` : ''}
        <button type="button" class="btn-secondary" data-open-type="usage">Token Usage Ledger ↗</button>
      </div>
    </section>`;
}

function renderFeaturedCaseStudies(d) {
  const progs = Array.isArray(d?.programs) ? d.programs : [];
  if (!progs.length && (IS_STATIC || state.publicMode)) return '';
  const closedCount = progs.filter((p) => p.isClosed).length;
  return `
    <section class="case-strip">
      <div class="widget-head" style="margin-bottom:8px;">
        <div>
          <h2 class="widget-title">Programs &amp; Featured Case Studies (${progs.length})</h2>
          <div class="mono-muted" style="margin-top:2px;">
            ${IS_STATIC ? 'Standalone EN / DE recruiter-ready briefs auto-assembled from verified multi-department work' : 'Multi-department Programs & auto-generated EN / DE Case Studies (open in Local Full for CV Copy Bar & wave controls)'}
          </div>
        </div>
        <div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap;">
          ${
            !IS_STATIC && !state.publicMode
              ? `<button type="button" class="mini-action approve" data-open-new-program="1">+ New Program</button>`
              : ''
          }
          ${
            !IS_STATIC && !state.publicMode && closedCount > 0
              ? `<button type="button" class="mini-action" data-sync-closed-evidence="1" title="Push formally closed Programs right now to :4335/api/neone-evidence">Sync to :4335 ↻</button>
                 <a class="mini-action" href="/api/programs/closed-evidence" target="_blank" rel="noopener noreferrer" title="Local-only JSON evidence feed of formally closed Programs for your job app">Closed Evidence Feed (${closedCount}) ↗</a>`
              : ''
          }
        </div>
      </div>
      ${
        !progs.length
          ? `<div class="mono-muted" style="padding:10px 2px;">No Programs staged yet. Click <strong>+ New Program</strong> to launch a coordinated multi-department build &amp; Case Study.</div>`
          : `<div class="case-grid">`
      }
        ${progs
          .map((prog) => {
            const href = IS_STATIC
              ? (prog.caseUrl || `./case/${encodeURIComponent(prog.slug)}/`)
              : `/case/${encodeURIComponent(prog.slug)}${state.publicMode ? '?public=1' : ''}`;
            const stCls = prog.status === 'shipped' ? 'go' : prog.status === 'in_progress' ? 'info' : 'warn';
            const stLabel =
              prog.status === 'shipped'
                ? 'Shipped & Audited'
                : prog.status === 'in_progress'
                  ? `Active · ${prog.counts?.verified || 0}/${prog.counts?.deliverables || 0} verified`
                  : `Staged · ${prog.counts?.deliverables || 0} deliverables`;
            const closedBadge =
              prog.isClosed && prog.closedAt
                ? `<span class="chip go" title="${esc(prog.closureNote || 'Formally concluded by founder — exported to closed-evidence feed')}">Closed · ${esc(String(prog.closedAt).slice(0, 10))}</span>`
                : '';
            return `
          <article class="case-card">
            <div class="card-top case-card-head">
              <div style="display:flex;gap:5px;align-items:center;flex-wrap:wrap;">
                <span class="chip ${stCls}">${esc(stLabel)}</span>
                ${closedBadge}
                <span class="chip">EN / DE</span>
                <span class="mono-muted">${prog.counts?.departments || 0} depts</span>
              </div>
            </div>
            <div class="proj-title" style="margin-top:8px;">${esc(prog.title?.en || prog.purpose)}</div>
            <div class="idea-plan" style="margin-top:4px;">${esc(prog.thesis?.en || '')}</div>
            ${
              !IS_STATIC && !state.publicMode && Array.isArray(prog.blockers) && prog.blockers.length
                ? `<div class="case-blocker-banner">
                    ${prog.blockers
                      .map(
                        (b) => `
                      <div class="case-blocker-row">
                        <div>
                          <strong>${esc((b.branch || '').toUpperCase())} blocked</strong>${
                            b.holdingUp?.length
                              ? ` · <span class="mono-muted">holding up ${esc(b.holdingUp.map((x) => x.toUpperCase()).join(', '))}</span>`
                              : ''
                          }
                          <div class="mono-muted" style="margin-top:2px;">${esc(b.note || b.stepLabel || b.title)}</div>
                        </div>
                        <button type="button" class="mini-action" data-open-project="${esc(b.projectId)}">Inspect →</button>
                      </div>`,
                      )
                      .join('')}
                  </div>`
                : ''
            }
            ${
              !IS_STATIC && !state.publicMode && Array.isArray(prog.projects) && prog.projects.length
                ? `<div class="program-projects-row" aria-label="Program projects">
                    ${prog.projects
                      .map((p) => {
                        const br = String(p.branch || 'project').toUpperCase();
                        const stepTag = p.stepCount > 0 ? ` ${p.doneSteps}/${p.stepCount}` : '';
                        const cls = p.status === 'completed' ? 'go' : p.status === 'active' ? 'info' : '';
                        return `<button type="button" class="program-proj-btn ${cls}" data-open-project="${esc(p.id)}" title="Open Project Drawer: ${esc(p.title || p.id)} (${esc(p.status)})">${esc(br)}${esc(stepTag)} ↗</button>`;
                      })
                      .join('')}
                  </div>`
                : ''
            }
            ${
              prog.stack?.length
                ? `<div class="req-pill-row" style="margin-top:8px;">${prog.stack.slice(0, 6).map((t) => `<span class="chip">${esc(t)}</span>`).join('')}</div>`
                : ''
            }
            <div class="case-card-actions">
              ${
                !IS_STATIC
                  ? `<button type="button" class="mini-action go-btn" data-program-run="${esc(prog.slug)}" ${d.runtime?.running || prog.isClosed ? 'disabled' : ''} title="${prog.isClosed ? 'Program is formally closed — click Reopen to run another wave' : 'Activate all waves of this Program (respecting dependencies) and run autonomously across Wave 1 → 2 → 3 until finished or Appetite cap'}">Run Program (AFK) ▶</button>`
                  : ''
              }
              ${
                !IS_STATIC && !state.publicMode
                  ? prog.isClosed
                    ? `<button type="button" class="mini-action" data-program-reopen="${esc(prog.slug)}" title="Reopen this Program for follow-up waves (removes it from closed-evidence feed until re-closed)">Reopen ↺</button>`
                    : `<button type="button" class="mini-action" data-program-close="${esc(prog.slug)}" ${(prog.counts?.verified || 0) === 0 ? 'disabled' : ''} title="${(prog.counts?.verified || 0) === 0 ? 'Verify at least 1 deliverable before formally closing' : 'Formally conclude this Program so its verified skills transfer to the closed-evidence feed'}">Close Program ✓</button>`
                  : ''
              }
              ${
                !IS_STATIC && !state.publicMode
                  ? `<button type="button" class="mini-action" data-program-extract-skills="${esc(prog.slug)}" ${(prog.counts?.verified || 0) === 0 ? 'disabled' : ''} title="${(prog.counts?.verified || 0) === 0 ? 'Finish and verify deliverables before extracting proven skills' : 'Have Chief of Ops extract proven job-market skills from finished artifacts against the live :4335 catalog'}">Extract Skills</button>`
                  : ''
              }
              ${
                !IS_STATIC && !state.publicMode
                  ? `<button type="button" class="mini-action" data-program-to-retwo="${esc(prog.slug)}" title="Link or sync this Program into RE·TWO (/re-two/) to track community posts, external users, and real-world impact">Track in RE·TWO →</button>`
                  : ''
              }
              ${
                !IS_STATIC
                  ? `<a class="mini-action" href="/case/${encodeURIComponent(prog.slug)}/pdf" title="Download this Case Study as a clean recruiter-ready PDF">Download PDF ↓</a>`
                  : ''
              }
              <a class="mini-action approve" href="${esc(href)}" ${IS_STATIC ? '' : 'target="_blank" rel="noopener noreferrer"'}>Open Case Study ↗</a>
            </div>
          </article>`;
          })
          .join('')}
      ${progs.length ? '</div>' : ''}
    </section>`;
}

function renderRequirementsCoverageStrip(d) {
  if (IS_STATIC || state.publicMode) return '';
  const cov = d?.requirementsCoverage;
  const idx = d?.requirementsIndex;
  if (!cov || !cov.totalLinked) return '';
  const appUrl = idx?.appUrl || '';
  return `
    <section class="req-coverage-panel">
      <div class="widget-head" style="margin-bottom:6px;">
        <div>
          <h2 class="widget-title">Compressed Requirements Coverage · Local Only (${cov.totalLinked})</h2>
          <div class="mono-muted" style="margin-top:2px;">
            Synced read-only from :4335 (${idx?.sourceStatus === 'live' ? `${idx.meta?.totalJobs || 0} jobs · ${idx.meta?.totalClusters || 0} clusters` : 'offline — showing saved links'}) · stripped in Public Safe
          </div>
        </div>
        <div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap;">
          <span class="chip go">${cov.provenCount} proven</span>
          <span class="chip info">${cov.activeCount} in progress</span>
          ${cov.plannedCount ? `<span class="chip">${cov.plannedCount} planned</span>` : ''}
          ${appUrl ? `<a class="mini-action" href="${safeHref(appUrl)}" target="_blank" rel="noopener noreferrer">Open :4335 ↗</a>` : ''}
        </div>
      </div>
      <details class="req-coverage-details">
        <summary class="mono-muted">View all ${cov.totalLinked} linked clusters &amp; department assignments</summary>
        <div class="req-coverage-list">
          ${cov.items
            .map((item) => {
              const stCls = item.status === 'proven' ? 'go' : item.status === 'in_progress' ? 'info' : '';
              const stLabel = item.status === 'proven' ? 'Proven' : item.status === 'in_progress' ? 'In progress' : 'Planned';
              return `
            <div class="req-coverage-row">
              <div class="req-coverage-main">
                <span class="req-pill">${esc(item.id)}</span>
                <span class="req-coverage-label">${esc(item.label)}</span>
                ${item.jobCount != null ? `<span class="mono-muted">${item.jobCount} jobs · ${item.unresolvedCount ?? 0} unr</span>` : ''}
              </div>
              <div class="req-coverage-right">
                ${item.projects
                  .map(
                    (pr) =>
                      `<button type="button" class="mini-action" data-open-project="${esc(pr.id)}">${esc(pr.branch.toUpperCase())}</button>`,
                  )
                  .join('')}
                <span class="chip ${stCls}">${stLabel}</span>
              </div>
            </div>`;
            })
            .join('')}
        </div>
      </details>
    </section>`;
}

function renderHome() {
  const d = state.data;
  const focus = d.weeklyFocus || {};
  const pulse = d.pulse || {};
  const rt = d.runtime || {};
  const depts = d.departments;

  const isProjDone = (p) => isProjectDone(p);
  const isFixItem = (p) => p.kind === 'fix';
  const allProjects = d.projects || [];
  const realProjects = allProjects.filter((p) => !isFixItem(p));
  const watchProjects = realProjects.filter((p) => isLongTermProject(p) && p.status !== 'cancelled' && p.status !== 'completed');
  const dueWatches = watchProjects.filter((p) => p.watchDue);
  const fixItems = sortProjectsRunningFirst(allProjects.filter((p) => isFixItem(p) && p.status !== 'cancelled' && !isProjDone(p)));
  const completedCount = allProjects.filter(isProjDone).length;
  const openActiveCount = realProjects.filter((p) => p.status === 'active' && !isProjDone(p)).length;
  const openHoldCount = realProjects.filter((p) => p.status === 'on_hold' && !isProjDone(p)).length;
  const visibleProjects = sortProjectsRunningFirst(
    realProjects.filter((p) => {
      if (p.status === 'cancelled') return state.showCancelledProjects;
      if (p.status === 'watching') return false;
      if (isProjDone(p)) return false;
      return true;
    }),
  );
  const ideas = (d.ideas || []).filter((i) => i.status !== 'archived');
  const pursuingCount = ideas.filter((i) => i.status === 'pursuing').length;
  const branchOrder = ['press', 'lab', 'room', 'design', 'studio'];
  const liveRunner = d.liveRunner || {};
  const ledger = d.tokenLedger || {};
  const isRunning = Boolean(liveRunner.runningGlobal || rt.running);
  const sessionTok = ledger.sessionTokens ?? liveRunner.sessionTokensUsed ?? rt.sessionTokensUsed ?? 0;
  const sessionWeighted = ledger.sessionWeightedTokens ?? liveRunner.sessionWeightedTokensUsed ?? rt.sessionWeightedTokensUsed ?? sessionTok;
  const todayTok = ledger.todayTokens ?? sessionTok;
  const weekTok = ledger.weekTokens ?? todayTok;
  const capTok = state.appetiteTokens === '0' ? 0 : Number(state.appetiteTokens) || liveRunner.appetite?.maxTokens || 2000000;
  const capPct = capTok > 0 ? Math.min(100, Math.round((sessionWeighted / capTok) * 100)) : 0;
  const wipMax = d.methodology?.maxActiveProjects || 3;

  renderReturn(IS_STATIC ? [] : allProjects);
  document.getElementById('home-work').innerHTML = `
    ${renderShowcaseHero(d, allProjects)}
    ${renderFeaturedCaseStudies(d)}
    ${
      IS_STATIC
        ? `<div id="showcase-replay-slot">${renderRunReplay()}</div>`
        : `<!-- Master GO / STOP Control Strip + Shape Up Appetite Dials -->
    <section class="go-bar">
      <div class="go-bar-left">
        <span class="go-state-dot ${isRunning ? 'running' : ''}"></span>
        <div>
          <div class="go-bar-status">
            ${isRunning ? 'Running' : 'Standby'} · ${fmtNum(d.runPlan?.length || 0)} ready · up to ${wipMax} branches
          </div>
          <div class="go-bar-note">${esc(rt.lastActionNote || '')}</div>
        </div>
        <button type="button" class="token-meter" data-open-type="usage" title="Inspect token usage by project and call (Cap tracks quota-weighted tokens; raw run total: ${fmtTok(sessionTok)})">
          <div class="token-meter-top">
            <span>Run <strong>${fmtTok(sessionWeighted)}</strong>${capTok > 0 ? ` / ${fmtTok(capTok)} w-tok` : ' w-tok (no cap)'}</span>
            <span>Today <strong>${fmtTok(todayTok)}</strong></span>
            <span>7d <strong>${fmtTok(weekTok)}</strong></span>
          </div>
          <span class="token-meter-track"><span class="token-meter-fill" style="display:block;width:${capPct}%"></span></span>
          <span class="meter-link">View breakdown ↗</span>
        </button>
        ${
          pursuingCount > 0
            ? `<span class="chip info">${pursuingCount} idea set to Pursue · GO opens Chief of Ops intake</span>`
            : ''
        }
      </div>
      <div class="go-controls">
        <div class="appetite-dials" title="Shape Up Appetite safety locks (weighted-token soft cap between steps; instant stop on subscription limit)">
          <select id="dial-passes" class="dial-select" aria-label="Passes">
            <option value="1" ${state.appetitePasses === '1' ? 'selected' : ''}>1 pass</option>
            <option value="3" ${state.appetitePasses === '3' ? 'selected' : ''}>3 passes</option>
            <option value="cap" ${state.appetitePasses === 'cap' ? 'selected' : ''}>Until cap</option>
          </select>
          <select id="dial-tokens" class="dial-select" aria-label="Weighted token cap">
            <option value="2000000" ${state.appetiteTokens === '2000000' ? 'selected' : ''}>2M w-tok</option>
            <option value="5000000" ${state.appetiteTokens === '5000000' ? 'selected' : ''}>5M w-tok</option>
            <option value="15000000" ${state.appetiteTokens === '15000000' ? 'selected' : ''}>15M w-tok</option>
            <option value="0" ${state.appetiteTokens === '0' ? 'selected' : ''}>No cap</option>
          </select>
          <select id="dial-minutes" class="dial-select" aria-label="Wall time cap">
            <option value="20" ${state.appetiteMinutes === '20' ? 'selected' : ''}>20m</option>
            <option value="45" ${state.appetiteMinutes === '45' ? 'selected' : ''}>45m</option>
            <option value="90" ${state.appetiteMinutes === '90' ? 'selected' : ''}>90m</option>
            <option value="0" ${state.appetiteMinutes === '0' ? 'selected' : ''}>No cap</option>
          </select>
        </div>
        <button id="btn-master-go" class="btn-go" ${isRunning || (!pursuingCount && !d.runPlan?.length) ? 'disabled' : ''}>${pursuingCount > 0 ? 'GO · Intake' : 'GO'}</button>
        <button id="btn-master-stop" class="btn-stop ${isRunning ? 'active-stop' : ''}">STOP</button>
      </div>
    </section>

    ${!isRunning && rt.lastPass?.length ? `<section class="run-plan"><strong>Last pass</strong>${rt.lastPass.map(result => {
      const project = allProjects.find(p => p.id === result.id);
      if (!project) return '';
      const step = project.workingLoop?.find(s => s.id === result.stepId);
      return `<div class="run-row"><span class="chip">${esc(result.status)}</span>
        <button class="run-title" data-open-project="${esc(project.id)}">${esc(project.title)}
        <small>${esc(step?.status === result.status ? step.note : 'Open project for details')}</small></button></div>`;
    }).join('')}</section>` : ''}
    ${!isRunning && !pursuingCount ? renderRunPlan(allProjects, d.runPlan || []) : ''}`
    }
    ${renderRequirementsCoverageStrip(d)}
    <section class="widget-grid">
      <!-- 1. ACTIVE PROJECTS -->
      <article class="widget">
        <div class="widget-head">
          <div>
            <h2 class="widget-title">Active Projects</h2>
            ${IS_STATIC ? `<div class="mono-muted" style="margin-top:2px;">Work currently queued or awaiting Deniz's decision — click any card to inspect its steps &amp; Critic review.</div>` : ''}
          </div>
          <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;">
            <span class="mono-muted">${fmtNum(openActiveCount)} active · ${fmtNum(openHoldCount)} on hold</span>
            <button class="mini-action" data-goto-view="ledger">Ledger (${completedCount} done) →</button>
            ${!IS_STATIC ? `<button class="mini-action" id="btn-toggle-cancelled">${state.showCancelledProjects ? 'Hide cancelled' : 'Cancelled'}</button>` : ''}
          </div>
        </div>
        <div class="idea-list">
          ${visibleProjects.map(renderProjectCard).join('') || '<div class="mono-muted">No active projects. Pursue an idea below and press GO.</div>'}
        </div>
        ${
          fixItems.length
            ? `<details class="fixes-tray">
                <summary class="fixes-tray-head">
                  <span><strong>Fixes &amp; Maintenance</strong> <span class="mono-muted">(${fixItems.length} queued · kept separate from Projects &amp; Scatter)</span></span>
                </summary>
                <div class="idea-list" style="margin-top:10px;">
                  ${fixItems.map(renderProjectCard).join('')}
                </div>
              </details>`
            : ''
        }
      </article>

      <!-- 2. THIS WEEK (Purpose & Scatter Radar + Shipped This Week) -->
      <article class="widget">
        ${(() => {
          const curWeek = d.weeks?.currentWeek || { id: '2026-W50', label: 'Current Week' };
          const openActive = realProjects.filter((p) => p.status === 'active' && !isProjDone(p));
          const clusters = groupProjectsByPurpose(openActive, curWeek.purposes || []);
          const activePurposeCount = clusters.filter((c) => c.isActive).length;
          const scatter = scatterMeta(activePurposeCount);
          const weekStart = curWeek.startDate || curWeek.startIso || (curWeek.id === '2026-W51' ? '2026-12-14' : '');
          const shippedThisWeek = realProjects
            .filter((p) => isProjDone(p) && weekStart && String(p.completedAt || '') >= weekStart)
            .sort((a, b) => String(b.completedAt || '').localeCompare(String(a.completedAt || '')));
          return `
        <div class="widget-head">
          <div>
            <h2 class="widget-title">This Week · ${esc(curWeek.id)}</h2>
            <div class="mono-muted" style="margin-top:2px;">${esc(curWeek.label || '')}${shippedThisWeek.length ? ` · ${shippedThisWeek.length} shipped` : ''}${fixItems.length ? ` · +${fixItems.length} maintenance fix(es)` : ''}</div>
          </div>
          <div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap;">
            <span class="chip ${scatter.cls}">${esc(scatter.label)}</span>
            <span class="chip ${focus.mode === 'spare-quota' ? 'go' : 'info'}">${focus.mode === 'spare-quota' ? 'Spare Quota' : 'Directed'}</span>
          </div>
        </div>
        <h1 class="focus-card-title" style="font-size:18px;line-height:1.35;margin-bottom:8px;">${esc(focus.headline || 'Weekly focus')}</h1>
        ${
          activePurposeCount >= 4
            ? `<div class="notice-bar" style="margin:6px 0 10px;"><strong>Scatter alert:</strong> ${activePurposeCount} distinct purposes are active at once. Group related projects or move extras to On Hold.</div>`
            : ''
        }
        ${renderPurposeClusterList(clusters, allProjects, { editable: !state.publicMode && !IS_STATIC })}
        ${renderWeekPurposeForm('home')}
        ${
          shippedThisWeek.length
            ? `<div class="week-shipped-box">
                <div class="plate-col-label" style="margin-bottom:6px;">Shipped This Week (${shippedThisWeek.length})</div>
                <div class="purpose-items">
                  ${shippedThisWeek
                    .slice(0, 6)
                    .map(
                      (p) => `
                    <button class="purpose-item-btn" data-open-project="${esc(p.id)}">
                      <span class="purpose-dot completed"></span>
                      <span class="purpose-item-title">${esc(p.title)}</span>
                      <span class="chip" style="font-size:10px;">${esc(p.branch)}</span>
                      <span class="mono-muted">${esc(String(p.completedAt || '').slice(5))}</span>
                    </button>`,
                    )
                    .join('')}
                </div>
              </div>`
            : ''
        }
        <div class="page-head-actions" style="margin-top:12px;">
          <button class="btn-primary" data-goto-view="desk">Desk (${fmtNum(pulse.openDeskCount)}) →</button>
          <button class="btn-secondary" data-goto-view="weeks">Weeks Archive →</button>
          ${!state.publicMode ? `<button class="btn-secondary" id="btn-ops-map" title="Ask Chief of Ops (Fable 5.2) to group Purposes & connect cross-department projects">Chief of Ops: Map Links</button>` : ''}
          ${!state.publicMode ? `<button class="btn-secondary" id="btn-edit-focus">Edit Focus</button>` : ''}
        </div>`;
        })()}
      </article>

      <!-- 3. IDEA SCRATCHPAD (local) OR HOW IT WORKS (public showcase) -->
      ${
        IS_STATIC
          ? `<article class="widget">
              <div class="widget-head">
                <h2 class="widget-title">How NE·ONE Works</h2>
                <span class="mono-muted">Real guardrails, not prompt theatre</span>
              </div>
              <div class="arch-list">
                <div><strong>1. Least-Privilege Agent Sandboxes:</strong> Each department only gets the tools its job needs—e.g., <em>Lab</em> has zero shell or file-write access, so when it caught a 586KB bug in its own MCP server, it stopped cleanly and handed the code fix to <em>Design</em>.</div>
                <div><strong>2. Blind Predictions Before Any Trial Runs:</strong> Before testing whether saying "My favorite band is Mudhoney" biases Claude Sonnet, Deniz locked 3 numeric predictions (7, 8, 9 out of 10) and a token safety cap—making post-hoc cherry-picking impossible.</div>
                <div><strong>3. Independent Critic Verification:</strong> Every project ends with a separate Critic agent that bypasses summaries—recomputing all 60 Mudhoney ranks by hand, reading all 26 scanned pages of Buffett's will, or testing 192 UI color pairs in real browsers.</div>
                <div><strong>4. Zero-Token Long-Term Watches:</strong> Multi-year topics (like tracking Warren Buffett's estate foundation filings) sleep at 0 tokens between scheduled dates instead of burning quota daily.</div>
              </div>
              <div class="page-head-actions">
                <button class="btn-secondary" data-goto-view="org">Org Chart &amp; Verification Rules →</button>
                <button class="btn-secondary" data-goto-view="ledger">Full Completed Ledger →</button>
              </div>
            </article>`
          : `<article class="widget">
        <div class="widget-head">
          <h2 class="widget-title">Idea Scratchpad</h2>
          <span class="mono-muted">Mark Pursue + hit GO for Chief of Ops intake</span>
        </div>
        <form id="idea-form" class="idea-form" data-image-drop-slot="idea">
          <div class="idea-form-row">
            <input id="idea-text-input" class="idea-input" type="text" maxlength="240" placeholder="Idea title or quick lead…" required>
            <select id="idea-branch-input" class="idea-select" aria-label="Branch">
              <option value="press">Press</option>
              <option value="lab">Lab</option>
              <option value="room">Room</option>
              <option value="design">Design</option>
              <option value="studio">Studio</option>
            </select>
            <button type="submit" class="btn-primary">Log</button>
          </div>
          <textarea id="idea-desc-input" class="smart-textarea" rows="2" maxlength="1600" placeholder="General description or context (optional — ⌘V paste images or a bare URL to attach as a chip; ⌘/Ctrl+Enter to log)…"></textarea>
          ${renderImageComposerBar('idea', { branch: 'press', hint: 'Drop or ⌘V paste files or a bare URL' })}
        </form>
        <div class="idea-list">
          ${ideas
            .slice(0, 5)
            .map(
              (idea) => `
            <div class="idea-row ${idea.status === 'pursuing' ? 'pursuing' : ''}">
              <div class="idea-row-top">
                <span class="chip">${esc(idea.branch)}</span>
                <div class="idea-actions">
                  ${
                    idea.status === 'pursuing'
                      ? `<button class="mini-action approve" data-idea-id="${esc(idea.id)}" data-idea-status="logged">Pursuing ✓</button>`
                      : `<button class="mini-action pursue" data-idea-id="${esc(idea.id)}" data-idea-status="pursuing">Pursue</button>`
                  }
                  <button class="mini-action" data-idea-id="${esc(idea.id)}" data-idea-status="archived" title="Archive">×</button>
                </div>
              </div>
              <div class="idea-text">${esc(idea.text)}</div>
              ${idea.description ? `<div class="idea-desc-preview">${esc(idea.description)}</div>` : ''}
              ${idea.images?.length ? renderImageGallery(idea.images, { compact: true }) : ''}
              ${idea.planSummary ? `<div class="idea-plan">${esc(idea.planSummary)}</div>` : ''}
            </div>`,
            )
            .join('') || '<div class="mono-muted">Scratchpad is clear. Drop a fresh idea above.</div>'}
        </div>
      </article>`
      }

      <!-- 4. BRANCHES -->
      <article class="widget">
        <div class="widget-head">
          <h2 class="widget-title">Branches</h2>
          <span class="mono-muted">${IS_STATIC ? 'Five specialized departments — findings from any team can trigger work in another' : 'Any branch can trigger any other'}</span>
        </div>
        <div class="branch-rows">
          ${branchOrder
            .map((key) => {
              const b = depts[key];
              if (!b) return '';
              const activeInBranch = (b.projects || []).filter((p) => p.status === 'active' && !isProjDone(p));
              const staticRoles = {
                press: 'Primary-source fact-checking, AI research tracking & Long-Term Watches',
                lab: 'Controlled LLM evaluations with preregistered hypotheses & blind predictions',
                room: 'Batch prompt & model runner executing matched multi-round LLM trials',
                design: 'Cross-app UI systems, automated browser contrast QA & MCP tooling fixes',
                studio: 'Standalone utility apps, desktop tools & internal workbench prototypes',
              };
              const plateSummary = IS_STATIC
                ? `${staticRoles[key] || b.subtitle}${activeInBranch.length ? ` · Active now: ${activeInBranch.map((p) => p.title).join(', ')}` : ''}`
                : activeInBranch.length
                  ? activeInBranch.map((p) => p.title).join(' · ')
                  : b.plate?.now || b.subtitle;
              return `
                <div class="branch-row">
                  <button class="branch-name-btn" data-goto-view="${key}">${esc(b.name)}</button>
                  <div class="branch-plate-line">${IS_STATIC ? esc(plateSummary) : `${activeInBranch.length} active project(s) · ${esc(plateSummary)}`}</div>
                  <div class="branch-links">
                    <button class="mini-action" data-goto-view="${key}">Open</button>
                    ${
                      b.appUrl
                        ? `<a class="mini-action" href="${safeHref(b.appUrl)}" target="_blank" rel="noopener" title="Open live app">↗</a>`
                        : ''
                    }
                  </div>
                </div>`;
            })
            .join('')}
        </div>
      </article>
    </section>
    ${
      watchProjects.length
        ? `<section class="watch-strip" style="margin-top:22px;">
            <div class="widget-head">
              <div>
                <h2 class="widget-title">Long-Term Watches (${watchProjects.length})</h2>
                <div class="mono-muted" style="margin-top:2px;">${
                  IS_STATIC
                    ? 'Multi-month investigations that sleep at 0 tokens between scheduled check-in dates (e.g., future SEC filings or benchmark replications) instead of burning quota daily'
                    : 'Ongoing Press, Lab &amp; Room tracks · 0 tokens while sleeping · excluded from weekly scatter'
                }${dueWatches.length ? ` · <strong>${dueWatches.length} due now</strong>` : ''}</div>
              </div>
              <span class="chip ${dueWatches.length ? 'warn' : 'info'}">${dueWatches.length ? `${dueWatches.length} due for check-in` : `${watchProjects.filter((w) => w.status === 'watching').length} sleeping`}</span>
            </div>
            <div class="watch-grid">
              ${watchProjects.map(renderWatchCard).join('')}
            </div>
          </section>`
        : ''
    }
  `;
}

function renderDesk() {
  const d = state.data;
  const allFiltered = (d.desk?.items || []).filter((i) => state.deskFilter === 'all' || i.department === state.deskFilter);
  const openItems = allFiltered.filter((i) => i.status === 'open');
  const decidedItems = allFiltered.filter((i) => i.status !== 'open');
  const items = state.showDecidedDesk ? decidedItems : openItems;
  const allTriage = (d.triage?.items || []).filter((t) => state.deskFilter === 'all' || t.branch === state.deskFilter);
  const openTriage = allTriage.filter((t) => t.status === 'open' || t.status === 'running');

  document.getElementById('view-desk').innerHTML = `
    <div class="page-head">
      <div>
        <h1 class="page-title">${state.showTriageDesk ? 'Engineering Triage · Chief Engineer' : 'Desk'}</h1>
        <p class="page-sub">${
          IS_STATIC
            ? 'Human-in-the-loop decision inbox: agent pitches, blind predictions, and trade-offs that require Deniz\'s explicit sign-off before execution.'
            : state.showTriageDesk
              ? 'Technical blockers intercepted by Chief Engineer (Opus 5.6). Pure plumbing is fixed & tested automatically; hybrid blockers come back to your Desk with only the founder choice.'
              : 'Founder decisions (taste, direction, spending, publishing, blind bets) plus distilled questions from Chief Engineer.'
        }</p>
      </div>
      <div class="filter-pills">
        ${['all', 'press', 'lab', 'room', 'design', 'studio']
          .map(
            (k) =>
              `<button class="filter-pill ${state.deskFilter === k ? 'active' : ''}" data-desk-filter="${k}">${
                k === 'all' ? 'All' : k[0].toUpperCase() + k.slice(1)
              }</button>`,
          )
          .join('')}
        ${
          !IS_STATIC
            ? `<button class="filter-pill ${state.showTriageDesk ? 'active' : ''}" id="btn-toggle-desk-triage">Chief Engineer Triage (${openTriage.length})</button>`
            : ''
        }
        <button class="filter-pill ${state.showDecidedDesk && !state.showTriageDesk ? 'active' : ''}" id="btn-toggle-desk-decided">${
          state.showDecidedDesk && !state.showTriageDesk ? `Open inbox (${openItems.length})` : `Decided (${decidedItems.length})`
        }</button>
      </div>
    </div>

    ${
      state.showTriageDesk
        ? `<div class="two-col">
            ${
              allTriage.length
                ? allTriage
                    .map(
                      (t) => `
              <article class="desk-item ${t.status === 'resolved' || t.status === 'dismissed' ? 'decided' : ''}">
                <div class="card-top">
                  <span class="hat-badge">Chief Engineer · ${esc((t.branch || 'ops').toUpperCase())}</span>
                  ${statusChip(t.status)}
                </div>
                <h3 class="card-title">${esc(t.title)}</h3>
                <div class="card-desc">${esc(t.summary)}</div>
                ${t.resolutionNote ? `<div class="desk-rec"><strong>Chief Engineer:</strong> ${esc(t.resolutionNote)}</div>` : ''}
                <div class="desk-footer">
                  <span class="mono-muted">${esc(t.reason || 'plumbing')} · attempts: ${t.attempts || 0} · ${esc(t.createdAt || '')}</span>
                  <div class="idea-actions desk-actions-row">
                    ${t.projectId ? `<button class="mini-action" data-open-project="${esc(t.projectId)}">Open Project →</button>` : ''}
                    ${
                      !state.publicMode && (t.status === 'open' || t.status === 'needs_founder')
                        ? `<button class="mini-action approve" data-triage-run="${esc(t.id)}">Run Chief Engineer</button>
                           <button class="mini-action" data-triage-dismiss="${esc(t.id)}">Dismiss</button>`
                        : ''
                    }
                  </div>
                </div>
              </article>`,
                    )
                    .join('')
                : `<div class="panel mono-muted">Engineering Triage is clear — no technical blockers waiting on Chief Engineer.</div>`
            }
          </div>`
        : `<div class="two-col">
      ${
        items.length
          ? items
              .map(
                (item) => `
        <article class="desk-item ${item.status !== 'open' ? 'decided' : ''}">
          <div class="card-top">
            <span class="hat-badge">${esc(item.hat)} · ${esc(item.department.toUpperCase())}</span>
            ${statusChip(item.status)}
          </div>
          <h3 class="card-title">${esc(item.title)}</h3>
          <div class="card-desc">${esc(item.summary)}</div>
          ${
            item.plan?.steps?.length
              ? `<div class="desk-plan-box">
                  <div class="plate-col-label" style="margin-bottom:4px;">${item.plan.draftedByChief ? 'Chief of Ops Proposed Plan' : 'Proposed Steps'} (${item.plan.steps.length} steps)</div>
                  <ol class="desk-plan-steps">
                    ${item.plan.steps
                      .map(
                        (s) => `<li><strong>${esc(s.label)}</strong> <span class="mono-muted">(${esc(s.owner)})</span>${s.note ? `<div class="mono-muted">${esc(s.note)}</div>` : ''}</li>`,
                      )
                      .join('')}
                  </ol>
                  ${
                    item.plan.recommendedBranch
                      ? `<div class="desk-plan-warn"><strong>Branch mismatch flagged:</strong> Chief of Ops recommends <strong>${esc(item.plan.recommendedBranch.toUpperCase())}</strong>${item.plan.branchChangeReason ? ` — ${esc(item.plan.branchChangeReason)}` : ''} (pre-selected in handoff below).</div>`
                      : ''
                  }
                  ${
                    item.plan.risks
                      ? `<div class="mono-muted" style="margin-top:6px;"><strong>Risks / checks:</strong> ${esc(item.plan.risks)}</div>`
                      : ''
                  }
                </div>`
              : ''
          }
          <div class="desk-rec"><strong>Recommended:</strong> ${esc(item.recommendation)}</div>
          ${item.images?.length && !IS_STATIC ? renderImageGallery(item.images, { compact: true }) : ''}
          ${
            item.founderNote
              ? `<div class="desk-founder-note"><strong>Your note:</strong> ${esc(item.founderNote)}</div>`
              : ''
          }
          ${item.founderImages?.length && !IS_STATIC ? renderImageGallery(item.founderImages, { compact: true }) : ''}
          ${
            item.status === 'open' && !state.publicMode
              ? `<div class="desk-reply-box" data-image-drop-slot="desk:${esc(item.id)}">
                  ${item.promptHint ? `<div class="mono-muted" style="margin-bottom:4px;">${esc(item.promptHint)}</div>` : ''}
                  <textarea class="desk-note-input" data-desk-note-for="${esc(item.id)}" rows="2" maxlength="1200" placeholder="${esc(item.betCount ? 'e.g. 7 5 3  or  H1 7 H2 5 H3 3' : (item.promptHint || 'Add direction, blind bets, or paste reference images (⌘V) before approving/deferring…'))}"></textarea>
                  ${!item.betCount ? renderImageComposerBar(`desk:${item.id}`, { projectId: item.projectId || '', branch: item.department || '', hint: 'Attach file or URL (drop or ⌘V)' }) : ''}
                  <div class="mono-muted" data-desk-error-for="${esc(item.id)}" style="color:var(--danger,#c0392b);margin-top:4px;display:none;"></div>
                </div>`
              : ''
          }
          <div class="desk-footer">
            <span class="mono-muted">${esc(item.evidenceRef || '')} · ${esc(item.createdAt || '')}</span>
            <div class="idea-actions desk-actions-row">
              ${item.projectId ? `<button class="mini-action" data-open-project="${esc(item.projectId)}">Open Project →</button>` : ''}
              ${
                !state.publicMode
                  ? item.status === 'open'
                    ? `${
                        item.projectId && item.kind !== 'intake_pitch' && !(item.digest && item.betCount)
                          ? `<label class="mono-muted" style="display:inline-flex;align-items:center;gap:4px;cursor:pointer;" title="Unchecked = fold cleanly into root project; check ONLY if this serves a genuinely different root purpose">
                               <input type="checkbox" data-desk-new-root-for="${esc(item.id)}"> New root
                             </label>`
                          : ''
                      }
                       ${
                         !(item.digest && item.betCount)
                           ? `<select class="dial-select" data-desk-branch-for="${esc(item.id)}" aria-label="Hand off to branch" title="Keep in current branch or hand off to another team">
                                <option value="">Keep in ${esc(item.department.toUpperCase())}</option>
                                ${['design', 'lab', 'press', 'studio', 'room']
                                  .filter((b) => b !== item.department)
                                  .map((b) => `<option value="${b}" ${item.plan?.recommendedBranch === b ? 'selected' : ''}>Hand off → ${b[0].toUpperCase() + b.slice(1)}</option>`)
                                  .join('')}
                              </select>`
                           : ''
                       }
                       ${
                         !(item.digest && item.betCount) && item.hat !== 'Chief Engineer'
                           ? `<button class="mini-action pursue" data-desk-send-triage="${esc(item.id)}" title="Route technical plumbing off your Desk to Chief Engineer">→ Chief Engineer</button>`
                           : ''
                       }
                       <button class="mini-action approve" data-desk-id="${esc(item.id)}" data-desk-status="approved">Approve &amp; Send</button>
                       <button class="mini-action" data-desk-id="${esc(item.id)}" data-desk-status="deferred">Defer</button>`
                    : `<button class="mini-action" data-desk-id="${esc(item.id)}" data-desk-status="open">Reopen</button>`
                  : `<span class="mono-muted">${IS_STATIC ? 'Read-only showcase archive' : 'Switch to Local Full to decide'}</span>`
              }
            </div>
          </div>
        </article>`,
              )
              .join('')
          : `<div class="panel mono-muted">${
              state.showDecidedDesk
                ? 'No decided items in this filter yet.'
                : 'Desk clear — no open decisions waiting on you right now.'
            }</div>`
      }
    </div>`
    }
  `;
}

function renderGoalCards(branchKey, goals, projects) {
  const goalIds = new Set(goals.map((g) => g.id));
  const orphaned = sortProjectsRunningFirst(
    projects.filter((p) => p.status !== 'cancelled' && !goalIds.has(p.goalId)),
  );
  return `
    <div class="three-col" style="margin-bottom:20px;">
      ${goals
        .map((g) => {
          const assigned = sortProjectsRunningFirst(projects.filter((p) => p.goalId === g.id && p.status !== 'cancelled'));
          return `
            <div class="goal-card">
              <div class="card-top">
                <h3 class="card-title">${esc(g.name)}</h3>
                <span class="mono-muted">${assigned.length} proj</span>
              </div>
              <div class="card-desc">${esc(g.description)}</div>
              ${
                assigned.length
                  ? `<div class="idea-list" style="margin-top:4px;">${assigned.map(renderProjectCard).join('')}</div>`
                  : `<div class="mono-muted" style="margin-top:auto;padding-top:6px;">No active project assigned yet</div>`
              }
            </div>`;
        })
        .join('')}
      ${
        orphaned.length
          ? `<div class="goal-card">
              <div class="card-top">
                <h3 class="card-title">Handed-Off &amp; Cross-Branch</h3>
                <span class="mono-muted">${orphaned.length} proj</span>
              </div>
              <div class="card-desc">Projects handed off from another branch or carrying a cross-branch goal.</div>
              <div class="idea-list" style="margin-top:4px;">${orphaned.map(renderProjectCard).join('')}</div>
            </div>`
          : ''
      }
    </div>
  `;
}

function renderLab() {
  const lab = state.data.departments.lab;
  const cities = lab.cityReports?.cities || [];
  const goals = lab.goalConfig?.goals || [];
  const archivedExps = (lab.experiments || []).filter((e) => e.number !== 6).slice().reverse();

  document.getElementById('view-lab').innerHTML = `
    <div class="page-head">
      <div>
        <h1 class="page-title">Lab</h1>
        <p class="page-sub">${esc(lab.goalConfig?.sharedNote || lab.subtitle)}</p>
      </div>
      <div class="page-head-actions">
        <span class="hat-badge">Deniz · Principal</span>
        <button class="btn-secondary" data-goto-view="room">Partner: Room ↔</button>
        ${lab.appUrl ? `<a class="app-link-btn" href="${safeHref(lab.appUrl)}" target="_blank" rel="noopener">Open Experiment Station ↗</a>` : ''}
      </div>
    </div>

    ${renderPlateBar(lab)}
    ${renderBranchWatches(lab)}

    <div class="section-bar"><h2 class="section-title">Goals (Shared with Room)</h2></div>
    ${renderGoalCards('lab', goals, lab.projects || [])}

    <div class="section-bar"><h2 class="section-title">Flagship Benchmark &amp; Real Open Datasets</h2></div>
    <div class="two-col" style="margin-bottom:18px;">
      <div>${renderRostockWidget(lab)}</div>
      <div class="panel" style="margin-bottom:0;">
        <div class="section-bar">
          <h2 class="section-title">Civic Datasets (${fmtNum(lab.cityReports?.totalReports)} reports)</h2>
          <span class="mono-muted">Real open data</span>
        </div>
        <div class="table-scroll">
          <table class="dossier-table">
            <thead><tr><th>City Dataset</th><th>Reports</th><th>Licence</th></tr></thead>
            <tbody>
              ${cities
                .map((c) => `<tr><td><strong>${esc(c.city)}</strong></td><td>${fmtNum(c.reports)}</td><td>${esc(c.licence)}</td></tr>`)
                .join('')}
            </tbody>
          </table>
        </div>
      </div>
    </div>

    <details class="archive-box">
      <summary>Archive · Earlier system tests &amp; on-hold runs (${archivedExps.length})</summary>
      <div class="archive-inner two-col">
        ${archivedExps
          .map(
            (e) => `
          <button class="card-btn" data-open-type="experiment" data-open-id="${esc(e.id)}">
            <div class="card-top">
              <span class="mono-muted">EXP ${e.number} · ${esc(e.category)}</span>
              ${statusChip(e.status)}
            </div>
            <h3 class="card-title">${esc(e.plainTitle || e.question)}</h3>
            <div class="card-desc">${esc(e.question)}</div>
            <div class="card-foot">${e.validRunsCount} valid runs · ${e.excludedRunsCount} excluded</div>
          </button>`,
          )
          .join('')}
      </div>
    </details>
  `;
}

function renderPressSources(sources) {
  const list = Array.isArray(sources) ? sources : [];
  const filter = state.sourceKindFilter || 'all';
  const kindsPresent = ['dashboard', 'leaderboard', 'tracker', 'newsletter', 'dataset'].filter((k) =>
    list.some((s) => s.kind === k),
  );
  const dueCount = list.filter((s) => s.isDue).length;
  const visible = (filter === 'all' ? list : list.filter((s) => s.kind === filter))
    .slice()
    .sort((a, b) => Number(Boolean(b.isDue)) - Number(Boolean(a.isDue)));
  const hostOf = (u) => {
    try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return u; }
  };

  return `
    <section class="watch-strip sources-shelf" id="press-sources-shelf">
      <div class="widget-head">
        <div>
          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
            <h2 class="widget-title">Sources (${list.length})</h2>
            ${
              dueCount > 0
                ? `<span class="chip warn">${dueCount} due for check</span>`
                : `<span class="chip go">All caught up</span>`
            }
          </div>
          <div class="mono-muted" style="margin-top:2px;">Curated radar feeding Press, Lab &amp; Room · live embedded-data diffing + trajectory history</div>
        </div>
        <div class="filter-pills">
          <button type="button" class="filter-pill ${filter === 'all' ? 'active' : ''}" data-source-kind="all">All (${list.length})</button>
          ${kindsPresent
            .map((k) => {
              const cnt = list.filter((s) => s.kind === k).length;
              return `<button type="button" class="filter-pill ${filter === k ? 'active' : ''}" data-source-kind="${k}">${k[0].toUpperCase() + k.slice(1)} (${cnt})</button>`;
            })
            .join('')}
          ${
            !IS_STATIC
              ? `<button type="button" class="mini-action pursue" id="btn-source-sweep" title="Probe due sources (0 tokens) and queue a bounded Press sweep pass">${
                  dueCount > 0 ? `Run Radar Sweep (${dueCount} due)` : 'Run Radar Sweep'
                }</button>
                 <button type="button" class="mini-action approve" id="btn-toggle-add-source">${state.showAddSource ? 'Close' : '+ Add Source'}</button>`
              : ''
          }
        </div>
      </div>

      ${
        !IS_STATIC && state.showAddSource
          ? `<form id="add-source-form" class="source-add-form">
              <div class="source-add-row">
                <input id="source-url-input" class="field-input" type="url" placeholder="https://example.org/tracker" required>
                <input id="source-watch-input" class="field-input" type="text" maxlength="320" placeholder="What kind of delta matters? (1 line)" required>
                <button type="submit" class="btn-primary">Add</button>
              </div>
              <div class="source-add-meta">
                <input id="source-name-input" class="field-input" type="text" maxlength="100" placeholder="Name (optional — defaults to domain)">
                <select id="source-kind-input" class="dial-select" aria-label="Source kind">
                  <option value="dashboard">Dashboard</option>
                  <option value="tracker" selected>Tracker</option>
                  <option value="leaderboard">Leaderboard</option>
                  <option value="newsletter">Newsletter</option>
                  <option value="dataset">Dataset</option>
                </select>
                <select id="source-cadence-input" class="dial-select" aria-label="Check cadence">
                  <option value="weekly" selected>Weekly</option>
                  <option value="monthly">Monthly</option>
                  <option value="manual">Manual</option>
                </select>
                <div class="source-feeds-checks" aria-label="Feeds departments">
                  <span class="mono-muted">Feeds:</span>
                  ${['press', 'lab', 'room', 'studio', 'design']
                    .map(
                      (b) =>
                        `<label class="mono-muted"><input type="checkbox" name="source-feeds" value="${b}" ${b === 'press' ? 'checked' : ''}> ${b[0].toUpperCase() + b.slice(1)}</label>`,
                    )
                    .join('')}
                </div>
              </div>
              <input id="source-why-input" class="field-input" type="text" maxlength="320" placeholder="Why it earned a spot (optional — 1 line)">
            </form>`
          : ''
      }

      ${
        visible.length
          ? `<div class="source-grid">
              ${visible
                .map((s) => {
                  const defaultSpin = (s.feeds || [])[0] || 'press';
                  const dueCls = s.isDue ? (s.daysUntilDue < 0 ? 'nogo' : 'warn') : '';
                  const deltas = Array.isArray(s.deltas) ? s.deltas : [];
                  const fetchBadge =
                    s.fetchMode === 'embedded-json'
                      ? `<span class="chip go" title="Embedded JSON chart series parsed deterministically at 0 tokens">JS data parsed</span>`
                      : s.fetchMode === 'js-shell'
                        ? `<span class="chip warn" title="Client-rendered JS shell — plain WebFetch cannot read charts here">JS shell</span>`
                        : '';
                  const seriesList = Array.isArray(s.seriesPreview?.series) ? s.seriesPreview.series : [];
                  const fmtSeriesVal = (v) => {
                    if (typeof v !== 'number' || !Number.isFinite(v)) return String(v ?? '—');
                    return Number.isInteger(v) ? v.toLocaleString('en-US') : v.toLocaleString('en-US', { maximumFractionDigits: 2 });
                  };
                  return `
                <article class="source-card ${s.isDue ? 'is-due' : ''}">
                  <div class="card-top">
                    <div style="display:flex;gap:5px;align-items:center;flex-wrap:wrap;">
                      <span class="chip info">${esc(s.kind || 'tracker')}</span>
                      <span class="chip ${dueCls}" title="${s.nextDueAt ? `Next check: ${s.nextDueAt}` : 'Manual cadence'}">${esc(s.statusLabel || s.cadence || 'weekly')}</span>
                      ${fetchBadge}
                      ${(s.feeds || []).map((f) => `<span class="mono-muted">${esc(f.toUpperCase())}</span>`).join('<span class="mono-muted">·</span>')}
                    </div>
                    <div class="idea-actions">
                      ${!IS_STATIC ? `<button type="button" class="mini-action" data-source-check="${esc(s.id)}" title="Live probe & diff right now (0 tokens)">Check now</button>` : ''}
                      <a class="mini-action" href="${safeHref(s.url)}" target="_blank" rel="noopener noreferrer" title="Open ${esc(s.name)}">Open ↗</a>
                    </div>
                  </div>
                  <div class="source-title-row">
                    <a class="source-name-link" href="${safeHref(s.url)}" target="_blank" rel="noopener noreferrer">${esc(s.name)}</a>
                    <span class="mono-muted">${esc(hostOf(s.url))}</span>
                  </div>
                  <div class="source-watch-line"><strong>Watch for:</strong> ${esc(s.watchFor || '—')}</div>
                  <div class="source-delta-box">
                    <div class="mono-muted">${s.lastCheckedAt ? `Last checked ${esc(s.lastCheckedAt)}` : 'Not checked yet'}${s.nextDueAt ? ` · next ${esc(s.nextDueAt)}` : ''}</div>
                    <div>${esc(s.lastDelta || 'No delta logged yet.')}</div>
                    ${
                      seriesList.length
                        ? `<details class="source-series-details">
                            <summary class="mono-muted">Live series (${seriesList.length} · newest ${esc(s.seriesPreview.newestPeriod || '—')})</summary>
                            <div class="source-series-grid">
                              ${seriesList
                                .map((item) => {
                                  const valStr = fmtSeriesVal(item.latestValue);
                                  let pctHtml = '';
                                  if (
                                    typeof item.latestValue === 'number' &&
                                    typeof item.previousValue === 'number' &&
                                    item.previousValue !== 0
                                  ) {
                                    const pct = ((item.latestValue - item.previousValue) / Math.abs(item.previousValue)) * 100;
                                    const sign = pct > 0 ? '+' : '';
                                    pctHtml = `<span class="mono-muted source-series-pct">${sign}${pct.toFixed(1)}%</span>`;
                                  }
                                  const prefill = `${s.name} — ${item.key} hit ${valStr} (${item.latestPeriod}): `;
                                  return `
                                    <div class="source-series-row">
                                      <span class="source-series-key">${esc(item.key)}</span>
                                      <span class="mono-muted">${esc(item.latestPeriod || '—')}</span>
                                      <span class="source-series-val">${esc(valStr)} ${pctHtml}</span>
                                      ${
                                        !IS_STATIC
                                          ? `<button type="button" class="mini-action source-series-pick" data-source-prefill-hunch="${esc(s.id)}" data-hunch-text="${esc(prefill)}" title="Drop into hunch box below">Hunch</button>`
                                          : ''
                                      }
                                    </div>`;
                                })
                                .join('')}
                            </div>
                          </details>`
                        : ''
                    }
                    ${
                      deltas.length > 1
                        ? `<details class="source-history-details">
                            <summary class="mono-muted">Trajectory (${deltas.length} checks)</summary>
                            <ul class="source-history-list">
                              ${deltas.map((d) => `<li><span class="mono-muted">${esc(d.at || '—')}</span> · ${esc(d.delta)}</li>`).join('')}
                            </ul>
                          </details>`
                        : ''
                    }
                  </div>
                  ${s.why ? `<div class="source-why-line">${esc(s.why)}</div>` : ''}
                  ${
                    !IS_STATIC
                      ? `<div class="source-foot">
                          <div class="source-spin-row">
                            <input class="field-input source-hunch-input" data-source-hunch="${esc(s.id)}" type="text" maxlength="240" placeholder="What caught your eye? (optional hunch)">
                            <select class="dial-select" data-source-spin-branch="${esc(s.id)}" aria-label="Target branch for Spin into Idea">
                              ${['press', 'lab', 'room', 'studio', 'design']
                                .map((b) => `<option value="${b}" ${b === defaultSpin ? 'selected' : ''}>${b[0].toUpperCase() + b.slice(1)}</option>`)
                                .join('')}
                            </select>
                            <button type="button" class="mini-action pursue" data-source-spin="${esc(s.id)}">Spin →</button>
                          </div>
                          <details class="source-edit-details">
                            <summary class="mono-muted">Edit / Log delta</summary>
                            <form class="source-delta-form" data-source-delta-form="${esc(s.id)}">
                              <label class="mono-muted">Log new delta (appends to trajectory)</label>
                              <input class="field-input" data-source-delta-input="${esc(s.id)}" type="text" maxlength="320" placeholder="What changed since last look?">
                              <label class="mono-muted">Watch for</label>
                              <input class="field-input" data-source-edit-watch="${esc(s.id)}" type="text" maxlength="320" value="${esc(s.watchFor || '')}">
                              <label class="mono-muted">Why it earned a spot</label>
                              <input class="field-input" data-source-edit-why="${esc(s.id)}" type="text" maxlength="320" value="${esc(s.why || '')}">
                              <div class="source-add-meta">
                                <select class="dial-select" data-source-edit-kind="${esc(s.id)}">
                                  ${['dashboard', 'tracker', 'leaderboard', 'newsletter', 'dataset']
                                    .map((k) => `<option value="${k}" ${k === s.kind ? 'selected' : ''}>${k[0].toUpperCase() + k.slice(1)}</option>`)
                                    .join('')}
                                </select>
                                <select class="dial-select" data-source-edit-cadence="${esc(s.id)}">
                                  ${['weekly', 'monthly', 'manual']
                                    .map((c) => `<option value="${c}" ${c === s.cadence ? 'selected' : ''}>${c[0].toUpperCase() + c.slice(1)}</option>`)
                                    .join('')}
                                </select>
                                <div class="source-feeds-checks">
                                  ${['press', 'lab', 'room', 'studio', 'design']
                                    .map(
                                      (b) =>
                                        `<label class="mono-muted"><input type="checkbox" name="edit-feeds" value="${b}" ${(s.feeds || []).includes(b) ? 'checked' : ''}> ${b[0].toUpperCase() + b.slice(1)}</label>`,
                                    )
                                    .join('')}
                                </div>
                              </div>
                              <div class="idea-actions" style="margin-top:6px;">
                                <button type="submit" class="mini-action approve">Save changes</button>
                                <button type="button" class="mini-action" data-source-check-press="${esc(s.id)}" title="Probe live + queue a Press Worker verification step">Queue Press check</button>
                                <button type="button" class="mini-action stop-btn" data-source-delete="${esc(s.id)}">Remove</button>
                              </div>
                            </form>
                          </details>
                        </div>`
                      : ''
                  }
                </article>`;
                })
                .join('')}
            </div>`
          : `<div class="mono-muted">No sources in this filter yet. Click <strong>+ Add Source</strong> to absorb a dashboard, tracker, or newsletter in 10 seconds.</div>`
      }
    </section>`;
}

function renderPress() {
  const press = state.data.departments.press;
  const goals = press.goalConfig?.goals || [];
  const sources = press.sources || state.data.sources || [];

  document.getElementById('view-press').innerHTML = `
    <div class="page-head">
      <div>
        <h1 class="page-title">Press</h1>
        <p class="page-sub">${
          IS_STATIC
            ? 'Primary-source fact-checking & editorial research: every claim cites original documents (filings, papers, transcripts) and schedules future check-ins.'
            : 'Living Worldview desk. Sources, narratives, fun facts, and frontier AI research.'
        }</p>
      </div>
      <div class="page-head-actions">
        <span class="hat-badge">Deniz · Chief Editor</span>
        ${press.appUrl ? `<a class="app-link-btn" href="${safeHref(press.appUrl)}" target="_blank" rel="noopener">Open Living Worldview ↗</a>` : ''}
      </div>
    </div>

    ${renderPlateBar(press)}

    <div class="section-bar"><h2 class="section-title">Editorial Goals</h2></div>
    <div class="two-col" style="margin-bottom:20px;">
      ${(() => {
        const goalIds = new Set(goals.map((g) => g.id));
        const orphaned = sortProjectsRunningFirst(
          (press.projects || []).filter((p) => p.status !== 'cancelled' && !goalIds.has(p.goalId)),
        );
        return (
          goals
            .map((g) => {
              const assigned = sortProjectsRunningFirst((press.projects || []).filter((p) => p.goalId === g.id && p.status !== 'cancelled'));
              return `
                <div class="goal-card">
                  <div class="card-top">
                    <h3 class="card-title">${esc(g.name)}</h3>
                    <span class="mono-muted">${assigned.length} proj</span>
                  </div>
                  <div class="card-desc">${esc(g.description)}</div>
                  ${assigned.length ? `<div class="idea-list" style="margin-top:4px;">${assigned.map(renderProjectCard).join('')}</div>` : ''}
                </div>`;
            })
            .join('') +
          (orphaned.length
            ? `<div class="goal-card">
                <div class="card-top">
                  <h3 class="card-title">Handed-Off &amp; Cross-Branch</h3>
                  <span class="mono-muted">${orphaned.length} proj</span>
                </div>
                <div class="card-desc">Projects handed off from another branch or carrying a cross-branch goal.</div>
                <div class="idea-list" style="margin-top:4px;">${orphaned.map(renderProjectCard).join('')}</div>
              </div>`
            : '')
        );
      })()}
    </div>

    ${renderPressSources(sources)}
    ${renderBranchWatches(press)}

    <div class="section-bar"><h2 class="section-title">Active Briefs &amp; Claim Checkups</h2></div>
    <div class="two-col">
      ${(press.inquiries || [])
        .map(
          (inq) => `
        <button class="card-btn" data-open-type="inquiry" data-open-id="${esc(inq.id)}">
          <div class="card-top">
            <span class="mono-muted">${esc(inq.profileName)}</span>
            <span class="chip info">${inq.recordCount ?? '—'} records</span>
          </div>
          <h3 class="card-title">${esc(inq.question)}</h3>
          <div class="card-desc">${esc(inq.answerSentences?.[0]?.text || 'Open editorial research thread.')}</div>
          <div class="card-foot">${inq.answerSentences?.length || 0} cited sentences</div>
        </button>`,
        )
        .join('')}
      ${(press.extractions || [])
        .slice()
        .reverse()
        .map(
          (ex) => `
        <button class="card-btn" data-open-type="extraction" data-open-id="${esc(ex.id)}">
          <div class="card-top">
            <span class="mono-muted">@${esc(ex.creatorHandle)} · ${esc(ex.postDate)}</span>
            ${
              ex.claimsCount === 0
                ? `<span class="chip go">0/0 Filtered</span>`
                : `<span class="chip warn">${ex.checkedCount}/${ex.claimsCount} Checked</span>`
            }
          </div>
          <h3 class="card-title">${ex.claimsCount === 0 ? 'Refused untestable rumor post' : esc(ex.claims[0].claim)}</h3>
          <div class="card-desc">${
            ex.claimsCount === 0
              ? 'Selective claim extractor returned zero claims instead of inventing checkable assertions.'
              : `${ex.claimsCount} structured claims with exact quotes and observable criteria.`
          }</div>
          <div class="card-foot">Click for quotes, criteria &amp; primary sources</div>
        </button>`,
        )
        .join('')}
    </div>
  `;
}

function studioOpenUrl(appInfo) {
  if (!appInfo) return '';
  const isLoopback = ['127.0.0.1', 'localhost', '::1', '[::1]'].includes(window.location.hostname);
  if (!isLoopback && appInfo.proxyUrl) return appInfo.proxyUrl;
  return appInfo.url || appInfo.proxyUrl || '';
}

function renderStudio() {
  const studio = state.data.departments.studio;
  const sovereign = (state.data.sovereignProjects || [])[0];
  const categories = studio.goalConfig?.categories || [];
  const studioAppsData = state.data.studioApps || { managedRunningCount: 0, apps: {} };
  const appMap = studioAppsData.apps || {};
  const managedRunning = studioAppsData.managedRunningCount || 0;

  document.getElementById('view-studio').innerHTML = `
    <div class="page-head">
      <div>
        <h1 class="page-title">Studio</h1>
        <p class="page-sub">${
          IS_STATIC
            ? 'Standalone utility apps, desktop prototypes, and internal tools built and verified across the workbench.'
            : 'DO.Inc workshop. Start, open, or stop local apps directly from their cards.'
        }</p>
      </div>
      <div class="page-head-actions">
        <span class="hat-badge">Deniz · Client</span>
        ${
          managedRunning > 0
            ? `<button class="mini-action stop-btn" id="btn-studio-stop-all">Stop All Servers (${managedRunning})</button>`
            : ''
        }
        <button class="app-link-btn" data-jump-ledger="studio">Plain-English Capability Ledger →</button>
      </div>
    </div>

    ${renderPlateBar(studio)}

    ${
      sovereign
        ? `<div class="sovereign-strip">
            <div><strong>${esc(sovereign.name)}</strong> — ${esc(sovereign.summary)}</div>
            <span class="chip">Founder-Owned · Separate</span>
          </div>`
        : ''
    }

    ${
      IS_STATIC && (studio.products || []).some((p) => p.demoUrl)
        ? `<div class="panel" style="margin-bottom:18px;">
            <div class="section-bar" style="margin-bottom:10px;">
              <h2 class="section-title">Try Interactive Browser Demos (${(studio.products || []).filter((p) => p.demoUrl).length})</h2>
              <span class="mono-muted">No install or API key needed — live browser app + pre-recorded real sessions</span>
            </div>
            <div class="two-col">
              ${(studio.products || [])
                .filter((p) => p.demoUrl)
                .map(
                  (p) => `
                  <div class="studio-card running">
                    <div class="studio-card-body" style="cursor:default;">
                      <div class="card-top">
                        <span class="mono-muted">${esc(p.category)}</span>
                        <span class="chip go">${esc(p.demoBadge || 'Interactive Demo')}</span>
                      </div>
                      <h3 class="card-title">${esc(p.name)}</h3>
                      <div class="card-desc">${esc(p.note)}</div>
                    </div>
                    <div class="studio-card-bar">
                      <div class="idea-actions">
                        <a class="mini-action approve" href="${esc(safeHref(p.demoUrl))}" target="_blank" rel="noopener">${esc(p.demoCta || 'Open Demo ↗')}</a>
                      </div>
                      <button class="text-link-btn" data-open-type="product" data-open-id="${esc(p.id)}">Details →</button>
                    </div>
                  </div>`,
                )
                .join('')}
            </div>
          </div>`
        : ''
    }

    ${categories
      .map((cat) => {
        const prods = (studio.products || []).filter((p) => p.group === cat.id);
        if (IS_STATIC && prods.length === 0) return '';
        return `
          <div class="section-bar" style="margin-top:18px;">
            <h2 class="section-title">${esc(cat.name)} (${prods.length})</h2>
            <span class="mono-muted">${esc(cat.description)}</span>
          </div>
          <div class="three-col">
            ${prods
              .map((p) => {
                const appInfo = appMap[p.id];
                const isWeb = appInfo?.kind === 'web';
                const isNative = appInfo?.kind === 'native' && appInfo?.launchable;
                const isRunning = Boolean(appInfo?.running);
                const isManaged = Boolean(appInfo?.managed);
                const isBusy = Boolean(state.studioBusy?.[p.id]);
                const errMsg = state.studioErrors?.[p.id] || '';

                let statusBadge = '';
                let controlsHtml = `<span class="mono-muted">${esc(p.localBadge || 'Local Tool / Pipeline')}</span>`;

                if (IS_STATIC && p.demoUrl) {
                  statusBadge = `<span class="chip go">${esc(p.demoBadge || 'Interactive Demo')}</span>`;
                  controlsHtml = `<a class="mini-action approve" href="${esc(safeHref(p.demoUrl))}" target="_blank" rel="noopener">${esc(p.demoCta || 'Open Demo ↗')}</a>`;
                } else if (IS_STATIC && p.localBadge) {
                  statusBadge = `<span class="mono-muted">${esc(p.localBadge)}</span>`;
                  controlsHtml = `<span class="mono-muted">Runs locally on macOS</span>`;
                } else if (isWeb) {
                  if (isRunning) {
                    statusBadge = `<span class="chip go">● :${esc(appInfo.port)}</span>`;
                    controlsHtml = `
                      <a class="mini-action approve" href="${safeHref(studioOpenUrl(appInfo))}" target="_blank" rel="noopener">Open ↗</a>
                      ${
                        isManaged
                          ? `<button class="mini-action stop-btn" data-studio-stop="${esc(p.id)}" ${isBusy ? 'disabled' : ''}>${isBusy ? 'Stopping…' : 'Stop'}</button>`
                          : `<span class="mono-muted" title="Started outside NE·ONE">External</span>`
                      }`;
                  } else if (appInfo?.launchable === false) {
                    statusBadge = `<span class="mono-muted">Unavailable</span>`;
                    controlsHtml = `<span class="mono-muted">Not installed on this host</span>`;
                  } else {
                    statusBadge = `<span class="mono-muted">Stopped</span>`;
                    controlsHtml = `
                      <button class="mini-action pursue" data-studio-start="${esc(p.id)}" data-studio-name="${esc(p.name)}" ${isBusy ? 'disabled' : ''}>
                        ${isBusy ? 'Starting…' : 'Start & Open ↗'}
                      </button>`;
                  }
                } else if (isNative) {
                  statusBadge = `<span class="mono-muted">macOS App</span>`;
                  controlsHtml = `
                    <button class="mini-action pursue" data-studio-start="${esc(p.id)}" data-studio-name="${esc(p.name)}" data-studio-native="1" ${isBusy ? 'disabled' : ''}>
                      ${isBusy ? 'Opening…' : 'Open App ↗'}
                    </button>
                    <button class="mini-action stop-btn" data-studio-stop="${esc(p.id)}" ${isBusy ? 'disabled' : ''}>Quit</button>`;
                }

                return `
              <div class="studio-card ${isRunning ? 'running' : ''}">
                <button class="studio-card-body" data-open-type="product" data-open-id="${esc(p.id)}">
                  <div class="card-top">
                    <span class="mono-muted">${esc(p.category)}</span>
                    ${statusBadge}
                  </div>
                  <h3 class="card-title">${esc(p.name)}</h3>
                  <div class="card-desc">${esc(p.note)}</div>
                </button>
                ${errMsg ? `<div class="studio-card-err">${esc(errMsg)}</div>` : ''}
                <div class="studio-card-bar">
                  <div class="idea-actions">${controlsHtml}</div>
                  <button class="text-link-btn" data-open-type="product" data-open-id="${esc(p.id)}">Details →</button>
                </div>
              </div>`;
              })
              .join('') || '<div class="mono-muted">No tools in this category yet.</div>'}
          </div>`;
      })
      .join('')}
  `;
}

function renderRoom() {
  const room = state.data.departments.room;
  const goals = room.goalConfig?.goals || [];

  document.getElementById('view-room').innerHTML = `
    <div class="page-head">
      <div>
        <h1 class="page-title">Room</h1>
        <p class="page-sub">${esc(room.goalConfig?.sharedNote || room.subtitle)}</p>
      </div>
      <div class="page-head-actions">
        <span class="hat-badge">Deniz · Director</span>
        <button class="btn-secondary" data-goto-view="lab">Partner: Lab ↔</button>
        ${room.appUrl ? `<a class="app-link-btn" href="${safeHref(room.appUrl)}" target="_blank" rel="noopener">Open Room ↗</a>` : ''}
      </div>
    </div>

    ${renderPlateBar(room)}
    ${renderBranchWatches(room)}

    <div class="section-bar"><h2 class="section-title">Goals (Shared with Lab)</h2></div>
    ${renderGoalCards('room', goals, room.projects || [])}

    <div class="section-bar"><h2 class="section-title">Key Simulation Findings</h2></div>
    <div class="two-col">
      ${(room.summaries || [])
        .map(
          (f) => `
        <button class="card-btn" data-open-type="roomSummary" data-open-id="${esc(f.id)}">
          <div class="card-top">
            <span class="mono-muted">${esc(f.date)}</span>
            <span class="chip ${esc(f.verdictKind || 'info')}">${esc(f.verdict)}</span>
          </div>
          <h3 class="card-title">${esc(f.title)}</h3>
          <div class="card-desc">${esc(f.summary)}</div>
          <div class="card-foot">${esc(f.counts)}</div>
        </button>`,
        )
        .join('')}
    </div>

    <details class="archive-box">
      <summary>Archive · Earlier Room operations (${room.operations?.length || 0})</summary>
      <div class="archive-inner panel" style="margin-bottom:0;">
        <table class="dossier-table">
          <thead><tr><th>Thread</th><th>Owner</th><th>Status</th></tr></thead>
          <tbody>
            ${(room.operations || [])
              .map(
                (op) => `<tr>
                  <td><strong>${esc(op.plainTitle)}</strong></td>
                  <td>${esc(op.owner)}</td>
                  <td>${statusChip(op.status.length > 26 ? op.status.slice(0, 26) + '…' : op.status)}</td>
                </tr>`,
              )
              .join('')}
          </tbody>
        </table>
      </div>
    </details>
  `;
}

function renderDesign() {
  const design = state.data.departments.design;
  const goals = design.goalConfig?.goals || [];

  document.getElementById('view-design').innerHTML = `
    <div class="page-head">
      <div>
        <h1 class="page-title">Design</h1>
        <p class="page-sub">Visual language, shared UI tokens, and plain-English legibility across every NE·ONE lab.</p>
      </div>
      <div class="page-head-actions">
        <span class="hat-badge">Deniz · Art Director</span>
      </div>
    </div>

    ${renderPlateBar(design)}

    <div class="section-bar"><h2 class="section-title">Design Goals</h2></div>
    ${renderGoalCards('design', goals, design.projects || [])}

    <div class="section-bar"><h2 class="section-title">Shared Editorial Token System</h2></div>
    <div class="swatch-grid">
      ${(design.tokens || [])
        .map(
          (t) => `
        <div class="swatch-card">
          <div class="swatch-color" style="background:${esc(t.hex)}"></div>
          <div class="swatch-meta">
            <strong>${esc(t.name)}</strong> <span class="mono-muted">${esc(t.hex)}</span>
            <div class="card-desc" style="font-size:12px;">${esc(t.usage)}</div>
          </div>
        </div>`,
        )
        .join('')}
    </div>
  `;
}

function renderWeeks() {
  const d = state.data;
  const weeks = d.weeks || { currentWeek: { id: '2026-W50', label: 'Current Week' }, archive: [] };
  const cur = weeks.currentWeek || {};
  const archive = weeks.archive || [];
  const focus = d.weeklyFocus || {};
  const allProjects = d.projects || [];
  const isDone = (p) => isProjectDone(p);
  const activeOpen = allProjects.filter((p) => p.kind !== 'fix' && p.status === 'active' && !isDone(p));
  const completedThisWeek = allProjects.filter(isDone);
  const clusters = groupProjectsByPurpose(activeOpen, cur.purposes || []);
  const activePurposeCount = clusters.filter((c) => c.isActive).length;
  const scatter = scatterMeta(activePurposeCount);
  const weekTok = d.tokenLedger?.weekTokens || 0;

  document.getElementById('view-weeks').innerHTML = `
    <div class="page-head">
      <div>
        <h1 class="page-title">Weekly Overview &amp; Archive</h1>
        <p class="page-sub">Track whether active work shares a clear purpose — and close each week cleanly into permanent history.</p>
      </div>
      <div class="page-head-actions">
        ${!state.publicMode ? `<button class="btn-secondary" id="btn-ops-map">Chief of Ops: Map Links</button>` : ''}
      </div>
    </div>

    <section class="panel" style="margin-bottom:22px;">
      <div class="card-top" style="margin-bottom:10px;flex-wrap:wrap;">
        <div>
          <span class="hat-badge">CURRENT · ${esc(cur.id || '')}</span>
          <span class="mono-muted" style="margin-left:8px;">${esc(cur.label || '')}</span>
        </div>
        <div style="display:flex;flex-wrap:wrap;gap:6px;align-items:center;">
          <span class="chip ${scatter.cls}">${esc(scatter.label)}</span>
          <span class="mono-muted" style="white-space:nowrap;">${fmtTok(weekTok)} tok · ${completedThisWeek.length} completed</span>
        </div>
      </div>
      <h2 class="focus-card-title" style="font-size:22px;margin-bottom:10px;">${esc(focus.headline || 'Current week focus')}</h2>

      ${renderPurposeClusterList(clusters, allProjects, { editable: !state.publicMode && !IS_STATIC })}
      ${renderWeekPurposeForm('weeks')}

      ${
        !state.publicMode
          ? `<details class="tech-toggle" style="margin-top:16px;">
              <summary>Close &amp; Archive ${esc(cur.id || 'this week')} → Roll into next week</summary>
              <form id="close-week-form" class="modal-form" style="margin-top:12px;">
                <label class="field-label">
                  What actually moved the needle (or got scattered) this week?
                  <textarea id="close-week-reflection" class="field-input" rows="2" maxlength="600" placeholder="1–2 honest sentences for your weekly archive…"></textarea>
                </label>
                <label class="field-label">
                  Next week's primary focus headline
                  <input id="close-week-next-headline" class="field-input" type="text" maxlength="180" placeholder="e.g., Ship Experiment 7 replicates & Living Worldview verification history">
                </label>
                <div class="modal-actions">
                  <button type="submit" class="btn-primary">Close &amp; Archive Week →</button>
                </div>
              </form>
            </details>`
          : `<div class="mono-muted" style="margin-top:12px;">Switch to Local Full to close and archive this week.</div>`
      }
    </section>

    <div class="section-bar">
      <h2 class="section-title">Past Weeks Archive (${archive.length})</h2>
    </div>
    ${
      archive.length
        ? `<div class="two-col">
            ${archive
              .map(
                (w) => `
              <article class="panel week-archive-card">
                <div class="card-top">
                  <span class="hat-badge">${esc(w.id)}</span>
                  <span class="chip ${w.scatterVerdict === 'focused' ? 'go' : w.scatterVerdict === 'stretched' ? 'warn' : 'nogo'}">${esc(w.scatterVerdict || 'archived')} · ${w.activePurposeCount || 0} purpose(s)</span>
                </div>
                <h3 class="card-title" style="margin-top:8px;">${esc(w.headline || w.label)}</h3>
                <div class="mono-muted">${esc(w.label || '')} · ${fmtTok(w.tokensUsed || 0)} tok · ${w.completedCount || 0} completed</div>
                ${w.reflection ? `<p class="card-desc" style="margin-top:8px;">${esc(w.reflection)}</p>` : ''}
                ${
                  (w.purposeClusters || []).length
                    ? `<div style="margin-top:10px;display:flex;flex-direction:column;gap:6px;">
                        ${w.purposeClusters
                          .map(
                            (pc) => `
                          <div class="mono-muted">${pc.date ? `<span class="chip purpose-date-chip" style="margin-right:4px;">${esc(fmtPurposeDate(pc.date))}</span>` : ''}<strong>${esc(pc.purpose)}</strong>${(pc.branches || []).length ? ` (${(pc.branches || []).join(', ')})` : ''}${(pc.projects || []).length ? ` — ${(pc.projects || []).length} project(s)` : ''}</div>`,
                          )
                          .join('')}
                      </div>`
                    : ''
                }
              </article>`,
              )
              .join('')}
          </div>`
        : `<div class="panel mono-muted">No archived weeks yet. When you close ${esc(cur.id || 'this week')} above, its purpose clusters, scatter verdict, completed count, and reflection are permanently preserved here.</div>`
    }
  `;
}

function renderCompletedProjectLedgerCard(p) {
  const lp = p.workingLoop || [];
  const lastNote = lp.length ? lp[lp.length - 1].note : '';
  const tok = state.data?.tokenLedger?.byProject?.[p.id] || 0;
  const lineage = buildLineageMap(state.data?.projects || []).get(p.id);
  const dateSpan = p.createdAt && p.completedAt && p.createdAt !== p.completedAt ? `${p.createdAt} → ${p.completedAt}` : (p.completedAt || p.createdAt || '');
  return `
    <button class="card-btn" data-open-project="${esc(p.id)}">
      <div class="card-top">
        <span class="mono-muted">PROJECT · ${esc(goalLabel(p.branch, p.goalId))} · ${esc(dateSpan)}</span>
        <div style="display:flex;gap:5px;align-items:center;flex-wrap:wrap;">
          ${lineage ? `<span class="lineage-pill">Series #${lineage.stepNum}/${lineage.total}</span>` : ''}
          <span class="chip go">Completed ✓</span>
        </div>
      </div>
      <h3 class="card-title">${esc(p.title)}</h3>
      ${lineage?.parentTitle ? `<div class="lineage-sub">↳ Follows #${lineage.parentStepNum || '?'} · ${esc(lineage.parentTitle.slice(0, 72))}</div>` : ''}
      <div class="card-desc">${esc(p.summary || '')}</div>
      <div class="card-foot">
        <strong>${lp.length}/${lp.length} steps${tok > 0 ? ` · ${fmtTok(tok)} tok` : ''}</strong>${lastNote ? ` — ${esc(lastNote.slice(0, 140))}` : ''}
      </div>
    </button>`;
}

function renderLedger() {
  const { lab, press, studio, room } = state.data.departments;
  const tab = state.ledgerTab;
  const completedByBranch = (branch) =>
    (state.data.projects || [])
      .filter((p) => isProjectDone(p) && p.branch === branch)
      .sort((a, b) => {
        const endCmp = String(b.completedAt || b.createdAt || '').localeCompare(String(a.completedAt || a.createdAt || ''));
        if (endCmp !== 0) return endCmp;
        const startCmp = String(b.createdAt || '').localeCompare(String(a.createdAt || ''));
        if (startCmp !== 0) return startCmp;
        return String(b.id || '').localeCompare(String(a.id || ''));
      });

  const labDone = completedByBranch('lab');
  const pressDone = completedByBranch('press');
  const studioDone = completedByBranch('studio');
  const roomDone = completedByBranch('room');
  const designDone = completedByBranch('design');

  let body = '';
  if (tab === 'studio') {
    body = `
      <div class="two-col">
        ${studioDone.map(renderCompletedProjectLedgerCard).join('')}
        ${(studio.capabilities || [])
          .slice()
          .reverse()
          .map(
            (cap) => `
          <button class="card-btn" data-open-type="capability" data-open-id="${esc(cap.id)}">
            <div class="card-top">
              <span class="mono-muted">${esc(cap.lastVerified || 'Verified')}</span>
              <span class="chip go">Verified</span>
            </div>
            <h3 class="card-title">${esc(cap.title)}</h3>
            <div class="card-desc">${esc(cap.summary)}</div>
            <div class="card-foot"><strong>Limits:</strong> ${esc(cap.limits || 'Not separately listed')}</div>
          </button>`,
          )
          .join('')}
      </div>`;
  } else if (tab === 'lab') {
    body = `
      <div class="two-col">
        ${labDone.map(renderCompletedProjectLedgerCard).join('')}
        ${(lab.experiments || [])
          .slice()
          .reverse()
          .map(
            (e) => `
          <button class="card-btn" data-open-type="experiment" data-open-id="${esc(e.id)}">
            <div class="card-top">
              <span class="mono-muted">EXP ${e.number} · ${esc(e.date || '')}</span>
              ${statusChip(e.status)}
            </div>
            <h3 class="card-title">${esc(e.plainTitle || e.question)}</h3>
            <div class="card-desc">${esc(e.result?.soWhat?.slice(0, 200) || e.question)}</div>
            <div class="card-foot"><strong>Limits:</strong> ${esc(e.result?.limits?.slice(0, 160) || 'Click to inspect run table')}</div>
          </button>`,
          )
          .join('')}
      </div>`;
  } else if (tab === 'press') {
    body = `
      <div class="two-col">
        ${pressDone.map(renderCompletedProjectLedgerCard).join('')}
        ${(press.inquiries || [])
          .map(
            (inq) => `
          <button class="card-btn" data-open-type="inquiry" data-open-id="${esc(inq.id)}">
            <div class="card-top"><span class="mono-muted">BRIEF · ${esc(inq.profileName)}</span><span class="chip info">${inq.recordCount ?? '—'} records</span></div>
            <h3 class="card-title">${esc(inq.question)}</h3>
            <div class="card-desc">${esc(inq.answerSentences?.[0]?.text || '')}</div>
            <div class="card-foot">${esc(inq.answerConfidence || 'Open investigation')}</div>
          </button>`,
          )
          .join('')}
        ${(press.extractions || [])
          .map(
            (ex) => `
          <button class="card-btn" data-open-type="extraction" data-open-id="${esc(ex.id)}">
            <div class="card-top"><span class="mono-muted">@${esc(ex.creatorHandle)} · ${esc(ex.postDate)}</span><span class="chip ${ex.claimsCount === 0 ? 'go' : 'warn'}">${ex.checkedCount}/${ex.claimsCount} checked</span></div>
            <h3 class="card-title">${ex.claimsCount === 0 ? 'Refused untestable rumor post' : esc(ex.claims[0].claim)}</h3>
            <div class="card-desc">Click for exact quotes, criteria, and primary sources.</div>
            <div class="card-foot">Human-in-the-loop claim ledger</div>
          </button>`,
          )
          .join('')}
      </div>`;
  } else if (tab === 'design') {
    body = `
      <div class="two-col">
        ${
          designDone.length
            ? designDone.map(renderCompletedProjectLedgerCard).join('')
            : '<div class="panel mono-muted">No completed Design projects yet.</div>'
        }
      </div>`;
  } else {
    body = `
      <div class="two-col">
        ${roomDone.map(renderCompletedProjectLedgerCard).join('')}
        ${(room.summaries || [])
          .map(
            (f) => `
          <button class="card-btn" data-open-type="roomSummary" data-open-id="${esc(f.id)}">
            <div class="card-top"><span class="mono-muted">${esc(f.date)}</span><span class="chip ${esc(f.verdictKind)}">${esc(f.verdict)}</span></div>
            <h3 class="card-title">${esc(f.title)}</h3>
            <div class="card-desc">${esc(f.summary)}</div>
            <div class="card-foot"><strong>Limits:</strong> ${esc(f.limits)}</div>
          </button>`,
          )
          .join('')}
      </div>`;
  }

  document.getElementById('view-ledger').innerHTML = `
    <div class="page-head">
      <div>
        <h1 class="page-title">Ledger</h1>
        <p class="page-sub">Plain-English archive of completed projects, verified builds, experiments, briefs, and findings by department.</p>
      </div>
      <div class="filter-pills">
        ${[
          ['lab', `Lab (${labDone.length + (lab.experiments?.length || 0)})`],
          ['press', `Press (${pressDone.length + (press.inquiries?.length || 0) + (press.extractions?.length || 0)})`],
          ['studio', `Studio (${studioDone.length + (studio.capabilities?.length || 0)})`],
          ['room', `Room (${roomDone.length + (room.summaries?.length || 0)})`],
          ['design', `Design (${designDone.length})`],
        ]
          .map(([k, lbl]) => `<button class="filter-pill ${tab === k ? 'active' : ''}" data-ledger-tab="${k}">${esc(lbl)}</button>`)
          .join('')}
      </div>
    </div>
    ${body}
  `;
}

const DEFAULT_MODEL_CATALOG = [
  { id: 'deepseek/deepseek-flash', label: 'DeepSeek Flash (OpenGateway)', provider: 'opengateway' },
  { id: 'deepseek/deepseek-v4.1-flash-ultrafast', label: 'DeepSeek v4.1 Flash Ultrafast (OpenGateway)', provider: 'opengateway' },
  { id: 'moonshotai/kimi-k3-ultrafast', label: 'Kimi K3 Ultrafast (OpenGateway)', provider: 'opengateway' },
  { id: 'claude-sonnet-5-6', label: 'Claude Sonnet 5.6', provider: 'claude' },
  { id: 'claude-sonnet-5-5', label: 'Claude Sonnet 5.5', provider: 'claude' },
  { id: 'claude-opus-5-6', label: 'Claude Opus 5.6', provider: 'claude' },
  { id: 'claude-fable-5-2', label: 'Claude Fable 5.2', provider: 'claude' },
  { id: 'gemini-4-neon-xhigh', label: 'Gemini Neon (XHigh)', provider: 'agy' },
  { id: 'gemini-4-neon-high', label: 'Gemini Neon (High)', provider: 'agy' },
  { id: 'gemini-4-neon-medium', label: 'Gemini Neon (Medium)', provider: 'agy' },
  { id: 'gemini-4-neon-low', label: 'Gemini Neon (Low)', provider: 'agy' },
  { id: 'gemini-4-carbon-high', label: 'Gemini Carbon (High)', provider: 'agy' },
  { id: 'gemini-4-carbon-medium', label: 'Gemini Carbon (Medium)', provider: 'agy' },
  { id: 'gemini-helium-low', label: 'Gemini Helium (Low)', provider: 'agy' },
  { id: 'gemini-4-hydrogen-low', label: 'Gemini Hydrogen (Low)', provider: 'agy' },
];

function renderModelOptions(selected = '', { allowInherit = false, catalog = null } = {}) {
  const list = Array.isArray(catalog) && catalog.length ? catalog : DEFAULT_MODEL_CATALOG;
  const groups = {
    opengateway: { label: 'OpenGateway (.env key)', items: [] },
    claude: { label: 'Claude CLI', items: [] },
    agy: { label: 'Antigravity / Gemini CLI', items: [] },
  };
  for (const m of list) {
    (groups[m.provider] || groups.claude).items.push(m);
  }
  const hasSelected = !selected || list.some((m) => m.id === selected);
  return [
    allowInherit ? `<option value="" ${!selected ? 'selected' : ''}>Role default</option>` : '',
    !hasSelected ? `<option value="${esc(selected)}" selected>${esc(selected)} (custom)</option>` : '',
    ...Object.values(groups)
      .filter((g) => g.items.length)
      .map(
        (g) =>
          `<optgroup label="${esc(g.label)}">${g.items
            .map((m) => `<option value="${esc(m.id)}" ${selected === m.id ? 'selected' : ''}>${esc(m.label)}</option>`)
            .join('')}</optgroup>`,
      ),
  ].join('');
}

function renderEffortOptions(selected = '', { allowInherit = false } = {}) {
  const levels = ['none', 'low', 'medium', 'high', 'xhigh', 'max'];
  return [
    allowInherit ? `<option value="" ${!selected ? 'selected' : ''}>Role default</option>` : '',
    ...levels.map((lv) => `<option value="${lv}" ${selected === lv ? 'selected' : ''}>${lv}</option>`),
  ].join('');
}

function renderOrg() {
  const { org, company } = state.data;
  const curModels = state.data.models || {};
  const curEffort = state.data.effort || {};
  const hasOgKey = Boolean(state.data.providers?.openGatewayKey);
  document.getElementById('view-org').innerHTML = `
    <div class="page-head">
      <div>
        <h1 class="page-title">Org</h1>
        <p class="page-sub">${
          IS_STATIC
            ? 'How NE·ONE\'s five departments, project leads, and independent Critic verification rules work together.'
            : 'Pipeline, roles, what is currently on each lead\'s plate, and the objective rulers that check their work.'
        }</p>
      </div>
      <span class="mono-muted">8 roles · 5 branches · 2-round review cap</span>
    </div>

    <div class="notice-bar"><strong>Runtime note:</strong> ${esc(org?.runtimeHonesty || '')}</div>

    <div class="org-diagram">
      <div class="org-tier">
        <div class="org-node founder">
          <div class="org-node-title">${esc(company?.founder || 'Deniz')}</div>
          <div class="org-node-sub">Principal · Chief Editor · Client · Director · Art Director</div>
        </div>
      </div>
      <div class="org-arrow">▼ Master GO/STOP, Founder Desk &amp; Chief of Ops / Chief Engineer Layer ▼</div>
      <div class="org-tier">
        <div class="org-node"><div class="org-node-title">Chief of Ops</div><div class="org-node-sub">Intake questions &amp; plan pitches</div></div>
        <div class="org-node"><div class="org-node-title">Chief Engineer</div><div class="org-node-sub">Plumbing triage &amp; distilled escalations</div></div>
        <div class="org-node critic"><div class="org-node-title">Independent Critic</div><div class="org-node-sub">Objective rulers only</div></div>
      </div>
      <div class="org-arrow">▼ 5 autonomous branches — any branch can feed findings to any other ▼</div>
      <div class="org-tier">
        <div class="org-node"><div class="org-node-title">Press</div><div class="org-node-sub">Sources, Narratives, Fun Facts, Frontier AI</div></div>
        <div class="org-node"><div class="org-node-title">Lab</div><div class="org-node-sub">Models, Prompts, Benchmarks</div></div>
        <div class="org-node"><div class="org-node-title">Room</div><div class="org-node-sub">Models, Prompts, Benchmarks</div></div>
        <div class="org-node"><div class="org-node-title">Design</div><div class="org-node-sub">Tokens &amp; Legibility</div></div>
        <div class="org-node"><div class="org-node-title">Studio</div><div class="org-node-sub">Widgets &amp; Utility Tools</div></div>
      </div>
    </div>

    <div class="section-bar"><h2 class="section-title">Roles &amp; What Is On Their Plate</h2></div>
    <div class="three-col" style="margin-bottom:24px;">
      ${(org?.roles || [])
        .map((role) => {
          const branchId = role.id.endsWith('-lead') ? role.id.slice(0, -'-lead'.length) : null;
          const branchActive = branchId
            ? (state.data.departments?.[branchId]?.projects || []).filter((p) => p.status === 'active' && !isProjectDone(p))
            : [];
          const nowText = branchActive.length
            ? branchActive.map((p) => p.title).join(' · ')
            : role.plate?.now || '—';
          const roleStatus = branchActive.length ? `Active (${branchActive.length})` : role.plate?.status || 'Idle';
          return `
        <div class="role-card">
          <div class="card-top">
            <h3>${esc(role.title)}</h3>
            ${statusChip(roleStatus)}
          </div>
          <div class="role-plate-box">
            <div><strong>Now:</strong> ${esc(nowText)}</div>
            <div><strong>Next:</strong> ${esc(role.plate?.next || '—')}</div>
          </div>
          <div class="card-desc">${esc(role.purpose)}</div>
          ${
            role.rulerLines?.length
              ? `<div><div class="mono-muted" style="margin-bottom:4px;">OBJECTIVE RULER</div><ul>${role.rulerLines.map((l) => `<li>${esc(l)}</li>`).join('')}</ul></div>`
              : ''
          }
        </div>`;
        })
        .join('')}
    </div>

    <div class="section-bar">
      <h2 class="section-title">Ghost Roles (Dormant Specialists · Reawakened With Full Playbook)</h2>
      <span class="mono-muted">0 tokens while dormant · models: Opus 5.6 default · Gemini Neon leads/ops · Fable 5.2 critic · Sonnet 5.5 large scale</span>
    </div>
    <div class="three-col" style="margin-bottom:16px;">
      ${(state.data.ghosts || [])
        .map(
          (g) => `
        <div class="ghost-card ${g.status === 'awake' ? 'awake' : ''}">
          <div class="card-top">
            <strong>${esc(g.name)}</strong>
            ${statusChip(g.status)}
          </div>
          <div class="card-desc">${esc(g.specialty)}</div>
          <div class="proj-foot-row">
            <span class="mono-muted">${esc(g.model.replace('claude-', ''))} · ${g.lessonsCount || 0} playbook rules</span>
            ${
              !IS_STATIC
                ? `<button class="mini-action ${g.status === 'awake' ? '' : 'approve'}" data-ghost-awaken="${esc(g.id)}">
                    ${g.status === 'awake' ? 'Sleep' : 'Reawaken'}
                  </button>`
                : ''
            }
          </div>
        </div>`,
        )
        .join('')}
    </div>
    ${
      !IS_STATIC
        ? `<form id="ghost-form" class="panel" style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;">
            <input id="ghost-name-input" class="idea-input" type="text" maxlength="80" placeholder="Spawn new Ghost role (e.g., Video Script Editor)…" required>
            <input id="ghost-spec-input" class="idea-input" type="text" maxlength="220" placeholder="Specialty / what it owns…">
            <select id="ghost-model-input" class="idea-select">
              <option value="claude-opus-5-6">Opus 5.6 (default)</option>
              <option value="gemini-4-neon-medium">Gemini Neon (lead/ops)</option>
              <option value="claude-fable-5-2">Fable 5.2 (critic)</option>
              <option value="claude-sonnet-5-5">Sonnet 5.5 (large scale)</option>
            </select>
            <button type="submit" class="btn-primary">+ Spawn Ghost</button>
          </form>`
        : ''
    }
    ${
      !IS_STATIC
        ? `<div class="section-bar" style="margin-top:24px;">
            <h2 class="section-title">Model &amp; Effort Defaults</h2>
            <span class="mono-muted">OpenGateway key: ${hasOgKey ? '<strong style="color:var(--go-ink);">detected in .env</strong>' : '<strong style="color:var(--warn-ink);">not set in .env</strong>'} · overrides can also be set per step in any Project Drawer</span>
          </div>
          <form id="model-defaults-form" class="panel">
            <div class="model-defaults-grid">
              ${[
                ['defaultWorker', 'Default Worker', 'worker'],
                ['largeScale', 'Large Scale / Tidy-up', 'fix'],
                ['projectLead', 'Project Lead', 'lead'],
                ['chiefOfOps', 'Chief of Ops', 'chief'],
                ['chiefEngineer', 'Chief Engineer', 'engineering'],
                ['critic', 'Critic', 'critic'],
              ]
                .map(
                  ([mKey, label, eKey]) => `
                <div class="step-settings-field">
                  <span>${esc(label)}</span>
                  <select name="model:${esc(mKey)}">${renderModelOptions(curModels[mKey] || '')}</select>
                  <select name="effort:${esc(eKey)}" aria-label="${esc(label)} effort">${renderEffortOptions(curEffort[eKey] || 'medium')}</select>
                </div>`,
                )
                .join('')}
            </div>
            <div style="display:flex;align-items:center;gap:10px;">
              <button type="submit" class="btn-primary">Save Defaults</button>
              <span class="mono-muted" id="model-defaults-status"></span>
            </div>
          </form>`
        : ''
    }
  `;
}

function openIntakeModal(idea) {
  const allProjects = state.data?.projects || [];
  const branchGoals = state.data?.goals?.[idea.branch]?.goals || state.data?.goals?.[idea.branch]?.categories || [];
  const parentProj = idea.origin?.projectId ? allProjects.find((p) => p.id === idea.origin.projectId) : null;
  const parentLineage = parentProj ? buildLineageMap(allProjects).get(parentProj.id) : null;

  document.getElementById('intake-idea-id').value = idea.id;
  document.getElementById('intake-chat-lead').innerHTML = `
    ${
      idea.origin
        ? `<p><strong>Series continuation · Following up on ${esc(idea.origin.title)}</strong>${
            parentLineage ? ` <span class="lineage-pill">Will be #${parentLineage.total + 1} · started ${esc(parentLineage.dateStart)}</span>` : ''
          }<br>${esc(idea.origin.question)}</p>`
        : ''
    }
    <strong>Chief of Ops:</strong> You marked <em>“${esc(idea.text)}”</em> (${esc(idea.branch.toUpperCase())}) as <strong>Pursue</strong>. I'll stage this <strong>On Hold</strong> and pitch the plan to your Desk — nothing runs until you approve it there.
  `;
  const select = document.getElementById('intake-goal-input');
  select.innerHTML = branchGoals
    .map((g) => `<option value="${esc(g.id)}">${esc(g.name)} — ${esc(g.description)}</option>`)
    .join('') || `<option value="general">General</option>`;
  if (parentProj?.goalId && branchGoals.some((g) => g.id === parentProj.goalId)) {
    select.value = parentProj.goalId;
  }

  const openProjs = allProjects.filter((p) => p.status !== 'cancelled' && !isProjectDone(p));
  const depSelect = document.getElementById('intake-depends-input');
  if (depSelect) {
    depSelect.innerHTML =
      `<option value="">None — can start immediately in parallel</option>` +
      openProjs.map((p) => `<option value="${esc(p.id)}">[${esc(p.branch.toUpperCase())}] ${esc(p.title.slice(0, 64))}</option>`).join('');
  }
  const purposeInput = document.getElementById('intake-purpose-input');
  const purposePicks = document.getElementById('intake-purpose-picks');
  const existingPurpose =
    parentProj?.purpose ||
    openProjs.find((p) => p.branch === idea.branch && p.purpose)?.purpose ||
    '';
  if (purposeInput) {
    purposeInput.value = existingPurpose;
  }
  if (purposePicks) {
    const pastPurposes = collectPastPurposes(allProjects, existingPurpose);
    purposePicks.innerHTML = renderPurposePicks(pastPurposes, 'intake-purpose-input', existingPurpose);
  }

  const descInput = document.getElementById('intake-description-input');
  if (descInput) {
    descInput.value = idea.description || '';
    autoSizeTextarea(descInput);
  }
  setPendingUploads('intake', Array.isArray(idea.images) ? [...idea.images] : []);
  const cadenceEl = document.getElementById('intake-cadence-input');
  const watchBox = document.getElementById('intake-watch-fields');
  const triggerEl = document.getElementById('intake-watch-trigger');
  const dateEl = document.getElementById('intake-watch-date');
  const intervalEl = document.getElementById('intake-watch-interval');
  const condEl = document.getElementById('intake-watch-condition');
  if (cadenceEl) cadenceEl.value = 'sprint';
  if (watchBox) watchBox.hidden = true;
  if (triggerEl) triggerEl.value = 'date';
  if (dateEl) dateEl.value = '';
  if (intervalEl) intervalEl.value = '30';
  if (condEl) condEl.value = '';
  const dateWrap = document.getElementById('intake-watch-date-wrap');
  const intervalWrap = document.getElementById('intake-watch-interval-wrap');
  if (dateWrap) dateWrap.hidden = false;
  if (intervalWrap) intervalWrap.hidden = true;

  document.getElementById('intake-outcome-input').value = '';
  document.getElementById('intake-constraint-input').value = 'Real data only; keep within spare weekly quota';
  document.getElementById('intake-modal-backdrop').hidden = false;
  document.getElementById('intake-modal').hidden = false;
}

function closeIntakeModal() {
  document.getElementById('intake-modal-backdrop').hidden = true;
  document.getElementById('intake-modal').hidden = true;
}

function openProgramModal() {
  const form = document.getElementById('program-form');
  if (form) form.reset();
  const submitBtn = document.getElementById('program-submit-btn');
  if (submitBtn) {
    submitBtn.disabled = false;
    submitBtn.textContent = 'Stage Program →';
  }
  document.getElementById('program-modal-backdrop').hidden = false;
  document.getElementById('program-modal').hidden = false;
  setTimeout(() => document.getElementById('program-title-input')?.focus(), 20);
}

function closeProgramModal() {
  const bd = document.getElementById('program-modal-backdrop');
  const m = document.getElementById('program-modal');
  if (bd) bd.hidden = true;
  if (m) m.hidden = true;
}

async function openUsage(day, selected) {
  state.openProjectId = null;
  const body = document.getElementById('drawer-body');
  document.getElementById('drawer-eyebrow').textContent = 'NE·ONE · TOKEN USAGE';
  document.getElementById('drawer-title').textContent = 'Where the tokens went';
  document.getElementById('drawer-backdrop').hidden = false;
  document.getElementById('evidence-drawer').hidden = false;
  body.innerHTML = '<p>Loading usage…</p>';
  const marker = body.firstChild;
  try {
    const usageUrl = IS_STATIC ? './data/usage.json' : '/api/usage?public=' + (state.publicMode ? '1' : '0');
    const res = await fetch(usageUrl);
    if (!res.ok) throw Error();
    const data = await res.json();
    if (marker !== body.firstChild) return;
    day ||= data.todayStr;
    const dates = [...new Set([data.todayStr,...data.rows.map(r=>r.at.slice(0,10))])].sort().reverse();
    const rows = data.rows.filter(r=>r.at.startsWith(day) && (!selected || r.projectId===selected));
    const sum = rs=>rs.reduce((n,r)=>n+r.tokens,0);
    const total = sum(rows);
    const groups = [...new Set(rows.map(r=>r.projectId))].map(id=>({
      id, title:state.data.projects.find(p=>p.id===id)?.title || (id==='chief-of-ops'?'Chief of Ops':id),
      runs:rows.filter(r=>r.projectId===id).reverse()
    })).sort((a,b)=>sum(b.runs)-sum(a.runs));
    const weightedOf = r => r.weighted ?? (r.breakdown ? Math.round((r.breakdown.input||0) + (r.breakdown.written||0)*1.25 + (r.breakdown.read||0)*0.1 + (r.breakdown.output||0)*5) : 0);
    const split = rs=>{
      const values = [['output','Output (5×)'],['written','Cache writes (1.25×)'],['input','New input (1×)'],['read','Cache reads (0.1×)']]
        .map(([k,label])=>[label,rs.reduce((n,r)=>n+(r.breakdown?.[k]||0),0)]);
      const wTotal = rs.reduce((n,r)=>n+weightedOf(r),0);
      if (wTotal > 0) values.push(['Quota-weighted est.', wTotal]);
      values.push(['Total only (legacy)',sum(rs.filter(r=>!r.breakdown))]);
      return values.filter(([,n])=>n).map(([label,n])=>`<div class="usage-line"><span>${label}</span><b>${fmtNum(n)}</b></div>`).join('');
    };
    body.innerHTML = `<section class="usage">
      <div class="usage-line"><label>Day (UTC) <select id="usage-date">${dates.map(d=>`<option ${d===day?'selected':''}>${esc(d)}</option>`).join('')}</select></label>
      <button class="mini-action" id="usage-refresh">Refresh</button></div>
      <h3>${fmtNum(total)} tokens · ${rows.length} calls</h3>
      ${split(rows)}
      <p>Cache reads count repeated context at ~0.1× weight; output (~5×) and cache writes (~1.25×) drive real weekly quota. Earlier logs saved only raw totals and omitted Lead chats and intake. Separate experiment calls are outside this meter.</p>
      ${selected?'<button class="mini-action" id="usage-all">All projects</button>':''}
      ${groups.map((g,i)=>`<details ${i===0?'open':''}><summary>${esc(g.title)} · ${fmtTok(sum(g.runs))} · ${Math.round(100*sum(g.runs)/(total||1))}%</summary>
      ${g.runs.map(r=>`<article>
        <div class="usage-line"><strong>${esc(r.role||r.branch)} · ${esc(r.at.slice(11,16))} UTC</strong><b>${fmtNum(r.tokens)}</b></div>
        <div class="mono-muted">${esc(r.model)}${r.effort?` · effort ${esc(r.effort)}`:''} · ${esc(r.reason?.replaceAll('_',' '))}${r.partial?' · partial usage':''}</div>
        ${r.step?`<p>${esc(r.step)}</p>`:''}
        ${r.breakdown?split([r]):''}
        ${r.cap!=null?`<small>Run budget at start · ${r.cap?fmtTok(r.cap):'Uncapped'}</small>`:''}
        ${r.turns?`<div>${r.turns} assistant turns</div>`:''}
        ${Object.entries(r.toolCounts||{}).sort((a,b)=>b[1]-a[1]).map(([k,v])=>esc(k)+' × '+v).join(' · ')}
      </article>`).join('')}</details>`).join('')}
    </section>`;
    body.scrollTop=0;
    body.querySelector('#usage-refresh').onclick=()=>openUsage(day,selected);
    body.querySelector('#usage-date').onchange=e=>openUsage(e.target.value,selected);
    const all=body.querySelector('#usage-all');
    if(all) all.onclick=()=>openUsage(day);
  } catch { if(marker===body.firstChild) body.textContent='Usage unavailable. Reopen the meter to try again.'; }
}

function openDrawer(type, id) {
  if (type === 'usage') return openUsage(null,id);
  const { lab, press, studio, room } = state.data.departments;
  let eyebrow = 'RECORD';
  let title = 'Details';
  let body = '';

  if (type === 'experiment') {
    const exp = (lab.experiments || []).find((e) => e.id === id);
    if (!exp) return;
    eyebrow = `LAB · EXPERIMENT ${exp.number} · ${exp.category}`;
    title = exp.plainTitle || exp.question;
    body = `
      <div class="dossier-section">
        <h4>Research Question</h4>
        <p>${esc(exp.question)}</p>
        ${trialLinks(exp.id)}
        <div>${statusChip(exp.status)} <span class="mono-muted" style="margin-left:8px;">${exp.validRunsCount} valid · ${exp.excludedRunsCount} excluded · ${exp.correctionsCount} corrections</span></div>
      </div>
      ${
        exp.baselines?.length
          ? `<div class="dossier-section">
              <h4>Simple Baselines (No LLM)</h4>
              <table class="dossier-table">
                <thead><tr><th>Baseline</th><th>Score</th><th>Notes</th></tr></thead>
                <tbody>
                  ${exp.baselines
                    .map((b) => `<tr><td><strong>${esc(b.name)}</strong></td><td>${b.right === null ? 'Blind' : `${b.right}/${b.of}`}</td><td>${esc(b.notes || '')}</td></tr>`)
                    .join('')}
                </tbody>
              </table>
            </div>`
          : ''
      }
      ${
        exp.runs?.length
          ? `<div class="dossier-section">
              <h4>Model Runs</h4>
              <table class="dossier-table">
                <thead><tr><th>Variant</th><th>Model / Set</th><th>Score</th><th>Cost</th><th>Status</th></tr></thead>
                <tbody>
                  ${exp.runs
                    .map((r) => {
                      const scoreStr = r.measures?.right
                        ? `${r.measures.right.right}/${r.measures.right.of}`
                        : r.completed && typeof r.completed === 'object'
                        ? `${r.completed.n}/${r.completed.total}`
                        : '—';
                      return `<tr>
                        <td><strong>${esc(r.variant)}</strong> #${r.replicate}</td>
                        <td>${esc(r.model)} ${r.prompt !== 'unknown' ? `· ${esc(r.prompt)}` : ''}</td>
                        <td>${esc(scoreStr)}</td>
                        <td>${esc(fmtUsdFromMicros(r.costUsdMicros) || '—')}</td>
                        <td>${r.excluded ? '<span class="chip nogo">Excluded</span>' : esc(r.status)}</td>
                      </tr>`;
                    })
                    .join('')}
                </tbody>
              </table>
            </div>`
          : ''
      }
      ${
        exp.result
          ? `<div class="dossier-section"><h4>Takeaway</h4><p>${esc(exp.result.soWhat)}</p></div>
             <div class="dossier-section"><h4>Honest Limits</h4><p>${esc(exp.result.limits)}</p></div>`
          : ''
      }
    `;
  } else if (type === 'inquiry') {
    const inq = (press.inquiries || []).find((i) => i.id === id);
    if (!inq) return;
    eyebrow = `PRESS · INVESTIGATION · ${inq.profileName}`;
    title = inq.question;
    body = `
      <div class="dossier-section">
        <h4>Evidence-Linked Brief ${inq.answerVersion ? '· v' + esc(inq.answerVersion) : ''}</h4>
        ${inq.answerConfidence ? `<div class="quote-box">${esc(inq.answerConfidence)}</div>` : ''}
        ${(inq.answerSentences || [])
          .map((s) => `<p><strong>[${esc(s.confidence)} · ${s.evidenceCount} rec]</strong> ${esc(s.text)}</p>
          ${(s.sources || []).map(source => `<a class="app-link-btn" href="${esc(safeHref(source.url))}" target="_blank" rel="noopener noreferrer">${esc(source.host)} ↗ · ${esc(source.checks.join(' / '))}</a>`).join(' ')}
          ${s.evidenceCount && !s.sources?.length ? '<small class="mono-muted">See linked records in Living Worldview.</small>' : ''}`)
          .join('') || '<p>No synthesized answer yet.</p>'}
      </div>
      ${inq.id.startsWith('5443c235') && inq.answerSentences?.some(s => s.text.includes('no framework leads all four groups'))
        ? `<details class="dossier-section"><summary>Explore the replication rule’s chance pass rate</summary>${renderReplicationTest()}</details>` : ''}
      ${
        inq.latestPrediction
          ? `<div class="dossier-section">
              <h4>Sealed Prediction (v${inq.latestPrediction.version})</h4>
              <div class="quote-box">${esc(inq.latestPrediction.text)}</div>
              <p><strong>Discriminator:</strong> ${esc(inq.latestPrediction.discriminator || '—')}</p>
            </div>`
          : ''
      }
    `;
  } else if (type === 'extraction') {
    const ex = (press.extractions || []).find((e) => e.id === id);
    if (!ex) return;
    eyebrow = `PRESS · CLAIM CHECKUP`;
    title = `@${ex.creatorHandle} (${ex.postDate})`;
    body =
      ex.claimsCount === 0
        ? `<div class="dossier-section"><h4>Refusal Discipline</h4><p>The selective claim extractor intentionally returned <strong>0/0 claims</strong> because the post contained untestable speculation.</p></div>`
        : ex.claims
            .map(
              (c) => `
          <div class="dossier-section" style="border-bottom:1px solid var(--hairline);padding-bottom:14px;">
            <div class="card-top" style="margin-bottom:6px;">
              <h4>Claim #${c.index + 1} · ${esc(c.subject)}</h4>
              ${statusChip(c.checkup?.verdict || c.checkup?.status || 'scheduled')}
            </div>
            <p><strong>${esc(c.claim)}</strong></p>
            <div class="quote-box">“${esc(c.quote)}”</div>
            <p><strong>Check criterion:</strong> ${esc(c.successCriterion)}</p>
            ${c.checkup?.summary ? `<p><strong>Checkup result:</strong> ${esc(c.checkup.summary)}</p>` : ''}
            ${
              c.checkup?.sources?.length
                ? `<ul>${c.checkup.sources
                    .map((s) => `<li><a href="${safeHref(s.url)}" target="_blank" rel="noopener">${esc(s.title)}</a> — ${esc(s.finding)}</li>`)
                    .join('')}</ul>`
                : ''
            }
          </div>`,
            )
            .join('');
  } else if (type === 'capability') {
    const cap = (studio.capabilities || []).find((c) => c.id === id || c.title === id);
    if (!cap) return;
    eyebrow = `STUDIO · VERIFIED CAPABILITY`;
    title = cap.title;
    body = `
      <div class="dossier-section"><h4>What It Does</h4><p>${esc(cap.summary)}</p></div>
      <div class="dossier-section"><h4>Honest Limits</h4><p>${esc(cap.limits || 'Not separately listed in CAPABILITIES.md.')}</p></div>
      <details class="tech-toggle">
        <summary>Technical verification notes (${esc(cap.lastVerified || 'undated')})</summary>
        <p style="margin-top:8px;"><strong>Original heading:</strong> ${esc(cap.technicalTitle)}</p>
        ${cap.demonstratedIn ? `<p><strong>Files:</strong> ${esc(cap.demonstratedIn)}</p>` : ''}
        <p>${esc(cap.technicalEvidence)}</p>
      </details>
    `;
  } else if (type === 'product') {
    const prod = (studio.products || []).find((p) => p.id === id);
    if (!prod) return;
    const relatedCaps = (studio.capabilities || []).filter(
      (c) =>
        c.productId === prod.id ||
        (c.demonstratedIn || '').toLowerCase().includes(prod.id.toLowerCase()) ||
        (c.technicalEvidence || '').toLowerCase().includes(prod.id.toLowerCase()),
    );
    eyebrow = `STUDIO · ${prod.category}`;
    title = prod.name;
    body = `
      <div class="dossier-section"><h4>What It Does</h4><p>${esc(prod.note)}</p></div>
      ${
        relatedCaps.length
          ? relatedCaps
              .map(
                (c) => `
              <div class="dossier-section">
                <h4>${esc(c.title)}</h4>
                <p>${esc(c.summary)}</p>
                <p><strong>Limits:</strong> ${esc(c.limits || 'Not separately listed.')}</p>
                <details class="tech-toggle"><summary>Technical verification notes</summary><p style="margin-top:8px;">${esc(c.technicalEvidence)}</p></details>
              </div>`,
              )
              .join('')
          : `<div class="dossier-section"><h4>Contract Status</h4><p>Built under DO.Inc bounded local-product contract.</p></div>`
      }
    `;
  } else if (type === 'roomSummary') {
    const f = (room.summaries || []).find((r) => r.id === id);
    if (!f) return;
    eyebrow = `ROOM · SIMULATION FINDING`;
    title = f.title;
    body = `
      <div class="dossier-section"><h4>Status</h4><div><span class="chip ${esc(f.verdictKind)}">${esc(f.verdict)}</span> <span class="mono-muted" style="margin-left:8px;">${esc(f.date)}</span></div></div>
      <div class="dossier-section"><h4>Summary</h4><p>${esc(f.summary)}</p></div>
      <div class="dossier-section"><h4>Counts</h4><p class="mono-muted">${esc(f.counts)}</p></div>
      <div class="dossier-section"><h4>Limits</h4><p>${esc(f.limits)}</p></div>
      <div class="dossier-section"><h4>Provenance</h4><p class="mono-muted">${esc(f.provenance)}</p></div>
    `;
  }

  document.getElementById('drawer-eyebrow').textContent = eyebrow;
  document.getElementById('drawer-title').textContent = title;
  document.getElementById('drawer-body').innerHTML = body;
  document.getElementById('drawer-backdrop').hidden = false;
  document.getElementById('evidence-drawer').hidden = false;
}

function projectHistory(project) {
  const projects = state.data?.projects || [];
  const byId = new Map(projects.map((p) => [p.id, p]));
  const lineage = buildLineageMap(projects).get(project.id);
  const directOrigin = project.origin;

  if (!lineage && !directOrigin) return '';

  const timelineHtml = lineage
    ? `<div class="series-timeline">
        ${lineage.members
          .map(({ project: m, stepNum, parentStepNum }) => {
            const isCurrent = m.id === project.id;
            const dateSpan =
              m.createdAt && m.completedAt && m.createdAt !== m.completedAt
                ? `${m.createdAt} → ${m.completedAt}`
                : m.completedAt || m.createdAt || '';
            const branchNote = parentStepNum ? `↳ from #${parentStepNum}` : 'Root';
            return `
          <div class="series-node ${isCurrent ? 'is-current' : ''}">
            <span class="series-step-num">#${stepNum}</span>
            <div class="series-node-body">
              <div class="series-node-head">
                <span class="mono-muted">${esc(dateSpan)} · ${esc(branchNote)} · ${esc(m.branch.toUpperCase())}</span>
                <div style="display:flex;gap:5px;align-items:center;">
                  ${isCurrent ? `<span class="chip go">Current</span>` : ''}
                  ${statusChip(isProjectDone(m) ? 'completed' : m.status)}
                </div>
              </div>
              ${
                isCurrent
                  ? `<div style="font-weight:650;font-size:13.5px;">${esc(m.title)}</div>`
                  : `<button class="series-node-title" data-open-project="${esc(m.id)}">${esc(m.title)} ↗</button>`
              }
              ${m.origin?.hunch ? `<div class="lineage-sub">Hunch: “${esc(m.origin.hunch.slice(0, 140))}”</div>` : ''}
            </div>
          </div>`;
          })
          .join('')}
      </div>`
    : '';

  let originBoxHtml = '';
  if (directOrigin) {
    const parent = byId.get(directOrigin.projectId);
    if (directOrigin.kind === 'desk') {
      originBoxHtml = `<div class="history-entry" style="margin-top:10px;">
        <div class="mono-muted">${esc(directOrigin.at || '')} · Proposed on Desk</div>
        ${parent ? `<button class="run-title" data-open-project="${esc(parent.id)}">${esc(parent.title)} ↗</button>` : esc(directOrigin.title || '')}
      </div>`;
    } else {
      originBoxHtml = `<div class="history-entry" style="margin-top:10px;">
        <div class="mono-muted">${esc(directOrigin.at?.slice(0, 10) || '')} · Why this run was spawned</div>
        <strong>${esc(directOrigin.title || '')}</strong>
        ${directOrigin.finding ? `<p>${esc(directOrigin.finding)}</p>` : ''}
        ${directOrigin.question ? `<p>${esc(directOrigin.question)}</p>` : ''}
        ${directOrigin.hunch ? `<blockquote><b>Your hunch</b> ${esc(directOrigin.hunch)}</blockquote>` : ''}
        ${parent ? `<button class="mini-action" data-open-project="${esc(parent.id)}">Open parent report &amp; discussion ↗</button>` : ''}
      </div>`;
    }
  }

  return `<section class="dossier-section history">
    <h4>${lineage ? `Series &amp; Chronology (${lineage.stepNum} of ${lineage.total} · ${esc(lineage.dateRange)})` : 'Project history'}</h4>
    ${timelineHtml}
    ${originBoxHtml}
  </section>`;
}

function renderWatchDrawerSection(project) {
  const isWatch = isLongTermProject(project);
  const w = project.watch || {};
  const checkIns = project.checkIns || [];
  const metrics = w.metrics || [];
  const syncedCheckups = w.syncedCheckups || [];
  const metricsLines = metrics.map((m) => `${m.label}: ${m.value}`).join('\n');

  if (!isWatch) {
    if (IS_STATIC) return '';
    return `
      <div class="dossier-section">
        <details class="tech-toggle">
          <summary>Track as Long-Term Watch (sleep at 0 tokens between check-ins)</summary>
          <form id="watch-config-form" class="modal-form" data-project-id="${esc(project.id)}" style="margin-top:8px;">
            <div class="watch-subgrid">
              <label class="field-label">
                Wake trigger
                <select id="watch-trigger-input" class="field-input">
                  <option value="date">On a specific date</option>
                  <option value="cadence">Recurring cadence</option>
                  <option value="event">Event / manual wake</option>
                </select>
              </label>
              <label class="field-label">
                Next check-in date
                <input id="watch-date-input" class="field-input" type="date">
              </label>
            </div>
            <label class="field-label">
              Interval days (for recurring cadence)
              <input id="watch-interval-input" class="field-input" type="number" min="1" max="365" value="30">
            </label>
            <label class="field-label">
              What are we watching for?
              <input id="watch-condition-input" class="field-input" type="text" maxlength="220" placeholder="e.g., Next model release, SEC filing, or court docket">
            </label>
            <label class="field-label">
              Scorecard rows (optional, one per line as Label: Value)
              <textarea id="watch-metrics-input" class="field-input smart-textarea" rows="2" placeholder="Disbursed: $0 / $160B&#10;Next filing: April 2027 proxy"></textarea>
            </label>
            <div class="modal-actions">
              <button type="submit" class="btn-primary">Convert to Long-Term Watch</button>
            </div>
          </form>
        </details>
      </div>`;
  }

  const trig = formatWatchTrigger(project);
  const nextNum = checkIns.length + 1;
  return `
    <section class="dossier-section">
      <div class="proj-meta-row" style="margin-bottom:6px;">
        <h4 style="margin:0;">Long-Term Watch · ${checkIns.length} Check-In${checkIns.length === 1 ? '' : 's'}</h4>
        <span class="chip ${trig.cls}">${esc(trig.badge)}</span>
      </div>
      <div class="mono-muted">${esc(trig.sub)}</div>
      ${
        metrics.length
          ? `<div class="watch-scorecard">
              ${metrics
                .map(
                  (m) => `<div class="watch-score-tile">
                    <div class="watch-score-label">${esc(m.label)}</div>
                    <div class="watch-score-val">${esc(m.value)}</div>
                  </div>`,
                )
                .join('')}
            </div>`
          : ''
      }
      ${
        !IS_STATIC && project.status === 'watching'
          ? `<form id="watch-wake-form" class="wake-inline-form" data-project-id="${esc(project.id)}">
              <input id="watch-wake-focus" class="field-input" type="text" maxlength="400" placeholder="Optional focus for Check-In #${nextNum} (e.g., check probate docket PR 26-1950)…">
              <button type="submit" class="mini-action approve">Wake for Check-In #${nextNum}</button>
              <button type="button" class="mini-action" data-watch-snooze="${esc(project.id)}" data-snooze-days="30">Snooze 30d</button>
              <button type="button" class="mini-action stop-btn" data-watch-close="${esc(project.id)}">Close Watch</button>
            </form>`
          : ''
      }
      <div style="margin-top:12px;">
        <div class="mono-muted" style="margin-bottom:4px;">DELTA TIMELINE (WHAT CHANGED PER CHECK-IN)</div>
        ${
          checkIns.length
            ? `<div class="delta-timeline">
                ${checkIns
                  .slice()
                  .reverse()
                  .map(
                    (c) => `<div class="delta-entry ${c.changed ? 'changed' : ''}">
                      <div class="series-node-head">
                        <strong>#${esc(c.number)} · ${esc(c.label || `Check-In #${c.number}`)}</strong>
                        <span class="mono-muted">${esc(c.at || '')} · ${c.changed ? 'Changed' : 'No change'}</span>
                      </div>
                      <div>${esc(c.delta || '')}</div>
                    </div>`,
                  )
                  .join('')}
              </div>`
            : `<div class="mono-muted">No check-ins completed yet. Once the baseline pass finishes, this project enters Watching at 0 tokens.</div>`
        }
      </div>
      ${
        syncedCheckups.length
          ? `<div style="margin-top:12px;">
              <div class="mono-muted" style="margin-bottom:4px;">SYNCED LIVING WORLDVIEW CHECKUPS (${syncedCheckups.length})</div>
              <div class="delta-timeline">
                ${syncedCheckups
                  .map(
                    (ck) => `<div class="delta-entry">
                      <div class="series-node-head">
                        <strong>Due ${esc(ck.dueDate)}</strong>
                        <span class="chip info">Worldview checkup</span>
                      </div>
                      <div class="mono-muted" style="margin-bottom:3px;">${esc(ck.defaultVerdict || ck.claimSnippet)}</div>
                      <div style="font-size:12px;color:var(--ink-2);">${esc(ck.successCriterion)}</div>
                    </div>`,
                  )
                  .join('')}
              </div>
            </div>`
          : ''
      }
      ${
        !IS_STATIC
          ? `<details class="tech-toggle" style="margin-top:10px;">
              <summary>Edit Watch Trigger &amp; Scorecard</summary>
              <form id="watch-config-form" class="modal-form" data-project-id="${esc(project.id)}" style="margin-top:8px;">
                <div class="watch-subgrid">
                  <label class="field-label">
                    Wake trigger
                    <select id="watch-trigger-input" class="field-input">
                      <option value="date" ${w.triggerType === 'date' ? 'selected' : ''}>On a specific date</option>
                      <option value="cadence" ${w.triggerType === 'cadence' ? 'selected' : ''}>Recurring cadence</option>
                      <option value="event" ${!w.triggerType || w.triggerType === 'event' ? 'selected' : ''}>Event / manual wake</option>
                    </select>
                  </label>
                  <label class="field-label">
                    Next check-in date
                    <input id="watch-date-input" class="field-input" type="date" value="${esc(w.nextCheckAt || '')}">
                  </label>
                </div>
                <label class="field-label">
                  Interval days (for recurring cadence)
                  <input id="watch-interval-input" class="field-input" type="number" min="1" max="365" value="${esc(w.intervalDays || 30)}">
                </label>
                <label class="field-label">
                  What are we watching for?
                  <input id="watch-condition-input" class="field-input" type="text" maxlength="220" value="${esc(w.triggerCondition || '')}">
                </label>
                <label class="field-label">
                  Scorecard rows (one per line as Label: Value)
                  <textarea id="watch-metrics-input" class="field-input smart-textarea" rows="3">${esc(metricsLines)}</textarea>
                </label>
                <div class="modal-actions">
                  <button type="submit" class="btn-primary">Save Watch Settings</button>
                </div>
              </form>
            </details>`
          : ''
      }
    </section>`;
}

function filterRequirementsPickerHtml(projectId, linkedList, query = '') {
  const idx = state.data?.requirementsIndex;
  const clusters = Array.isArray(idx?.clusters) ? idx.clusters : [];
  if (!clusters.length) {
    return `<div class="mono-muted" style="margin-top:6px;">${
      idx?.sourceStatus === 'offline'
        ? 'Capability Landscape (:4335) is offline — start it to search & link live compressed requirements.'
        : 'No compressed clusters loaded yet.'
    }</div>`;
  }
  const linkedIds = new Set((linkedList || []).map((r) => r.id));
  const q = String(query || '').trim().toLowerCase();
  const matches = clusters
    .filter((c) => !linkedIds.has(c.id))
    .filter((c) => {
      if (!q) return c.type === 'capability';
      const hay = `${c.id} ${c.label} ${c.category} ${(c.tools || []).join(' ')}`.toLowerCase();
      return hay.includes(q);
    })
    .slice(0, 10);
  if (!matches.length) {
    return `<div class="mono-muted" style="margin-top:6px;">No matching unlinked clusters for "${esc(query)}".</div>`;
  }
  return `
    <div class="req-picker-list">
      ${matches
        .map(
          (c) => `
        <div class="req-picker-row">
          <div>
            <span class="req-pill">${esc(c.id)}</span>
            <strong>${esc(c.label)}</strong>
            <div class="mono-muted">${esc(c.category)} · ${c.jobCount} jobs · ${c.unresolvedCount} unr / ${c.fitCount} fit${c.tools?.length ? ` · ${esc(c.tools.slice(0, 4).join(', '))}` : ''}</div>
          </div>
          <button type="button" class="mini-action approve" data-req-add-proj="${esc(projectId)}" data-req-add-id="${esc(c.id)}">+ Link</button>
        </div>`,
        )
        .join('')}
    </div>`;
}

function renderProjectDeliverablesSection(project) {
  const dels = Array.isArray(project.deliverables) ? project.deliverables : [];
  if (IS_STATIC && !dels.length) return '';
  const showPrivate = !IS_STATIC && !state.publicMode;
  return `
    <section class="dossier-section">
      <div class="proj-meta-row" style="margin-bottom:6px;">
        <h4 style="margin:0;">CV-Grade Deliverables (${dels.length})</h4>
        <span class="mono-muted">Target 1–3 standalone artifacts · CV Claim is public-safe, Proof Bar stays internal</span>
      </div>
      ${
        dels.length
          ? `<div class="req-linked-list">
              ${dels
                .map((d) => {
                  const titleEn = typeof d.title === 'object' ? d.title.en || d.title.de : d.title;
                  const claimEn = typeof d.cvClaim === 'object' ? d.cvClaim.en || d.cvClaim.de : d.cvClaim || '';
                  const stCls = d.status === 'verified' ? 'go' : d.status === 'in_progress' ? 'info' : 'warn';
                  return `
                <div class="del-drawer-card">
                  <div class="card-top">
                    <strong>${esc(titleEn)}</strong>
                    <div style="display:flex;gap:5px;align-items:center;">
                      <span class="chip ${stCls}">${esc(d.status || 'planned')}</span>
                      ${
                        !IS_STATIC
                          ? `<button type="button" class="mini-action" data-del-toggle-proj="${esc(project.id)}" data-del-toggle-id="${esc(d.id)}" title="Toggle verified status">${d.status === 'verified' ? 'Unverify' : 'Mark Verified'}</button>
                             <button type="button" class="mini-action" data-del-remove-proj="${esc(project.id)}" data-del-remove-id="${esc(d.id)}" title="Remove deliverable">✕</button>`
                          : ''
                      }
                    </div>
                  </div>
                  ${claimEn ? `<div style="font-size:12.5px;color:var(--ink-2);margin-top:4px;"><strong>CV Claim:</strong> ${esc(claimEn)}</div>` : ''}
                  ${showPrivate && d.proofBar ? `<div class="mono-muted" style="margin-top:3px;"><strong>Internal Proof Bar:</strong> ${esc(d.proofBar)}</div>` : ''}
                  ${
                    showPrivate && Array.isArray(d.requirements) && d.requirements.length
                      ? `<div class="req-pill-row">${d.requirements.map((r) => `<span class="req-pill" title="${esc(r.label || r.id)}">${esc(r.id || r.label)}</span>`).join('')}</div>`
                      : ''
                  }
                </div>`;
                })
                .join('')}
            </div>`
          : `<div class="mono-muted">No deliverables locked yet. Add 1–2 standalone CV-grade artifacts before starting execution.</div>`
      }
      ${
        !IS_STATIC
          ? `<details class="tech-toggle" style="margin-top:8px;">
              <summary>+ Add CV Deliverable</summary>
              <form class="modal-form" data-del-add-form="${esc(project.id)}" style="margin-top:8px;">
                <input class="field-input" name="titleEn" type="text" maxlength="140" placeholder="Deliverable title (EN — e.g. Empirical German Ticket-Routing Benchmark)" required>
                <input class="field-input" name="titleDe" type="text" maxlength="140" placeholder="Titel (DE — optional)">
                <textarea class="field-input smart-textarea" name="claimEn" rows="2" maxlength="500" placeholder="CV Claim (EN — plain recruiter-facing summary, zero internal jargon)" required></textarea>
                <textarea class="field-input smart-textarea" name="claimDe" rows="2" maxlength="500" placeholder="Lebenslauf-Punkt (DE — optional)"></textarea>
                <input class="field-input" name="proofBar" type="text" maxlength="400" placeholder="Internal Proof Bar (for NE·ONE & Critic — exact files, tests, counts; never exported)">
                <input class="field-input" name="reqIds" type="text" maxlength="160" placeholder="Optional :4335 requirement IDs (comma-separated, e.g. c047, c048)">
                <div class="modal-actions"><button type="submit" class="btn-primary">Save Deliverable</button></div>
              </form>
            </details>`
          : ''
      }
    </section>`;
}

function renderProjectRequirementsSection(project) {
  if (IS_STATIC) return '';
  if (state.publicMode) {
    return `
      <section class="dossier-section req-local-notice">
        <span class="mono-muted">Compressed Requirements (:4335) are hidden in <strong>Public Safe</strong> mode. Switch to <strong>Local Full</strong> (top right) to view or link requirements.</span>
      </section>`;
  }
  const linked = Array.isArray(project.targetRequirements) ? project.targetRequirements : [];
  const idx = state.data?.requirementsIndex;
  const appUrl = idx?.appUrl || '';
  return `
    <section class="dossier-section" data-req-section="${esc(project.id)}">
      <div class="proj-meta-row" style="margin-bottom:6px;">
        <h4 style="margin:0;">Compressed Requirements · Local Only (${linked.length})</h4>
        ${appUrl ? `<a class="mini-action" href="${safeHref(appUrl)}" target="_blank" rel="noopener noreferrer">Open :4335 ↗</a>` : ''}
      </div>
      ${
        linked.length
          ? `<div class="req-linked-list">
              ${linked
                .map(
                  (r) => `
                <div class="req-linked-card">
                  <div style="min-width:0;">
                    <div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap;">
                      <span class="req-pill">${esc(r.id || 'req')}</span>
                      <strong>${esc(r.label || r.id)}</strong>
                      ${r.shifted ? `<span class="chip warn" title="Re-matched automatically from saved ID ${esc(r.savedId)}">re-matched</span>` : ''}
                    </div>
                    <div class="mono-muted">
                      ${r.category ? `${esc(r.category)}` : ''}${r.jobCount != null ? ` · ${r.jobCount} jobs · ${r.unresolvedCount ?? 0} unr / ${r.fitCount ?? 0} fit` : ''}${r.tools?.length ? ` · ${esc(r.tools.join(', '))}` : ''}
                    </div>
                  </div>
                  <button type="button" class="mini-action" data-req-remove-proj="${esc(project.id)}" data-req-remove-id="${esc(r.id || r.label)}" title="Unlink requirement">✕</button>
                </div>`,
                )
                .join('')}
            </div>`
          : `<div class="mono-muted">No compressed requirements linked yet. Link clusters below so Project Lead &amp; Workers optimize deliverables to close real capability gaps.</div>`
      }
      <details class="tech-toggle" style="margin-top:8px;">
        <summary>+ Link Compressed Requirement from :4335</summary>
        <div style="margin-top:8px;">
          <input type="search" class="field-input" data-req-search="${esc(project.id)}" placeholder="Search by ID (e.g. c060), skill, or tool (e.g. n8n, Python, EU AI Act)…">
          <div data-req-picker-results="${esc(project.id)}">${filterRequirementsPickerHtml(project.id, linked, '')}</div>
        </div>
      </details>
    </section>`;
}

const leadForms = new Map();
let drawerFetchSeq = 0;
let lastDrawerFingerprint = '';
async function openProjectDrawer(projectId, polling = false) {
  const changed = state.openProjectId !== projectId;
  state.openProjectId = projectId;
  if (polling) {
    const drawerEl = document.getElementById('evidence-drawer');
    if (activeMutations > 0 || isUserInteracting(drawerEl)) return;
  }
  const mySeq = ++drawerFetchSeq;
  const liveUrl = IS_STATIC
    ? `./data/projects/${encodeURIComponent(projectId)}.json`
    : `/api/projects/${encodeURIComponent(projectId)}/live?public=${state.publicMode ? '1' : '0'}`;
  const res = await fetch(liveUrl);
  if (!res.ok) return;
  const payload = await res.json();
  if (state.openProjectId !== projectId || mySeq !== drawerFetchSeq) return;
  const drawerEl = document.getElementById('evidence-drawer');
  if (polling && isUserInteracting(drawerEl)) return;
  const drawerFingerprint = JSON.stringify(payload);
  if (polling && !changed && drawerFingerprint === lastDrawerFingerprint) return;
  lastDrawerFingerprint = drawerFingerprint;
  const bodyEl = document.getElementById('drawer-body');
  const prevScroll = changed ? 0 : bodyEl.scrollTop;
  if (changed) bodyEl.scrollTop = 0;
  const { project: rawProject, liveState, projectTokensTotal, thread, media, memory, models, modelCatalog } = payload;
  const mediaInputs = media?.inputs || rawProject?.attachments || [];
  const mediaOutputs = media?.outputs || rawProject?.visualOutputs || [];
  const snapProject = (state.data?.projects || []).find((p) => p.id === projectId);
  const project = snapProject
    ? {
        ...rawProject,
        watch: snapProject.watch || rawProject.watch,
        watchDue: snapProject.watchDue,
        ...(state.publicMode ? {} : { targetRequirements: snapProject.targetRequirements || rawProject.targetRequirements || [] }),
      }
    : rawProject;

  const isPaused = Boolean(liveState?.paused);
  const isRunning = liveState?.state === 'running';
  const loop = project.workingLoop || [];
  const hasOrphanedRunningStep = !isRunning && loop.some((s) => s.status === 'running');
  const isNeedsInput = liveState?.state === 'needs_input' || loop.some((s) => s.status === 'needs_input');
  const isBlocked = !isNeedsInput && (liveState?.state === 'blocked' || loop.some((s) => s.status === 'blocked'));
  const leadModel = models?.projectLead || 'gemini-4-neon-medium';
  const workerModel = project.modelProfile === 'largeScale'
    ? models?.largeScale || 'claude-sonnet-5-5'
    : models?.defaultWorker || 'claude-opus-5-6';
  const agents = liveState?.agents || [];
  const allMessages = thread?.messages || [];
  const stepReports = allMessages.filter((m) => String(m.text || '').startsWith('[Step:')).slice().reverse();
  const chatMessages = allMessages.filter((m) => !String(m.text || '').startsWith('[Step:'));
  const matchingProgram = (state.data?.programs || []).find(
    (pg) => pg && ((project.purpose && pg.purpose === project.purpose) || pg.sourceProjectId === project.id),
  );
  const existingDesignPolish = matchingProgram
    ? (state.data?.projects || []).find(
        (p) => p && p.status !== 'cancelled' && p.branch === 'design' && p.purpose === matchingProgram.purpose && /case study/i.test(String(p.title || '')),
      )
    : null;

  document.getElementById('drawer-eyebrow').textContent = `${project.branch.toUpperCase()} · ${goalLabel(project.branch, project.goalId)} · LIVE PROJECT CONTROL`;
  document.getElementById('drawer-title').textContent = project.title;

  document.getElementById('drawer-body').innerHTML = `
    <div class="dossier-section" style="display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;">
      <div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap;">
        ${statusChip(project.status)}
        ${isRunning ? `<span class="chip info">Running ●</span>` : hasOrphanedRunningStep ? `<span class="chip warn">Stale running step — re-queue</span>` : isNeedsInput ? `<span class="chip warn">Needs your input</span>` : isBlocked ? `<span class="chip nogo">Blocked — needs unblock</span>` : isPaused ? `<span class="chip warn">Paused individually</span>` : `<span class="chip">Idle</span>`}
        <span class="mono-muted">Worker: ${esc(workerModel)} · Lead: ${esc(leadModel)}</span>
      </div>
      ${
        !IS_STATIC
          ? `<div class="idea-actions">
              ${!state.publicMode ? `<a class="mini-action" href="/recorder/?project=${encodeURIComponent(project.id)}" target="_blank" rel="noopener">Open Recorder ↗</a>` : ''}
              ${
                matchingProgram
                  ? `<a class="mini-action" href="/case/${encodeURIComponent(matchingProgram.slug)}" target="_blank" rel="noopener">Open Case Study ↗</a>
                     ${
                       !existingDesignPolish && project.branch !== 'design'
                         ? `<button type="button" class="mini-action" data-proj-polish-case="${esc(project.id)}" title="Queue one standalone Design + Critic polish pass for this Case Study">Polish with Design</button>`
                         : ''
                     }`
                  : `<button type="button" class="mini-action" data-proj-create-case="${esc(project.id)}" title="Create a live Case Study page (/case/...) for this project instantly (0 tokens)">Create Case Study</button>`
              }
              ${
                isPaused || isBlocked || isNeedsInput || hasOrphanedRunningStep
                  ? `<button class="mini-action approve" data-proj-resume="${esc(project.id)}">${hasOrphanedRunningStep || isNeedsInput ? 'Re-queue Step' : isBlocked ? 'Reset Blocked Step' : 'Resume Project'}</button>`
                  : `<button class="mini-action" data-proj-pause="${esc(project.id)}">Pause Project</button>`
              }
            </div>`
          : matchingProgram && matchingProgram.publishToPublic
            ? `<div class="idea-actions"><a class="mini-action" href="./case/${encodeURIComponent(matchingProgram.slug)}/" target="_blank" rel="noopener">Open Case Study ↗</a></div>`
            : ''
      }
    </div>

    ${(project.description || project.summary) ? `<section class="dossier-section history">
      <h4>What this is about</h4>
      ${project.description ? `<p class="project-brief">${esc(project.description)}</p>` : ''}
      ${project.summary && project.summary !== project.description ? `<p class="project-brief mono-muted">${esc(project.summary)}</p>` : ''}
      ${(state.data.projects || []).filter(p => p.id === project.resolutionProjectId).map(p =>
        `<button class="run-title" data-open-project="${esc(p.id)}">See the change · ${esc(p.title)} ↗</button>`).join('')}
    </section>` : ''}
    ${renderWatchDrawerSection(project)}
    ${renderProjectDeliverablesSection(project)}
    ${renderProjectRequirementsSection(project)}
    ${!IS_STATIC ? trialLinks(project.id) : ''}
    ${!IS_STATIC && project.roomPlan?.first ? `<a class="mini-action" target="_blank" rel="noopener" href="http://127.0.0.1:4317/?experiment=${encodeURIComponent(project.roomPlan.first)}">Inspect conditions &amp; trial logs in Room ↗</a>` : ''}
    ${projectHistory(project)}
    <div class="dossier-section">
      <h4>Working Loop (Decided by Project Lead)</h4>
      <div class="loop-rail">
        ${loop
          .map(
            (step, idx) => `
          <div id="loop-${esc(step.id)}" class="loop-step step-${esc(step.status)}">
            <span class="loop-step-num">${step.status === 'done' ? '✓' : step.status === 'running' ? '●' : step.status === 'needs_input' ? '?' : step.status === 'blocked' ? '!' : step.status === 'paused' ? '⏸' : idx + 1}</span>
            <div>
              <div style="font-weight:600;font-size:13px;">${esc(step.label)}</div>
              <div class="mono-muted">${esc(step.owner)}${step.note ? ` · ${esc(step.note)}` : ''}</div>
              ${
                step.model || step.effort || Number(step.parallel) > 1
                  ? `<div class="step-override-row">
                      ${step.model ? `<span class="step-override-pill">${esc(step.model)}</span>` : ''}
                      ${step.effort ? `<span class="step-override-pill">effort ${esc(step.effort)}</span>` : ''}
                      ${Number(step.parallel) > 1 ? `<span class="step-override-pill">×${esc(step.parallel)} parallel${step.concurrency ? ` (${esc(step.concurrency)} concurrent)` : ''}</span>` : ''}
                    </div>`
                  : ''
              }
              ${step.brief ? `<details><summary>Assignment</summary><p class="project-brief">${esc(step.brief)}</p></details>` : ''}
              ${
                !IS_STATIC
                  ? `<details class="step-settings-details">
                      <summary>⚙ Step settings (model / effort / parallel)</summary>
                      <form class="step-settings-form" data-step-settings-form="${esc(project.id)}" data-step-id="${esc(step.id)}">
                        <div class="step-settings-grid">
                          <label class="step-settings-field">Model
                            <select name="model">${renderModelOptions(step.model || '', { allowInherit: true, catalog: modelCatalog })}</select>
                          </label>
                          <label class="step-settings-field">Effort
                            <select name="effort">${renderEffortOptions(step.effort || '', { allowInherit: true })}</select>
                          </label>
                          <label class="step-settings-field">Parallel passes (1–20)
                            <input type="number" name="parallel" min="1" max="20" value="${Number(step.parallel) > 1 ? Number(step.parallel) : 1}">
                          </label>
                          <label class="step-settings-field">Max concurrent
                            <input type="number" name="concurrency" min="1" max="10" value="${Number(step.concurrency) || 5}">
                          </label>
                          <label class="step-settings-field">Owner
                            <input type="text" name="owner" value="${esc(step.owner || '')}" maxlength="60">
                          </label>
                        </div>
                        <label class="step-settings-field">Assignment brief (one bullet per line distributes angles across parallel passes)
                          <textarea name="brief" rows="3" maxlength="4000">${esc(step.brief || '')}</textarea>
                        </label>
                        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
                          <div style="display:flex;gap:6px;align-items:center;">
                            <button type="submit" class="mini-action approve">Save step</button>
                            ${step.status !== 'done' && step.status !== 'running' && step.status !== 'queued' ? `<button type="button" class="mini-action" data-step-queue="${esc(project.id)}" data-step-id="${esc(step.id)}">Queue next</button>` : ''}
                          </div>
                          ${step.status !== 'running' ? `<button type="button" class="mini-action" data-step-delete="${esc(project.id)}" data-step-id="${esc(step.id)}">Remove</button>` : ''}
                        </div>
                      </form>
                    </details>`
                  : ''
              }
            </div>
            ${statusChip(step.status)}
          </div>`,
          )
          .join('') || '<div class="mono-muted">No working loop steps defined yet. Ask the Project Lead below to sketch one or add one directly.</div>'}
      </div>
      ${
        !IS_STATIC
          ? `<details class="step-settings-details" style="margin-top:10px;">
              <summary>+ Add step to Working Loop</summary>
              <form class="step-settings-form" data-add-step-form="${esc(project.id)}">
                <div class="step-settings-grid">
                  <label class="step-settings-field">Step label
                    <input type="text" name="label" required maxlength="140" placeholder="e.g. Scour literature / Tidy notes / Synthesize">
                  </label>
                  <label class="step-settings-field">Owner
                    <input type="text" name="owner" maxlength="60" value="${esc((project.branch ? project.branch[0].toUpperCase() + project.branch.slice(1) : 'Project') + ' Worker')}">
                  </label>
                  <label class="step-settings-field">Model
                    <select name="model">${renderModelOptions('', { allowInherit: true, catalog: modelCatalog })}</select>
                  </label>
                  <label class="step-settings-field">Effort
                    <select name="effort">${renderEffortOptions('', { allowInherit: true })}</select>
                  </label>
                  <label class="step-settings-field">Parallel passes (1–20)
                    <input type="number" name="parallel" min="1" max="20" value="1">
                  </label>
                  <label class="step-settings-field">Max concurrent
                    <input type="number" name="concurrency" min="1" max="10" value="5">
                  </label>
                </div>
                <label class="step-settings-field">Assignment brief (optional — bullet lines split across parallel passes)
                  <textarea name="brief" rows="3" maxlength="4000" placeholder="- Angle 1&#10;- Angle 2"></textarea>
                </label>
                <div><button type="submit" class="mini-action approve">+ Add step</button></div>
              </form>
            </details>`
          : ''
      }
    </div>

    <div class="dossier-section">
      <h4>Step Reports &amp; Outputs (${stepReports.length})</h4>
      ${
        stepReports.length
          ? `<div class="report-list">
              ${stepReports
                .map((r, idx) => {
                  const firstLine = String(r.text || '').split('\n')[0];
                  const heading = firstLine.replace(/^\[Step:\s*/, '').replace(/\]$/, '') || 'Step Output';
                  const bodyText = String(r.text || '').split('\n').slice(1).join('\n').trim();
                  return `
                <details class="report-card" ${idx === 0 ? 'open' : ''}>
                  <summary class="report-summary">
                    <span><strong>${esc(heading)}</strong> <span class="mono-muted">· ${esc(r.sender)}</span></span>
                    <span class="mono-muted">${esc((r.at || '').slice(0, 16).replace('T', ' '))}${r.tokens ? ` · ${fmtTok(r.tokens)} tok` : ''}</span>
                  </summary>
                  <div class="report-body">${esc(bodyText || r.text)}</div>
                  ${r.images?.length && !IS_STATIC ? renderImageGallery(r.images, { compact: true }) : ''}
                </details>`;
                })
                .join('')}
            </div>`
          : `<div class="mono-muted">No step outputs recorded yet. Press <strong>GO</strong> on Home to run the queued step.</div>`
      }
    </div>

    ${
      !IS_STATIC && (mediaOutputs.length || mediaInputs.length || ['design', 'studio', 'press', 'lab'].includes(project.branch))
        ? `<div class="dossier-section" data-image-drop-slot="proj-direct:${esc(project.id)}">
            <div class="visuals-subhead" style="margin-top:0;">
              <h4 style="margin:0;">Files, Visuals &amp; Docs (${mediaOutputs.length} output${mediaOutputs.length === 1 ? '' : 's'} · ${mediaInputs.length} input${mediaInputs.length === 1 ? '' : 's'})</h4>
              <div style="display:flex;gap:6px;flex-wrap:wrap;">
                <button type="button" class="mini-action" data-direct-upload-pick="${esc(project.id)}">+ Upload file</button>
                <button type="button" class="mini-action" data-url-toggle-slot="proj-direct:${esc(project.id)}">+ Attach URL</button>
                <input type="file" accept="${ACCEPT_MEDIA_ATTR}" multiple hidden data-direct-upload-input="${esc(project.id)}">
              </div>
            </div>
            ${renderUrlInlineBar(`proj-direct:${project.id}`, { projectId: project.id, branch: project.branch || '' })}
            ${
              mediaOutputs.length
                ? `<div class="visuals-subhead"><span class="plate-col-label">Deliverables from ${esc(project.branch.toUpperCase())} (${mediaOutputs.length})</span><span class="mono-muted">Click any image, PDF, or .md to preview &amp; download</span></div>
                   ${renderImageGallery(mediaOutputs)}`
                : `<div class="mono-muted" style="margin-top:6px;">No visual or document deliverables yet. Agents can return PNGs (<code>render_visual</code> / <code>capture_screenshot</code> / <code>generate_image</code>), selectable-text PDFs (<code>render_pdf</code>), and Markdown docs (<code>save_markdown_doc</code>) directly here.</div>`
            }
            ${
              mediaInputs.length
                ? `<div class="visuals-subhead"><span class="plate-col-label">Submitted References from Deniz (${mediaInputs.length})</span><span class="mono-muted">Agents inspect these with Read</span></div>
                   ${renderImageGallery(mediaInputs, { compact: true })}`
                : ''
            }
          </div>`
        : ''
    }

    <div class="dossier-section">
      <button class="mini-action" data-open-type="usage" data-open-id="${esc(project.id)}">Daily token breakdown ↗</button>
      <h4>Agents Right Now (${agents.length} recorded · ${fmtTok(projectTokensTotal || liveState?.tokensUsed || 0)} total tokens)</h4>
      ${
        agents.length
          ? `<div class="idea-list">
              ${agents
                .map(
                  (a) => `
                <div class="agent-card">
                  <div class="card-top">
                    <strong>${esc(a.role)} <span class="mono-muted">(${esc(a.model)})</span></strong>
                    ${statusChip(a.status)}
                  </div>
                  <div class="agent-action">${esc(a.currentAction)}</div>
                  <div class="mono-muted">Tokens: ${fmtNum(a.tokensUsed || 0)}${a.pid ? ` · PID ${a.pid}` : ''}</div>
                </div>`,
                )
                .join('')}
            </div>`
          : `<div class="agent-card"><div class="agent-action">Standing by — press <strong>GO</strong> on Home or message the Project Lead below to wake this project.</div></div>`
      }
    </div>

    <div class="dossier-section">
      <h4>Purpose &amp; Cross-Department Connections</h4>
      ${(() => {
        const allProjs = (state.data?.projects || []).filter((p) => p.id !== project.id && p.status !== 'cancelled');
        const byId = new Map(allProjs.map((p) => [p.id, p]));
        const deps = (project.dependsOn || []).map((id) => byId.get(id)).filter(Boolean);
        const peers = (project.linkedProjects || []).map((id) => byId.get(id)).filter(Boolean);
        return `
      <div class="links-box">
        <div class="mono-muted"><strong>Purpose:</strong> ${esc(project.purpose || 'Uncategorized')}</div>
        ${
          deps.length
            ? `<div class="link-pills"><span class="mono-muted">Waits on:</span> ${deps
                .map((u) => `<button class="mini-action" data-open-project="${esc(u.id)}">${esc(u.branch.toUpperCase())}: ${esc(u.title.slice(0, 38))} →</button>`)
                .join('')}</div>`
            : ''
        }
        ${
          peers.length
            ? `<div class="link-pills"><span class="mono-muted">Connected:</span> ${peers
                .map((u) => `<button class="mini-action" data-open-project="${esc(u.id)}">${esc(u.branch.toUpperCase())}: ${esc(u.title.slice(0, 38))} →</button>`)
                .join('')}</div>`
            : ''
        }
        ${
          !IS_STATIC
            ? `<details class="tech-toggle" style="margin-top:6px;">
          <summary>Edit Purpose &amp; Links</summary>
          <form id="project-links-form" class="modal-form" data-project-id="${esc(project.id)}" style="margin-top:8px;">
            <label class="field-label">
              Work Type
              <select id="proj-kind-input" class="field-input">
                <option value="project" ${project.kind !== 'fix' ? 'selected' : ''}>Project (shown in Active Projects &amp; This Week Purpose Radar)</option>
                <option value="fix" ${project.kind === 'fix' ? 'selected' : ''}>Fix / Maintenance (kept in Fixes tray, excluded from Scatter)</option>
              </select>
            </label>
            <label class="field-label">
              Branch Owner
              <select id="proj-branch-input" class="field-input">
                ${['lab', 'press', 'design', 'studio', 'room']
                  .map((b) => `<option value="${b}" ${project.branch === b ? 'selected' : ''}>${b[0].toUpperCase() + b.slice(1)}</option>`)
                  .join('')}
              </select>
            </label>
            <label class="field-label">
              Goal
              <select id="proj-goal-input" class="field-input">
                ${(() => {
                  const list = state.data?.goals?.[project.branch]?.goals || state.data?.goals?.[project.branch]?.categories || [];
                  const hasCur = list.some((g) => g.id === project.goalId);
                  return (
                    list
                      .map((g) => `<option value="${esc(g.id)}" ${project.goalId === g.id ? 'selected' : ''}>${esc(g.name)} — ${esc(g.description)}</option>`)
                      .join('') +
                    (!hasCur && project.goalId ? `<option value="${esc(project.goalId)}" selected>${esc(project.goalId)} (other branch)</option>` : '')
                  );
                })()}
              </select>
            </label>
            <label class="field-label">
              Shared Purpose (pick a past purpose or type a new one)
              <input id="proj-purpose-input" class="field-input" type="text" maxlength="80" list="purpose-options" value="${esc(project.purpose || '')}" placeholder="e.g., Model Steerability">
              <div class="purpose-picks">${renderPurposePicks(collectPastPurposes(state.data?.projects || [], project.purpose), 'proj-purpose-input', project.purpose)}</div>
            </label>
            <label class="field-label">
              Depends on (upstream must finish first)
              <select id="proj-deps-input" class="field-input" multiple size="3">
                ${allProjs
                  .map(
                    (o) =>
                      `<option value="${esc(o.id)}" ${(project.dependsOn || []).includes(o.id) ? 'selected' : ''}>[${esc(o.branch.toUpperCase())}] ${esc(o.title.slice(0, 56))}</option>`,
                  )
                  .join('')}
              </select>
            </label>
            <label class="field-label">
              Connected with (shares outputs across departments)
              <select id="proj-peers-input" class="field-input" multiple size="3">
                ${allProjs
                  .map(
                    (o) =>
                      `<option value="${esc(o.id)}" ${(project.linkedProjects || []).includes(o.id) ? 'selected' : ''}>[${esc(o.branch.toUpperCase())}] ${esc(o.title.slice(0, 56))}</option>`,
                  )
                  .join('')}
              </select>
            </label>
            <div class="modal-actions">
              <button type="submit" class="btn-primary">Save Connections</button>
            </div>
          </form>
        </details>`
            : ''
        }
      </div>`;
      })()}
    </div>

    <div class="dossier-section">
      <h4>${IS_STATIC ? `Project Lead Thread (${esc(leadModel)})` : `Talk to Project Lead (${esc(leadModel)})`}</h4>
      <div class="lead-thread" id="lead-thread">
        ${
          chatMessages.length
            ? chatMessages
                .map(
                  (m) => `
              <div class="thread-msg ${m.sender === 'Deniz' ? 'from-deniz' : 'from-lead'}">
                <div class="thread-meta"><span>${esc(m.sender)}</span><span>${esc((m.at || '').slice(11, 19))}</span></div>
                <div class="lead-message-text">${esc(m.text)}</div>
                ${m.images?.length && !IS_STATIC ? renderImageGallery(m.images, { compact: true }) : ''}
                ${m.stepIds?.length ? `<button type="button" class="mini-action" data-view-step="${esc(m.stepIds[0])}">View in working loop ↑</button>` : ''}
              </div>`,
                )
                .join('')
            : `<div class="mono-muted">${IS_STATIC ? 'No direct Lead messages recorded on this project.' : "No direct messages yet. Answer a Lead's questions, attach reference images, redirect scope, or change the working loop right here."}</div>`
        }
      </div>
      ${
        !IS_STATIC
          ? `<form id="lead-chat-form" class="lead-chat-form" data-project-id="${esc(project.id)}" data-image-drop-slot="lead:${esc(project.id)}">
              <textarea id="lead-chat-input" class="lead-chat-input" rows="5" maxlength="1200" aria-label="Message Project Lead" aria-describedby="lead-keys" placeholder="Message your project lead or paste/drop reference images (⌘V)…"></textarea>
              ${renderImageComposerBar(`lead:${project.id}`, { projectId: project.id, branch: project.branch || '', hint: 'Drop or ⌘V paste files or a bare URL for Lead & Workers' })}
              <div class="lead-chat-row">
                <span class="mono-muted" id="lead-keys">Enter for a new line · ⌘/Ctrl + Enter to send</span>
                <span class="mono-muted" id="lead-count">0 / 1,200</span>
                <button type="submit" class="btn-primary" id="lead-send-btn">Send</button>
              </div>
              <label class="mono-muted" style="display:flex;align-items:center;gap:6px;cursor:pointer;">
                <input type="checkbox" id="lead-invoke-model" checked> Invoke live Project Lead (${esc(leadModel)}) on subscription (uncheck to just log a note)
              </label>
            </form>`
          : ''
      }
    </div>

    <details class="tech-toggle">
      <summary style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;">
        <span>Compounding Memory · PLAYBOOK.md &amp; HANDOFF.md (${esc(project.branch)}${memory?.playbookStats ? ` · ${memory.playbookStats.totalLines}/${memory.playbookStats.ceilingLines} lines` : ''})</span>
        ${!state.publicMode && memory?.playbookStats?.needsCompaction ? `<span class="badge warn">Needs compaction</span>` : ''}
      </summary>
      ${!state.publicMode ? `<div style="display:flex;justify-content:flex-end;margin:8px 0 6px;"><button type="button" class="btn-ghost btn-compact-playbook" data-branch="${esc(project.branch)}">Compact Playbook → Archive</button></div>` : ''}
      <pre class="pre-md">${esc(memory?.handoffMd || '')}\n\n${esc(memory?.playbookMd || '')}</pre>
    </details>
  `;

  document.getElementById('drawer-backdrop').hidden = false;
  document.getElementById('evidence-drawer').hidden = false;
  const compactPbBtn = document.querySelector('#evidence-drawer .btn-compact-playbook');
  if (compactPbBtn) {
    compactPbBtn.onclick = async () => {
      const br = compactPbBtn.dataset.branch;
      compactPbBtn.disabled = true;
      compactPbBtn.textContent = 'Compacting…';
      try {
        const res = await fetch(`/api/playbooks/${encodeURIComponent(br)}/compact`, { method: 'POST' });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Compact failed');
        toast(data.archivedCount > 0
          ? `Compacted ${br} playbook (${data.archivedCount} retired to PLAYBOOK_ARCHIVE.md)`
          : `${br} playbook is already clean (${data.after.totalLines}/${data.after.ceilingLines} lines)`);
        await openProjectDrawer(projectId);
      } catch (err) {
        toast(`Compact failed: ${err.message}`, true);
        compactPbBtn.disabled = false;
        compactPbBtn.textContent = 'Compact Playbook → Archive';
      }
    };
  }
  const form = document.getElementById('lead-chat-form');
  if (form) {
    const savedForm = leadForms.get(projectId);
    if (savedForm) {
      form.replaceWith(savedForm);
    } else {
      leadForms.set(projectId, form);
      const editor = form.querySelector('textarea');
      editor.oninput = () => {
        form.querySelector('#lead-count').textContent = editor.value.length + ' / 1,200';
      };
      editor.onkeydown = ev => {
        if (ev.key === 'Enter' && (ev.metaKey || ev.ctrlKey) && !ev.isComposing) {
          ev.preventDefault();
          if (!ev.repeat) form.requestSubmit();
        }
      };
    }
  }
  const threadEl = document.getElementById('lead-thread');
  if (threadEl) threadEl.scrollTop = threadEl.scrollHeight;
  if (!changed && prevScroll > 0) bodyEl.scrollTop = prevScroll;
}

function closeDrawer() {
  state.openProjectId = null;
  lastDrawerFingerprint = '';
  document.getElementById('drawer-backdrop').hidden = true;
  document.getElementById('evidence-drawer').hidden = true;
}

function openFocusModal() {
  const f = state.data?.weeklyFocus || {};
  document.getElementById('focus-mode-input').value = f.mode || 'directed';
  document.getElementById('focus-headline-input').value = f.headline || '';
  document.getElementById('focus-subline-input').value = f.subline || '';
  document.getElementById('focus-modal-backdrop').hidden = false;
  document.getElementById('focus-modal').hidden = false;
}

function closeFocusModal() {
  document.getElementById('focus-modal-backdrop').hidden = true;
  document.getElementById('focus-modal').hidden = true;
}

function closeMobileBranchSheet() {
  const sh = document.getElementById('mobile-branch-sheet');
  const bd = document.getElementById('mobile-branch-sheet-backdrop');
  if (sh) sh.hidden = true;
  if (bd) bd.hidden = true;
}

function setView(viewName) {
  state.view = viewName;
  closeMobileBranchSheet();
  for (const btn of document.querySelectorAll('.nav-tab')) {
    const on = btn.dataset.view === viewName;
    btn.classList.toggle('active', on);
    btn.setAttribute('aria-selected', on ? 'true' : 'false');
  }
  for (const btn of document.querySelectorAll('[data-mobile-view]')) {
    btn.classList.toggle('active', btn.dataset.mobileView === viewName);
  }
  const secBtn = document.getElementById('mobile-branches-btn');
  if (secBtn) {
    secBtn.classList.toggle('active', !['home', 'desk'].includes(viewName));
  }
  const views = ['home', 'desk', 'lab', 'press', 'studio', 'room', 'design', 'weeks', 'ledger', 'org'];
  for (const v of views) {
    document.getElementById(`view-${v}`).hidden = v !== viewName;
  }
  renderAll();
  window.scrollTo({ top: 0, behavior: 'instant' });
}

function renderAll() {
  if (!state.data) return;
  renderMasthead();
  const map = {
    home: renderHome,
    desk: renderDesk,
    lab: renderLab,
    press: renderPress,
    studio: renderStudio,
    room: renderRoom,
    design: renderDesign,
    weeks: renderWeeks,
    ledger: renderLedger,
    org: renderOrg,
  };
  map[state.view]?.();
}

document.addEventListener('click', async (ev) => {
  const tabBtn = ev.target.closest('.nav-tab');
  if (tabBtn) return setView(tabBtn.dataset.view);

  const mobViewBtn = ev.target.closest('[data-mobile-view]');
  if (mobViewBtn) return setView(mobViewBtn.dataset.mobileView);

  if (ev.target.closest('#mobile-branches-btn')) {
    const sh = document.getElementById('mobile-branch-sheet');
    const bd = document.getElementById('mobile-branch-sheet-backdrop');
    if (sh && bd) {
      const open = sh.hidden;
      sh.hidden = !open;
      bd.hidden = !open;
    }
    return;
  }
  if (ev.target.closest('#mobile-sheet-close') || ev.target.id === 'mobile-branch-sheet-backdrop') {
    return closeMobileBranchSheet();
  }

  const gotoBtn = ev.target.closest('[data-goto-view]');
  if (gotoBtn) return setView(gotoBtn.dataset.gotoView);

  const replayStartBtn = ev.target.closest('[data-replay-start]');
  if (replayStartBtn) {
    const idx = Number(replayStartBtn.dataset.replayStart) || 0;
    startReplayPlayback(idx);
    document.getElementById('real-run-replay')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    return;
  }
  if (ev.target.closest('[data-replay-toggle]')) {
    if (state.replayPlaying) {
      stopReplayTimer();
      renderReplayInPlace();
    } else {
      startReplayPlayback();
    }
    return;
  }
  if (ev.target.closest('[data-replay-next]')) {
    stopReplayTimer();
    advanceReplayTick();
    return;
  }
  if (ev.target.closest('[data-replay-reset]')) {
    stopReplayTimer();
    state.replayStep = 0;
    state.replayPhase = 'idle';
    renderReplayInPlace();
    return;
  }
  if (ev.target.closest('[data-replay-speed]')) {
    state.replaySpeed = state.replaySpeed === 1 ? 2 : 1;
    renderReplayInPlace();
    return;
  }
  const replayPickBtn = ev.target.closest('[data-replay-pick]');
  if (replayPickBtn) {
    stopReplayTimer();
    state.replayIndex = Number(replayPickBtn.dataset.replayPick) || 0;
    state.replayStep = 0;
    state.replayPhase = 'idle';
    renderReplayInPlace();
    return;
  }
  const replayJumpBtn = ev.target.closest('[data-replay-jump]');
  if (replayJumpBtn) {
    stopReplayTimer();
    state.replayStep = Number(replayJumpBtn.dataset.replayJump) || 1;
    state.replayPhase = 'done';
    renderReplayInPlace();
    return;
  }

  const jumpBtn = ev.target.closest('[data-jump-ledger]');
  if (jumpBtn) {
    state.ledgerTab = jumpBtn.dataset.jumpLedger;
    return setView('ledger');
  }

  const pickPurposeBtn = ev.target.closest('[data-pick-purpose]');
  if (pickPurposeBtn) {
    const val = pickPurposeBtn.dataset.pickPurpose || '';
    const targetId = pickPurposeBtn.dataset.purposeTarget;
    const input = targetId ? document.getElementById(targetId) : null;
    if (input) {
      input.value = val;
      input.focus();
    }
    const container = pickPurposeBtn.closest('.purpose-picks');
    if (container) {
      container.querySelectorAll('.purpose-pick-btn').forEach((b) => {
        b.classList.toggle('active', b === pickPurposeBtn);
      });
    }
    return;
  }

  const opsMapBtn = ev.target.closest('#btn-ops-map');
  if (opsMapBtn) {
    opsMapBtn.disabled = true;
    const prevText = opsMapBtn.textContent;
    opsMapBtn.textContent = 'Chief of Ops mapping…';
    try {
      const res = await fetch('/api/ops/map-connections', { method: 'POST' });
      const data = await res.json();
      if (!res.ok) {
        showToast(data.error || 'Chief of Ops mapping failed.', { kind: 'error', title: 'Chief of Ops' });
      } else if (data.scatterAssessment) {
        showToast(data.scatterAssessment, { kind: 'go', title: `Chief of Ops · ${data.applied} project(s) updated`, duration: 9000 });
      }
      await fetchOffice();
    } catch (err) {
      showToast(err?.message || 'Chief of Ops mapping failed.', { kind: 'error', title: 'Chief of Ops' });
    } finally {
      opsMapBtn.disabled = false;
      opsMapBtn.textContent = prevText;
    }
    return;
  }

  if (ev.target.closest('#btn-toggle-cancelled')) {
    state.showCancelledProjects = !state.showCancelledProjects;
    return renderHome();
  }

  const viewStep = ev.target.closest('[data-view-step]');
  if (viewStep) {
    const row = document.getElementById('loop-' + viewStep.dataset.viewStep);
    row?.scrollIntoView({block:'center'});
    return;
  }
  const groupsButton = ev.target.closest('[data-groups]');
  if (groupsButton) {
    const groups = Number(groupsButton.dataset.groups);
    groupsButton.closest('.experiment').outerHTML = renderReplicationTest(groups);
    document.querySelector('[data-groups="' + groups + '"]')?.focus({ preventScroll: true });
    return;
  }
  const onlyStep = ev.target.closest('[data-only-step]')?.dataset.onlyStep;
  if (onlyStep || ev.target.closest('#btn-master-go')) {
    const passesEl = document.getElementById('dial-passes');
    const tokensEl = document.getElementById('dial-tokens');
    const minutesEl = document.getElementById('dial-minutes');
    if (passesEl) state.appetitePasses = passesEl.value;
    if (tokensEl) state.appetiteTokens = tokensEl.value;
    if (minutesEl) state.appetiteMinutes = minutesEl.value;

    const res = await fetch('/api/runtime', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'go',
        onlyStep,
        passes: state.appetitePasses,
        maxTokens: Number(state.appetiteTokens),
        maxMinutes: Number(state.appetiteMinutes),
      }),
    });
    if (res.ok) {
      const payload = await res.json();
      if (payload.needsIntake && payload.pursuingIdeas?.length) {
        openIntakeModal(payload.pursuingIdeas[0]);
      } else {
        await fetchOffice();
      }
    }
    if (!res.ok) {
      const problem = await res.json().catch(() => ({}));
      await fetchOffice();
      showToast(problem.error || 'Could not start this run.', { kind: 'error', title: 'Run blocked' });
    }
    return;
  }

  if (ev.target.closest('#btn-master-stop')) {
    const res = await fetch('/api/runtime', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'stop' }),
    });
    if (res.ok) await fetchOffice();
    return;
  }

  const wakeBtn = ev.target.closest('[data-watch-wake]');
  if (wakeBtn) {
    const id = wakeBtn.dataset.watchWake;
    wakeBtn.disabled = true;
    try {
      const res = await fetch(`/api/projects/${encodeURIComponent(id)}/wake`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      showToast('Check-In queued in Active Projects. Press GO when ready to run.', { kind: 'go', title: 'Watch woken' });
      await fetchOffice();
      if (state.openProjectId === id) await openProjectDrawer(id);
    } catch (err) {
      showToast(err.message || 'Could not wake Watch.', { kind: 'error', title: 'Watch' });
    } finally {
      wakeBtn.disabled = false;
    }
    return;
  }

  const snoozeBtn = ev.target.closest('[data-watch-snooze]');
  if (snoozeBtn) {
    const id = snoozeBtn.dataset.watchSnooze;
    const days = Number(snoozeBtn.dataset.snoozeDays) || 30;
    snoozeBtn.disabled = true;
    try {
      const res = await fetch(`/api/projects/${encodeURIComponent(id)}/snooze`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ days }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
      showToast(`Next check-in moved to ${data.project?.watch?.nextCheckAt || `+${days}d`}.`, { kind: 'info', title: 'Watch snoozed' });
      await fetchOffice();
      if (state.openProjectId === id) await openProjectDrawer(id);
    } catch (err) {
      showToast(err.message || 'Could not snooze Watch.', { kind: 'error', title: 'Watch' });
    } finally {
      snoozeBtn.disabled = false;
    }
    return;
  }

  const closeWatchBtn = ev.target.closest('[data-watch-close]');
  if (closeWatchBtn) {
    const id = closeWatchBtn.dataset.watchClose;
    if (closeWatchBtn.dataset.armed !== '1') {
      closeWatchBtn.dataset.armed = '1';
      closeWatchBtn.textContent = 'Confirm Close to Ledger?';
      setTimeout(() => {
        if (closeWatchBtn.isConnected && closeWatchBtn.dataset.armed === '1') {
          closeWatchBtn.dataset.armed = '';
          closeWatchBtn.textContent = 'Close Watch';
        }
      }, 5000);
      return;
    }
    closeWatchBtn.disabled = true;
    try {
      const res = await fetch(`/api/projects/${encodeURIComponent(id)}/watch`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ closeWatch: true }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      showToast('Long-Term Watch permanently closed to Ledger.', { kind: 'go', title: 'Watch closed' });
      await fetchOffice();
      if (state.openProjectId === id) await openProjectDrawer(id);
    } catch (err) {
      showToast(err.message || 'Could not close Watch.', { kind: 'error', title: 'Watch' });
    } finally {
      closeWatchBtn.disabled = false;
    }
    return;
  }

  const pauseBtn = ev.target.closest('[data-proj-pause]');
  if (pauseBtn) {
    const id = pauseBtn.dataset.projPause;
    await fetch(`/api/projects/${encodeURIComponent(id)}/pause`, { method: 'POST' });
    await fetchOffice();
    if (state.openProjectId === id) await openProjectDrawer(id);
    return;
  }

  const resumeBtn = ev.target.closest('[data-proj-resume]');
  if (resumeBtn) {
    const id = resumeBtn.dataset.projResume;
    await fetch(`/api/projects/${encodeURIComponent(id)}/resume`, { method: 'POST' });
    await fetchOffice();
    if (state.openProjectId === id) await openProjectDrawer(id);
    return;
  }

  const createCaseBtn = ev.target.closest('[data-proj-create-case]');
  if (createCaseBtn) {
    const id = createCaseBtn.dataset.projCreateCase;
    createCaseBtn.disabled = true;
    createCaseBtn.textContent = 'Creating…';
    try {
      const res = await fetch(`/api/projects/${encodeURIComponent(id)}/case-study`, { method: 'POST' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
      await fetchOffice();
      if (state.openProjectId === id) await openProjectDrawer(id);
      showToast(`Case Study ready at ${data.url}`, { kind: 'go', title: 'Case Study Created' });
      if (data.url) window.open(data.url, '_blank', 'noopener');
    } catch (err) {
      createCaseBtn.disabled = false;
      createCaseBtn.textContent = 'Create Case Study';
      showToast(err.message || 'Could not create Case Study.', { kind: 'nogo', title: 'Error' });
    }
    return;
  }

  const polishCaseBtn = ev.target.closest('[data-proj-polish-case]');
  if (polishCaseBtn) {
    const id = polishCaseBtn.dataset.projPolishCase;
    polishCaseBtn.disabled = true;
    polishCaseBtn.textContent = 'Queueing Design…';
    try {
      const res = await fetch(`/api/projects/${encodeURIComponent(id)}/case-study/polish`, { method: 'POST' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
      await fetchOffice();
      if (state.openProjectId === id) await openProjectDrawer(id);
      showToast(
        data.existed ? 'Design polish project already exists.' : `Queued "${data.project?.title}" — hit GO to run Design + Critic.`,
        { kind: 'go', title: 'Design Polish Queued' },
      );
    } catch (err) {
      polishCaseBtn.disabled = false;
      polishCaseBtn.textContent = 'Polish with Design';
      showToast(err.message || 'Could not queue Design polish.', { kind: 'nogo', title: 'Error' });
    }
    return;
  }

  const stepQueueBtn = ev.target.closest('[data-step-queue]');
  if (stepQueueBtn) {
    const id = stepQueueBtn.dataset.stepQueue;
    const stepId = stepQueueBtn.dataset.stepId;
    const res = await fetch(`/api/projects/${encodeURIComponent(id)}/steps/${encodeURIComponent(stepId)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: 'queued' }),
    });
    if (res.ok) {
      await fetchOffice();
      if (state.openProjectId === id) await openProjectDrawer(id);
      showToast('Step queued next.', { kind: 'go', title: 'Step Updated' });
    }
    return;
  }

  const stepDelBtn = ev.target.closest('[data-step-delete]');
  if (stepDelBtn) {
    const id = stepDelBtn.dataset.stepDelete;
    const stepId = stepDelBtn.dataset.stepId;
    const res = await fetch(`/api/projects/${encodeURIComponent(id)}/steps/${encodeURIComponent(stepId)}`, {
      method: 'DELETE',
    });
    if (res.ok) {
      await fetchOffice();
      if (state.openProjectId === id) await openProjectDrawer(id);
      showToast('Step removed.', { kind: 'info', title: 'Working Loop' });
    }
    return;
  }

  const openProjBtn = ev.target.closest('[data-open-project]');
  if (openProjBtn) {
    return openProjectDrawer(openProjBtn.dataset.openProject);
  }

  const studioStartBtn = ev.target.closest('[data-studio-start]');
  if (studioStartBtn) {
    const id = studioStartBtn.dataset.studioStart;
    const appName = studioStartBtn.dataset.studioName || id;
    const isNative = studioStartBtn.dataset.studioNative === '1';
    state.studioBusy = { ...(state.studioBusy || {}), [id]: true };
    state.studioErrors = { ...(state.studioErrors || {}), [id]: '' };
    renderStudio();

    // Open tab synchronously on click so browser popup blockers never block the redirect
    let win = null;
    if (!isNative) {
      win = window.open('about:blank', '_blank');
      if (win && win.document) {
        win.document.title = `Starting ${appName}…`;
        win.document.body.innerHTML = `<div style="font-family:system-ui,sans-serif;padding:40px;color:#222;background:#f5f2eb;min-height:100vh;">
          <h2 style="margin:0 0 8px;">Starting ${esc(appName)}…</h2>
          <p style="color:#666;margin:0;">Waiting for local server to come online, then redirecting automatically.</p>
        </div>`;
      }
    }

    try {
      const res = await fetch(`/api/studio/apps/${encodeURIComponent(id)}/start`, { method: 'POST' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
      const targetUrl = studioOpenUrl(data.app);
      if (!isNative && targetUrl) {
        if (win && !win.closed) {
          win.location.href = targetUrl;
        } else {
          window.open(targetUrl, '_blank', 'noopener');
        }
      }
    } catch (err) {
      state.studioErrors = { ...(state.studioErrors || {}), [id]: err.message || 'Failed to start server.' };
      if (win && !win.closed) {
        win.document.body.innerHTML = `<div style="font-family:system-ui,sans-serif;padding:40px;color:#8c1d18;background:#f5f2eb;min-height:100vh;">
          <h2 style="margin:0 0 8px;">Could not start ${esc(appName)}</h2>
          <p style="margin:0;">${esc(err.message || 'Unknown error')}</p>
        </div>`;
      }
    } finally {
      state.studioBusy = { ...(state.studioBusy || {}), [id]: false };
      await fetchOffice();
    }
    return;
  }

  const studioStopBtn = ev.target.closest('[data-studio-stop]');
  if (studioStopBtn) {
    const id = studioStopBtn.dataset.studioStop;
    state.studioBusy = { ...(state.studioBusy || {}), [id]: true };
    state.studioErrors = { ...(state.studioErrors || {}), [id]: '' };
    renderStudio();
    try {
      const res = await fetch(`/api/studio/apps/${encodeURIComponent(id)}/stop`, { method: 'POST' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
      if (data.app?.note && data.app?.external) {
        state.studioErrors = { ...(state.studioErrors || {}), [id]: data.app.note };
      }
    } catch (err) {
      state.studioErrors = { ...(state.studioErrors || {}), [id]: err.message || 'Failed to stop server.' };
    } finally {
      state.studioBusy = { ...(state.studioBusy || {}), [id]: false };
      await fetchOffice();
    }
    return;
  }

  if (ev.target.closest('#btn-studio-stop-all')) {
    await fetch('/api/studio/apps/stop-all', { method: 'POST' });
    await fetchOffice();
    return;
  }

  const ghostAwakenBtn = ev.target.closest('[data-ghost-awaken]');
  if (ghostAwakenBtn) {
    const id = ghostAwakenBtn.dataset.ghostAwaken;
    const res = await fetch(`/api/ghosts/${encodeURIComponent(id)}/awaken`, { method: 'POST' });
    if (res.ok) await fetchOffice();
    return;
  }

  const projBtn = ev.target.closest('[data-proj-id]');
  if (projBtn) {
    beginUserAction();
    try {
      const res = await fetch(`/api/projects/${encodeURIComponent(projBtn.dataset.projId)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: projBtn.dataset.projStatus }),
      });
      if (res.ok) await fetchOffice();
    } finally {
      endUserAction();
    }
    return;
  }

  if (ev.target.closest('#btn-toggle-add-source')) {
    state.showAddSource = !state.showAddSource;
    renderPress();
    if (state.showAddSource) document.getElementById('source-url-input')?.focus();
    return;
  }

  const srcKindBtn = ev.target.closest('[data-source-kind]');
  if (srcKindBtn) {
    state.sourceKindFilter = srcKindBtn.dataset.sourceKind;
    return renderPress();
  }

  if (ev.target.closest('#btn-source-sweep')) {
    const btn = ev.target.closest('#btn-source-sweep');
    btn.disabled = true;
    const prevTxt = btn.textContent;
    btn.textContent = 'Probing due sources…';
    beginUserAction();
    try {
      const res = await fetch('/api/sources/sweep', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ queuePress: true }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
      await fetchOffice();
      showToast(
        data.dueCount === 0
          ? 'No sources are due right now.'
          : data.queuedProject
            ? `Probed ${data.probedCount} due source(s) at 0 tokens — queued Press Worker for ${data.flaggedCount} changed/flagged source(s)${data.skippedUnchangedCount ? ` (${data.skippedUnchangedCount} unchanged skipped)` : ''}.`
            : `Probed ${data.probedCount} due source(s) at 0 tokens — no changes detected (skipped Press Worker to save quota).`,
        { kind: data.queuedProject ? 'go' : 'info', title: 'Radar Sweep' },
      );
    } catch (err) {
      showToast(err.message || 'Radar sweep failed', { kind: 'error', title: 'Radar Sweep' });
    } finally {
      btn.disabled = false;
      btn.textContent = prevTxt;
      endUserAction();
    }
    return;
  }

  const checkSrcBtn = ev.target.closest('[data-source-check], [data-source-check-press]');
  if (checkSrcBtn) {
    const queuePress = Boolean(checkSrcBtn.dataset.sourceCheckPress);
    const id = checkSrcBtn.dataset.sourceCheck || checkSrcBtn.dataset.sourceCheckPress;
    checkSrcBtn.disabled = true;
    const prevTxt = checkSrcBtn.textContent;
    checkSrcBtn.textContent = 'Checking…';
    beginUserAction();
    try {
      const res = await fetch(`/api/sources/${encodeURIComponent(id)}/check`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ queuePress }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
      await fetchOffice();
      showToast(
        queuePress
          ? `Probed [${data.probe?.renderMode}] and queued a Press Worker check — hit GO to run.`
          : `[${data.probe?.renderMode}] ${data.probe?.deltaSummary || 'Checked cleanly.'}`,
        { kind: data.probe?.renderMode === 'js-shell' ? 'warn' : 'go', title: data.source?.name || 'Source Check' },
      );
    } catch (err) {
      showToast(err.message || 'Source check failed', { kind: 'error', title: 'Source Check' });
    } finally {
      checkSrcBtn.disabled = false;
      checkSrcBtn.textContent = prevTxt;
      endUserAction();
    }
    return;
  }

  const prefillHunchBtn = ev.target.closest('[data-source-prefill-hunch]');
  if (prefillHunchBtn) {
    const id = prefillHunchBtn.dataset.sourcePrefillHunch;
    const text = prefillHunchBtn.dataset.hunchText || '';
    const hunchEl = document.querySelector(`[data-source-hunch="${CSS.escape(id)}"]`);
    if (hunchEl) {
      hunchEl.value = text;
      hunchEl.focus();
      hunchEl.setSelectionRange(text.length, text.length);
    }
    return;
  }

  const spinBtn = ev.target.closest('[data-source-spin]');
  if (spinBtn) {
    const id = spinBtn.dataset.sourceSpin;
    const branchSel = document.querySelector(`[data-source-spin-branch="${CSS.escape(id)}"]`);
    const hunchEl = document.querySelector(`[data-source-hunch="${CSS.escape(id)}"]`);
    const branch = branchSel ? branchSel.value : 'press';
    const hunch = hunchEl ? hunchEl.value.trim() : '';
    spinBtn.disabled = true;
    const prevTxt = spinBtn.textContent;
    spinBtn.textContent = 'Spinning…';
    beginUserAction();
    try {
      const res = await fetch(`/api/sources/${encodeURIComponent(id)}/spin`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ branch, ...(hunch ? { text: hunch } : {}) }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
      if (hunchEl) hunchEl.value = '';
      await fetchOffice();
      showToast(`Added "${data.idea?.text?.slice(0, 72) || 'Idea'}" to ${branch.toUpperCase()} Idea Scratchpad on Home.`, {
        kind: 'go',
        title: 'Spun into Idea',
      });
    } catch (err) {
      showToast(err.message || 'Could not spin into Idea', { kind: 'error', title: 'Sources' });
    } finally {
      spinBtn.disabled = false;
      spinBtn.textContent = prevTxt;
      endUserAction();
    }
    return;
  }

  const delSrcBtn = ev.target.closest('[data-source-delete]');
  if (delSrcBtn) {
    const id = delSrcBtn.dataset.sourceDelete;
    delSrcBtn.disabled = true;
    beginUserAction();
    try {
      const res = await fetch(`/api/sources/${encodeURIComponent(id)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'delete' }),
      });
      if (res.ok) {
        await fetchOffice();
        showToast('Removed source from radar.', { kind: 'info', title: 'Sources' });
      }
    } finally {
      delSrcBtn.disabled = false;
      endUserAction();
    }
    return;
  }

  if (ev.target.closest('#btn-toggle-desk-triage')) {
    state.showTriageDesk = !state.showTriageDesk;
    if (state.showTriageDesk) state.showDecidedDesk = false;
    return renderDesk();
  }

  if (ev.target.closest('#btn-toggle-desk-decided')) {
    state.showTriageDesk = false;
    state.showDecidedDesk = !state.showDecidedDesk;
    return renderDesk();
  }

  const sendTriageBtn = ev.target.closest('[data-desk-send-triage]');
  if (sendTriageBtn) {
    const id = sendTriageBtn.dataset.deskSendTriage;
    sendTriageBtn.disabled = true;
    sendTriageBtn.textContent = 'Sending…';
    beginUserAction();
    try {
      const res = await fetch(`/api/desk/${encodeURIComponent(id)}/triage`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ runNow: false }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
      state.showTriageDesk = true;
      await fetchOffice();
      showToast('Moved off your Desk into Chief Engineer Triage. Click "Run Chief Engineer" (or press GO) to fix.', {
        kind: 'go',
        title: 'Chief Engineer Triage',
      });
    } catch (err) {
      showToast(err.message || 'Could not send to Chief Engineer', { kind: 'error', title: 'Triage' });
    } finally {
      sendTriageBtn.disabled = false;
      endUserAction();
    }
    return;
  }

  const runTriageBtn = ev.target.closest('[data-triage-run]');
  if (runTriageBtn) {
    const id = runTriageBtn.dataset.triageRun;
    runTriageBtn.disabled = true;
    runTriageBtn.textContent = 'Chief Engineer working…';
    beginUserAction();
    try {
      const res = await fetch(`/api/triage/${encodeURIComponent(id)}/run`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
      await fetchOffice();
      if (data.outcome === 'resolved') {
        showToast('Chief Engineer fixed the plumbing and re-queued the blocked project.', { kind: 'go', title: 'Resolved' });
      } else if (data.outcome === 'needs_founder') {
        state.showTriageDesk = false;
        renderDesk();
        showToast('Chief Engineer finished the engineering part and placed only the founder choice on your Desk.', {
          kind: 'info',
          title: 'Founder decision needed',
        });
      } else {
        showToast(data.triage?.resolutionNote || 'Chief Engineer logged a blocker.', { kind: 'warn', title: 'Chief Engineer' });
      }
    } catch (err) {
      showToast(err.message || 'Chief Engineer run failed', { kind: 'error', title: 'Chief Engineer' });
    } finally {
      runTriageBtn.disabled = false;
      endUserAction();
    }
    return;
  }

  const dismissTriageBtn = ev.target.closest('[data-triage-dismiss]');
  if (dismissTriageBtn) {
    const id = dismissTriageBtn.dataset.triageDismiss;
    dismissTriageBtn.disabled = true;
    beginUserAction();
    try {
      const res = await fetch(`/api/triage/${encodeURIComponent(id)}/dismiss`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });
      if (res.ok) await fetchOffice();
    } finally {
      dismissTriageBtn.disabled = false;
      endUserAction();
    }
    return;
  }

  const deskFilterBtn = ev.target.closest('[data-desk-filter]');
  if (deskFilterBtn) {
    state.deskFilter = deskFilterBtn.dataset.deskFilter;
    return renderDesk();
  }

  const ledgerBtn = ev.target.closest('[data-ledger-tab]');
  if (ledgerBtn) {
    state.ledgerTab = ledgerBtn.dataset.ledgerTab;
    return renderLedger();
  }

  const lightboxEl = ev.target.closest('[data-lightbox-url]');
  if (lightboxEl) {
    ev.preventDefault();
    ev.stopPropagation();
    return openImageLightbox(
      lightboxEl.dataset.lightboxUrl,
      lightboxEl.dataset.lightboxName || 'File',
      lightboxEl.dataset.lightboxCaption || '',
      lightboxEl.dataset.lightboxType || '',
      {
        sourceUrl: lightboxEl.dataset.lightboxSourceUrl || '',
        screenshotUrl: lightboxEl.dataset.lightboxScreenshotUrl || '',
      },
    );
  }
  if (ev.target.id === 'lightbox-shot-toggle') {
    const img = document.getElementById('lightbox-img');
    const mdEl = document.getElementById('lightbox-md');
    const mdToggle = document.getElementById('lightbox-md-toggle');
    if (lightboxUrlCtx?.screenshotUrl && img && mdEl) {
      lightboxUrlCtx.showingShot = !lightboxUrlCtx.showingShot;
      if (lightboxUrlCtx.showingShot) {
        img.src = lightboxUrlCtx.screenshotUrl;
        img.alt = lightboxUrlCtx.name || 'Webpage screenshot';
        img.hidden = false;
        mdEl.hidden = true;
        if (mdToggle) mdToggle.hidden = true;
        ev.target.textContent = 'Text Snapshot';
      } else {
        img.hidden = true;
        mdEl.hidden = false;
        if (mdToggle && lightboxRawMd) mdToggle.hidden = false;
        ev.target.textContent = 'Screenshot';
      }
    }
    return;
  }
  if (ev.target.id === 'lightbox-add-radar') {
    if (!lightboxUrlCtx?.sourceUrl) return;
    const btn = ev.target;
    btn.disabled = true;
    const prev = btn.textContent;
    btn.textContent = 'Adding…';
    beginUserAction();
    try {
      const res = await fetch('/api/sources', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          url: lightboxUrlCtx.sourceUrl,
          name: lightboxUrlCtx.name || '',
          kind: 'tracker',
          cadence: 'weekly',
          feeds: ['press'],
          watchFor: 'Substantive updates, new data, or new releases.',
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.status === 409) {
        showToast('Already on your Press Source Radar.', { kind: 'info', title: 'Source Radar' });
      } else if (!res.ok) {
        throw new Error(data.error || `HTTP ${res.status}`);
      } else {
        await fetchOffice();
        showToast(`Added "${data.source?.name || lightboxUrlCtx.name}" to Press Source Radar.`, { kind: 'go', title: 'Source Radar' });
      }
    } catch (err) {
      showToast(err.message || 'Could not add to Source Radar', { kind: 'error', title: 'Source Radar' });
    } finally {
      btn.disabled = false;
      btn.textContent = prev;
      endUserAction();
    }
    return;
  }
  if (ev.target.id === 'lightbox-md-toggle') {
    const mdEl = document.getElementById('lightbox-md');
    if (mdEl && lightboxRawMd) {
      lightboxMdRawMode = !lightboxMdRawMode;
      mdEl.innerHTML = lightboxMdRawMode ? `<pre><code>${esc(lightboxRawMd)}</code></pre>` : renderSimpleMarkdown(lightboxRawMd);
      ev.target.textContent = lightboxMdRawMode ? 'Formatted' : 'Raw .md';
    }
    return;
  }
  if (ev.target.id === 'lightbox-close' || ev.target.id === 'image-lightbox') {
    return closeImageLightbox();
  }
  const openNewProg = ev.target.closest('[data-open-new-program]');
  if (openNewProg) {
    openProgramModal();
    return;
  }

  const syncEvidenceBtn = ev.target.closest('[data-sync-closed-evidence]');
  if (syncEvidenceBtn) {
    syncEvidenceBtn.disabled = true;
    syncEvidenceBtn.textContent = 'Syncing…';
    try {
      const res = await fetch('/api/programs/sync-evidence', { method: 'POST' });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.synced) throw new Error(data.error || `HTTP ${data.status || res.status}`);
      showToast(`Synced ${data.closedPrograms} closed Program(s) to :4335/api/neone-evidence ✓`, { kind: 'go', title: 'Evidence Synced' });
    } catch (err) {
      showToast(`Sync to :4335 failed: ${err.message}`, { kind: 'error', title: 'Sync Failed' });
    } finally {
      syncEvidenceBtn.disabled = false;
      syncEvidenceBtn.textContent = 'Sync to :4335 ↻';
    }
    return;
  }

  const extractSkillsBtn = ev.target.closest('[data-program-extract-skills]');
  if (extractSkillsBtn) {
    const slug = extractSkillsBtn.dataset.programExtractSkills;
    extractSkillsBtn.disabled = true;
    extractSkillsBtn.textContent = 'Extracting…';
    beginUserAction();
    try {
      const res = await fetch(`/api/programs/${encodeURIComponent(slug)}/extract-skills`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ syncToJobApp: true }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) throw new Error(data.reason || data.error || `HTTP ${res.status}`);
      await fetchOffice();
      const syncMsg = data.sync?.synced ? ' Re-synced to :4335.' : '';
      showToast(`Extracted ${data.uniqueSkillsCount} proven skill(s) across ${data.deliverablesUpdated} deliverable(s).${syncMsg}`, { kind: 'go', title: 'Skills Extracted' });
    } catch (err) {
      showToast(`Skill extraction failed: ${err.message}`, { kind: 'error', title: 'Extract Skills' });
    } finally {
      extractSkillsBtn.disabled = false;
      extractSkillsBtn.textContent = 'Extract Skills';
      endUserAction();
    }
    return;
  }

  const trackRetwoBtn = ev.target.closest('[data-program-to-retwo]');
  if (trackRetwoBtn) {
    const slug = trackRetwoBtn.dataset.programToRetwo;
    trackRetwoBtn.disabled = true;
    try {
      const res = await fetch('/api/civic/work/from-program', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ slug }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
      showToast(data.created
        ? `Added "${data.item.name}" to RE·TWO (/re-two/#impact) for distribution & user tracking.`
        : `Synced "${data.item.name}" in RE·TWO (/re-two/#impact).`, { kind: 'go', title: 'RE·TWO' });
    } catch (err) {
      showToast(`Could not send to RE·TWO: ${err.message}`, { kind: 'error', title: 'RE·TWO' });
    } finally {
      trackRetwoBtn.disabled = false;
    }
    return;
  }

  const closeProgBtn = ev.target.closest('[data-program-close]');
  if (closeProgBtn) {
    const slug = closeProgBtn.dataset.programClose;
    const note = window.prompt('Optional closure note for this Program (leave blank to close immediately):', '');
    if (note === null) return;
    closeProgBtn.disabled = true;
    beginUserAction();
    try {
      const res = await fetch(`/api/programs/${encodeURIComponent(slug)}/close`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ note: note.trim(), syncToJobApp: true }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
      await fetchOffice();
      const syncMsg = data.sync?.synced
        ? 'Synced verified skills to job app.'
        : 'Ready in /api/programs/closed-evidence for your job app to pull.';
      showToast(`Program "${slug}" formally closed. ${syncMsg}`, { kind: 'go', title: 'Program Closed' });
    } catch (err) {
      showToast(err.message || 'Could not close Program', { kind: 'error', title: 'Close Program' });
    } finally {
      closeProgBtn.disabled = false;
      endUserAction();
    }
    return;
  }

  const reopenProgBtn = ev.target.closest('[data-program-reopen]');
  if (reopenProgBtn) {
    const slug = reopenProgBtn.dataset.programReopen;
    reopenProgBtn.disabled = true;
    beginUserAction();
    try {
      const res = await fetch(`/api/programs/${encodeURIComponent(slug)}/reopen`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
      await fetchOffice();
      showToast(`Program "${slug}" reopened and removed from the closed-evidence feed until re-closed.`, { kind: 'info', title: 'Program Reopened' });
    } catch (err) {
      showToast(err.message || 'Could not reopen Program', { kind: 'error', title: 'Reopen Program' });
    } finally {
      reopenProgBtn.disabled = false;
      endUserAction();
    }
    return;
  }

  const runProgBtn = ev.target.closest('[data-program-run]');
  if (runProgBtn) {
    const slug = runProgBtn.dataset.programRun;
    runProgBtn.disabled = true;
    const prevTxt = runProgBtn.textContent;
    runProgBtn.textContent = 'Starting Program…';
    beginUserAction();
    try {
      const tokVal = document.getElementById('dial-tokens')?.value;
      const minVal = document.getElementById('dial-minutes')?.value;
      const res = await fetch(`/api/programs/${encodeURIComponent(slug)}/run`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          passes: 'cap',
          autonomous: true,
          maxTokens: tokVal !== undefined ? (tokVal === '0' ? 0 : Number(tokVal)) : 15000000,
          maxMinutes: minVal !== undefined ? (minVal === '0' ? 0 : Number(minVal)) : 180,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
      await fetchOffice();
      showToast(
        `Program "${data.purpose}" started in AFK mode (Wave 1 → 2 → 3). Press STOP anytime.`,
        { kind: 'go', title: 'Program Running' },
      );
    } catch (err) {
      showToast(err.message || 'Could not start Program', { kind: 'error', title: 'Run Program' });
    } finally {
      runProgBtn.disabled = false;
      runProgBtn.textContent = prevTxt;
      endUserAction();
    }
    return;
  }

  const delToggleBtn = ev.target.closest('[data-del-toggle-proj]');
  if (delToggleBtn) {
    const pid = delToggleBtn.dataset.delToggleProj;
    const did = delToggleBtn.dataset.delToggleId;
    const proj = (state.data?.projects || []).find((p) => p.id === pid);
    const cur = Array.isArray(proj?.deliverables) ? proj.deliverables : [];
    const next = cur.map((d) => (d.id === did ? { ...d, status: d.status === 'verified' ? 'in_progress' : 'verified' } : d));
    delToggleBtn.disabled = true;
    beginUserAction();
    try {
      const res = await fetch(`/api/projects/${encodeURIComponent(pid)}/deliverables`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ deliverables: next }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      await fetchOffice();
      if (state.openProjectId === pid) await openProjectDrawer(pid);
    } finally {
      delToggleBtn.disabled = false;
      endUserAction();
    }
    return;
  }

  const delRemBtn = ev.target.closest('[data-del-remove-proj]');
  if (delRemBtn) {
    const pid = delRemBtn.dataset.delRemoveProj;
    const did = delRemBtn.dataset.delRemoveId;
    const proj = (state.data?.projects || []).find((p) => p.id === pid);
    const cur = Array.isArray(proj?.deliverables) ? proj.deliverables : [];
    const next = cur.filter((d) => d.id !== did);
    delRemBtn.disabled = true;
    beginUserAction();
    try {
      const res = await fetch(`/api/projects/${encodeURIComponent(pid)}/deliverables`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ deliverables: next }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      await fetchOffice();
      if (state.openProjectId === pid) await openProjectDrawer(pid);
    } finally {
      delRemBtn.disabled = false;
      endUserAction();
    }
    return;
  }

  const reqAddBtn = ev.target.closest('[data-req-add-proj]');
  if (reqAddBtn) {
    const pid = reqAddBtn.dataset.reqAddProj;
    const cid = reqAddBtn.dataset.reqAddId;
    const proj = (state.data?.projects || []).find((p) => p.id === pid);
    const cur = Array.isArray(proj?.targetRequirements) ? proj.targetRequirements : [];
    const next = [...cur.map((r) => ({ id: r.id, label: r.label, category: r.category, tools: r.tools, nodeIds: r.nodeIds })), { id: cid }];
    reqAddBtn.disabled = true;
    beginUserAction();
    try {
      const res = await fetch(`/api/projects/${encodeURIComponent(pid)}/requirements`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ requirements: next }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      await fetchOffice();
      if (state.openProjectId === pid) await openProjectDrawer(pid);
      showToast(`Linked requirement ${cid}.`, { kind: 'go', title: 'Compressed Requirements' });
    } catch (err) {
      showToast(err.message || 'Could not link requirement', { kind: 'error', title: 'Requirements' });
    } finally {
      reqAddBtn.disabled = false;
      endUserAction();
    }
    return;
  }

  const reqRemBtn = ev.target.closest('[data-req-remove-proj]');
  if (reqRemBtn) {
    const pid = reqRemBtn.dataset.reqRemoveProj;
    const rid = reqRemBtn.dataset.reqRemoveId;
    const proj = (state.data?.projects || []).find((p) => p.id === pid);
    const cur = Array.isArray(proj?.targetRequirements) ? proj.targetRequirements : [];
    const next = cur
      .filter((r) => (r.id || r.label) !== rid)
      .map((r) => ({ id: r.id, label: r.label, category: r.category, tools: r.tools, nodeIds: r.nodeIds }));
    reqRemBtn.disabled = true;
    beginUserAction();
    try {
      const res = await fetch(`/api/projects/${encodeURIComponent(pid)}/requirements`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ requirements: next }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      await fetchOffice();
      if (state.openProjectId === pid) await openProjectDrawer(pid);
      showToast(`Unlinked requirement ${rid}.`, { kind: 'info', title: 'Compressed Requirements' });
    } catch (err) {
      showToast(err.message || 'Could not unlink requirement', { kind: 'error', title: 'Requirements' });
    } finally {
      reqRemBtn.disabled = false;
      endUserAction();
    }
    return;
  }

  const urlToggleBtn = ev.target.closest('[data-url-toggle-slot]');
  if (urlToggleBtn) {
    const slot = urlToggleBtn.dataset.urlToggleSlot;
    const bar = document.querySelector(`[data-url-bar-slot="${CSS.escape(slot)}"]`);
    if (bar) {
      bar.hidden = !bar.hidden;
      if (!bar.hidden) {
        if (slot === 'idea') {
          const b = document.getElementById('idea-branch-input')?.value || '';
          const cb = bar.querySelector('[data-url-shot-slot]');
          if (cb && !cb.dataset.userTouched) cb.checked = b === 'design';
        }
        bar.querySelector('[data-url-input-slot]')?.focus();
      }
    }
    return;
  }
  const urlSubmitBtn = ev.target.closest('[data-url-submit-slot]');
  if (urlSubmitBtn) {
    const slot = urlSubmitBtn.dataset.urlSubmitSlot;
    const inp = document.querySelector(`[data-url-input-slot="${CSS.escape(slot)}"]`);
    const rawUrl = inp?.value?.trim() || '';
    if (!rawUrl) { inp?.focus(); return; }
    const projectId = urlSubmitBtn.dataset.urlProjectId || '';
    const branch = urlSubmitBtn.dataset.urlBranch || '';
    urlSubmitBtn.disabled = true;
    const prev = urlSubmitBtn.textContent;
    urlSubmitBtn.textContent = 'Fetching…';
    try {
      await attachUrlForSlot(slot, rawUrl, { projectId, branch });
      if (inp) inp.value = '';
      const bar = document.querySelector(`[data-url-bar-slot="${CSS.escape(slot)}"]`);
      if (bar) bar.hidden = true;
    } finally {
      urlSubmitBtn.disabled = false;
      urlSubmitBtn.textContent = prev;
    }
    return;
  }
  const pickBtn = ev.target.closest('[data-image-pick-slot]');
  if (pickBtn) {
    const slot = pickBtn.dataset.imagePickSlot;
    document.querySelector(`[data-image-file-slot="${CSS.escape(slot)}"]`)?.click();
    return;
  }
  const directPickBtn = ev.target.closest('[data-direct-upload-pick]');
  if (directPickBtn) {
    const pid = directPickBtn.dataset.directUploadPick;
    document.querySelector(`[data-direct-upload-input="${CSS.escape(pid)}"]`)?.click();
    return;
  }
  const removeThumbBtn = ev.target.closest('[data-image-remove-slot]');
  if (removeThumbBtn) {
    const slot = removeThumbBtn.dataset.imageRemoveSlot;
    const idx = Number(removeThumbBtn.dataset.imageRemoveIdx);
    const list = [...getPendingUploads(slot)];
    if (!Number.isNaN(idx) && idx >= 0 && idx < list.length) {
      list.splice(idx, 1);
      setPendingUploads(slot, list);
    }
    return;
  }

  const deskBtn = ev.target.closest('[data-desk-id]');
  if (deskBtn) {
    const id = deskBtn.dataset.deskId;
    const noteEl = document.querySelector(`[data-desk-note-for="${CSS.escape(id)}"]`);
    const errEl = document.querySelector(`[data-desk-error-for="${CSS.escape(id)}"]`);
    const branchEl = document.querySelector(`[data-desk-branch-for="${CSS.escape(id)}"]`);
    const newRootEl = document.querySelector(`[data-desk-new-root-for="${CSS.escape(id)}"]`);
    const note = noteEl ? noteEl.value.trim() : '';
    const deskSlot = `desk:${id}`;
    const images = getPendingUploads(deskSlot);
    const transferBranch = branchEl ? branchEl.value : '';
    const newRootPurpose = Boolean(newRootEl?.checked);
    if (errEl) { errEl.textContent = ''; errEl.style.display = 'none'; }
    deskBtn.disabled = true;
    beginUserAction();
    try {
      const res = await fetch(`/api/desk/${encodeURIComponent(id)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          status: deskBtn.dataset.deskStatus,
          note,
          ...(images.length ? { images } : {}),
          transferBranch: transferBranch || undefined,
          newRootPurpose,
        }),
      });
      if (res.ok) {
        if (noteEl) noteEl.value = '';
        setPendingUploads(deskSlot, []);
        await fetchOffice();
      } else {
        const data = await res.json().catch(() => ({}));
        const msg = data.error || `Desk update failed (HTTP ${res.status})`;
        if (errEl) { errEl.textContent = msg; errEl.style.display = 'block'; }
        else showToast(msg, { kind: 'error', title: 'Desk' });
        noteEl?.focus();
      }
    } catch (err) {
      const msg = `Could not reach NE·ONE server: ${err.message || err}`;
      if (errEl) { errEl.textContent = msg; errEl.style.display = 'block'; }
      else showToast(msg, { kind: 'error', title: 'Connection error' });
    } finally {
      deskBtn.disabled = false;
      endUserAction();
    }
    return;
  }

  const ideaBtn = ev.target.closest('[data-idea-id]');
  if (ideaBtn) {
    beginUserAction();
    try {
      const res = await fetch(`/api/ideas/${encodeURIComponent(ideaBtn.dataset.ideaId)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: ideaBtn.dataset.ideaStatus }),
      });
      if (res.ok) await fetchOffice();
    } finally {
      endUserAction();
    }
    return;
  }

  const wpToggle = ev.target.closest('[data-week-purpose-toggle]');
  if (wpToggle) {
    const id = wpToggle.dataset.weekPurposeToggle;
    const nextDone = wpToggle.dataset.weekPurposeDone !== '1';
    beginUserAction();
    try {
      const res = await fetch(`/api/weeks/purposes/${encodeURIComponent(id)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ done: nextDone }),
      });
      if (res.ok) await fetchOffice();
    } finally {
      endUserAction();
    }
    return;
  }

  const wpDelete = ev.target.closest('[data-week-purpose-delete]');
  if (wpDelete) {
    const id = wpDelete.dataset.weekPurposeDelete;
    beginUserAction();
    try {
      const res = await fetch(`/api/weeks/purposes/${encodeURIComponent(id)}`, { method: 'DELETE' });
      if (res.ok) await fetchOffice();
    } finally {
      endUserAction();
    }
    return;
  }

  if (ev.target.closest('#btn-edit-focus')) return openFocusModal();

  const openEl = ev.target.closest('[data-open-type]');
  if (openEl) return openDrawer(openEl.dataset.openType, openEl.dataset.openId);
});

document.addEventListener('submit', async (ev) => {
  if (ev.target.matches('[data-week-purpose-form]')) {
    ev.preventDefault();
    const textEl = ev.target.querySelector('[data-week-purpose-input]');
    const dateEl = ev.target.querySelector('[data-week-purpose-date]');
    const text = textEl?.value.trim() || '';
    const date = dateEl?.value.trim() || todayLocalIso();
    if (!text) return;
    beginUserAction();
    try {
      const res = await fetch('/api/weeks/purposes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text, date }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
      if (textEl) textEl.value = '';
      await fetchOffice();
      showToast(`Added purpose (${fmtPurposeDate(date)}).`, { kind: 'go', duration: 2500 });
    } catch (err) {
      showToast(err.message || 'Could not add purpose.', { kind: 'error', title: 'This Week' });
    } finally {
      endUserAction();
    }
    return;
  }

  if (ev.target.id === 'add-source-form') {
    ev.preventDefault();
    const urlVal = document.getElementById('source-url-input')?.value.trim() || '';
    const watchFor = document.getElementById('source-watch-input')?.value.trim() || '';
    const name = document.getElementById('source-name-input')?.value.trim() || '';
    const kind = document.getElementById('source-kind-input')?.value || 'tracker';
    const cadence = document.getElementById('source-cadence-input')?.value || 'weekly';
    const why = document.getElementById('source-why-input')?.value.trim() || '';
    const feeds = [...ev.target.querySelectorAll('input[name="source-feeds"]:checked')].map((c) => c.value);
    if (!urlVal || !watchFor) return;
    beginUserAction();
    try {
      const res = await fetch('/api/sources', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: urlVal, watchFor, name, kind, cadence, feeds: feeds.length ? feeds : ['press'], why }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
      state.showAddSource = false;
      await fetchOffice();
      showToast(`Added "${data.source?.name}" to your Press Source Radar.`, { kind: 'go', title: 'Source Added' });
    } catch (err) {
      showToast(err.message || 'Could not add source', { kind: 'error', title: 'Sources' });
    } finally {
      endUserAction();
    }
    return;
  }

  if (ev.target.matches('[data-source-delta-form]')) {
    ev.preventDefault();
    const id = ev.target.dataset.sourceDeltaForm;
    const deltaInp = ev.target.querySelector('[data-source-delta-input]');
    const watchInp = ev.target.querySelector('[data-source-edit-watch]');
    const whyInp = ev.target.querySelector('[data-source-edit-why]');
    const kindSel = ev.target.querySelector('[data-source-edit-kind]');
    const cadenceSel = ev.target.querySelector('[data-source-edit-cadence]');
    const feeds = [...ev.target.querySelectorAll('input[name="edit-feeds"]:checked')].map((c) => c.value);
    const payload = {
      ...(deltaInp?.value.trim() ? { lastDelta: deltaInp.value.trim() } : {}),
      ...(watchInp?.value.trim() ? { watchFor: watchInp.value.trim() } : {}),
      ...(whyInp ? { why: whyInp.value.trim() } : {}),
      ...(kindSel ? { kind: kindSel.value } : {}),
      ...(cadenceSel ? { cadence: cadenceSel.value } : {}),
      ...(feeds.length ? { feeds } : {}),
    };
    beginUserAction();
    try {
      const res = await fetch(`/api/sources/${encodeURIComponent(id)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      await fetchOffice();
      showToast('Saved source changes.', { kind: 'go', title: 'Sources' });
    } catch (err) {
      showToast(err.message || 'Could not save source changes', { kind: 'error', title: 'Sources' });
    } finally {
      endUserAction();
    }
    return;
  }

  if (ev.target.id === 'idea-form') {
    ev.preventDefault();
    const textInput = document.getElementById('idea-text-input');
    const descInput = document.getElementById('idea-desc-input');
    const branchInput = document.getElementById('idea-branch-input');
    const text = textInput.value.trim();
    const description = descInput ? descInput.value.trim() : '';
    if (!text) return;
    const images = getPendingUploads('idea');
    const res = await fetch('/api/ideas', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        text,
        description: description || undefined,
        branch: branchInput.value,
        ...(images.length ? { images } : {}),
      }),
    });
    if (res.ok) {
      textInput.value = '';
      if (descInput) {
        descInput.value = '';
        autoSizeTextarea(descInput);
      }
      setPendingUploads('idea', []);
      await fetchOffice();
    } else {
      const err = await res.json().catch(() => ({}));
      showToast(err.error || 'Could not log idea.', { kind: 'error', title: 'Scratchpad' });
    }
    return;
  }

  if (ev.target.id === 'intake-form') {
    ev.preventDefault();
    const submitBtn = ev.target.querySelector('button[type="submit"]');
    const prevBtnText = submitBtn?.textContent || 'Stage On Hold & Pitch to Desk →';
    if (submitBtn) {
      submitBtn.disabled = true;
      submitBtn.textContent = 'Chief of Ops sketching plan…';
    }
    beginUserAction();
    try {
      const depVal = document.getElementById('intake-depends-input')?.value || '';
      const cadence = document.getElementById('intake-cadence-input')?.value || 'sprint';
      const watch = cadence === 'long_term'
        ? {
            triggerType: document.getElementById('intake-watch-trigger')?.value || 'date',
            nextCheckAt: document.getElementById('intake-watch-date')?.value || '',
            intervalDays: Number(document.getElementById('intake-watch-interval')?.value) || 30,
            triggerCondition: document.getElementById('intake-watch-condition')?.value || '',
          }
        : undefined;
      const intakeImages = getPendingUploads('intake');
      const res = await fetch('/api/intake/complete', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ideaId: document.getElementById('intake-idea-id').value,
          goalId: document.getElementById('intake-goal-input').value,
          purpose: document.getElementById('intake-purpose-input')?.value || '',
          cadence,
          ...(watch ? { watch } : {}),
          dependsOn: depVal ? [depVal] : [],
          description: document.getElementById('intake-description-input')?.value || '',
          ...(intakeImages.length ? { images: intakeImages } : {}),
          outcome: document.getElementById('intake-outcome-input').value,
          constraint: document.getElementById('intake-constraint-input').value,
          audience: document.getElementById('intake-audience-input').value,
        }),
      });
      if (res.ok) {
        setPendingUploads('intake', []);
        const data = await res.json().catch(() => ({}));
        const stepCount = data.project?.workingLoop?.length || 2;
        closeIntakeModal();
        await fetchOffice();
        showToast(
          data.draftedByChief
            ? `Chief of Ops sketched a ${stepCount}-step plan and sent it to your Desk for review.`
            : 'Project staged On Hold and pitched to your Desk. Approve on Desk to activate.',
          { kind: 'go', title: data.draftedByChief ? 'Chief of Ops plan on Desk' : 'Pitched to Desk' },
        );
      } else {
        const err = await res.json().catch(() => ({}));
        showToast(err.error || 'Could not complete intake.', { kind: 'error', title: 'Intake failed' });
      }
    } catch (err) {
      showToast(err?.message || 'Could not reach NE·ONE server.', { kind: 'error', title: 'Intake failed' });
    } finally {
      endUserAction();
      if (submitBtn) {
        submitBtn.disabled = false;
        submitBtn.textContent = prevBtnText;
      }
    }
    return;
  }

  if (ev.target.id === 'watch-wake-form') {
    ev.preventDefault();
    const projectId = ev.target.dataset.projectId;
    const focus = document.getElementById('watch-wake-focus')?.value?.trim() || '';
    const res = await fetch(`/api/projects/${encodeURIComponent(projectId)}/wake`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ focus }),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      showToast(err.error || 'Could not wake Watch.', { kind: 'error', title: 'Watch' });
      return;
    }
    showToast('Check-In queued in Active Projects. Press GO when ready to run.', { kind: 'go', title: 'Watch woken' });
    await fetchOffice();
    await openProjectDrawer(projectId);
    return;
  }

  if (ev.target?.matches?.('[data-del-add-form]')) {
    ev.preventDefault();
    const pid = ev.target.dataset.delAddForm;
    const fd = new FormData(ev.target);
    const titleEn = String(fd.get('titleEn') || '').trim();
    const titleDe = String(fd.get('titleDe') || '').trim() || titleEn;
    const claimEn = String(fd.get('claimEn') || '').trim();
    const claimDe = String(fd.get('claimDe') || '').trim() || claimEn;
    const proofBar = String(fd.get('proofBar') || '').trim();
    const reqIds = String(fd.get('reqIds') || '')
      .split(/[,\s]+/)
      .map((s) => s.trim())
      .filter(Boolean)
      .map((id) => ({ id }));
    if (!titleEn || !claimEn) return;
    const proj = (state.data?.projects || []).find((p) => p.id === pid);
    const cur = Array.isArray(proj?.deliverables) ? proj.deliverables : [];
    const next = [...cur, { title: { en: titleEn, de: titleDe }, cvClaim: { en: claimEn, de: claimDe }, proofBar, requirements: reqIds, status: 'planned' }];
    beginUserAction();
    try {
      const res = await fetch(`/api/projects/${encodeURIComponent(pid)}/deliverables`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ deliverables: next }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      await fetchOffice();
      if (state.openProjectId === pid) await openProjectDrawer(pid);
      showToast(`Saved deliverable "${titleEn}".`, { kind: 'go', title: 'Deliverables' });
    } catch (err) {
      showToast(err.message || 'Could not save deliverable', { kind: 'error', title: 'Deliverables' });
    } finally {
      endUserAction();
    }
    return;
  }

  if (ev.target.id === 'watch-config-form') {
    ev.preventDefault();
    const projectId = ev.target.dataset.projectId;
    const triggerType = document.getElementById('watch-trigger-input')?.value || 'event';
    const nextCheckAt = document.getElementById('watch-date-input')?.value || '';
    const intervalDays = Number(document.getElementById('watch-interval-input')?.value) || 30;
    const triggerCondition = document.getElementById('watch-condition-input')?.value?.trim() || '';
    const rawMetrics = document.getElementById('watch-metrics-input')?.value || '';
    const metrics = rawMetrics
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean)
      .map((line) => {
        const idx = line.indexOf(':');
        if (idx === -1) return { label: line, value: '—' };
        return { label: line.slice(0, idx).trim(), value: line.slice(idx + 1).trim() };
      })
      .filter((m) => m.label);
    const res = await fetch(`/api/projects/${encodeURIComponent(projectId)}/watch`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ enabled: true, triggerType, nextCheckAt, intervalDays, triggerCondition, metrics }),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      showToast(err.error || 'Could not save Watch settings.', { kind: 'error', title: 'Watch' });
      return;
    }
    showToast('Long-Term Watch settings saved.', { kind: 'go', duration: 3500 });
    await fetchOffice();
    await openProjectDrawer(projectId);
    return;
  }

  if (ev.target.id === 'project-links-form') {
    ev.preventDefault();
    const projectId = ev.target.dataset.projectId;
    const kind = document.getElementById('proj-kind-input')?.value || undefined;
    const branch = document.getElementById('proj-branch-input')?.value || undefined;
    const goalId = document.getElementById('proj-goal-input')?.value || undefined;
    const purpose = document.getElementById('proj-purpose-input')?.value?.trim() || '';
    const dependsOn = [...(document.getElementById('proj-deps-input')?.selectedOptions || [])].map((o) => o.value);
    const linkedProjects = [...(document.getElementById('proj-peers-input')?.selectedOptions || [])].map((o) => o.value);
    const res = await fetch(`/api/projects/${encodeURIComponent(projectId)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ kind, branch, goalId, purpose, dependsOn, linkedProjects }),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      showToast(err.error || 'Could not save connections.', { kind: 'error', title: 'Save failed' });
      return;
    }
    showToast('Project purpose and links saved.', { kind: 'go', duration: 3500 });
    await fetchOffice();
    await openProjectDrawer(projectId);
    return;
  }

  if (ev.target.id === 'close-week-form') {
    ev.preventDefault();
    const reflection = document.getElementById('close-week-reflection')?.value?.trim() || '';
    const nextHeadline = document.getElementById('close-week-next-headline')?.value?.trim() || '';
    const res = await fetch('/api/weeks/close', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ reflection, nextHeadline }),
    });
    if (res.ok) {
      await fetchOffice();
    }
    return;
  }

  if (ev.target.id === 'lead-chat-form') {
    ev.preventDefault();
    const projectId = ev.target.dataset.projectId;
    const input = document.getElementById('lead-chat-input');
    const sendBtn = document.getElementById('lead-send-btn');
    const invokeEl = document.getElementById('lead-invoke-model');
    const text = input.value.trim();
    const leadSlot = `lead:${projectId}`;
    const images = getPendingUploads(leadSlot);
    if ((!text && !images.length) || sendBtn.disabled) return;
    input.readOnly = true;
    sendBtn.disabled = true;
    sendBtn.textContent = invokeEl?.checked ? 'Asking Lead…' : 'Saving…';
    try {
      const response = await fetch(`/api/projects/${encodeURIComponent(projectId)}/message`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text, ...(images.length ? { images } : {}), invokeModel: Boolean(invokeEl?.checked) }),
      });
      if (!response.ok) throw Error('HTTP ' + response.status);
      input.value = '';
      input.oninput();
      setPendingUploads(leadSlot, []);
      if (state.openProjectId === projectId) await openProjectDrawer(projectId);
      await fetchOffice();
    } catch (error) {
      showToast(
        input.value ? 'Could not confirm delivery. Your draft is still here. Check the thread before retrying.' : 'Message sent. Could not refresh the thread.',
        { kind: 'error', title: 'Project Lead chat' },
      );
    } finally {
      input.readOnly = false;
      if (sendBtn) {
        sendBtn.disabled = false;
        sendBtn.textContent = 'Send';
      }
    }
    return;
  }

  if (ev.target.matches('[data-step-settings-form]')) {
    ev.preventDefault();
    const form = ev.target;
    const id = form.dataset.stepSettingsForm;
    const stepId = form.dataset.stepId;
    const fd = new FormData(form);
    const payload = {
      model: String(fd.get('model') || ''),
      effort: String(fd.get('effort') || ''),
      parallel: Number(fd.get('parallel') || 1),
      concurrency: Number(fd.get('concurrency') || 5),
      owner: String(fd.get('owner') || '').trim(),
      brief: String(fd.get('brief') || ''),
    };
    const res = await fetch(`/api/projects/${encodeURIComponent(id)}/steps/${encodeURIComponent(stepId)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (res.ok) {
      await fetchOffice();
      if (state.openProjectId === id) await openProjectDrawer(id);
      showToast('Step settings saved.', { kind: 'go', title: 'Step Updated' });
    } else {
      const err = await res.json().catch(() => ({}));
      showToast(err.error || 'Could not save step settings.', { kind: 'nogo', title: 'Save Failed' });
    }
    return;
  }

  if (ev.target.matches('[data-add-step-form]')) {
    ev.preventDefault();
    const form = ev.target;
    const id = form.dataset.addStepForm;
    const fd = new FormData(form);
    const payload = {
      label: String(fd.get('label') || '').trim(),
      owner: String(fd.get('owner') || '').trim(),
      model: String(fd.get('model') || ''),
      effort: String(fd.get('effort') || ''),
      parallel: Number(fd.get('parallel') || 1),
      concurrency: Number(fd.get('concurrency') || 5),
      brief: String(fd.get('brief') || ''),
    };
    if (!payload.label) return;
    const res = await fetch(`/api/projects/${encodeURIComponent(id)}/steps`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (res.ok) {
      await fetchOffice();
      if (state.openProjectId === id) await openProjectDrawer(id);
      showToast(`Added step "${payload.label}".`, { kind: 'go', title: 'Working Loop' });
    } else {
      const err = await res.json().catch(() => ({}));
      showToast(err.error || 'Could not add step.', { kind: 'nogo', title: 'Add Step Failed' });
    }
    return;
  }

  if (ev.target.id === 'model-defaults-form') {
    ev.preventDefault();
    const fd = new FormData(ev.target);
    const models = {};
    const effort = {};
    for (const [k, v] of fd.entries()) {
      if (k.startsWith('model:')) models[k.slice(6)] = String(v || '');
      else if (k.startsWith('effort:')) effort[k.slice(7)] = String(v || '');
    }
    const statusEl = document.getElementById('model-defaults-status');
    const res = await fetch('/api/settings/models', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ models, effort }),
    });
    if (res.ok) {
      await fetchOffice();
      if (statusEl) statusEl.textContent = 'Saved.';
      showToast('Company model & effort defaults saved.', { kind: 'go', title: 'Settings Saved' });
    } else {
      const err = await res.json().catch(() => ({}));
      if (statusEl) statusEl.textContent = err.error || 'Save failed';
    }
    return;
  }

  if (ev.target.id === 'ghost-form') {
    ev.preventDefault();
    const nameEl = document.getElementById('ghost-name-input');
    const specEl = document.getElementById('ghost-spec-input');
    const modelEl = document.getElementById('ghost-model-input');
    const res = await fetch('/api/ghosts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: nameEl.value.trim(),
        specialty: specEl.value.trim(),
        model: modelEl.value,
      }),
    });
    if (res.ok) {
      nameEl.value = '';
      specEl.value = '';
      await fetchOffice();
    }
    return;
  }

  if (ev.target.id === 'focus-form') {
    ev.preventDefault();
    const res = await fetch('/api/focus', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        mode: document.getElementById('focus-mode-input').value,
        headline: document.getElementById('focus-headline-input').value,
        subline: document.getElementById('focus-subline-input').value,
      }),
    });
    if (res.ok) {
      closeFocusModal();
      await fetchOffice();
    }
  }
});

let publicConfirmTimer = null;
function disarmPublicConfirm() {
  if (publicConfirmTimer) {
    clearTimeout(publicConfirmTimer);
    publicConfirmTimer = null;
  }
  if (state.publicConfirmArmed) {
    state.publicConfirmArmed = false;
    renderMasthead();
  }
}

document.addEventListener('click', (ev) => {
  if (state.publicConfirmArmed && !ev.target.closest('#btn-public')) {
    disarmPublicConfirm();
  }
});

document.getElementById('btn-public').addEventListener('click', (ev) => {
  ev.stopPropagation();
  if (IS_STATIC) {
    showToast('Read-only public showcase synced from verified NE·ONE runs. Local control plane stays on macOS.', {
      kind: 'info',
      title: 'Public Showcase',
      duration: 4500,
    });
    return;
  }
  if (state.publicMode && !state.publicConfirmArmed) {
    state.publicConfirmArmed = true;
    renderMasthead();
    if (publicConfirmTimer) clearTimeout(publicConfirmTimer);
    publicConfirmTimer = setTimeout(disarmPublicConfirm, 5000);
    return;
  }
  disarmPublicConfirm();
  cancelBackgroundPoll();
  const prev = state.publicMode;
  state.publicMode = !state.publicMode;
  renderMasthead();
  fetchOffice().catch((err) => {
    state.publicMode = prev;
    renderMasthead();
    console.error('Failed to switch Public Safe / Local Full mode:', err);
  });
});

document.getElementById('btn-theme').addEventListener('click', () => {
  const cur = document.documentElement.getAttribute('data-theme') || 'light';
  const next = cur === 'light' ? 'dark' : 'light';
  document.documentElement.setAttribute('data-theme', next);
  // Remember the choice only while it differs from the browser's setting;
  // toggling back to match the browser returns to following it.
  try {
    if (next === browserTheme()) localStorage.removeItem(THEME_KEY);
    else localStorage.setItem(THEME_KEY, next);
  } catch { /* storage unavailable: the choice lasts for this page only */ }
});

const THEME_KEY = 'neone-theme';
const themeQuery = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;
function browserTheme() {
  return themeQuery && themeQuery.matches ? 'dark' : 'light';
}
if (themeQuery) {
  themeQuery.addEventListener('change', () => {
    let stored = null;
    try { stored = localStorage.getItem(THEME_KEY); } catch { /* ignore */ }
    if (stored !== 'dark' && stored !== 'light') {
      document.documentElement.setAttribute('data-theme', browserTheme());
    }
  });
}

document.getElementById('btn-refresh').addEventListener('click', () => fetchOffice().catch(() => {}));
document.getElementById('drawer-close').addEventListener('click', closeDrawer);
document.getElementById('drawer-backdrop').addEventListener('click', closeDrawer);
document.getElementById('focus-modal-close').addEventListener('click', closeFocusModal);
document.getElementById('focus-cancel').addEventListener('click', closeFocusModal);
document.getElementById('focus-modal-backdrop').addEventListener('click', closeFocusModal);
document.getElementById('intake-modal-close').addEventListener('click', closeIntakeModal);
document.getElementById('intake-cancel').addEventListener('click', closeIntakeModal);
document.getElementById('intake-modal-backdrop').addEventListener('click', closeIntakeModal);
document.getElementById('program-modal-close')?.addEventListener('click', closeProgramModal);
document.getElementById('program-cancel')?.addEventListener('click', closeProgramModal);
document.getElementById('program-modal-backdrop')?.addEventListener('click', closeProgramModal);

document.getElementById('program-form')?.addEventListener('submit', async (ev) => {
  ev.preventDefault();
  const title = document.getElementById('program-title-input')?.value.trim() || '';
  if (!title) return;
  const branches = [...document.querySelectorAll('input[name="program-branch"]:checked')].map((el) => el.value);
  if (!branches.length) {
    toast('Select at least one department for the Program.', true);
    return;
  }
  const departmentNotes = {};
  for (const b of ['press', 'lab', 'room', 'studio', 'design']) {
    const v = document.getElementById(`program-note-${b}`)?.value.trim();
    if (v) departmentNotes[b] = v;
  }
  const useChiefOfOps = Boolean(document.getElementById('program-use-chief')?.checked);
  const submitBtn = document.getElementById('program-submit-btn');
  if (submitBtn) {
    submitBtn.disabled = true;
    submitBtn.textContent = useChiefOfOps ? 'Chief of Ops planning waves…' : 'Staging Program…';
  }
  try {
    const res = await fetch('/api/programs', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title,
        description: document.getElementById('program-desc-input')?.value.trim() || '',
        outcome: document.getElementById('program-outcome-input')?.value.trim() || '',
        constraints: document.getElementById('program-constraints-input')?.value.trim() || '',
        stack: document.getElementById('program-stack-input')?.value.trim() || '',
        requirements: document.getElementById('program-reqs-input')?.value.trim() || '',
        branches,
        departmentNotes,
        useChiefOfOps,
        publishToPublic: Boolean(document.getElementById('program-publish-public')?.checked),
      }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Failed to create program');
    closeProgramModal();
    const how = data.plannedBy === 'chief-of-ops'
      ? `Chief of Ops planned ${data.projects.length} tracks`
      : data.plannedBy === 'scaffold-fallback'
        ? `staged ${data.projects.length} tracks (scaffold fallback)`
        : `staged ${data.projects.length} tracks`;
    toast(`Program "${data.program.title?.en || title}" created — ${how}. Click Run Program (AFK) ▶ when ready.`);
    await fetchOffice();
  } catch (err) {
    toast(`Could not create Program: ${err.message}`, true);
    if (submitBtn) {
      submitBtn.disabled = false;
      submitBtn.textContent = 'Stage Program →';
    }
  }
});

document.addEventListener('input', (ev) => {
  if (ev.target.classList?.contains('smart-textarea')) {
    autoSizeTextarea(ev.target);
  }
  if (ev.target.id === 'intake-purpose-input' || ev.target.id === 'proj-purpose-input') {
    const val = ev.target.value.trim().toLowerCase();
    const container = ev.target.closest('.field-label')?.querySelector('.purpose-picks');
    if (container) {
      container.querySelectorAll('.purpose-pick-btn').forEach((b) => {
        b.classList.toggle('active', (b.dataset.pickPurpose || '').toLowerCase() === val);
      });
    }
  }
});

document.addEventListener('keydown', (ev) => {
  if ((ev.metaKey || ev.ctrlKey) && ev.key === 'Enter' && ev.target.classList?.contains('smart-textarea')) {
    ev.preventDefault();
    ev.target.closest('form')?.requestSubmit();
    return;
  }
  if (ev.key === 'Escape') {
    const lb = document.getElementById('image-lightbox');
    if (lb && !lb.hidden) {
      closeImageLightbox();
      return;
    }
    disarmPublicConfirm();
    closeDrawer();
    closeFocusModal();
    closeIntakeModal();
    closeProgramModal();
    closeMobileBranchSheet();
  }
});

document.addEventListener('input', (ev) => {
  if (ev.target?.matches?.('[data-req-search]')) {
    const pid = ev.target.dataset.reqSearch;
    const proj = (state.data?.projects || []).find((p) => p.id === pid);
    const linked = Array.isArray(proj?.targetRequirements) ? proj.targetRequirements : [];
    const box = document.querySelector(`[data-req-picker-results="${CSS.escape(pid)}"]`);
    if (box) box.innerHTML = filterRequirementsPickerHtml(pid, linked, ev.target.value);
  }
});

document.addEventListener('change', (ev) => {
  if (ev.target?.id === 'idea-branch-input') {
    const cb = document.querySelector('[data-url-shot-slot="idea"]');
    if (cb && !cb.dataset.userTouched) cb.checked = ev.target.value === 'design';
  }
  if (ev.target?.matches?.('[data-url-shot-slot]')) {
    ev.target.dataset.userTouched = '1';
  }
});

document.addEventListener('keydown', (ev) => {
  if (ev.key === 'Enter' && ev.target?.matches?.('[data-url-input-slot]')) {
    ev.preventDefault();
    const slot = ev.target.dataset.urlInputSlot;
    document.querySelector(`[data-url-submit-slot="${CSS.escape(slot)}"]`)?.click();
  }
});

document.addEventListener('paste', (ev) => {
  if (IS_STATIC) return;
  const dropZone = ev.target?.closest?.('[data-image-drop-slot]');
  if (!dropZone) return;
  const items = [...(ev.clipboardData?.items || [])];
  const imgFiles = items
    .filter((i) => i.kind === 'file' && String(i.type || '').startsWith('image/'))
    .map((i) => i.getAsFile())
    .filter(Boolean);
  const slot = dropZone.dataset.imageDropSlot;
  if (!imgFiles.length) {
    if (ev.target?.matches?.('[data-url-input-slot]')) return;
    const text = (ev.clipboardData?.getData?.('text/plain') || '').trim();
    if (!isBareHttpUrl(text)) return;
    ev.preventDefault();
    const projectId = slot.startsWith('lead:')
      ? slot.slice('lead:'.length)
      : slot.startsWith('proj-direct:')
        ? slot.slice('proj-direct:'.length)
        : document.querySelector(`[data-url-submit-slot="${CSS.escape(slot)}"]`)?.dataset.urlProjectId || '';
    const branch =
      slot === 'idea'
        ? document.getElementById('idea-branch-input')?.value || ''
        : document.querySelector(`[data-url-submit-slot="${CSS.escape(slot)}"]`)?.dataset.urlBranch || '';
    attachUrlForSlot(slot, text, { projectId, branch });
    return;
  }
  ev.preventDefault();
  if (slot.startsWith('proj-direct:')) {
    const pid = slot.slice('proj-direct:'.length);
    (async () => {
      beginUserAction();
      try {
        for (const f of imgFiles.slice(0, 8)) await uploadImageFile(f, { projectId: pid });
        if (state.openProjectId === pid) await openProjectDrawer(pid);
        showToast(`Attached ${imgFiles.length} reference image(s).`, { kind: 'go', title: 'Design Visuals' });
      } catch (err) {
        showToast(err.message || 'Image upload failed', { kind: 'error', title: 'Image upload' });
      } finally {
        endUserAction();
      }
    })();
    return;
  }
  const projectId = slot.startsWith('lead:') ? slot.slice('lead:'.length) : '';
  uploadImageFilesForSlot(slot, imgFiles, { projectId });
});

document.addEventListener('dragover', (ev) => {
  if (IS_STATIC) return;
  const dropZone = ev.target?.closest?.('[data-image-drop-slot]');
  if (!dropZone || !ev.dataTransfer?.types?.includes('Files')) return;
  ev.preventDefault();
  dropZone.classList.add('media-drop-active');
});

document.addEventListener('dragleave', (ev) => {
  const dropZone = ev.target?.closest?.('[data-image-drop-slot]');
  if (dropZone && !dropZone.contains(ev.relatedTarget)) {
    dropZone.classList.remove('media-drop-active');
  }
});

document.addEventListener('drop', (ev) => {
  if (IS_STATIC) return;
  const dropZone = ev.target?.closest?.('[data-image-drop-slot]');
  if (!dropZone) return;
  dropZone.classList.remove('media-drop-active');
  const files = [...(ev.dataTransfer?.files || [])];
  if (!files.length) return;
  ev.preventDefault();
  const slot = dropZone.dataset.imageDropSlot;
  if (slot.startsWith('proj-direct:')) {
    const pid = slot.slice('proj-direct:'.length);
    (async () => {
      beginUserAction();
      try {
        let count = 0;
        for (const f of files.slice(0, 8)) {
          if (!isSupportedUploadFile(f)) continue;
          await uploadImageFile(f, { projectId: pid });
          count += 1;
        }
        if (count > 0 && state.openProjectId === pid) await openProjectDrawer(pid);
        if (count > 0) showToast(`Uploaded ${count} reference file(s).`, { kind: 'go', title: 'Files & Visuals' });
      } catch (err) {
        showToast(err.message || 'Image upload failed', { kind: 'error', title: 'Image upload' });
      } finally {
        endUserAction();
      }
    })();
    return;
  }
  const projectId = slot.startsWith('lead:') ? slot.slice('lead:'.length) : '';
  uploadImageFilesForSlot(slot, files, { projectId });
});

document.addEventListener('input', (ev) => {
  if (ev.target?.matches?.('[data-req-search]')) {
    const pid = ev.target.dataset.reqSearch;
    const proj = (state.data?.projects || []).find((p) => p.id === pid);
    const linked = Array.isArray(proj?.targetRequirements) ? proj.targetRequirements : [];
    const box = document.querySelector(`[data-req-picker-results="${CSS.escape(pid)}"]`);
    if (box) box.innerHTML = filterRequirementsPickerHtml(pid, linked, ev.target.value);
  }
});

document.addEventListener('change', (ev) => {
  const fileSlot = ev.target?.dataset?.imageFileSlot;
  if (fileSlot) {
    const files = [...(ev.target.files || [])];
    const projectId = ev.target.dataset.imageProjectId || '';
    ev.target.value = '';
    uploadImageFilesForSlot(fileSlot, files, { projectId });
    return;
  }
  const directPid = ev.target?.dataset?.directUploadInput;
  if (directPid) {
    const files = [...(ev.target.files || [])];
    ev.target.value = '';
    if (!files.length) return;
    (async () => {
      beginUserAction();
      try {
        for (const f of files.slice(0, 8)) await uploadImageFile(f, { projectId: directPid });
        if (state.openProjectId === directPid) await openProjectDrawer(directPid);
        showToast(`Uploaded ${files.length} reference image(s).`, { kind: 'go', title: 'Design Visuals' });
      } catch (err) {
        showToast(err.message || 'Image upload failed', { kind: 'error', title: 'Image upload' });
      } finally {
        endUserAction();
      }
    })();
    return;
  }
  if (ev.target.id === 'intake-cadence-input') {
    const box = document.getElementById('intake-watch-fields');
    if (box) box.hidden = ev.target.value !== 'long_term';
  }
  if (ev.target.id === 'intake-watch-trigger') {
    const dateWrap = document.getElementById('intake-watch-date-wrap');
    const intervalWrap = document.getElementById('intake-watch-interval-wrap');
    if (dateWrap) dateWrap.hidden = ev.target.value === 'cadence';
    if (intervalWrap) intervalWrap.hidden = ev.target.value !== 'cadence';
  }
  if (ev.target.id === 'proj-branch-input') {
    const goalEl = document.getElementById('proj-goal-input');
    const b = ev.target.value;
    if (goalEl) {
      const list = state.data?.goals?.[b]?.goals || state.data?.goals?.[b]?.categories || [];
      goalEl.innerHTML =
        list.map((g) => `<option value="${esc(g.id)}">${esc(g.name)} — ${esc(g.description)}</option>`).join('') ||
        `<option value="general">General</option>`;
    }
  }
  if (ev.target.id === 'dial-passes') state.appetitePasses = ev.target.value;
  if (ev.target.id === 'dial-tokens') {
    state.appetiteTokens = ev.target.value;
    renderHome();
  }
  if (ev.target.id === 'dial-minutes') state.appetiteMinutes = ev.target.value;
});

let bootInFlight = false;
async function bootOffice() {
  if (bootInFlight) return;
  bootInFlight = true;
  try {
    await fetchOffice();
    const hashView = String(location.hash || '').replace(/^#/, '').toLowerCase();
    if (['home', 'desk', 'lab', 'press', 'studio', 'room', 'design', 'weeks', 'ledger', 'org'].includes(hashView)) {
      setView(hashView);
    }
    const projectId = new URLSearchParams(location.search).get('project');
    if (state.data?.projects?.some((p) => p.id === projectId)) return openProjectDrawer(projectId);
  } catch (err) {
    renderOfficeConnectionError(err);
  } finally {
    bootInFlight = false;
  }
}

bootOffice();

// Auto-recover automatically when mobile network or Tailscale VPN wakes back up
if (!IS_STATIC) {
  window.addEventListener('online', () => {
    if (officeLoadFailed || !state.data) bootOffice();
    else fetchOffice({ polling: true }).catch(() => {});
  });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible') return;
    if (officeLoadFailed || !state.data) {
      bootOffice();
    } else {
      fetchOffice({ polling: true }).catch(() => {});
    }
  });
}

// Android / Desktop PWA install prompt & service worker (live mode only)
if (!IS_STATIC) {
  let deferredInstallPrompt = null;
  const installBtn = document.getElementById('btn-install-pwa');
  window.addEventListener('beforeinstallprompt', (ev) => {
    ev.preventDefault();
    deferredInstallPrompt = ev;
    if (installBtn) installBtn.hidden = false;
  });
  window.addEventListener('appinstalled', () => {
    deferredInstallPrompt = null;
    if (installBtn) installBtn.hidden = true;
    showToast('NE·ONE installed on your device.', { kind: 'go', title: 'Installed' });
  });
  if (installBtn) {
    installBtn.addEventListener('click', async () => {
      if (!deferredInstallPrompt) return;
      deferredInstallPrompt.prompt();
      await deferredInstallPrompt.userChoice.catch(() => {});
      deferredInstallPrompt = null;
      installBtn.hidden = true;
    });
  }
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('/sw.js').catch(() => {});
  }
}

// Gentle 3s poll only when a run is active in local mode, sequence-guarded and paused while editing
if (!IS_STATIC) {
  setInterval(() => {
    if (state.data?.liveRunner?.runningGlobal) {
      fetchOffice({ polling: true }).catch(() => {});
      if (state.openProjectId) openProjectDrawer(state.openProjectId, true).catch(() => {});
    }
  }, 3000);
}
