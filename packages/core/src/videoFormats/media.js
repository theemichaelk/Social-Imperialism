'use strict';

/**
 * Picks one on-topic stock video per format slot.
 * Candidates are judged from their preview frames before anything is downloaded.
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const cfg = require('../videoMedia/config');
const { pickRendition } = require('../videoMedia/broll');
const { mapLimit, sampleFrame } = require('../videoMedia/clips');
const relevance = require('../videoSafety/topicRelevance');

const UA = 'SocialImperialism/1.0 (https://socialimperialism.com)';
const JARGON = /\b(cinematic|aerial view|close ?up|wide shot|medium shot|tracking shot|low angle|b-?roll|footage|4k|hd|slow motion|establishing|shot|diagram|infographic|illustration|screenshot|concept|video)\b/gi;
const FILLER = new Set(['a', 'an', 'the', 'of', 'on', 'in', 'at', 'with', 'and', 'for', 'to', 'from', 'by', 'near', 'into', 'doing', 'using', 'being']);
const BAD_TAGS = /\b(ai[- ]generated|animation|animated|cartoon|3d render|render|green ?screen|chroma|greenscreen|bikini|lingerie|underwear|nude|sexy|glamour|lingerie|monochrome|black and white|grayscale|greyscale|logo|text)\b/i;

function literal(q) {
  return String(q || '').replace(JARGON, ' ').replace(/[^\p{L}\p{N}\s'-]/gu, ' ').replace(/\s+/g, ' ').trim().split(' ').slice(0, 5).join(' ');
}

function anchor(q, subject, topic = '') {
  const query = literal(q) || literal(subject);
  const subj = literal(String(subject || '').split(/\s+(?:and|or|vs\.?|versus|&)\s+|[,/]/i)[0]);
  if (!subj) return query;
  const have = new Set(relevance.tokens(query));
  const want = [...relevance.tokens(subj), ...relevance.tokens(topic)];
  if (!want.length || want.some((t) => have.has(t))) return query;
  return (subj.split(' ').slice(0, 2).join(' ') + ' ' + query.split(' ').slice(0, 3).join(' ')).trim();
}

/** Broader searches for a slot, most specific first. */
function ladder(q, base, alt = [], side = '') {
  const out = [];
  const add = (x) => { const v = literal(x); if (v && !out.some((o) => o.toLowerCase() === v.toLowerCase())) out.push(v); };
  for (const a of alt || []) add(a);
  const words = literal(q).split(' ').filter((w) => w && !FILLER.has(w.toLowerCase()));
  const root = literal(side) || literal(base);
  const rootT = new Set(relevance.tokens(root));
  const extra = words.filter((w) => !relevance.tokens(w).some((t) => rootT.has(t)));
  if (extra.length) {
    if (extra.length >= 2) add(extra.slice(-2).join(' '));
    const rw = root.split(' ').filter((w) => w && !FILLER.has(w.toLowerCase()));
    if (rw.length) add(rw.slice(-2).join(' ') + ' ' + extra[extra.length - 1]);
  }
  if (words.length > 2) add(words.slice(0, 2).join(' '));
  add(root);
  const q0 = literal(q).toLowerCase();
  return out.filter((x) => x.toLowerCase() !== q0).slice(0, 5);
}

function shorter(q, base) {
  const words = String(q || '').split(' ').filter(Boolean);
  if (words.length < 3) return '';
  const b = new Set(relevance.tokens(base));
  const rest = words.filter((w) => !relevance.tokens(w).some((t) => b.has(t)));
  return (rest.length >= 2 ? rest : words).slice(0, 3).join(' ');
}

async function json(url, headers = {}, ms = 10000) {
  for (let attempt = 0; ; attempt += 1) {
    const r = await fetch(url, { headers, signal: AbortSignal.timeout(ms) });
    if (r.ok) return r.json();
    if ((r.status !== 429 && r.status < 500) || attempt >= 1) throw Object.assign(new Error('HTTP ' + r.status), { status: r.status });
    await new Promise((ok) => setTimeout(ok, 1200 * (attempt + 1)));
  }
}

