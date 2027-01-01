'use strict';

/**
 * Imperial Video Studio — shared Video Project contract (Web + API + Desktop).
 *
 * The Prisma VideoStudioProject model is intentionally left untouched (zero migrations).
 * All extended pipeline fields live inside metadataJson under a namespaced key and are
 * read/written exclusively through the helpers below so existing databases keep working.
 */

const VIDEO_META_KEY = 'videoPipeline';

const PIPELINE_STATUSES = ['editing', 'ready', 'scheduled', 'published'];
const EDIT_SURFACES = ['web', 'desktop'];
const RENDER_TARGETS = ['cloud', 'desktop'];
const ASPECT_RATIOS = ['9:16', '16:9', '1:1'];
const SILENCE_PACES = ['off', 'natural', 'tight', 'extreme'];
const CAMERA_MOTIONS = ['none', 'in_out', 'zoom_in', 'zoom_out'];
const VISUAL_ELEMENT_TYPES = [
  'broll_full',
  'split_screen',
  'pip_greenscreen',
  'motion_graphic',
  'stat_callout',
  'quote_card',
];
const VIDEO_MODES = ['talking_head', 'avatar', 'url_to_video', 'screen_tutorial', 'audiogram', 'avatar_ad', 'viral_format'];
const MEDIA_REF_KEYS = ['sourceMediaRef', 'proxyMediaRef', 'renderedMediaRef', 'thumbnailRef', 'subtitleRef'];
const EDIT_LEASE_TTL_MS = 120 * 1000;
const ID_RE = /^[a-zA-Z0-9_-]{1,80}$/;
const STORAGE_REF_RE = /^sto:[A-Za-z0-9_-]+:[A-Za-z0-9_-]+$/;

const DEFAULT_VIDEO_EDIT_SETTINGS = Object.freeze({
  language: 'auto',
  customDictionary: [],
  silencePace: 'natural',
  removeRetakes: true,
  removeFillers: true,
  aspectRatio: '9:16',
  formatBlueprint: 'talking_head_authority',
  genre: 'marketing',
  captionStyle: 'imperial_gold',
  subtitlePreset: 'Hype',
  musicBed: 'tech_minimal',
  musicVolume: 0.16,
  sfxEnabled: true,
  cameraMotion: 'in_out',
  autoOutro: true,
  brandWatermark: false,
  aiDisclosureEnabled: true,
  positionY: 60,
  captionFontSize: 46,
  captionColor: '#FACC15',
  textOverlay: '',
  visualElements: [],
  cutRanges: [],
});

// ---------------------------------------------------------------------------
// White-label guard
// ---------------------------------------------------------------------------

const BANNED_VENDOR_TERMS = Object.freeze([
  'jupitrr',
  'animistry',
  'antigravity',
  'agy',
  'gemini',
  'veo',
  'grok',
  'fal',
  'kie.ai',
  'kieai',
  'openrouter',
]);

const WHITE_LABEL_REPLACEMENTS = Object.freeze({
  jupitrr: 'Imperial Video Studio',
  animistry: 'Imperial Motion Engine',
  antigravity: 'Imperial AI Engine',
  agy: 'Studio CLI',
  gemini: 'Imperial AI Engine',
  veo: 'Imperial Motion Engine',
  grok: 'Imperial AI Engine',
  fal: 'Imperial Media Router',
  'kie.ai': 'Imperial Media Router',
  kieai: 'Imperial Media Router',
  openrouter: 'Imperial Media Router',
});

function escapeRegExp(s) {
  return String(s).replace(/[.*+?^$(){}|[\]\\]/g, '\\$&');
}

// Word-boundary match so ordinary words ("fallback", "strategy") are never touched.
const BANNED_VENDOR_RE = new RegExp(
  '(?<![a-z0-9])(' +
    BANNED_VENDOR_TERMS.slice()
      .sort((a, b) => b.length - a.length)
      .map(escapeRegExp)
      .join('|') +
    ')(?![a-z0-9])',
  'gi'
);

function sanitizeWhiteLabelText(text) {
  if (typeof text !== 'string') return text;
  return text.replace(BANNED_VENDOR_RE, (match) => WHITE_LABEL_REPLACEMENTS[match.toLowerCase()] || 'Imperial AI Engine');
}

