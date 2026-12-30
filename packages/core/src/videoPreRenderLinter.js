'use strict';

/**
 * Social Imperialism — Pre-Render Video Linter & Crash/Failover Diagnoser
 *
 * Enforces hard-won FFmpeg laws, per-genre Paid AI caps, Felt Tales 7-Gate rules,
 * Clay ASMR no-music rules, chapter-headline sanitization, and deterministic
 * error diagnosis for Live Support, Imperialism Brain, and THEE_MICHAEL Self-Heal.
 *
 * Zero external dependencies. 100% white-labeled (no vendor/competitor names).
 */

const PAID_AI_CAPS_PCT = Object.freeze({
  breaking_news: 0,
  news: 0,
  vlog: 0,
  vlog_lifestyle: 0,
  how_to: 0,
  howto_tutorial: 0,
  review: 10,
  product_reviews: 10,
  explainer: 10,
  educational_explainer: 10,
  documentary: 15,
  dark_archival_dossier: 15,
  european_painterly_doc: 15,
  cinema: 20,
  cinema_narrative: 20,
  branded: 20,
  marketing_branded: 20,
  affiliate: 25,
  affiliate_direct_response: 25,
  paid_social: 30,
  advertising_paid_social: 30,
});

const JUNK_HEADLINE_PATTERNS = [
  /^\s*(?:scene|shot|beat|clip|seg|segment|debug|test|draft)\s*#?\d*\s*[:\-–—]?\s*/i,
  /^\s*\[\s*(?:hook|b-?roll|a-?roll|vo|sfx|todo|placeholder)\s*\]\s*/i,
  /\s*\(\s*(?:draft|temp|placeholder|test)\s*\)\s*$/i,
];