/** Keep stock search results for a day so repeated renders do not burn the API quota. */
async function cachedSearch(dir, id, run) {
  const file = path.join(dir, crypto.createHash('sha1').update(id).digest('hex').slice(0, 20) + '.json');
  try {
    const st = fs.statSync(file);
    if (Date.now() - st.mtimeMs < 86400000) return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch { /* miss */ }
  const list = await run();
  try {
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(file, JSON.stringify(list));
    if (Math.random() < 0.01) for (const n of fs.readdirSync(dir)) { const f = path.join(dir, n); if (Date.now() - fs.statSync(f).mtimeMs > 86400000) fs.unlinkSync(f); }
  } catch { /* ignore */ }
  return list;
}

async function searchPexels(q, key, ar, orient = '') {
  const d = await json('https://api.pexels.com/videos/search?per_page=12&query=' + encodeURIComponent(q) + (orient ? '&orientation=' + orient : ''), { Authorization: key });
  return (d.videos || []).map((v) => {
    const files = (v.video_files || []).filter((f) => f.link && /mp4/i.test(String(f.file_type || f.link))).map((f) => ({ url: f.link, width: f.width, height: f.height, size: f.size }));
    const f = pickRendition(files, ar);
    if (!f) return null;
    const pic = (v.video_pictures || [])[Math.min(3, (v.video_pictures || []).length - 1)];
    // Preview frames are tiny; the cover image is large enough to judge.
    const thumb = v.image ? v.image.split('?')[0] + '?auto=compress&cs=tinysrgb&w=480' : pic && pic.picture;
    return { id: 'pexels_' + v.id, provider: 'Pexels', url: f.url, width: f.width, height: f.height, durationSec: v.duration || 6, thumb, title: relevance.slugText(v.url || ''), pageUrl: v.url, query: q, mediaType: 'video' };
  }).filter(Boolean);
}

async function searchPixabay(q, key, ar, per = 12) {
  const d = await json('https://pixabay.com/api/videos/?per_page=' + per + '&safesearch=true&key=' + encodeURIComponent(key) + '&q=' + encodeURIComponent(q.slice(0, 100)));
  return (d.hits || []).map((h) => {
    const f = pickRendition(Object.values(h.videos || {}), ar);
    if (!f) return null;
    const v = h.videos.small || h.videos.medium || h.videos.tiny || {};
    return { id: 'pixabay_' + h.id, provider: 'Pixabay', url: f.url, width: f.width, height: f.height, durationSec: h.duration || 6, thumb: v.thumbnail || f.thumbnail, title: String(h.tags || '').split(',').slice(0, 6).join(',').trim() || relevance.slugText(h.pageURL || ''), tags: h.tags, pageUrl: h.pageURL, query: q, mediaType: 'video' };
  }).filter(Boolean);
}

let pexelsPause = 0;
let pexelsQueue = Promise.resolve();
/** Space out Pexels requests; bursts get short-lived 429s. */
function pexelsTurn(run) {
  const next = pexelsQueue.then(async () => { const r = await run(); await new Promise((ok) => setTimeout(ok, 150)); return r; });
  pexelsQueue = next.catch(() => {});
  return next;
}
const inflight = new Map();
function download(url, dir, ext, min = 20000) {
  const k = dir + '|' + url;
  if (!inflight.has(k)) inflight.set(k, downloadOnce(url, dir, ext, min).finally(() => inflight.delete(k)));
  return inflight.get(k);
}
async function downloadOnce(url, dir, ext, min = 20000) {
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, crypto.createHash('sha1').update(url).digest('hex').slice(0, 20) + ext);
  if (fs.existsSync(file) && fs.statSync(file).size > min) return file;
  try {
    const r = await fetch(url, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(30000) });
    if (!r.ok) return null;
    if (Number(r.headers.get('content-length') || 0) > 40e6) return null;
    const b = Buffer.from(await r.arrayBuffer());
    if (b.length < min || b.length > 40e6) return null;
    fs.writeFileSync(file, b);
    return file;
  } catch { return null; }
}

