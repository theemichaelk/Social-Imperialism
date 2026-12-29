'use strict';

/**
 * Shared switches and decision logging for face-safe overlays and topic-relevant visuals.
 * Both rules are ON by default. Turn off with SI_FACE_SAFE_OVERLAYS=0 or SI_VIDEO_TOPIC_RELEVANCE=0,
 * or per render with { faceSafeOverlays: false } / { topicRelevance: false }.
 */

const FACE_SAFE_PROMPT = 'leave clear space for captions; no text over faces';

function envFlag(name, fallback = true) {
  const raw = process.env[name];
  if (raw == null || String(raw).trim() === '') return fallback;
  return !/^(0|false|off|no|disabled)$/i.test(String(raw).trim());
}

function resolveFlag(value, name) {
  if (value === false || value === 0) return false;
  if (value === true || value === 1) return true;
  if (typeof value === 'string' && value.trim()) return !/^(0|false|off|no|disabled)$/i.test(value.trim());
  return envFlag(name, true);
}

function isFaceSafeEnabled(value) {
  return resolveFlag(value, 'SI_FACE_SAFE_OVERLAYS');
}

function isRelevanceEnabled(value) {
  return resolveFlag(value, 'SI_VIDEO_TOPIC_RELEVANCE');
}

function relevanceThreshold(value) {
  const n = Number(value ?? process.env.SI_VIDEO_RELEVANCE_THRESHOLD);
  return Number.isFinite(n) && n > 0 && n <= 1 ? n : 0.3;
}

function createDecisionLog(channel, { silent = false } = {}) {
  const entries = [];
  return {
    entries,
    log(event, detail = {}) {
      const entry = { ...detail, event, loggedAt: new Date().toISOString() };
      entries.push(entry);
      if (!silent && envFlag('SI_VIDEO_SAFETY_LOG', true)) {
        try { console.info('[si-' + channel + '] ' + event + ' ' + JSON.stringify(detail)); } catch { /* ignore */ }
      }
      return entry;
    },
  };
}

function withFaceSafePrompt(prompt, { enabled, maxLength = 0 } = {}) {
  const text = String(prompt || '').trim();
  if (!text || !isFaceSafeEnabled(enabled)) return maxLength ? text.slice(0, maxLength) : text;
  if (text.toLowerCase().includes(FACE_SAFE_PROMPT)) return maxLength ? text.slice(0, maxLength) : text;
  const suffix = '. ' + FACE_SAFE_PROMPT + '.';
  const base = maxLength ? text.slice(0, Math.max(0, maxLength - suffix.length)) : text;
  return base.replace(/[.\s]+$/, '') + suffix;
}

module.exports = {
  FACE_SAFE_PROMPT,
  envFlag,
  isFaceSafeEnabled,
  isRelevanceEnabled,
  relevanceThreshold,
  createDecisionLog,
  withFaceSafePrompt,
};
