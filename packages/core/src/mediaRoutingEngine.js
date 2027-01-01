'use strict';

/**
 * Zero-Cost-First Media Router + Genre Director Blueprints catalog.
 *
 * Tier 1: Org Content Library / free stock (0 credits)
 * Tier 2: Programmatic motion, overlays & brand layouts (0 credits)
 * Tier 3: Credit-metered AI clips / images (reserved for hero shots)
 *
 * Returns an itemised routing manifest with the estimated credits and the credits saved
 * versus generating every shot with paid AI. All labels are white-labeled.
 */

const ledger = require('./creditLedgerEngine');

const MEDIA_TIERS = Object.freeze([
  Object.freeze({ tier: 1, id: 'library_stock', label: 'Content Library & Free Stock', credits: 0 }),
  Object.freeze({ tier: 2, id: 'programmatic', label: 'Programmatic Motion & Brand Overlays', credits: 0 }),
  Object.freeze({ tier: 3, id: 'ai_generated', label: 'Imperial AI Generated Clip', credits: null }),
]);

const GENRE_BLUEPRINTS = Object.freeze([
  { id: 'stylized_3d_doc', label: 'Stylized 3D Documentary', aspectRatio: '16:9', pacing: 'measured', beats: ['Cold-open question', 'Origin & context', 'Turning point', 'Reveal', 'Takeaway & CTA'], visualStyle: 'Soft-lit 3D scenes, slow dolly moves, clean lower thirds' },
  { id: 'painterly_historical', label: 'Painterly Historical', aspectRatio: '16:9', pacing: 'slow', beats: ['Era-setting tableau', 'Key figure', 'Conflict', 'Legacy'], visualStyle: 'Oil-paint textures, parallax pans, parchment captions' },
  { id: 'archival_dossier', label: 'Archival Dossier', aspectRatio: '9:16', pacing: 'brisk', beats: ['Case file hook', 'Evidence board', 'Contradiction', 'Verdict'], visualStyle: 'Typewriter captions, redacted documents, grain overlays' },
  { id: 'car_edit', label: 'Automotive Edit', aspectRatio: '9:16', pacing: 'fast', beats: ['Engine-note hook', 'Detail montage', 'Speed ramp', 'Badge reveal'], visualStyle: 'Beat-synced cuts, speed ramps, reflective close-ups' },
  { id: 'editorial_motion_collage', label: 'Editorial Motion Collage', aspectRatio: '4:5', pacing: 'brisk', beats: ['Headline slam', 'Cut-out collage', 'Stat callout', 'CTA card'], visualStyle: 'Magazine cut-outs, bold typography, paper textures' },
  { id: 'plush_felt_tales', label: 'Plush & Felt Tales', aspectRatio: '9:16', pacing: 'gentle', beats: ['Storybook open', 'Character intro', 'Gentle problem', 'Warm resolution'], visualStyle: 'Felt textures, stop-motion feel, soft pastel palette' },
  { id: 'kinetic_explainer', label: 'Kinetic Explainer', aspectRatio: '9:16', pacing: 'brisk', beats: ['Problem hook', 'Three steps', 'Proof', 'CTA'], visualStyle: 'Kinetic captions, icon animation, brand palette' },
  { id: 'specialty_genre', label: 'Specialty Genre (Custom)', aspectRatio: '9:16', pacing: 'measured', beats: ['Hook', 'Build', 'Payoff', 'CTA'], visualStyle: 'Custom brand-directed look' },
]);

function costOf(feature, fallback) {
  const c = ledger.FEATURE_CREDIT_COSTS && ledger.FEATURE_CREDIT_COSTS[feature];
  return Number.isFinite(c) ? c : fallback;
}

function findGenreBlueprint(id) {
  const key = String(id || '').toLowerCase();
  return GENRE_BLUEPRINTS.find((g) => g.id === key) || null;
}

function normalizeShot(shot, index) {
  const s = typeof shot === 'string' ? { description: shot } : (shot || {});
  const role = ['hero', 'broll', 'overlay', 'title', 'cta'].includes(String(s.role || '').toLowerCase())
    ? String(s.role).toLowerCase()
    : (index === 0 ? 'hero' : 'broll');
  return {
    index,
    role,
    description: String(s.description || s.text || 'Shot ' + (index + 1)).slice(0, 300),
    keywords: Array.isArray(s.keywords) ? s.keywords.map(String).slice(0, 8) : [],
    durationSec: Math.max(1, Math.min(60, Number(s.durationSec) || 4)),
  };
}