function normalizeGenre(genre) {
  return String(genre || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

function getPaidAiCapPct(genre) {
  const key = normalizeGenre(genre);
  if (!key) return null;
  if (Object.prototype.hasOwnProperty.call(PAID_AI_CAPS_PCT, key)) return PAID_AI_CAPS_PCT[key];
  if (key.includes('news') || key.includes('vlog') || key.includes('how_to') || key.includes('tutorial')) return 0;
  if (key.includes('review') || key.includes('explainer')) return 10;
  if (key.includes('doc')) return 15;
  if (key.includes('cinema') || key.includes('brand')) return 20;
  if (key.includes('affiliate')) return 25;
  if (key.includes('paid') || key.includes('ad')) return 30;
  return null;
}

/**
 * Removes internal debug/scene prefixes and collapses excess whitespace so
 * rendered HUD chapter headlines stay clean and viewer-ready.
 */
function sanitizeChapterHeadline(raw) {
  let out = String(raw || '').replace(/\s+/g, ' ').trim();
  for (const re of JUNK_HEADLINE_PATTERNS) {
    out = out.replace(re, '').trim();
  }
  if (out.length > 72) out = out.slice(0, 69).trimEnd() + '...';
  return out;
}

/**
 * On-screen badges and kickers only ever carry viewer-facing text.
 * Preset names, ids, pass counts and production notes are dropped.
 */
const INTERNAL_BADGE_PATTERNS = [
  /\b[ab][\s_-]?roll\b/i,
  /\b(?:debug|placeholder|todo|tbd|lorem|undefined|null|n\/a)\b/i,
  /\b(?:preset|template|hud|fallback|pipeline|render(?:er)?|ffmpeg|lufs|foley|code[\s-]?motion|auto[\s-]?detect|paid ai|safe zone|multi[\s-]?template)\b/i,
  /\b(?:scene|shot|beat|clip|seg|segment|slide)\s*#?\d+\b/i,
  /^\s*part\s*#?\d+\s*$/i,
  /^\s*(?:\d+\s*[·.:|-]\s*)?(?:scene|beat|shot|clip|segment|slide|hook|motion|standard|default|auto|custom|test|draft)\s*$/i,
  /\bhook\s*[·:-]?\s*\d+\s*[-–]\s*\d+\s*s\b/i,
  /\b\d+\s*s\s+cut\b/i,
  /\bshort\s*#\s*\d+\b/i,
  /\b(?:campaign cut|campaign brief|campaign host|studio brief|studio edition|audio to video|video studio|motion explainer)\b/i,
  /\b[a-z0-9]+_[a-z0-9_]+\b/i,
  /\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-/i,
  /\b[0-9a-f]{12,}\b/i,
  /\{[a-z_]+\}|<=\s*\d+\s*chars/i,
  /\b(?:9:16|16:9|1:1)\b/,
  /\bmaster\s*9:16\s*reel\b|\bvisual payoff\b|\bthe complication\b/i,
];

const labelKey = (v) => String(v || '').toLowerCase().replace(/[^a-z0-9]+/g, '');

function isInternalBadge(text, internalLabels = []) {
  const t = String(text || '').trim();
  if (!t) return true;
  if (INTERNAL_BADGE_PATTERNS.some((re) => re.test(t))) return true;
  // A bare count such as 7/7 is internal; "STEP 1 / 3" is viewer progress.
  if (/\d+\s*\/\s*\d+/.test(t) && !/\b(?:step|pillar|round|part|day|tip|lesson|chapter|act|level|rule|reason|way|myth|fact|question|pick)\s*#?\d+\s*\/\s*\d+/i.test(t)) return true;
  const key = labelKey(t);
  return (internalLabels || []).some((l) => {
    const k = labelKey(l);
    return k.length >= 4 && (key === k || (key.length >= 12 && k.startsWith(key)));
  });
}

// Callouts are short sentences, so only unmistakable production text is dropped.
const INTERNAL_CALLOUT_PATTERNS = [
  /\b[ab][\s_-]?roll\b/i,
  /\b(?:debug|placeholder|todo|tbd|lorem|undefined)\b/i,
  /\b(?:scene|beat|segment|slide)\s*#?\d+\b/i,
  /^\s*\d+\s*\/\s*\d+\s*$/,
  /\b[a-z0-9]+_[a-z0-9_]+\b/i,
  /\{[a-z_]+\}|<=\s*\d+\s*chars/i,
  /\b(?:code[\s-]?motion|foley|lufs|ffmpeg|paid ai)\b/i,
];

function isInternalCallout(text, internalLabels = []) {
  const t = String(text || '').trim();
  if (!t) return true;
  if (INTERNAL_CALLOUT_PATTERNS.some((re) => re.test(t))) return true;
  const key = labelKey(t);
  return (internalLabels || []).some((l) => { const k = labelKey(l); return k.length >= 4 && key === k; });
}

/**
 * Returns viewer-friendly badge text, or the fallback (default nothing).
 */
function sanitizeViewerBadge(raw, { internalLabels = [], fallback = '', max = 48, loose = false } = {}) {
  let out = String(raw == null ? '' : raw).replace(/\s+/g, ' ').trim();
  if (!out) return fallback;
  out = out.replace(/(^|·\s*)(HOOK|COLD OPEN|TITLE CARD|IN MEDIA RES|HERO PASS)(\s*$|:\s)/i, (m, pre, word, post) => pre + VIEWER_BEATS[word.toUpperCase()] + post);
  // Parenthetical production notes: "(7/7 ★ Standard)", "(0% Paid AI)", "(Step HUD)".
  const hadNote = /\([^)]*(?:\d+\s*\/\s*\d+|standard|hud|paid ai|safe|default|preset|draft|test|debug|no music|s\d)[^)]*\)?/i.test(out);
  if (hadNote) return fallback;
  out = out.replace(/^\s*\[\s*(?:hook|b-?roll|a-?roll|vo|sfx|todo|placeholder)\s*\]\s*/i, '');
  if (/^\s*(?:scene|shot|beat|clip|seg|segment|debug|test|draft)\s*#?\d+\s*[:\-–—·]/i.test(out)) {
    out = sanitizeChapterHeadline(out).replace(/^[·\s]+/, '');
  }
  out = out.replace(/\s*[·|—–-]\s*part\s*\d+\s*$/i, '').trim();
  if (loose ? isInternalCallout(out, internalLabels) : isInternalBadge(out, internalLabels)) return fallback;
  if (out.length > max) out = out.slice(0, max).trimEnd();
  return out;
}

const GENRE_KICKERS = Object.freeze({
  auto: '',
  cgi_medical_3d: 'Inside the Body',
  cgi_physics_3d: 'How It Works',
  motion_director: 'The Story',
  bible_story_3d: 'Bible Stories',
  car_edit_director: 'Car Culture',
  dossier_documentary: 'The Files',
  dark_archival_dossier: 'The Files',
  painterly_historical: 'History',
  european_painterly_doc: 'History',
  stylized_3d_doc: 'Documentary',
  nature_biology_cartoon: 'Nature',
  ocean_documentary: 'Deep Ocean',
  cinematic_remix_v2v: 'Cinema',
  stickman_documentary: 'Explained',
  clay_sculpting_asmr: 'ASMR',
  paper_cutout_fable: 'Fables',
  vehicle_stunt_physics: 'Stunts',
  felt_tales_plush: 'Story Time',
  reviews: 'Review',
  product_reviews: 'Review',
  documentary: 'Documentary',
  educational: 'Explained',
  educational_explainer: 'Explained',
  marketing: 'Spotlight',
  marketing_branded: 'Spotlight',
  affiliate: 'Top Pick',
  affiliate_direct_response: 'Top Pick',
  howto: 'How-To',
  howto_tutorial: 'How-To',
  news: 'Breaking News',
  breaking_news: 'Breaking News',
  cinema: 'Cinema',
  cinema_narrative: 'Cinema',
  vlog: 'Lifestyle',
  vlog_lifestyle: 'Lifestyle',
  advertising: 'Featured',
  advertising_paid_social: 'Featured',
  stylized_3d: 'Documentary',
  painterly: 'History',
  talking_head: 'Real Talk',
  podcast_edit: 'Podcast',
  viral_reel: 'Watch This',
  tutorial_edit: 'How-To',
  vlog_edit: 'Lifestyle',
  news_edit: 'News',
  sales_edit: 'Top Pick',
  cinematic_edit: 'The Story',
  faith_edit: 'Faith',
  fitness_edit: 'Fitness',
  podcast_clips: 'Podcast',
  viral_hooks: 'Watch This',
  education_clips: 'Explained',
  business_clips: 'Business',
  news_clips: 'News',
  sports_clips: 'Sports',
  gaming_clips: 'Gaming',
  comedy_clips: 'Comedy',
  sermon_clips: 'Faith',
  webinar_clips: 'Demo',
});

/** Production-structure beat names rewritten for viewers. */
const VIEWER_BEATS = Object.freeze({
  HOOK: 'WATCH THIS',
  'COLD OPEN': 'IT BEGINS',
  'TITLE CARD': 'THE END',
  'IN MEDIA RES': 'IN THE MIDDLE OF IT',
  'HERO PASS': 'THE HERO SHOT',
});

const GENRE_KICKER_HINTS = [
  [/news/, 'Breaking News'], [/review/, 'Review'], [/how_?to|tutorial|guide/, 'How-To'],
  [/doc/, 'Documentary'], [/educat|explain|learn/, 'Explained'], [/vlog|lifestyle/, 'Lifestyle'],
  [/podcast|interview/, 'Podcast'], [/music|song/, 'Music'], [/motivat|inspir/, 'Motivation'],
  [/comedy|humor|funny|meme/, 'Comedy'], [/histor/, 'History'], [/scien/, 'Science'],
  [/financ|money|invest/, 'Money'], [/fitness|health|wellness/, 'Wellness'], [/food|cook|recipe/, 'Food'],
  [/travel/, 'Travel'], [/sport/, 'Sports'], [/tech|saas|product/, 'Spotlight'],
  [/ad(?:vert|s\b)|paid|promo|market|brand|affiliat/, 'Featured'], [/cinema|film|story|narrat/, 'The Story'],
];

/**
 * Resolves one format beat into viewer-facing badge and callout text.
 * The preset's own label is never drawn.
 */
function viewerFormatBeat(beat, index, format = {}) {
  const b = beat || {};
  const internalLabels = [format.label, format.key, format.kind, format.hudKind].filter(Boolean);
  const kind = format.hudKind || format.kind || 'broll_grid';
  let badge = sanitizeViewerBadge(b.badge, { internalLabels, max: 30 });
  let callout = sanitizeViewerBadge(b.callout, { internalLabels, max: 44, loose: true });
  if (/part\s*\d+\s*$/i.test(String(b.callout || ''))) callout = '';
  if (!badge && kind !== 'broll_grid') {
    const defaults = Array.isArray(format.defaultBadges) ? format.defaultBadges : [];
    if (defaults.length) badge = sanitizeViewerBadge(defaults[index % defaults.length], { internalLabels, max: 30 });
  }
  if (!badge && callout) { badge = callout.slice(0, 30).trimEnd(); callout = ''; }
  return { badge, callout };
}

/** A short series kicker a viewer would recognise, never the preset's internal name. */
function viewerGenreKicker(genre) {
  if (!genre) return '';
  const g = typeof genre === 'string' ? { id: genre, label: genre } : genre;
  if (g.kicker) {
    const own = sanitizeViewerBadge(g.kicker, { max: 26 });
    if (own) return own;
  }
  // Explainer styles are visual treatments, not series a viewer would name.
  if (g.tab === 'explainer') return '';
  for (const id of [g.id, g.key, g.directorGenreId, g.presetId]) {
    const key = normalizeGenre(id);
    if (key && Object.prototype.hasOwnProperty.call(GENRE_KICKERS, key)) return GENRE_KICKERS[key];
  }
  const hay = normalizeGenre([g.id, g.key, g.label, g.name].filter(Boolean).join(' '));
  for (const [re, kicker] of GENRE_KICKER_HINTS) if (re.test(hay)) return kicker;
  const plain = String(g.label || g.name || '').replace(/\([^)]*\)?/g, '').split(/\s*[\/·|]\s*/)[0].trim();
  if (!plain || plain.split(/\s+/).length > 3) return '';
  return sanitizeViewerBadge(plain, { max: 26 });
}