function findBannedVendorTerms(text) {
  if (typeof text !== 'string' || !text) return [];
  const found = new Set();
  for (const m of text.matchAll(BANNED_VENDOR_RE)) found.add(m[1].toLowerCase());
  return [...found];
}

/** Deep white-label sanitizer for JSON-ish values (strings only; leaves numbers/bools intact). */
function sanitizeWhiteLabelDeep(value, depth = 0) {
  if (depth > 12) return value;
  if (typeof value === 'string') return sanitizeWhiteLabelText(value);
  if (Array.isArray(value)) return value.map((v) => sanitizeWhiteLabelDeep(v, depth + 1));
  if (value && typeof value === 'object') {
    const out = {};
    for (const [k, v] of Object.entries(value)) out[k] = sanitizeWhiteLabelDeep(v, depth + 1);
    return out;
  }
  return value;
}

// ---------------------------------------------------------------------------
// Small utilities
// ---------------------------------------------------------------------------

function safeParse(raw, fallback) {
  if (raw === undefined || raw === null || raw === '') return fallback;
  if (typeof raw === 'object') return raw;
  try {
    const parsed = JSON.parse(String(raw));
    return parsed === null || parsed === undefined ? fallback : parsed;
  } catch {
    return fallback;
  }
}

function isPlainObject(v) {
  return !!v && typeof v === 'object' && !Array.isArray(v);
}