function tokens(text) {
  return new Set(String(text || '').toLowerCase().split(/[^a-z0-9]+/).filter((t) => t.length > 2));
}

function bestLibraryMatch(shot, library) {
  const want = tokens(shot.description + ' ' + shot.keywords.join(' '));
  let best = null;
  let bestScore = 0;
  for (const asset of library) {
    const have = tokens([asset.name, ...(Array.isArray(asset.tags) ? asset.tags : [])].join(' '));
    let score = 0;
    for (const t of want) if (have.has(t)) score += 1;
    if (score > bestScore) { bestScore = score; best = asset; }
  }
  return bestScore > 0 ? best : null;
}

/**
 * @param {object} input
 * @param {Array} input.shots            [{ description, role, keywords, durationSec }]
 * @param {Array} input.libraryAssets    Org MediaAsset rows ({ id, name, tags, assetType, url })
 * @param {string} input.genreId
 * @param {boolean} input.allowPaidAi    default true
 * @param {number} input.maxPaidShots    cap on tier-3 shots (default: hero shots only)
 */
function buildMediaRoutingManifest(input = {}) {
  let shots = (Array.isArray(input.shots) ? input.shots : []).slice(0, 40).map(normalizeShot);
  const genre = findGenreBlueprint(input.genreId);
  if (!shots.length && genre) {
    shots = genre.beats.map((b, i) => normalizeShot({ description: b, role: i === 0 ? 'hero' : 'broll' }, i));
  }
  const library = (Array.isArray(input.libraryAssets) ? input.libraryAssets : []).map((a) => ({
    ...a,
    tags: Array.isArray(a.tags) ? a.tags : (() => { try { return JSON.parse(a.tags || '[]'); } catch { return []; } })(),
  }));
  const allowPaidAi = input.allowPaidAi !== false;
  const aiClipCost = costOf('ai_video_generation', 20);
  const aiImageCost = 3;
  let paidUsed = 0;
  const maxPaid = Number.isFinite(Number(input.maxPaidShots)) ? Math.max(0, Number(input.maxPaidShots)) : Infinity;

  const items = shots.map((shot) => {
    const match = bestLibraryMatch(shot, library);
    if (match) {
      return { ...shot, tier: 1, tierLabel: MEDIA_TIERS[0].label, source: 'library', assetId: match.id, assetUrl: match.url || null, credits: 0 };
    }
    if (shot.role === 'overlay' || shot.role === 'title' || shot.role === 'cta') {
      return { ...shot, tier: 2, tierLabel: MEDIA_TIERS[1].label, source: 'programmatic', assetId: null, credits: 0 };
    }
    if (shot.role === 'hero' && allowPaidAi && paidUsed < maxPaid) {
      paidUsed += 1;
      return { ...shot, tier: 3, tierLabel: MEDIA_TIERS[2].label, source: 'ai_clip', assetId: null, credits: aiClipCost };
    }
    if (library.length && shot.role !== 'hero') {
      // Fall back to any library asset before paying for B-roll.
      const fallback = library[shot.index % library.length];
      return { ...shot, tier: 1, tierLabel: MEDIA_TIERS[0].label, source: 'library_fallback', assetId: fallback.id, assetUrl: fallback.url || null, credits: 0 };
    }
    return { ...shot, tier: 2, tierLabel: MEDIA_TIERS[1].label, source: 'stock_or_programmatic', assetId: null, credits: 0 };
  });

  const estimatedCredits = items.reduce((n, i) => n + i.credits, 0);
  const allPaidCredits = items.length * aiClipCost;
  return {
    genre: genre ? { id: genre.id, label: genre.label, aspectRatio: genre.aspectRatio, pacing: genre.pacing } : null,
    tiers: MEDIA_TIERS.map((t) => ({ ...t, credits: t.tier === 3 ? aiClipCost : 0 })),
    items,
    summary: {
      shots: items.length,
      tier1: items.filter((i) => i.tier === 1).length,
      tier2: items.filter((i) => i.tier === 2).length,
      tier3: items.filter((i) => i.tier === 3).length,
      estimatedCredits,
      allAiCredits: allPaidCredits,
      creditsSaved: Math.max(0, allPaidCredits - estimatedCredits),
      aiImageCredits: aiImageCost,
    },
  };
}