/**
 * Lint an FFmpeg command line or filter_complex graph for known crash/hang bugs.
 */
function lintFfmpegGraph(input) {
  const text = Array.isArray(input) ? input.join(' ') : String(input || '');
  const violations = [];
  if (!text.trim()) return { ok: true, violations };

  // Law 1: Never pass -loop 1 into zoompan
  if (/-loop\s+1\b/i.test(text) && /\bzoompan\b/i.test(text)) {
    violations.push({
      code: 'FFMPEG_LOOP1_ZOOMPAN',
      severity: 'error',
      rule: 'Never pass -loop 1 into zoompan',
      fix: 'Remove -loop 1 and control output frames with zoompan=d=<frames>:s=<WxH>:fps=<fps>.',
    });
  }

  // Law 2: Always append format=yuv420p before hstack / vstack on EVERY stacked branch
  if (/\b[hv]stack\b/i.test(text)) {
    const branches = text.split(';').filter((seg) => seg.trim().length > 0);
    const stackSeg = branches.find((seg) => /\b[hv]stack\b/i.test(seg)) || text;
    const inputLabels = [...stackSeg.matchAll(/\[([^\]]+)\]/g)].map((m) => m[1]);
    if (!inputLabels.length) {
      if (!/format\s*=\s*yuv420p[^;]*\b[hv]stack\b/i.test(text)) {
        violations.push({
          code: 'FFMPEG_STACK_MISSING_YUV420P',
          severity: 'error',
          rule: 'Always append ,format=yuv420p before hstack/vstack',
          fix: 'Normalize every stacked input branch with ,setsar=1,format=yuv420p immediately before hstack or vstack.',
        });
      }
    } else {
      const missingLabels = inputLabels.filter((label) => {
        const producer = branches.find((seg) => seg.trimEnd().endsWith(`[${label}]`) && !/\b[hv]stack\b/i.test(seg));
        return producer && !/format\s*=\s*yuv420p/i.test(producer);
      });
      if (missingLabels.length > 0 || !/format\s*=\s*yuv420p/i.test(text)) {
        violations.push({
          code: 'FFMPEG_STACK_MISSING_YUV420P',
          severity: 'error',
          rule: 'Every input branch feeding hstack/vstack must include ,format=yuv420p',
          fix: `Add ,setsar=1,format=yuv420p to branch${missingLabels.length ? '(es): ' + missingLabels.join(', ') : 'es before hstack/vstack'}.`,
        });
      }
    }
  }

  // Law 3: Never use slow aevalsrc for background music
  if (/\baevalsrc\b/i.test(text)) {
    violations.push({
      code: 'FFMPEG_AEVALSRC_BGM',
      severity: 'error',
      rule: 'Never use aevalsrc for background music',
      fix: 'Use native sine + anoisesrc + amix + loudnorm (-14 LUFS) instead of aevalsrc.',
    });
  }

  return { ok: violations.every((v) => v.severity !== 'error'), violations };
}

