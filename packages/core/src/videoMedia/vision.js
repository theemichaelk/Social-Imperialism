'use strict';

/** Optional visual relevance check: one sampled frame per candidate, scored by Gemini. */
const cfg = require('./config');
const { sampleFrame } = require('./clips');

function createVisionChecker({ key, bin, settings, fetchImpl, env = process.env, logger, frameSampler } = {}) {
  const enabled = !!key && cfg.flag('SI_VIDEO_VISION_CHECK', true, env) && settings.visionMaxCalls > 0;
  let calls = 0;
  const doFetch = fetchImpl || global.fetch;
  const model = env.SI_VIDEO_VISION_MODEL || 'gemini-flash-latest';
  return {
    enabled,
    calls: () => calls,
    async check(file, { topic, scene }) {
      if (!enabled || calls >= settings.visionMaxCalls) return null;
      calls += 1;
      try {
        const frame = await (frameSampler || sampleFrame)(bin, file);
        if (!frame) return null;
        const text = 'This frame is a candidate shot for a video about "' + topic + '". Scene: "' + String(scene || topic).slice(0, 300) + '". '
          + 'Score how well the picture shows the topic or scene from 0 to 1. Return JSON {"score": number, "reason": "short reason"}.';
        const res = await doFetch('https://generativelanguage.googleapis.com/v1beta/models/' + model + ':generateContent', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
          body: JSON.stringify({
            contents: [{ role: 'user', parts: [{ inlineData: { mimeType: 'image/jpeg', data: frame.toString('base64') } }, { text }] }],
            generationConfig: { temperature: 0, responseMimeType: 'application/json' },
          }),
          signal: AbortSignal.timeout(15000),
        });
        if (!res.ok) return null;
        const data = await res.json();
        const raw = ((data.candidates || [])[0]?.content?.parts || []).map((p) => p.text || '').join('');
        const parsed = JSON.parse(raw.slice(raw.indexOf('{'), raw.lastIndexOf('}') + 1));
        const score = Number(parsed.score);
        if (!Number.isFinite(score)) return null;
        const s = Math.max(0, Math.min(1, score));
        return { score: s, relevant: s >= settings.visionThreshold, reason: String(parsed.reason || '').slice(0, 120) };
      } catch (e) {
        if (logger) logger.log('vision_check_skipped', { error: String(e && e.message).slice(0, 80) });
        return null;
      }
    },
  };
}

module.exports = { createVisionChecker };