function clampNumber(v, min, max, fallback) {
  const n = Number(v);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

function oneOf(value, allowed, fallback) {
  const v = typeof value === 'string' ? value.trim() : value;
  return allowed.includes(v) ? v : fallback;
}

function cleanString(value, maxLen, fallback = '') {
  if (value === undefined || value === null) return fallback;
  return sanitizeWhiteLabelText(String(value)).slice(0, maxLen);
}

function isValidId(value) {
  return typeof value === 'string' && ID_RE.test(value);
}

// ---------------------------------------------------------------------------
// Media refs (never persist signed /api/media URLs)
// ---------------------------------------------------------------------------

function isSignedMediaUrl(value) {
  if (typeof value !== 'string') return false;
  return /\/api\/media\//i.test(value);
}

/** Recover the canonical sto: ref embedded in a signed /api/media/public?t=... URL. */
function refFromSignedMediaUrl(value) {
  if (typeof value !== 'string') return null;
  const m = value.match(/[?&]t=([A-Za-z0-9_-]+)\.[A-Za-z0-9_-]+/);
  if (!m) return null;
  try {
    const payload = JSON.parse(Buffer.from(m[1], 'base64url').toString('utf8'));
    if (payload && typeof payload.r === 'string' && STORAGE_REF_RE.test(payload.r)) return payload.r;
  } catch {
    /* ignore */
  }
  return null;
}

/**
 * Normalize one media reference for persistence.
 * - sto: refs are kept.
 * - signed /api/media URLs are converted back to their canonical ref when recoverable, otherwise dropped.
 * - other http(s) URLs / app-relative studio media paths are kept (they are not signed).
 * - anything else (file paths, javascript:, data:) is dropped.
 */
function normalizeMediaRefValue(value) {
  if (value === undefined || value === null || value === '') return null;
  const v = String(value).trim();
  if (!v || v.length > 2048) return null;
  if (STORAGE_REF_RE.test(v)) return v;
  if (isSignedMediaUrl(v)) return refFromSignedMediaUrl(v);
  if (/^https?:\/\//i.test(v)) return v;
  if (/^\/api\/studio-media\//i.test(v)) return v.split('?')[0];
  return null;
}

function stripSignedUrlsFromMediaRefs(mediaRefs) {
  const src = isPlainObject(mediaRefs) ? mediaRefs : {};
  const out = {};
  for (const key of MEDIA_REF_KEYS) out[key] = normalizeMediaRefValue(src[key]);
  return out;
}

// ---------------------------------------------------------------------------
// Settings
// ---------------------------------------------------------------------------

function normalizeVisualElement(el, index) {
  if (!isPlainObject(el)) return null;
  const start = clampNumber(el.start !== undefined ? el.start : el.startSec, 0, 24 * 3600, 0);
  const endRaw = el.end !== undefined ? el.end : el.endSec;
  const end = endRaw !== undefined && endRaw !== null
    ? clampNumber(endRaw, 0, 24 * 3600, start + 3)
    : start + clampNumber(el.durationSec, 0.2, 600, 3);
  const cameraMotion = oneOf(el.cameraMotion, CAMERA_MOTIONS, null);
  const item = {
    id: isValidId(el.id) ? el.id : 've_' + (index + 1) + '_' + Math.random().toString(36).slice(2, 8),
    type: oneOf(el.type || el.elementType, VISUAL_ELEMENT_TYPES, 'broll_full'),
    start,
    end: end > start ? end : start + 0.5,
    label: cleanString(el.label !== undefined ? el.label : el.keyword || '', 160),
    mediaRef: normalizeMediaRefValue(el.mediaRef !== undefined ? el.mediaRef : el.mediaUrl),
  };
  if (cameraMotion) item.cameraMotion = cameraMotion;
  return item;
}

function normalizeCutRange(r) {
  if (!isPlainObject(r)) return null;
  const start = clampNumber(r.start, 0, 24 * 3600, NaN);
  const end = clampNumber(r.end, 0, 24 * 3600, NaN);
  if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) return null;
  return { start, end };
}

function normalizeVideoEditSettings(input, base) {
  const src = isPlainObject(input) ? input : {};
  const prev = isPlainObject(base) ? base : {};
  const d = { ...DEFAULT_VIDEO_EDIT_SETTINGS, ...prev };
  const pick = (key, ...aliases) => {
    if (src[key] !== undefined) return src[key];
    for (const a of aliases) if (src[a] !== undefined) return src[a];
    return undefined;
  };
  const out = { ...d };

  const language = pick('language');
  if (language !== undefined) out.language = cleanString(language, 40, d.language) || d.language;

  const dict = pick('customDictionary', 'vocabulary');
  if (dict !== undefined) {
    const list = Array.isArray(dict) ? dict : String(dict || '').split(/[,\n]/);
    out.customDictionary = [...new Set(list.map((w) => cleanString(w, 60).trim()).filter(Boolean))].slice(0, 200);
  }

  const pace = pick('silencePace', 'trimSilenceLevel');
  if (pace !== undefined) out.silencePace = oneOf(pace, SILENCE_PACES, d.silencePace);

  const retakes = pick('removeRetakes');
  if (retakes !== undefined) out.removeRetakes = !!retakes;
  const fillers = pick('removeFillers', 'removeFillerWords');
  if (fillers !== undefined) out.removeFillers = !!fillers;

  const aspect = pick('aspectRatio');
  if (aspect !== undefined) out.aspectRatio = oneOf(aspect, ASPECT_RATIOS, d.aspectRatio);

  const fb = pick('formatBlueprint', 'blueprintFormat');
  if (fb !== undefined) out.formatBlueprint = cleanString(fb, 60, d.formatBlueprint) || d.formatBlueprint;
  const genre = pick('genre', 'blueprintGenre');
  if (genre !== undefined) out.genre = cleanString(genre, 60, d.genre) || d.genre;

  const cs = pick('captionStyle');
  if (cs !== undefined) out.captionStyle = cleanString(cs, 60, d.captionStyle) || d.captionStyle;
  const sp = pick('subtitlePreset');
  if (sp !== undefined) out.subtitlePreset = cleanString(sp, 60, d.subtitlePreset) || d.subtitlePreset;

  const mb = pick('musicBed');
  if (mb !== undefined) out.musicBed = cleanString(mb, 60, d.musicBed) || d.musicBed;
  const mv = pick('musicVolume');
  if (mv !== undefined) out.musicVolume = clampNumber(mv, 0, 1, d.musicVolume);

  const sfx = pick('sfxEnabled', 'brollSfxEnabled');
  if (sfx !== undefined) out.sfxEnabled = !!sfx;

  const cam = pick('cameraMotion');
  if (cam !== undefined) out.cameraMotion = oneOf(cam, CAMERA_MOTIONS, d.cameraMotion);

  const outro = pick('autoOutro', 'autoOutroEnabled');
  if (outro !== undefined) out.autoOutro = !!outro;
  const wm = pick('brandWatermark');
  if (wm !== undefined) out.brandWatermark = typeof wm === 'string' ? wm.trim().length > 0 : !!wm;
  const disc = pick('aiDisclosureEnabled');
  if (disc !== undefined) out.aiDisclosureEnabled = !!disc;

  const py = pick('positionY');
  if (py !== undefined) out.positionY = clampNumber(py, 0, 100, d.positionY);
  const fs = pick('captionFontSize');
  if (fs !== undefined) out.captionFontSize = clampNumber(fs, 12, 160, d.captionFontSize);
  const cc = pick('captionColor');
  if (cc !== undefined) out.captionColor = /^#[0-9a-fA-F]{3,8}$/.test(String(cc)) ? String(cc) : d.captionColor;
  const to = pick('textOverlay');
  if (to !== undefined) out.textOverlay = cleanString(to, 200);

  const ve = pick('visualElements');
  if (ve !== undefined) {
    out.visualElements = (Array.isArray(ve) ? ve : [])
      .map((el, i) => normalizeVisualElement(el, i))
      .filter(Boolean)
      .slice(0, 300);
  } else if (!Array.isArray(out.visualElements)) {
    out.visualElements = [];
  } else {
    out.visualElements = out.visualElements.map((el, i) => normalizeVisualElement(el, i)).filter(Boolean);
  }

  const cuts = pick('cutRanges');
  if (cuts !== undefined) {
    out.cutRanges = (Array.isArray(cuts) ? cuts : []).map(normalizeCutRange).filter(Boolean).slice(0, 500);
  } else if (!Array.isArray(out.cutRanges)) {
    out.cutRanges = [];
  }

  if (!Array.isArray(out.customDictionary)) out.customDictionary = [];
  return out;
}

// ---------------------------------------------------------------------------
// Pipeline status
// ---------------------------------------------------------------------------

function normalizePipelineStatus(value, legacyStatus) {
  const v = typeof value === 'string' ? value.trim().toLowerCase() : '';
  if (PIPELINE_STATUSES.includes(v)) return v;
  if (v === 'ready_to_post') return 'ready';
  if (v === 'draft' || v === 'rendering') return 'editing';
  const legacy = typeof legacyStatus === 'string' ? legacyStatus.trim().toLowerCase() : '';
  if (PIPELINE_STATUSES.includes(legacy)) return legacy;
  if (legacy === 'ready') return 'ready';
  return 'editing';
}

/** Map a pipeline status back onto the legacy status column without inventing new legacy values. */
function legacyStatusForPipeline(pipelineStatus, currentLegacy) {
  if (pipelineStatus === 'ready' || pipelineStatus === 'scheduled' || pipelineStatus === 'published') return 'ready';
  if (currentLegacy === 'rendering') return 'rendering';
  return 'draft';
}

// ---------------------------------------------------------------------------
// Edit lease
// ---------------------------------------------------------------------------

function normalizeEditLease(lease, now = Date.now()) {
  if (!isPlainObject(lease)) return null;
  const surface = oneOf(lease.surface, EDIT_SURFACES, null);
  const clientId = typeof lease.clientId === 'string' ? lease.clientId.slice(0, 80) : '';
  const expiresAt = Number(lease.expiresAt);
  if (!surface || !clientId || !Number.isFinite(expiresAt)) return null;
  if (expiresAt <= now) return null;
  return {
    surface,
    clientId,
    acquiredAt: Number.isFinite(Number(lease.acquiredAt)) ? Number(lease.acquiredAt) : null,
    expiresAt,
  };
}

/**
 * Acquire / renew / release a soft edit lease.
 * Returns { ok, lease, conflict } — conflict=true when another live holder owns it.
 */
function applyEditLease(currentLease, opts = {}, now = Date.now()) {
  const { surface, clientId, release = false, ttlMs = EDIT_LEASE_TTL_MS, force = false } = opts || {};
  const live = normalizeEditLease(currentLease, now);
  const surf = oneOf(surface, EDIT_SURFACES, null);
  const cid = typeof clientId === 'string' ? clientId.trim().slice(0, 80) : '';
  if (!surf || !cid) return { ok: false, error: 'surface (web|desktop) and clientId are required', lease: live };
  const heldByOther = !!live && !(live.surface === surf && live.clientId === cid);
  if (release) {
    if (heldByOther && !force) return { ok: false, conflict: true, lease: live };
    return { ok: true, lease: null, released: true };
  }
  if (heldByOther && !force) return { ok: false, conflict: true, lease: live };
  return {
    ok: true,
    lease: {
      surface: surf,
      clientId: cid,
      acquiredAt: live && !heldByOther && live.acquiredAt ? live.acquiredAt : now,
      expiresAt: now + Math.max(10 * 1000, Math.min(Number(ttlMs) || EDIT_LEASE_TTL_MS, 10 * 60 * 1000)),
    },
  };
}

// ---------------------------------------------------------------------------
// Metadata merge + record normalization
// ---------------------------------------------------------------------------

function readVideoMeta(row) {
  const meta = safeParse(row && typeof row === 'object' && 'metadataJson' in row ? row.metadataJson : row, {});
  const root = isPlainObject(meta) ? meta : {};
  const vp = isPlainObject(root[VIDEO_META_KEY]) ? root[VIDEO_META_KEY] : {};
  return { root, vp };
}

function normalizeIsoDate(value) {
  if (value === undefined) return undefined;
  if (value === null || value === '') return null;
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? undefined : d.toISOString();
}

function normalizeNleRef(value, previous) {
  if (value === null || value === '') return null;
  const media = normalizeMediaRefValue(value);
  if (media) return media;
  const s = typeof value === 'string' ? value.trim() : '';
  if (s && /^[a-zA-Z0-9_:./-]{1,200}$/.test(s) && !s.includes('..') && !/^[a-zA-Z]:/.test(s) && !s.startsWith('/')) return s;
  return previous === undefined ? null : previous;
}

/**
 * Merge a patch of extended fields into existing metadata (object or JSON string).
 * Returns the new metadata object. Unknown existing keys are preserved.
 * bumpVersion increments the stored version.
 */
function mergeProjectMetadata(existingMeta, patch = {}, options = {}) {
  const { bumpVersion = false, legacyStatus } = options || {};
  const parsed = isPlainObject(existingMeta) ? existingMeta : safeParse(existingMeta, {});
  const rootCopy = isPlainObject(parsed) ? { ...parsed } : {};
  const vp = isPlainObject(rootCopy[VIDEO_META_KEY]) ? { ...rootCopy[VIDEO_META_KEY] } : {};
  const p = isPlainObject(patch) ? patch : {};

  const currentVersion = Number.isInteger(vp.version) && vp.version > 0 ? vp.version : 1;

  const candidate = p.pipelineStatus !== undefined ? p.pipelineStatus : undefined;
  if (candidate !== undefined) {
    const norm = typeof candidate === 'string' ? candidate.trim().toLowerCase() : '';
    if (PIPELINE_STATUSES.includes(norm) || norm === 'ready_to_post' || norm === 'draft' || norm === 'rendering') {
      vp.pipelineStatus = normalizePipelineStatus(norm, legacyStatus);
    }
  }
  if (p.campaignId !== undefined) {
    if (p.campaignId === null || p.campaignId === '') vp.campaignId = null;
    else if (isValidId(String(p.campaignId))) vp.campaignId = String(p.campaignId);
  }
  if (p.templateId !== undefined) {
    vp.templateId = p.templateId === null || p.templateId === '' ? null : cleanString(p.templateId, 120);
  }
  if (p.settings !== undefined) vp.settings = normalizeVideoEditSettings(p.settings, vp.settings);
  if (p.mediaRefs !== undefined) {
    vp.mediaRefs = stripSignedUrlsFromMediaRefs({
      ...(isPlainObject(vp.mediaRefs) ? vp.mediaRefs : {}),
      ...(isPlainObject(p.mediaRefs) ? p.mediaRefs : {}),
    });
  }
  if (p.compliance !== undefined) vp.compliance = p.compliance === null ? null : sanitizeWhiteLabelDeep(p.compliance);
  if (p.readcheck !== undefined) vp.readcheck = p.readcheck === null ? null : sanitizeWhiteLabelDeep(p.readcheck);
  if (p.cueSheet !== undefined) vp.cueSheet = p.cueSheet === null ? null : sanitizeWhiteLabelDeep(p.cueSheet);
  if (p.mediaManifest !== undefined) vp.mediaManifest = p.mediaManifest === null ? null : sanitizeWhiteLabelDeep(p.mediaManifest);
  if (p.nleTimelineRef !== undefined) vp.nleTimelineRef = normalizeNleRef(p.nleTimelineRef, vp.nleTimelineRef);
  if (p.scheduledAt !== undefined) {
    const iso = normalizeIsoDate(p.scheduledAt);
    if (iso !== undefined) vp.scheduledAt = iso;
  }
  if (p.publishedAt !== undefined) {
    const iso = normalizeIsoDate(p.publishedAt);
    if (iso !== undefined) vp.publishedAt = iso;
  }
  if (p.lastEditedBySurface !== undefined) {
    vp.lastEditedBySurface = oneOf(p.lastEditedBySurface, EDIT_SURFACES, vp.lastEditedBySurface || 'web');
  }
  if (p.editLease !== undefined) vp.editLease = p.editLease === null ? null : normalizeEditLease(p.editLease, 0);
  if (p.renderTarget !== undefined) vp.renderTarget = oneOf(p.renderTarget, RENDER_TARGETS, vp.renderTarget || 'cloud');
  if (p.desktopRenderJob !== undefined) vp.desktopRenderJob = p.desktopRenderJob === null ? null : sanitizeWhiteLabelDeep(p.desktopRenderJob);
  if (p.renderInfo !== undefined) vp.renderInfo = p.renderInfo === null ? null : sanitizeWhiteLabelDeep(p.renderInfo);
  if (p.setupMode !== undefined && VIDEO_MODES.includes(p.setupMode)) vp.setupMode = p.setupMode;
  if (p.duplicatedFrom !== undefined) vp.duplicatedFrom = isValidId(String(p.duplicatedFrom)) ? String(p.duplicatedFrom) : null;

  vp.version = bumpVersion ? currentVersion + 1 : currentVersion;
  if (!vp.pipelineStatus) vp.pipelineStatus = normalizePipelineStatus(undefined, legacyStatus);
  rootCopy[VIDEO_META_KEY] = vp;
  return rootCopy;
}

/**
 * Hydrate a Prisma VideoStudioProject row into the unified API shape.
 */
function normalizeVideoProjectRecord(row, opts = {}) {
  if (!row || typeof row !== 'object') return row;
  const now = opts && Number.isFinite(opts.now) ? opts.now : Date.now();
  const { root, vp } = readVideoMeta(row);
  const transcript = Array.isArray(row.transcript) ? row.transcript : safeParse(row.transcriptJson, []);
  const broll = Array.isArray(row.broll) ? row.broll : safeParse(row.brollJson, []);
  const version = Number.isInteger(vp.version) && vp.version > 0 ? vp.version : 1;
  const pipelineStatus = normalizePipelineStatus(vp.pipelineStatus, row.status);
  const settings = normalizeVideoEditSettings({
    aspectRatio: row.aspectRatio,
    captionStyle: row.captionStyle,
    ...(isPlainObject(vp.settings) ? vp.settings : {}),
  });
  const mediaRefs = stripSignedUrlsFromMediaRefs(vp.mediaRefs);
  const lease = normalizeEditLease(vp.editLease, now);
  return {
    ...row,
    transcript: Array.isArray(transcript) ? transcript : [],
    broll: Array.isArray(broll) ? broll : [],
    metadata: root,
    version,
    pipelineStatus,
    campaignId: vp.campaignId === undefined ? null : vp.campaignId,
    templateId: vp.templateId === undefined ? null : vp.templateId,
    settings,
    mediaRefs,
    compliance: vp.compliance === undefined ? null : vp.compliance,
    readcheck: vp.readcheck === undefined ? null : vp.readcheck,
    cueSheet: vp.cueSheet === undefined ? null : vp.cueSheet,
    mediaManifest: vp.mediaManifest === undefined ? null : vp.mediaManifest,
    nleTimelineRef: vp.nleTimelineRef === undefined ? null : vp.nleTimelineRef,
    scheduledAt: vp.scheduledAt === undefined ? null : vp.scheduledAt,
    publishedAt: vp.publishedAt === undefined ? null : vp.publishedAt,
    lastEditedBySurface: vp.lastEditedBySurface === undefined ? null : vp.lastEditedBySurface,
    editLease: lease,
    renderTarget: oneOf(vp.renderTarget, RENDER_TARGETS, 'cloud'),
    desktopRenderJob: vp.desktopRenderJob === undefined ? null : vp.desktopRenderJob,
    renderInfo: vp.renderInfo === undefined ? null : vp.renderInfo,
    setupMode: vp.setupMode || row.mode || 'talking_head',
  };
}

function getStoredVersion(row) {
  const { vp } = readVideoMeta(row);
  return Number.isInteger(vp.version) && vp.version > 0 ? vp.version : 1;
}

function getStoredVideoMeta(row) {
  return readVideoMeta(row).vp;
}

// ---------------------------------------------------------------------------
// Deep links: socialimperialism://video-studio?projectId=..&orgId=..&campaignId=..
// ---------------------------------------------------------------------------

const DEEP_LINK_ALLOWED_PARAMS = ['projectId', 'orgId', 'campaignId', 'surface'];

function parseStudioDeepLink(rawUrl) {
  const fail = (reason) => ({ ok: false, error: reason });
  if (typeof rawUrl !== 'string') return fail('Deep link must be a string');
  const raw = rawUrl.trim();
  if (!raw || raw.length > 512) return fail('Deep link is empty or too long');
  if (/[\s\\<>"'\u0000-\u001f]/.test(raw)) return fail('Deep link contains forbidden characters');
  let decoded = raw;
  try {
    decoded = decodeURIComponent(raw);
  } catch {
    return fail('Deep link is not valid percent-encoding');
  }
  if (decoded.includes('..') || /%2e/i.test(raw)) return fail('Path traversal is not allowed');
  const m = raw.match(/^socialimperialism:\/\/video-studio\/?(?:\?([^#]*))?$/i);
  if (!m) return fail('Only socialimperialism://video-studio deep links are accepted');
  const params = new URLSearchParams(m[1] || '');
  const out = { ok: true, route: 'video-studio', projectId: null, orgId: null, campaignId: null };
  const seen = new Set();
  for (const [key, value] of params.entries()) {
    if (!DEEP_LINK_ALLOWED_PARAMS.includes(key)) return fail('Unexpected deep-link parameter: ' + key.slice(0, 40));
    if (seen.has(key)) return fail('Duplicate deep-link parameter: ' + key);
    seen.add(key);
    if (key === 'surface') {
      if (!EDIT_SURFACES.includes(value)) return fail('Invalid surface');
      out.surface = value;
      continue;
    }
    if (!ID_RE.test(value)) return fail('Invalid ' + key + ': IDs only');
    out[key] = value;
  }
  if (!out.projectId) return fail('projectId is required');
  return out;
}

function buildStudioDeepLink(input = {}) {
  const { projectId, orgId, campaignId } = input || {};
  if (!isValidId(projectId)) throw new Error('projectId is required and must be an ID');
  const qs = new URLSearchParams();
  qs.set('projectId', projectId);
  if (orgId && isValidId(orgId)) qs.set('orgId', orgId);
  if (campaignId && isValidId(campaignId)) qs.set('campaignId', campaignId);
  return 'socialimperialism://video-studio?' + qs.toString();
}

module.exports = {
  VIDEO_META_KEY,
  PIPELINE_STATUSES,
  EDIT_SURFACES,
  RENDER_TARGETS,
  ASPECT_RATIOS,
  SILENCE_PACES,
  CAMERA_MOTIONS,
  VISUAL_ELEMENT_TYPES,
  VIDEO_MODES,
  MEDIA_REF_KEYS,
  EDIT_LEASE_TTL_MS,
  STUDIO_ID_RE: ID_RE,
  DEFAULT_VIDEO_EDIT_SETTINGS,
  BANNED_VENDOR_TERMS,
  WHITE_LABEL_REPLACEMENTS,
  sanitizeWhiteLabelText,
  sanitizeWhiteLabelDeep,
  findBannedVendorTerms,
  isSignedMediaUrl,
  refFromSignedMediaUrl,
  normalizeMediaRefValue,
  stripSignedUrlsFromMediaRefs,
  normalizeVideoEditSettings,
  normalizePipelineStatus,
  legacyStatusForPipeline,
  normalizeEditLease,
  applyEditLease,
  mergeProjectMetadata,
  normalizeVideoProjectRecord,
  getStoredVersion,
  getStoredVideoMeta,
  isValidStudioId: isValidId,
  parseStudioDeepLink,
  buildStudioDeepLink,
};