/**
 * Lint a full video production spec before render dispatch.
 */
function lintVideoSpec(spec = {}) {
  const violations = [];
  const warnings = [];
  const genreKey = normalizeGenre(spec.genre || spec.genreId || '');
  const durationSec = Number(spec.durationSec ?? spec.duration ?? 0);
  const fps = Number(spec.fps ?? 0);
  const aspectRatio = String(spec.aspectRatio || '').trim();
  const paidAiPct = spec.paidAiPct != null ? Number(spec.paidAiPct) : null;
  const webImageCount = spec.webImageCount != null ? Number(spec.webImageCount) : null;

  // FFmpeg graph checks
  if (spec.ffmpegCommand || spec.filterComplex) {
    const graphResult = lintFfmpegGraph([spec.ffmpegCommand || '', spec.filterComplex || ''].filter(Boolean).join(' '));
    for (const v of graphResult.violations) violations.push(v);
  }

  // Per-genre Paid AI Cap
  const cap = getPaidAiCapPct(genreKey);
  if (cap !== null && paidAiPct !== null && Number.isFinite(paidAiPct) && paidAiPct > cap) {
    violations.push({
      code: 'PAID_AI_CAP_EXCEEDED',
      severity: 'error',
      rule: `Genre "${genreKey}" enforces Paid AI <= ${cap}%`,
      fix: `Reduce paid AI clips from ${paidAiPct}% to <= ${cap}% by routing more beats to Tier-1 stock or web imagery.`,
    });
  }

  // Clay Sculpting ASMR: no music allowed
  if (genreKey.includes('clay') && genreKey.includes('asmr') && spec.noMusic === false) {
    violations.push({
      code: 'CLAY_ASMR_NO_MUSIC',
      severity: 'error',
      rule: 'Clay Sculpting ASMR requires noMusic === true',
      fix: 'Disable background music and use procedural foley only.',
    });
  }

  // Felt Tales 7-Gate rules
  if (genreKey.includes('felt_tales') || genreKey.includes('needle_felted')) {
    if (aspectRatio && aspectRatio !== '9:16') {
      violations.push({
        code: 'FELT_TALES_ASPECT',
        severity: 'error',
        rule: 'Felt Tales 7-Gate requires 9:16 vertical aspect ratio',
        fix: 'Set aspectRatio to "9:16".',
      });
    }
    if (fps && fps !== 24) {
      violations.push({
        code: 'FELT_TALES_FPS',
        severity: 'error',
        rule: 'Felt Tales 7-Gate requires 24 fps',
        fix: 'Set fps to 24.',
      });
    }
    if (durationSec && (durationSec < 30 || durationSec > 48)) {
      violations.push({
        code: 'FELT_TALES_DURATION',
        severity: 'error',
        rule: 'Felt Tales 7-Gate requires duration between 30s and 48s',
        fix: 'Adjust durationSec into the 30–48 second range.',
      });
    }
    if (spec.hasText === true || spec.hasDialogue === true || spec.hasSubtitles === true) {
      violations.push({
        code: 'FELT_TALES_ZERO_TEXT',
        severity: 'error',
        rule: 'Felt Tales 7-Gate forbids text, dialogue, and subtitles',
        fix: 'Disable captions, title cards, subtitles, and spoken narration; keep 4-layer procedural audio only.',
      });
    }
    if (spec.continuityLock === false) {
      warnings.push({
        code: 'FELT_TALES_CONTINUITY_UNLOCKED',
        severity: 'warning',
        rule: 'Shot 1 visual continuity lock should remain enabled',
        fix: 'Attach Shot 1 as reference image for Shots 2–7.',
      });
    }
  }

  // Strict Rule: Every A-roll image created for the video must be intelligently animated
  const staticImageCount = spec.staticImageCount != null ? Number(spec.staticImageCount) : null;
  if (spec.aRollAnimated === false || (staticImageCount !== null && Number.isFinite(staticImageCount) && staticImageCount > 0)) {
    violations.push({
      code: 'AROLL_STATIC_IMAGE_FORBIDDEN',
      severity: 'error',
      rule: 'All A-rolls must intelligently animate every image created for the video',
      fix: 'Route every generated frame through buildAiFramesBackdrop() using the 6-mode camera rig (no static/frozen stills, no -loop 1 into zoompan).',
    });
  }

  // Non-A-Roll live internet image diversity warning
  if (webImageCount !== null && Number.isFinite(webImageCount) && webImageCount < 3) {
    warnings.push({
      code: 'LOW_WEB_IMAGE_DIVERSITY',
      severity: 'warning',
      rule: 'Target at least 3 distinct live web/stock images per non-A-roll video',
      fix: 'Add more verified stock/web frames to prevent slideshow repetition.',
    });
  }

  // Chapter headline check
  if (typeof spec.chapterHeadline === 'string' && spec.chapterHeadline.trim()) {
    const cleaned = sanitizeChapterHeadline(spec.chapterHeadline);
    if (cleaned !== spec.chapterHeadline.trim()) {
      warnings.push({
        code: 'HEADLINE_SANITIZED',
        severity: 'warning',
        rule: 'Chapter headline contained debug/scene prefix or excess length',
        fix: `Use sanitized headline: "${cleaned}"`,
        sanitizedHeadline: cleaned,
      });
    }
  }

  // Face-safe overlays
  if (Array.isArray(spec.faceBoxes) && Array.isArray(spec.overlays)) {
    const { intersects, padFace } = require('./videoSafety/faceSafeLayout');
    const fw = Number(spec.width) || 1080;
    const fh = Number(spec.height) || 1920;
    const faces = spec.faceBoxes.map((f) => padFace(f, fw, fh));
    spec.overlays.forEach((o, i) => {
      if (faces.some((f) => intersects(o, f))) {
        violations.push({
          code: 'OVERLAY_OVER_FACE',
          severity: 'error',
          rule: 'Text, captions, logos and graphics must never cover a face',
          fix: `Move or drop overlay ${o.label || i + 1} using the face-safe layout.`,
        });
      }
    });
  }

  // Topic relevance
  if (Array.isArray(spec.scenes) && spec.topic) {
    const relevance = require('./videoSafety/topicRelevance');
    spec.scenes.forEach((sc, i) => {
      if (!sc || !sc.media) return;
      const r = relevance.scoreCandidate(sc.media, relevance.buildContext({ topic: spec.topic, keywords: spec.keywords || [], script: spec.script || '', scene: sc.text || '', query: sc.query || '' }));
      if (!r.relevant) {
        violations.push({
          code: 'OFF_TOPIC_VISUAL',
          severity: 'error',
          rule: `Scene ${i + 1} visual is not relevant to the topic (${r.reason})`,
          fix: 'Re-pick or regenerate the visual from the topic and scene sentence.',
        });
      }
    });
  }

  return {
    ok: violations.length === 0,
    genre: genreKey || null,
    paidAiCapPct: cap,
    violations,
    warnings,
    sanitizedHeadline: typeof spec.chapterHeadline === 'string' ? sanitizeChapterHeadline(spec.chapterHeadline) : null,
  };
}