const deadModels = new Set();
async function askVision(parts, env = process.env) {
  const keys = cfg.providerKeys('image_broll', env);
  const models = [...new Set([env.SI_VIDEO_VISION_MODEL, 'gemini-3.5-flash-lite', 'gemini-3.1-flash-lite', 'gemini-flash-latest'].filter(Boolean))];
  for (const model of models) {
    if (deadModels.has(model)) continue;
    for (const key of keys) {
      try {
        const r = await fetch('https://generativelanguage.googleapis.com/v1beta/models/' + model + ':generateContent', {
          method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
          body: JSON.stringify({ contents: [{ role: 'user', parts }], generationConfig: { temperature: 0, responseMimeType: 'application/json' } }),
          signal: AbortSignal.timeout(20000),
        });
        if (r.status === 404) { deadModels.add(model); break; }
        if (!r.ok) { if (r.status === 503 || r.status === 429) await new Promise((ok) => setTimeout(ok, 400)); continue; }
        const d = await r.json();
        const raw = ((d.candidates || [])[0]?.content?.parts || []).filter((p) => !p.thought).map((p) => p.text || '').join('');
        return JSON.parse(raw.slice(raw.indexOf('{'), raw.lastIndexOf('}') + 1));
      } catch { break; }
    }
  }
  return null;
}

async function thumbBytes(url) {
  if (!url) return null;
  try {
    const r = await fetch(url, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(8000) });
    if (!r.ok) return null;
    const b = Buffer.from(await r.arrayBuffer());
    return b.length > 500 && b.length < 1.5e6 ? b : null;
  } catch { return null; }
}

/** Score several candidates in one request. Returns scores aligned with list, or null. */
function cropSize(ar, side) {
  const a = Math.max(0.4, Math.min(2.5, ar));
  const w = a >= 1 ? side : Math.round((side * a) / 2) * 2;
  const h = a >= 1 ? Math.round((side / a) / 2) * 2 : side;
  return 'scale=' + w + ':' + h + ":force_original_aspect_ratio=increase,crop=" + w + ':' + h + ":(iw-ow)/2:'max(0,min(ih-oh,ih*0.4-oh/2))'";
}

/** Crop preview frames to the panel shape so judging sees what the viewer will see. */
async function cropThumbs(bin, imgs, ar) {
  const c = require('../videoMedia/clips');
  const dir = fs.mkdtempSync(path.join(require('os').tmpdir(), 'si-thumbs-'));
  try {
    const args = ['-y', '-v', 'error'];
    const outs = [];
    let n = 0;
    imgs.forEach((b, i) => {
      if (!b) return;
      const f = path.join(dir, i + '.in');
      fs.writeFileSync(f, b);
      args.push('-i', f);
      outs.push('-map', n + ':v', '-frames:v', '1', '-vf', cropSize(ar, 384), '-q:v', '5', path.join(dir, i + '.jpg'));
      n += 1;
    });
    if (!n) return imgs;
    const r = await c.ffmpeg(bin, [...args, ...outs], 15000);
    if (r.code !== 0) return imgs;
    return imgs.map((b, i) => { try { return b ? fs.readFileSync(path.join(dir, i + '.jpg')) : b; } catch { return b; } });
  } catch { return imgs; } finally { try { fs.rmSync(dir, { recursive: true, force: true }); } catch { /* ignore */ } }
}

async function judgeBatch(list, opts) {
  if (list.length <= 4) return judgeSome(list, opts);
  const parts = [];
  for (let i = 0; i < list.length; i += 4) parts.push(list.slice(i, i + 4));
  const res = await Promise.all(parts.map(async (p) => (await judgeSome(p, opts)) || judgeSome(p, opts)));
  return res.some(Boolean) ? res.flatMap((r, k) => r || parts[k].map(() => null)) : null;
}

