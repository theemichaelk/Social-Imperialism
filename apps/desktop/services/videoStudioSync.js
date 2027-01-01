/**
 * Desktop <-> SaaS Video Studio sync (Cloud Videos drawer + local render bridge).
 *
 * - Talks to /api/studio/video/* using ONLY the signed-in SaaS session (saasSession.js).
 *   Admin .env credentials are never used.
 * - Content-addressed media cache: userData/video-cache (keyed by canonical BYO ref + sha256).
 * - Managed export staging: userData/video-exports/<projectId>/ with SHA-256 checksums,
 *   a 0-byte guard, and an offline-resilient upload queue (video-exports/upload-queue.json).
 * - Signed /api/media/* URLs are only used transiently to download; cached index files store
 *   canonical refs, never signed URLs.
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { getSaasSession } = require('./saasSession');

const ID_RE = /^[a-zA-Z0-9_-]{1,80}$/;
const REF_RE = /^sto:[A-Za-z0-9_-]+:[A-Za-z0-9_-]+$/;
const MAX_UPLOAD_BYTES = 490 * 1024 * 1024;
const MAX_QUEUE_ATTEMPTS = 8;
const BASE64_ATTACH_LIMIT = 10 * 1024 * 1024;

function isValidId(v) {
  return typeof v === 'string' && ID_RE.test(v);
}

function safeProjectDirName(projectId) {
  return isValidId(projectId) ? projectId : '_unassigned';
}

function sha256File(filePath) {
  return new Promise((resolve, reject) => {
    const hash = crypto.createHash('sha256');
    const stream = fs.createReadStream(filePath);
    stream.on('data', (chunk) => hash.update(chunk));
    stream.on('error', reject);
    stream.on('end', () => resolve(hash.digest('hex')));
  });
}

function sha256Text(text) {
  return crypto.createHash('sha256').update(String(text)).digest('hex');
}

function fileSize(filePath) {
  try {
    const st = fs.statSync(filePath);
    return st.isFile() ? st.size : -1;
  } catch {
    return -1;
  }
}

function readJson(filePath, fallback) {
  try {
    return JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch {
    return fallback;
  }
}

function writeJsonAtomic(filePath, value) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const tmp = filePath + '.' + process.pid + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(value, null, 2), 'utf8');
  fs.renameSync(tmp, filePath);
}

function mimeFor(filePath) {
  const ext = path.extname(filePath).toLowerCase();
  return {
    '.mp4': 'video/mp4', '.m4v': 'video/mp4', '.mov': 'video/quicktime', '.webm': 'video/webm',
    '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp',
    '.srt': 'application/x-subrip', '.vtt': 'text/vtt', '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.m4a': 'audio/mp4',
  }[ext] || 'application/octet-stream';
}

function extFromUrlOrMime(url, mime, fallback) {
  try {
    const p = new URL(url).pathname;
    const e = path.extname(p).toLowerCase();
    if (/^\.[a-z0-9]{2,5}$/.test(e)) return e;
  } catch { /* ignore */ }
  const m = String(mime || '').toLowerCase();
  if (m.includes('mp4')) return '.mp4';
  if (m.includes('webm')) return '.webm';
  if (m.includes('quicktime')) return '.mov';
  if (m.includes('png')) return '.png';
  if (m.includes('jpeg')) return '.jpg';
  if (m.includes('subrip') || m.includes('srt')) return '.srt';
  if (m.includes('mpeg')) return '.mp3';
  if (m.includes('wav')) return '.wav';
  return fallback || '.bin';
}

class SaasApiError extends Error {
  constructor(message, status, body) {
    super(message);
    this.status = status;
    this.body = body;
  }
}