/**
 * Deterministic root-cause diagnosis for common FFmpeg, API failover, and JSON errors.
 * Returns null if the message does not match a known production signature.
 */
function diagnoseRenderOrProviderError(errorMessage = '') {
  const msg = String(errorMessage || '').trim();
  if (!msg) return null;

  if (/\bzoompan\b/i.test(msg) && (/\bloop\b/i.test(msg) || /out of memory|oom|timed? ?out|killed/i.test(msg))) {
    return {
      code: 'FFMPEG_LOOP1_ZOOMPAN',
      category: 'ffmpeg_render',
      severity: 'high',
      title: 'Render stalled or ran out of memory on zoompan',
      rootCause: 'A still image was likely fed into zoompan with -loop 1 enabled.',
      fix: 'Remove -loop 1 and specify frame count inside zoompan=d=<frames>:s=<WxH>:fps=<fps>.',
      selfHealAction: 'requeue_with_safe_zoompan_preset',
    };
  }

  if (/\b[hv]stack\b/i.test(msg) || (/pixel format|mismatch|green bar/i.test(msg) && /stack|split/i.test(msg))) {
    return {
      code: 'FFMPEG_STACK_MISSING_YUV420P',
      category: 'ffmpeg_render',
      severity: 'medium',
      title: 'Split-screen stack failed due to pixel-format mismatch',
      rootCause: 'Inputs passed into hstack/vstack did not share a normalized yuv420p format.',
      fix: 'Append ,setsar=1,format=yuv420p to every branch before hstack or vstack.',
      selfHealAction: 'normalize_yuv420p_and_retry',
    };
  }

  if (/\baevalsrc\b/i.test(msg)) {
    return {
      code: 'FFMPEG_AEVALSRC_BGM',
      category: 'ffmpeg_render',
      severity: 'medium',
      title: 'Slow procedural music synthesis filter detected',
      rootCause: 'aevalsrc causes heavy CPU load and async render timeouts.',
      fix: 'Replace aevalsrc with native sine + anoisesrc + amix + loudnorm (-14 LUFS).',
      selfHealAction: 'switch_to_native_audio_bed',
    };
  }

  if (/\b429\b|quota\s*exceeded|rate[- ]?limit|resource_exhausted/i.test(msg)) {
    return {
      code: 'PROVIDER_QUOTA_429',
      category: 'ai_failover',
      severity: 'medium',
      title: 'Primary AI tier hit quota/rate limit (429)',
      rootCause: 'Upstream provider temporarily throttled or exhausted quota.',
      fix: 'Automatic failover routes the request to the Secondary Direct Tier or Dedicated B-Roll Tier. Check key health in Admin if repeated.',
      selfHealAction: 'failover_to_next_healthy_tier',
    };
  }

  if (/\b401\b|expired_access_token|invalid\s+api\s+key|unauthenticated/i.test(msg)) {
    return {
      code: 'PROVIDER_AUTH_401',
      category: 'auth_oauth',
      severity: 'high',
      title: 'Credential expired or rejected (401)',
      rootCause: 'An OAuth access token expired or an API key needs refresh/rotation.',
      fix: 'Run token refresh (or reconnect in Integrations). For multi-channel posting, Standing Rule 6 automatically activates Signed-In Browser Backup.',
      selfHealAction: 'trigger_oauth_refresh_or_browser_backup',
    };
  }

  if (/parsejsonfromai|unexpected token.*json|json\.parse|invalid json response/i.test(msg)) {
    return {
      code: 'AI_JSON_PARSE_FAILURE',
      category: 'ai_failover',
      severity: 'medium',
      title: 'Structured JSON script parse failed',
      rootCause: 'The model returned prose or markdown instead of strict JSON.',
      fix: 'Ensure jsonMode is enabled on the LLM call and verify parseJsonFromAi is exported cleanly; retry through the next failover tier.',
      selfHealAction: 'retry_with_strict_json_mode',
    };
  }

  if (/\b504\b|etimedout|request\s*timed?\s*out|taking longer than expected/i.test(msg)) {
    return {
      code: 'UPSTREAM_TIMEOUT_504',
      category: 'ai_failover',
      severity: 'medium',
      title: 'Upstream request or render timed out',
      rootCause: 'A generation or render step exceeded its bounded wait window.',
      fix: 'Check Recent Videos / job status first (the worker may still finish cleanly). If repeated, lower scene count or retry on the next healthy tier.',
      selfHealAction: 'poll_async_job_then_failover',
    };
  }

  return null;
}

module.exports = {
  PAID_AI_CAPS_PCT,
  normalizeGenre,
  getPaidAiCapPct,
  sanitizeChapterHeadline,
  sanitizeViewerBadge,
  isInternalBadge,
  viewerGenreKicker,
  viewerFormatBeat,
  lintFfmpegGraph,
  lintVideoSpec,
  diagnoseRenderOrProviderError,
};