const PLATFORM_LINT_SPECS = Object.freeze({
  tiktok: Object.freeze({ id: 'tiktok', label: 'TikTok', aspectRatios: ['9:16'], minSec: 5, maxSec: 180, idealMaxSec: 60, maxCaptionChars: 2200, hookWindowSec: 3, safeZoneTopPct: 12, safeZoneBottomPct: 20 }),
  reels: Object.freeze({ id: 'reels', label: 'Instagram Reels', aspectRatios: ['9:16'], minSec: 5, maxSec: 90, idealMaxSec: 45, maxCaptionChars: 2200, hookWindowSec: 3, safeZoneTopPct: 14, safeZoneBottomPct: 22 }),
  shorts: Object.freeze({ id: 'shorts', label: 'YouTube Shorts', aspectRatios: ['9:16'], minSec: 5, maxSec: 60, idealMaxSec: 58, maxCaptionChars: 100, hookWindowSec: 2, safeZoneTopPct: 12, safeZoneBottomPct: 18 }),
  youtube: Object.freeze({ id: 'youtube', label: 'YouTube', aspectRatios: ['16:9'], minSec: 30, maxSec: 3600, idealMaxSec: 720, maxCaptionChars: 5000, hookWindowSec: 8, safeZoneTopPct: 6, safeZoneBottomPct: 10 }),
  linkedin: Object.freeze({ id: 'linkedin', label: 'LinkedIn', aspectRatios: ['16:9', '1:1', '4:5', '9:16'], minSec: 10, maxSec: 600, idealMaxSec: 120, maxCaptionChars: 3000, hookWindowSec: 4, safeZoneTopPct: 8, safeZoneBottomPct: 12 }),
  x: Object.freeze({ id: 'x', label: 'X', aspectRatios: ['16:9', '1:1', '9:16'], minSec: 3, maxSec: 140, idealMaxSec: 45, maxCaptionChars: 280, hookWindowSec: 2, safeZoneTopPct: 6, safeZoneBottomPct: 10 }),
  facebook: Object.freeze({ id: 'facebook', label: 'Facebook Reels & Video', aspectRatios: ['9:16', '4:5', '16:9', '1:1'], minSec: 5, maxSec: 240, idealMaxSec: 60, maxCaptionChars: 2200, hookWindowSec: 3, safeZoneTopPct: 12, safeZoneBottomPct: 18 }),
});