async function judgeSome(list, { topic, want, scene, broad = false, ar, bin }) {
  let imgs = await Promise.all(list.map((c) => thumbBytes(c.thumb)));
  if (bin && ar) imgs = await cropThumbs(bin, imgs, ar);
  if (imgs.filter(Boolean).length < 1) return null;
  const parts = [{ text: 'You are choosing stock footage for a video about "' + topic + '". This shot should show: "' + want + '". Narration: "' + String(scene || '').slice(0, 220) + '". '
    + 'The people and setting must plausibly belong to that topic; do not use children unless the topic is about children. '
    + (broad
      ? 'For each numbered image, score 0 to 1 how well it works as real footage for this moment of the video. Score 0.7 or higher when the image clearly shows the main subject or activity and fits the topic, even if small details differ. '
      : 'For each numbered image, score 0 to 1 how well it shows the requested subject and fits the topic. If the request names a specific object or activity and the image shows something else, score below 0.4. ')
    + 'Score below 0.4 for unrelated people or objects, a subject that is tiny or barely visible in a distant aerial shot, abstract geometric or window-shadow patterns, nearly pitch-black frames, a setting or activity that contradicts the label (such as a boat or floating in water when sunbathing on a beach was requested, or an ocean coast when inland mountain peaks were requested), an empty landscape or road when an action was requested, visible text or watermarks, blank or empty screens, green-screen backdrops, flat ungraded or black-and-white footage, cartoons or 3D renders, and suggestive or revealing clothing. '
    + 'Return JSON {"scores":{"1":0.5,"2":0.2}} with one key for every image number.' }];
  const idx = [];
  imgs.forEach((b, i) => {
    if (!b) return;
    idx.push(i);
    parts.push({ text: 'Image ' + idx.length + ':' });
    parts.push({ inlineData: { mimeType: 'image/jpeg', data: b.toString('base64') } });
  });
  parts.push({ text: 'There are exactly ' + idx.length + ' images.' });
  const out = await askVision(parts);
  const scores = keyedScores(out && (out.scores || out.Scores), idx.length);
  if (!scores) return null;
  const res = list.map(() => null);
  idx.forEach((i, k) => { res[i] = scores[k]; });
  return res;
}

/** Read scores keyed by image number, so a miscounted list cannot shift onto the wrong clip. */
function keyedScores(raw, n) {
  if (!raw) return null;
  const vals = Array.isArray(raw) ? (raw.length === n ? raw : null) : typeof raw === 'object' ? Array.from({ length: n }, (_, k) => raw[String(k + 1)] ?? raw['Image ' + (k + 1)]) : null;
  if (!vals) return null;
  const out = vals.map((v) => {
    if (v == null) return null;
    const s = Number(typeof v === 'object' ? v.score : v);
    return Number.isFinite(s) ? Math.max(0, Math.min(1, s > 1 && s <= 10 ? s / 10 : s > 10 ? s / 100 : s)) : null;
  });
  return out.some((s) => s != null) ? out : null;
}

/** Sample a frame cropped the way the format panel will show it. */
async function croppedFrame(bin, file, ar, at) {
  const c = require('../videoMedia/clips');
  const info = await c.probe(bin, file);
  if (!info.video) return null;
  const out = path.join(require('os').tmpdir(), 'si-crop-' + crypto.randomBytes(6).toString('hex') + '.jpg');
  try {
    const r = await c.ffmpeg(bin, ['-y', '-v', 'error', '-ss', (at != null ? Math.min(at, Math.max(0, (info.duration || 2) - 0.3)) : Math.min(1.5, (info.duration || 2) / 3)).toFixed(2), '-i', file, '-frames:v', '1', '-vf', cropSize(ar, 512), '-q:v', '5', out], 15000);
    return r.code === 0 ? fs.readFileSync(out) : null;
  } catch { return null; } finally { try { fs.unlinkSync(out); } catch { /* ignore */ } }
}