function createVideoStudioSync({ store, userDataDir, checkEngine, log = console } = {}) {
  if (!userDataDir) throw new Error('userDataDir is required');
  const cacheDir = path.join(userDataDir, 'video-cache');
  const exportsDir = path.join(userDataDir, 'video-exports');
  const queuePath = path.join(exportsDir, 'upload-queue.json');
  const workerStatePath = path.join(exportsDir, 'worker-state.json');
  let processingQueue = null;

  // ── session / HTTP ────────────────────────────────────────────────────────────────────────
  function session() {
    return getSaasSession(store);
  }

  function saasProjectId() {
    try {
      const pid = store && store.getItem('saasProjectId');
      return isValidId(pid) ? pid : null;
    } catch {
      return null;
    }
  }

  function activeCampaignId() {
    try {
      const cid = store && (store.getItem('activeCampaignId') || store.getItem('siActiveCampaignId'));
      return cid ? String(cid) : null;
    } catch {
      return null;
    }
  }

  function clientId() {
    let id = null;
    try { id = store.getItem('videoStudioDesktopClientId'); } catch { /* ignore */ }
    if (!isValidId(id)) {
      id = 'desktop_' + crypto.randomBytes(8).toString('hex');
      try { store.setItem('videoStudioDesktopClientId', id); } catch { /* ignore */ }
    }
    return id;
  }

  async function api(method, route, { body, query, timeoutMs = 60000 } = {}) {
    const s = session();
    if (!s) return { ok: false, status: 401, signedIn: false, error: 'Sign in to Social Imperialism to sync Cloud Videos.' };
    const url = new URL(s.apiBase + route);
    const pid = saasProjectId();
    if (pid) url.searchParams.set('projectId', pid);
    for (const [k, v] of Object.entries(query || {})) if (v !== undefined && v !== null && v !== '') url.searchParams.set(k, String(v));
    const headers = { Authorization: 'Bearer ' + s.token, Accept: 'application/json' };
    if (pid) headers['x-project-id'] = pid;
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(url, { method, headers, body: body !== undefined ? JSON.stringify(body) : undefined, signal: controller.signal });
      const text = await res.text();
      let data = {};
      try { data = text ? JSON.parse(text) : {}; } catch { data = { raw: text.slice(0, 500) }; }
      if (!res.ok) {
        return {
          ok: false,
          status: res.status,
          conflict: res.status === 409,
          locked: res.status === 423,
          error: data.error || ('Request failed (' + res.status + ')'),
          currentVersion: data.currentVersion,
          project: data.project,
          editLease: data.editLease,
        };
      }
      return { ok: true, status: res.status, ...data };
    } catch (err) {
      const offline = err && (err.name === 'AbortError' || /fetch failed|ECONN|ENOTFOUND|network/i.test(String(err.message || err.cause || '')));
      return { ok: false, status: 0, offline: !!offline, error: offline ? 'Cloud is unreachable. Working offline.' : String(err.message || err) };
    } finally {
      clearTimeout(timer);
    }
  }

  function requireId(id, label = 'projectId') {
    if (!isValidId(id)) throw new SaasApiError('Invalid ' + label, 400);
    return id;
  }

  // ── projects ──────────────────────────────────────────────────────────────────────────────
  async function listCloudProjects(_store, { campaignId } = {}) {
    const res = await api('GET', '/api/studio/video/projects');
    if (!res.ok) return { ...res, projects: [], activeCampaignId: activeCampaignId() };
    let projects = Array.isArray(res.projects) ? res.projects : [];
    const total = projects.length;
    if (campaignId && campaignId !== 'all') {
      projects = projects.filter((p) => !p.campaignId || p.campaignId === campaignId);
    }
    return { ok: true, projects, total, activeCampaignId: activeCampaignId(), signedIn: true };
  }

  async function getCloudProject(_store, projectId) {
    try { requireId(projectId); } catch (e) { return { ok: false, status: 400, error: e.message }; }
    return api('GET', '/api/studio/video/projects/' + encodeURIComponent(projectId));
  }

  async function refreshProjectMedia(_store, projectId) {
    try { requireId(projectId); } catch (e) { return { ok: false, status: 400, error: e.message }; }
    return api('POST', '/api/studio/video/projects/' + encodeURIComponent(projectId) + '/refresh-media', { body: {} });
  }

  async function createCloudProject(_store, payload = {}) {
    const body = { ...(payload || {}), surface: 'desktop' };
    if (!body.campaignId && activeCampaignId()) body.campaignId = activeCampaignId();
    return api('POST', '/api/studio/video/projects', { body });
  }

  async function patchCloudProject(_store, projectId, patch = {}, expectedVersion) {
    try { requireId(projectId); } catch (e) { return { ok: false, status: 400, error: e.message }; }
    const body = { ...(patch || {}), surface: 'desktop', clientId: clientId() };
    if (expectedVersion !== undefined && expectedVersion !== null) body.expectedVersion = Number(expectedVersion);
    const res = await api('PATCH', '/api/studio/video/projects/' + encodeURIComponent(projectId), { body });
    if (!res.ok && res.conflict) {
      return { ...res, conflict: true, note: 'This video was changed on the web since you loaded it. Reload the cloud version before syncing again.' };
    }
    return res;
  }

  async function acquireOrReleaseLease(_store, projectId, { clientId: cid, release, force } = {}) {
    try { requireId(projectId); } catch (e) { return { ok: false, status: 400, error: e.message }; }
    return api('POST', '/api/studio/video/projects/' + encodeURIComponent(projectId) + '/lease', {
      body: { surface: 'desktop', clientId: isValidId(cid) ? cid : clientId(), release: !!release, force: !!force },
    });
  }

  // ── media cache (content addressed by ref + sha256) ───────────────────────────────────────
  function cacheIndexPath(ref) {
    return path.join(cacheDir, 'idx_' + sha256Text(ref).slice(0, 32) + '.json');
  }

  function absoluteMediaUrl(apiBase, url) {
    if (typeof url !== 'string' || !url) return null;
    if (/^https?:\/\//i.test(url)) return url;
    if (url.startsWith('/')) return apiBase + url;
    return null;
  }

  async function downloadToCache(ref, url) {
    const s = session();
    const full = absoluteMediaUrl(s ? s.apiBase : '', url);
    if (!full) return { ok: false, error: 'No downloadable URL for media ref' };
    fs.mkdirSync(cacheDir, { recursive: true });
    const headers = {};
    if (s && full.startsWith(s.apiBase)) headers.Authorization = 'Bearer ' + s.token;
    const res = await fetch(full, { headers, redirect: 'follow' });
    if (!res.ok) return { ok: false, error: 'Media download failed (' + res.status + ')' };
    const buf = Buffer.from(await res.arrayBuffer());
    if (!buf.length) return { ok: false, error: 'Downloaded media is empty (0 bytes)' };
    const sha256 = crypto.createHash('sha256').update(buf).digest('hex');
    const ext = extFromUrlOrMime(full, res.headers.get('content-type'), '.mp4');
    const file = path.join(cacheDir, sha256 + ext);
    if (!fs.existsSync(file) || fs.statSync(file).size !== buf.length) {
      const tmp = file + '.' + process.pid + '.part';
      fs.writeFileSync(tmp, buf);
      fs.renameSync(tmp, file);
    }
    const idx = { ref, sha256, file: path.basename(file), sizeBytes: buf.length, cachedAt: new Date().toISOString() };
    writeJsonAtomic(cacheIndexPath(ref), idx);
    return { ok: true, ref, sha256, localPath: file, sizeBytes: buf.length, fromCache: false };
  }

  /** Resolve a canonical ref to a local cached file; downloads with a fresh signed URL when missing. */
  async function getCachedMedia(ref, freshUrl) {
    if (typeof ref !== 'string' || !ref) return { ok: false, error: 'Missing media ref' };
    const idx = readJson(cacheIndexPath(ref), null);
    if (idx && idx.file) {
      const file = path.join(cacheDir, path.basename(idx.file));
      if (fileSize(file) > 0) return { ok: true, ref, sha256: idx.sha256, localPath: file, sizeBytes: fileSize(file), fromCache: true };
    }
    if (!freshUrl) return { ok: false, error: 'Media is not cached and no fresh URL is available (offline?)' };
    try {
      return await downloadToCache(ref, freshUrl);
    } catch (err) {
      return { ok: false, error: String(err.message || err) };
    }
  }

  /**
   * Hydrate a cloud project for the Desktop NLE: refresh signed URLs, cache each media ref locally,
   * and return local paths + captions + Brand DNA-ish settings. Never returns signed URLs for persistence.
   */
  async function hydrateProjectForNle(_store, projectId) {
    const refreshed = await refreshProjectMedia(store, projectId);
    let project = refreshed.ok ? refreshed.project : null;
    let offline = false;
    if (!project) {
      const got = await getCloudProject(store, projectId);
      if (got.ok) project = got.project;
    }
    const cachedMeta = readJson(path.join(cacheDir, 'project_' + safeProjectDirName(projectId) + '.json'), null);
    if (!project && cachedMeta) { project = cachedMeta; offline = true; }
    if (!project) return { ok: false, error: refreshed.error || 'Video project not found', status: refreshed.status };
    if (!offline) {
      // Store the normalized record without transient signed URLs.
      const { mediaUrls, outputUrl, ...persistable } = project;
      void mediaUrls; void outputUrl;
      try { writeJsonAtomic(path.join(cacheDir, 'project_' + safeProjectDirName(projectId) + '.json'), persistable); } catch { /* ignore */ }
    }
    const refs = project.mediaRefs || {};
    const urls = project.mediaUrls || {};
    const media = {};
    const pairs = [
      ['source', 'sourceMediaRef', 'sourceMediaUrl'],
      ['proxy', 'proxyMediaRef', 'proxyMediaUrl'],
      ['rendered', 'renderedMediaRef', 'renderedMediaUrl'],
      ['thumbnail', 'thumbnailRef', 'thumbnailUrl'],
      ['subtitle', 'subtitleRef', 'subtitleUrl'],
    ];
    for (const [name, refKey, urlKey] of pairs) {
      const ref = refs[refKey];
      if (!ref) continue;
      const r = await getCachedMedia(ref, offline ? null : urls[urlKey]);
      media[name] = r.ok ? { ref, localPath: r.localPath, sha256: r.sha256, fromCache: r.fromCache } : { ref, error: r.error };
    }
    let subtitleText = null;
    if (media.subtitle && media.subtitle.localPath) {
      try { subtitleText = fs.readFileSync(media.subtitle.localPath, 'utf8'); } catch { /* ignore */ }
    }
    return {
      ok: true,
      offline,
      project: { ...project, mediaUrls: undefined, outputUrl: undefined },
      media,
      subtitleText,
      transcript: Array.isArray(project.transcript) ? project.transcript : [],
      broll: Array.isArray(project.broll) ? project.broll : [],
      settings: project.settings || {},
      version: project.version,
      activeCampaignId: activeCampaignId(),
      campaignMismatch: !!(project.campaignId && activeCampaignId() && project.campaignId !== activeCampaignId()),
    };
  }

  // ── managed staging ───────────────────────────────────────────────────────────────────────
  function stagingDir(projectId) {
    const dir = path.join(exportsDir, safeProjectDirName(projectId));
    fs.mkdirSync(dir, { recursive: true });
    return dir;
  }

  async function engineAvailable() {
    if (typeof checkEngine !== 'function') return { available: true, version: '' };
    try { return await checkEngine(); } catch { return { available: false, version: '' }; }
  }

  /**
   * Copy a finished local render into managed staging. Rejects missing / 0-byte files and,
   * when the video engine is missing, refuses to stage anything.
   */
  async function stageExport(projectId, filePath, { kind = 'render' } = {}) {
    if (!isValidId(projectId)) return { ok: false, error: 'A valid cloud projectId is required for staging.' };
    const size = fileSize(filePath);
    if (size < 0) return { ok: false, error: 'Export file was not found: ' + String(filePath || '') };
    if (size === 0) return { ok: false, error: 'Export is empty (0 bytes). Nothing was staged or synced.' };
    if (kind === 'render') {
      const engine = await engineAvailable();
      if (!engine.available) return { ok: false, error: 'Video engine (FFmpeg) is missing. Export cannot be verified, so it was not staged.' };
    }
    const dir = stagingDir(projectId);
    const ext = path.extname(filePath).toLowerCase() || '.mp4';
    const sha256 = await sha256File(filePath);
    const dest = path.join(dir, kind + '-' + Date.now() + '-' + sha256.slice(0, 10) + ext);
    if (path.resolve(filePath) !== path.resolve(dest)) fs.copyFileSync(filePath, dest);
    const copiedSize = fileSize(dest);
    const copiedSha = copiedSize > 0 ? await sha256File(dest) : null;
    if (copiedSize !== size || copiedSha !== sha256) {
      try { fs.unlinkSync(dest); } catch { /* ignore */ }
      return { ok: false, error: 'Staged copy failed checksum verification.' };
    }
    return { ok: true, stagedPath: dest, sha256, sizeBytes: size };
  }

  // ── upload queue ──────────────────────────────────────────────────────────────────────────
  function readQueue() {
    const q = readJson(queuePath, []);
    return Array.isArray(q) ? q : [];
  }
  function writeQueue(q) {
    writeJsonAtomic(queuePath, q);
  }

  function queueSummary() {
    const q = readQueue();
    return {
      pending: q.filter((e) => e.status !== 'done').length,
      failed: q.filter((e) => e.status === 'failed').length,
      entries: q.slice(-20).map((e) => ({ id: e.id, projectId: e.projectId, status: e.status, attempts: e.attempts, lastError: e.lastError || null, queuedAt: e.queuedAt })),
    };
  }

  async function uploadMultipart(filePath, folder) {
    const s = session();
    if (!s) throw new SaasApiError('Sign in to Social Imperialism to upload renders.', 401);
    const size = fileSize(filePath);
    if (size <= 0) throw new SaasApiError('File is empty (0 bytes).', 422);
    if (size > MAX_UPLOAD_BYTES) throw new SaasApiError('File exceeds the 490 MB upload limit.', 413);
    const buf = await fs.promises.readFile(filePath);
    const form = new FormData();
    form.append('file', new Blob([buf], { type: mimeFor(filePath) }), path.basename(filePath));
    const url = new URL(s.apiBase + '/api/suite/media/upload');
    const pid = saasProjectId();
    if (pid) url.searchParams.set('projectId', pid);
    if (folder) form.append('folder', folder);
    const headers = { Authorization: 'Bearer ' + s.token };
    if (pid) headers['x-project-id'] = pid;
    const res = await fetch(url, { method: 'POST', headers, body: form });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new SaasApiError(data.error || ('Upload failed (' + res.status + ')'), res.status, data);
    const ref = data.ref || (data.asset && REF_RE.test(String(data.asset.url)) ? data.asset.url : null);
    if (ref && REF_RE.test(ref)) return { ref };
    if (typeof data.url === 'string' && /^\/api\/studio-media\/[a-zA-Z0-9._-]+$/.test(data.url)) return { ref: data.url };
    if (typeof data.url === 'string' && /\/api\/media\//.test(data.url)) {
      // Signed URL: recover canonical ref if embedded; otherwise refuse to persist it.
      try {
        const contract = require('../coreRequire').loadCoreModule('videoProjectContract');
        const recovered = contract.refFromSignedMediaUrl(data.url);
        if (recovered) return { ref: recovered };
      } catch { /* ignore */ }
    }
    throw new SaasApiError('Upload did not return a canonical storage ref (is organization storage connected?).', 409, data);
  }

  async function uploadSmallBase64Attach(projectId, entry) {
    const buf = await fs.promises.readFile(entry.stagedPath);
    return api('POST', '/api/studio/video/projects/' + encodeURIComponent(projectId) + '/attach-render', {
      body: { fileBase64: buf.toString('base64'), mimeType: mimeFor(entry.stagedPath), sha256: entry.sha256, surface: 'desktop' },
      timeoutMs: 180000,
    });
  }

  async function processQueueEntry(entry) {
    const size = fileSize(entry.stagedPath);
    if (size <= 0) return { ok: false, permanent: true, error: 'Staged render is missing or empty (0 bytes).' };
    const sha = await sha256File(entry.stagedPath);
    if (sha !== entry.sha256) return { ok: false, permanent: true, error: 'Staged render checksum changed since it was queued.' };
    if (!session()) return { ok: false, error: 'Sign in to Social Imperialism to upload renders.' };

    let renderedMediaRef = entry.renderedMediaRef || null;
    if (!renderedMediaRef) {
      try {
        renderedMediaRef = (await uploadMultipart(entry.stagedPath, 'renders')).ref;
        entry.renderedMediaRef = renderedMediaRef;
      } catch (err) {
        if (size <= BASE64_ATTACH_LIMIT && !(err instanceof SaasApiError && err.status === 401)) {
          const direct = await uploadSmallBase64Attach(entry.projectId, entry);
          if (direct.ok) return { ok: true, project: direct.project };
        }
        return { ok: false, error: String(err.message || err) };
      }
    }
    const body = { renderedMediaRef, sha256: entry.sha256, sizeBytes: size, surface: 'desktop' };
    for (const [key, refKey] of [['thumbnailPath', 'thumbnailRef'], ['subtitlePath', 'subtitleRef']]) {
      if (entry[key] && fileSize(entry[key]) > 0 && !entry[refKey]) {
        try { entry[refKey] = (await uploadMultipart(entry[key], 'renders')).ref; } catch { /* sidecar upload is best-effort */ }
      }
      if (entry[refKey]) body[refKey] = entry[refKey];
    }
    const attached = await api('POST', '/api/studio/video/projects/' + encodeURIComponent(entry.projectId) + '/attach-render', { body, timeoutMs: 120000 });
    if (!attached.ok) return { ok: false, error: attached.error, status: attached.status, permanent: attached.status === 404 || attached.status === 422 };
    return { ok: true, project: attached.project };
  }

  async function processUploadQueue() {
    if (processingQueue) return processingQueue;
    processingQueue = (async () => {
      const q = readQueue();
      const results = [];
      for (const entry of q) {
        if (entry.status === 'done' || entry.status === 'failed') continue;
        entry.attempts = (entry.attempts || 0) + 1;
        entry.lastAttemptAt = new Date().toISOString();
        const r = await processQueueEntry(entry);
        if (r.ok) {
          entry.status = 'done';
          entry.doneAt = new Date().toISOString();
          entry.lastError = null;
          results.push({ id: entry.id, projectId: entry.projectId, ok: true, project: r.project });
        } else {
          entry.lastError = r.error;
          if (r.permanent || entry.attempts >= MAX_QUEUE_ATTEMPTS) entry.status = 'failed';
          else entry.status = 'pending';
          results.push({ id: entry.id, projectId: entry.projectId, ok: false, error: r.error });
        }
        writeQueue(q);
      }
      // Keep the queue file small: drop done entries older than 7 days.
      const cutoff = Date.now() - 7 * 86400000;
      writeQueue(q.filter((e) => !(e.status === 'done' && Date.parse(e.doneAt || e.queuedAt) < cutoff)));
      return { ok: true, results, queue: queueSummary() };
    })().finally(() => { processingQueue = null; });
    return processingQueue;
  }

  /**
   * Stage + attach a Desktop render to a cloud VideoStudioProject.
   * Always stages first; if the upload fails (offline / signed out) the entry stays queued for retry.
   */
  async function attachRenderToProject(_store, projectId, { filePath, thumbnailPath, subtitlePath } = {}) {
    const staged = await stageExport(projectId, filePath, { kind: 'render' });
    if (!staged.ok) return staged;
    const entry = {
      id: 'up_' + crypto.randomBytes(6).toString('hex'),
      projectId,
      stagedPath: staged.stagedPath,
      sha256: staged.sha256,
      sizeBytes: staged.sizeBytes,
      thumbnailPath: thumbnailPath && fileSize(thumbnailPath) > 0 ? thumbnailPath : null,
      subtitlePath: subtitlePath && fileSize(subtitlePath) > 0 ? subtitlePath : null,
      status: 'pending',
      attempts: 0,
      queuedAt: new Date().toISOString(),
    };
    const q = readQueue();
    q.push(entry);
    writeQueue(q);
    const run = await processUploadQueue();
    const mine = (run.results || []).find((r) => r.id === entry.id);
    const after = readQueue().find((e) => e.id === entry.id);
    if (mine && mine.ok) return { ok: true, project: mine.project, stagedPath: staged.stagedPath, sha256: staged.sha256, queue: run.queue };
    return {
      ok: false,
      queued: !after || after.status !== 'failed',
      stagedPath: staged.stagedPath,
      sha256: staged.sha256,
      error: (mine && mine.error) || (after && after.lastError) || 'Upload queued for retry.',
      queue: run.queue,
    };
  }

  /** Upload a local source file (recording / picked file) and return its canonical ref. */
  async function uploadSourceMedia(filePath) {
    if (fileSize(filePath) <= 0) return { ok: false, error: 'Source file is missing or empty (0 bytes).' };
    try {
      const r = await uploadMultipart(filePath, 'media');
      return { ok: true, ref: r.ref };
    } catch (err) {
      return { ok: false, error: String(err.message || err) };
    }
  }

  // ── Desktop render worker ─────────────────────────────────────────────────────────────────
  function workerState() {
    const st = readJson(workerStatePath, {});
    return { enabled: !!st.enabled, workerId: isValidId(st.workerId) ? st.workerId : null, claimed: Array.isArray(st.claimed) ? st.claimed : [], lastHeartbeatAt: st.lastHeartbeatAt || null, lastError: st.lastError || null };
  }
  function saveWorkerState(patch) {
    const next = { ...workerState(), ...patch };
    writeJsonAtomic(workerStatePath, next);
    return next;
  }
  function workerId() {
    const st = workerState();
    if (st.workerId) return st.workerId;
    const id = 'dw_' + crypto.randomBytes(6).toString('hex');
    saveWorkerState({ workerId: id });
    return id;
  }
  function setWorkerEnabled(enabled) {
    return saveWorkerState({ enabled: !!enabled });
  }

  async function sendWorkerHeartbeat(_store, { workerId: wid, ffmpegAvailable, capabilities } = {}) {
    let ff = ffmpegAvailable;
    if (ff === undefined) ff = (await engineAvailable()).available;
    const res = await api('POST', '/api/studio/video/workers/heartbeat', {
      body: { workerId: isValidId(wid) ? wid : workerId(), ffmpegAvailable: !!ff, capabilities: capabilities || ['nle', 'ffmpeg', 'screen-capture', 'lut'] },
      timeoutMs: 20000,
    });
    saveWorkerState({ lastHeartbeatAt: new Date().toISOString(), lastError: res.ok ? null : res.error });
    return res;
  }

  async function pollAndClaimDesktopJobs(_store, wid) {
    const id = isValidId(wid) ? wid : workerId();
    const list = await api('GET', '/api/studio/video/jobs/desktop-queue', { timeoutMs: 20000 });
    if (!list.ok) return { ...list, claimed: workerState().claimed };
    const claimed = workerState().claimed;
    const newlyClaimed = [];
    for (const job of list.jobs || []) {
      if (job.status !== 'queued') continue;
      const c = await api('POST', '/api/studio/video/jobs/' + encodeURIComponent(job.id) + '/claim', { body: { workerId: id }, timeoutMs: 20000 });
      if (c.ok && c.job) {
        const payload = c.job.payload || {};
        const item = { jobId: c.job.id, videoProjectId: payload.videoProjectId || null, title: payload.title || '', claimedAt: new Date().toISOString() };
        if (!claimed.some((x) => x.jobId === item.jobId)) claimed.push(item);
        newlyClaimed.push(item);
      }
    }
    saveWorkerState({ claimed: claimed.slice(-50) });
    return { ok: true, jobs: list.jobs || [], newlyClaimed, claimed: claimed.slice(-50), desktopOnline: list.desktopOnline };
  }

  function markClaimedDone(videoProjectId) {
    const st = workerState();
    saveWorkerState({ claimed: st.claimed.filter((c) => c.videoProjectId !== videoProjectId) });
  }

  async function workerStatus() {
    const st = workerState();
    const engine = await engineAvailable();
    return {
      ok: true,
      signedIn: !!session(),
      enabled: st.enabled,
      workerId: st.workerId,
      claimed: st.claimed,
      lastHeartbeatAt: st.lastHeartbeatAt,
      lastError: st.lastError,
      ffmpegAvailable: !!engine.available,
      activeCampaignId: activeCampaignId(),
      clientId: clientId(),
      queue: queueSummary(),
    };
  }

  return {
    cacheDir,
    exportsDir,
    stagingDir,
    clientId,
    activeCampaignId,
    isSignedIn: () => !!session(),
    listCloudProjects,
    getCloudProject,
    refreshProjectMedia,
    createCloudProject,
    patchCloudProject,
    acquireOrReleaseLease,
    hydrateProjectForNle,
    getCachedMedia,
    stageExport,
    attachRenderToProject,
    uploadSourceMedia,
    processUploadQueue,
    queueSummary,
    sendWorkerHeartbeat,
    pollAndClaimDesktopJobs,
    markClaimedDone,
    workerState,
    setWorkerEnabled,
    workerId,
    workerStatus,
  };
}

module.exports = { createVideoStudioSync, sha256File, isValidId };