function lintVideoForPlatforms(input = {}) {
  const aspectRatio = String(input.aspectRatio || '9:16').trim();
  const durationSec = Math.max(1, Number(input.durationSec) || 30);
  const caption = String(input.caption || input.script || '').trim();
  const hookSec = Math.max(0, Number(input.hookSec != null ? input.hookSec : 2.5));
  const hasCaptions = input.hasCaptions !== false;
  const hasAudio = input.hasAudio !== false;
  const hasCta = input.hasCta !== undefined ? Boolean(input.hasCta) : /comment|follow|link|bio|subscribe|save|share|click|dm|visit/i.test(caption);
  const safeZonesChecked = input.safeZonesChecked !== false;
  const requested = Array.isArray(input.platforms) && input.platforms.length
    ? input.platforms.map((p) => String(p).toLowerCase()).filter((p) => PLATFORM_LINT_SPECS[p])
    : Object.keys(PLATFORM_LINT_SPECS);
  const platforms = requested.length ? requested : Object.keys(PLATFORM_LINT_SPECS);

  const results = platforms.map((pid) => {
    const spec = PLATFORM_LINT_SPECS[pid];
    const checks = [];
    const autofixes = [];

    const aspectOk = spec.aspectRatios.includes(aspectRatio);
    checks.push({
      id: 'aspect_ratio',
      label: 'Aspect ratio',
      status: aspectOk ? 'pass' : 'fail',
      detail: aspectOk ? aspectRatio + ' matches ' + spec.label : aspectRatio + ' is not native for ' + spec.label + ' (expected ' + spec.aspectRatios.join(' or ') + ')',
    });
    if (!aspectOk) autofixes.push({ id: 'fix_aspect_' + pid, label: 'Switch to ' + spec.aspectRatios[0], patch: { aspectRatio: spec.aspectRatios[0] } });

    let durStatus = 'pass';
    let durDetail = durationSec + 's is within ' + spec.label + ' sweet spot (<= ' + spec.idealMaxSec + 's)';
    if (durationSec > spec.maxSec || durationSec < spec.minSec) {
      durStatus = 'fail';
      durDetail = durationSec + 's is outside ' + spec.label + ' bounds (' + spec.minSec + 's-' + spec.maxSec + 's)';
      autofixes.push({ id: 'fix_dur_' + pid, label: 'Trim to ' + Math.min(spec.idealMaxSec, spec.maxSec) + 's', patch: { durationSec: Math.min(spec.idealMaxSec, spec.maxSec) } });
    } else if (durationSec > spec.idealMaxSec) {
      durStatus = 'warn';
      durDetail = durationSec + 's is valid, but <= ' + spec.idealMaxSec + 's retains more viewers on ' + spec.label;
      autofixes.push({ id: 'fix_dur_' + pid, label: 'Tighten to ' + spec.idealMaxSec + 's', patch: { durationSec: spec.idealMaxSec } });
    }
    checks.push({ id: 'duration', label: 'Duration', status: durStatus, detail: durDetail });

    const hookOk = hookSec <= spec.hookWindowSec;
    checks.push({
      id: 'hook_timing',
      label: 'Opening hook timing',
      status: hookOk ? 'pass' : 'warn',
      detail: hookOk ? 'Hook lands within ' + spec.hookWindowSec + 's' : 'Hook lands at ' + hookSec + 's; aim for <= ' + spec.hookWindowSec + 's',
    });
    if (!hookOk) autofixes.push({ id: 'fix_hook_' + pid, label: 'Pull hook to ' + spec.hookWindowSec + 's', patch: { hookSec: spec.hookWindowSec } });

    const capLen = caption.length;
    const capOk = capLen <= spec.maxCaptionChars;
    checks.push({
      id: 'caption_density',
      label: 'Caption & subtitle density',
      status: !hasCaptions ? 'warn' : (capOk ? 'pass' : 'fail'),
      detail: !hasCaptions ? 'Enable burned-in or SRT captions for mute-first viewers' : (capOk ? capLen + '/' + spec.maxCaptionChars + ' chars' : 'Caption exceeds ' + spec.maxCaptionChars + ' chars (' + capLen + ')'),
    });
    if (!hasCaptions) autofixes.push({ id: 'fix_captions_' + pid, label: 'Enable captions', patch: { hasCaptions: true } });

    checks.push({
      id: 'safe_zones',
      label: 'UI safe zones',
      status: safeZonesChecked ? 'pass' : 'warn',
      detail: 'Keep text clear of top ' + spec.safeZoneTopPct + '% and bottom ' + spec.safeZoneBottomPct + '% overlays',
    });
    if (!safeZonesChecked) autofixes.push({ id: 'fix_safe_' + pid, label: 'Apply safe-zone margins', patch: { safeZonesChecked: true } });

    checks.push({
      id: 'audio_cta',
      label: 'Audio & CTA',
      status: hasAudio && hasCta ? 'pass' : (hasAudio ? 'warn' : 'fail'),
      detail: !hasAudio ? 'No audio track detected' : (hasCta ? 'Audio and clear CTA detected' : 'Add a clear closing CTA for ' + spec.label),
    });

    const fails = checks.filter((c) => c.status === 'fail').length;
    const warns = checks.filter((c) => c.status === 'warn').length;
    const score = Math.max(0, 100 - fails * 28 - warns * 10);
    return {
      platform: pid,
      label: spec.label,
      status: fails > 0 ? 'fail' : (warns > 0 ? 'warn' : 'pass'),
      score,
      checks,
      autofixes,
    };
  });

  const avgScore = results.length ? Math.round(results.reduce((s, r) => s + r.score, 0) / results.length) : 100;
  return {
    overallScore: avgScore,
    passCount: results.filter((r) => r.status === 'pass').length,
    warnCount: results.filter((r) => r.status === 'warn').length,
    failCount: results.filter((r) => r.status === 'fail').length,
    platforms: results,
  };
}

module.exports = {
  PLATFORM_LINT_SPECS,
  lintVideoForPlatforms, MEDIA_TIERS, GENRE_BLUEPRINTS, findGenreBlueprint, buildMediaRoutingManifest };