async function judgeFile(bin, file, { topic, want, scene, ar, loose = false }) {
  const frame = ar ? await croppedFrame(bin, file, ar) : await sampleFrame(bin, file);
  if (!frame) return null;
  // A second moment catches clips that drift away from their subject.
  const later = ar ? await croppedFrame(bin, file, ar, 4.5) : null;
  const out = await askVision([
    { inlineData: { mimeType: 'image/jpeg', data: frame.toString('base64') } },
    ...(later ? [{ inlineData: { mimeType: 'image/jpeg', data: later.toString('base64') } }, { text: 'These are two moments of the same clip. Judge the weaker one.' }] : []),
    { text: 'Video topic: "' + topic + '". Requested shot: "' + want + '". Context: "' + String(scene || '').slice(0, 220) + '". '
      + 'First describe what is actually visible in under 15 words. Then decide whether '
      + (loose ? 'the clip clearly shows the same main subject or activity and fits the context, even if small details differ. ' : 'the requested subject is clearly visible and consistent with the context. ')
      + (ar ? 'Reject it if the main subject is missing, tiny in a distant aerial shot, cut out of frame, an abstract window/shadow pattern, nearly pitch-black, shows a different setting or activity than requested (e.g. a boat or water float instead of sunbathing on sand, or a coast/ocean instead of inland mountain peaks), contradicts the context, shows children when the topic is not about children, or has large overlaid text or a watermark.' : 'Reject it if it contains readable or garbled text, labels or a diagram.')
      + ' Return JSON {"seen": string, "ok": boolean, "score": number from 0 to 1}.' },
  ]);
  if (!out || typeof out !== 'object') return null;
  const s = Number(out.score);
  if (!Number.isFinite(s)) return null;
  return out.ok === false ? Math.min(s, 0.3) : s;
}

async function judgeImage(bin, file, { topic, want, scene }) {
  const tmp = file + '.judge.jpg';
  try {
    const r = await require('../videoMedia/clips').ffmpeg(bin, ['-y', '-v', 'error', '-i', file, '-frames:v', '1', '-vf', 'scale=512:-2', '-q:v', '4', tmp], 10000);
    if (r.code !== 0) return null;
    const out = await askVision([
      { inlineData: { mimeType: 'image/jpeg', data: fs.readFileSync(tmp).toString('base64') } },
      { text: 'Video topic: "' + topic + '". Scene: "' + want + '". Narration: "' + String(scene || '').slice(0, 220) + '". Score 0 to 1 how well this illustration fits. Score below 0.4 if it is a collage of several panels, has blank margins or a frame around the picture, contains text, or shows something unrelated. Return JSON {"score": number}.' },
    ]);
    const s = Number(out && out.score);
    return Number.isFinite(s) ? s : null;
  } catch { return null; } finally { try { fs.unlinkSync(tmp); } catch { /* ignore */ } }
}

/** Ask the text model for easier stock searches when the planned ones found nothing. */
async function rewriteQueries(items, { topic, subject }) {
  const nl = String.fromCharCode(10);
  const prompt = 'A video about "' + topic + '" (main subject: ' + subject + ') needs stock video footage. These searches found no usable clips:' + nl
    + items.map((it, i) => (i + 1) + '. "' + it.query + '"' + (it.side ? ' (must show ' + it.side + ')' : '') + ' for: ' + String(it.scene || '').slice(0, 160)).join(nl)
    + nl + 'For each, give three different 2-word searches that a stock video library is very likely to have and that still visibly show that same subject or the main subject of the video. Never switch to an unrelated object. Use everyday nouns and simple actions, no technical jargon.'
    + nl + 'Return JSON {"queries": [["a b", "c d", "e f"], ...]} with one array per numbered item.';
  const r = await require('./text').formatText({ prompt, systemInstruction: 'Return only valid JSON.', temperature: 0.4, jsonMode: true });
  const t = String((r && r.text) || '');
  const j = JSON.parse(t.slice(t.indexOf('{'), t.lastIndexOf('}') + 1));
  return Array.isArray(j.queries) ? j.queries.map((q) => (Array.isArray(q) ? q.map(String).slice(0, 3) : [])) : null;
}

/**
 * slots: [{ query, scene, alt, side, free, ar }]
 * Returns an array aligned with slots of { id, path, provider, relevance, ... } or null.
 */
async function resolveSlots({ slots, topic, subject, aspectRatio = '9:16', recent = new Set(), exclude = new Set(), env = process.env, logger, fallbackToSubject = true, deps, bin }) {
  const pexels = cfg.providerKey('stock_pexels', env);
  const pixabay = cfg.providerKey('stock_pixabay', env);
  const dir = path.join(cfg.dataDir(), 'stock');
  const sdir = path.join(cfg.dataDir(), 'search');
  const judge = (deps && deps.judge) || judgeBatch;
  const fetchClip = (deps && deps.download) || ((c) => download(c.url, dir, '.mp4'));
  const visionOn = !!(deps && deps.judge) || (cfg.flag('SI_VIDEO_VISION_CHECK', true, env) && cfg.providerKeys('image_broll', env).length > 0);
  const cache = new Map();
  const ars = slots.map((s) => s.ar).filter(Boolean);
  const avg = ars.length ? ars.reduce((a, b) => a + b, 0) / ars.length : 0;
  const orient = avg && avg < 0.7 ? 'portrait' : avg > 1.5 ? 'landscape' : '';
  const search = (q) => {
    if (!cache.has(q)) cache.set(q, (async () => {
      if (deps && deps.search) return deps.search(q);
      const pexelsUp = pexels && Date.now() > pexelsPause;
      const per = pexelsUp ? 12 : 24;
      const [a, b] = await Promise.all([
        pexelsUp ? cachedSearch(sdir, ['pexels', q.toLowerCase(), aspectRatio, orient].join('|'), () => pexelsTurn(() => searchPexels(q, pexels, aspectRatio, orient))).catch((e) => { if (e.status === 429) pexelsPause = Date.now() + 60000; return []; }) : [],
        pixabay ? cachedSearch(sdir, ['pixabay', q.toLowerCase(), aspectRatio, per].join('|'), () => searchPixabay(q, pixabay, aspectRatio, per)).catch(() => []) : [],
      ]);
      const mix = [];
      for (let i = 0; i < Math.max(a.length, b.length); i += 1) { if (a[i]) mix.push(a[i]); if (b[i]) mix.push(b[i]); }
      const clean = mix.filter((c) => !BAD_TAGS.test((c.title || '') + ' ' + (c.tags || '')));
      // Stock search pads results with loosely related clips; keep those that mention the query when enough exist.
      const qt = relevance.tokens(q);
      const near = clean.filter((c) => { const w = new Set(relevance.tokens((c.title || '') + ' ' + (c.tags || ''))); return qt.some((t) => w.has(t)); });
      return near.length >= 6 ? near : clean;
    })());
    return cache.get(q);
  };
  const base = literal(subject) || literal(topic);
  const queries = slots.map((s) => (s.free ? literal(s.query) || base : s.versus && s.side ? anchor(s.query, s.side) : anchor(s.query, base, topic)));
  await mapLimit([...new Set([...queries, base])], 4, search);

  let visionMisses = 0;
  let visionHits = 0;
  const taken = new Set(exclude);
  const seen = slots.map(() => new Set());
  const order = (pool, s, q) => {
    const ctx = relevance.buildContext({ topic: s.side || base, scene: s.scene || '', query: q });
    const distinct = relevance.tokens(q).filter((w) => !relevance.tokens(base).includes(w));
    const scored = pool.map((c, k) => {
      const words = new Set(relevance.tokens((c.title || '') + ' ' + (c.tags || '')));
      const hit = distinct.length ? distinct.filter((w) => words.has(w)).length / distinct.length : 0;
      const fit = s.ar && c.width && c.height ? -Math.min(1, Math.abs(Math.log((c.width / c.height) / s.ar))) * 0.3 : 0;
      const meta = relevance.scoreCandidate(c, ctx).score;
      return { c, meta, rank: hit * 1.5 + meta + fit - k / 200, k };
    }).sort((a, b) => (b.rank - a.rank) || (a.k - b.k));
    // Stock search pads results with clips that only share a generic word ("car" for "pumping gas into car").
    // When enough clips name the distinctive part of the request, drop the ones that name none of it.
    const names = (x) => { const w = new Set(relevance.tokens((x.c.title || '') + ' ' + (x.c.tags || ''))); return distinct.some((d) => w.has(d) || (d.length >= 5 && [...w].some((t) => t.length >= 5 && (t.startsWith(d) || d.startsWith(t))))); };
    const named = distinct.length ? scored.filter(names) : [];
    const pool2 = named.length >= 3 ? named : scored;
    const fresh = pool2.filter((x) => !recent.has(x.c.id));
    return fresh.length >= 3 ? fresh : pool2;
  };
  const rate = async (i, top, want, broad = false) => {
    if (!top.length) return [];
    top.forEach((x) => seen[i].add(x.c.id));
    const side = slots[i].brand ? '' : slots[i].side;
    const asked = !broad ? want : side ? want + ' (representing ' + side + ')' : want + ' (in the context of ' + base + ')';
    const ask = () => judge(top.map((x) => x.c), { topic, want: asked, scene: slots[i].scene, broad, ar: slots[i].ar, bin });
    let judged = visionOn ? await ask() : null;
    if (visionOn && !judged) judged = await ask();
    if (judged) visionHits += 1;
    else if (visionOn) { visionMisses += 1; if (logger) logger.log('vision_unavailable', { query: want }); }
    // Metadata alone is only trusted when vision is off or has never answered in this render.
    const blind = !visionOn || (!visionHits && visionMisses > 3);
    return top.map((x, k) => ({ c: x.c, score: judged && judged[k] != null ? judged[k] : x.meta, vision: !!(judged && judged[k] != null), q: want, check: undefined, as: broad ? (slots[i].side && !slots[i].brand ? slots[i].side + ': ' : '') + want : want, loose: broad }))
      .filter((x) => (x.vision ? x.score >= (broad ? 0.65 : 0.7) : blind && x.score >= 0.4)).sort((a, b) => b.score - a.score);
  };
  const poolFor = async (qs, i) => {
    const lists = await Promise.all(qs.map(search));
    const pool = []; const ids = new Set();
    const n = Math.max(0, ...lists.map((l) => l.length));
    for (let k = 0; k < n; k += 1) for (const l of lists) {
      const c = l[k];
      if (!c || ids.has(c.id) || taken.has(c.id) || seen[i].has(c.id)) continue;
      ids.add(c.id); pool.push(c);
    }
    return pool;
  };

  const ranked = await mapLimit(slots, 4, async (s, i) => {
    const q = queries[i];
    const short = shorter(q, base);
    const qs = [q];
    if (short && short !== q && short.split(' ').length > 1) qs.push(short);
    if (s.alt && s.alt[0] && literal(s.alt[0])) qs.push(literal(s.alt[0]));
    const list = order(await poolFor([...new Set(qs)], i), s, q);
    const first = await rate(i, list.slice(0, 8), q);
    if (first.length >= 2 || !visionOn || list.length <= 8) return first;
    return first.concat(await rate(i, list.slice(8, 16), q));
  });

  const out = slots.map(() => null);
  // Clips uploaded together are usually the same shoot; keep each slot visually distinct.
  const shoot = (id) => { const m = /^(\w+)_(\d+)$/.exec(String(id)); return m ? [m[1], Number(m[2])] : null; };
  const sibling = (id) => { const a = shoot(id); return !!a && [...taken].some((t) => { const b = shoot(t); return b && b[0] === a[0] && Math.abs(a[1] - b[1]) <= 12; }); };
  const take = async (i, list) => {
    const sorted = [...list.filter((x) => !sibling(x.c.id)), ...list.filter((x) => sibling(x.c.id))].slice(0, 4);
    for (const x of sorted) {
      if (taken.has(x.c.id)) continue;
      taken.add(x.c.id);
      const file = await fetchClip(x.c);
      if (!file) continue;
      // The cover image can differ from the footage itself; confirm on a real frame.
      if (bin && visionOn && !deps) {
        const verify = () => judgeFile(bin, file, { topic, want: x.as, scene: slots[i].scene, ar: slots[i].ar || 1, loose: x.loose });
        let check = await (x.check || verify());
        if (check == null) check = await verify();
        if (check != null && check < 0.45) { if (logger) logger.log('vision_rejected', { query: x.q, score: check }); continue; }
      }
      out[i] = { ...x.c, path: file, source: 'stock-video', relevance: x.score, relevanceReason: (x.vision ? 'vision relevance ' : 'metadata relevance ') + x.score, sceneText: slots[i].scene || '', query: x.q };
      return true;
    }
    return false;
  };
  if (bin && visionOn && !deps) {
    await mapLimit(ranked, 4, async (list, i) => {
      const x = list[0];
      if (!x) return;
      const file = await fetchClip(x.c);
      if (file) x.check = Promise.resolve(await judgeFile(bin, file, { topic, want: x.as, scene: slots[i].scene, ar: slots[i].ar || 1, loose: x.loose }));
    });
  }
  for (let i = 0; i < slots.length; i += 1) await take(i, ranked[i]);

  // Recovery: search broader phrasings of the same subject before giving up on real video.
  const empty = out.map((o, i) => (o ? -1 : i)).filter((i) => i >= 0);
  if (empty.length && fallbackToSubject) {
    const rewrite = deps ? deps.rewrite : visionOn ? rewriteQueries : null;
    const fresh = rewrite ? await rewrite(empty.map((i) => ({ query: queries[i], scene: slots[i].scene, side: slots[i].side })), { topic, subject: base }).catch(() => null) : null;
    const steps = empty.map((i, k) => {
      const more = ((fresh && fresh[k]) || []).map(literal).filter(Boolean);
      const all = [...more, ...ladder(queries[i], base, slots[i].alt, slots[i].side).filter((x) => !slots[i].strict || x.toLowerCase() !== base.toLowerCase())];
      return all.filter((x, n) => all.findIndex((y) => y.toLowerCase() === x.toLowerCase()) === n).slice(0, 8);
    });
    for (let round = 0; round < 3; round += 1) {
      const todo = empty.map((i, k) => ({ i, qs: steps[k].slice(round * 2, round * 2 + 2) })).filter((t) => !out[t.i] && t.qs.length);
      if (!todo.length) break;
      const found = await mapLimit(todo, 4, async ({ i, qs }) => {
        const s = slots[i];
        const lists = await Promise.all(qs.map(async (q) => rate(i, order(await poolFor([q], i), s, q).slice(0, 6), q, true)));
        return lists.flat().sort((a, b) => b.score - a.score);
      });
      for (const [k, t] of todo.entries()) await take(t.i, found[k]);
    }
    // Last resort: other footage of the video's main subject, judged against the topic itself.
    const left = empty.filter((i) => !out[i] && !slots[i].strict);
    if (left.length && visionOn) {
      const found = await mapLimit(left, 4, async (i) => {
        const s = slots[i];
        const root = (s.side && !s.brand ? literal(s.side) : '') || base;
        const pool = await poolFor([root], i);
        return rate(i, order(pool, s, root).slice(0, 8), root, true);
      });
      for (const [k, i] of left.entries()) await take(i, found[k]);
    }
  }
  if (logger) logger.log('format_media', { topic: String(topic).slice(0, 80), wanted: slots.length, found: out.filter(Boolean).length });
  return out;
}

module.exports = { keyedScores, resolveSlots, anchor, literal, shorter, ladder, judgeFile, judgeImage, download, cropThumbs };
