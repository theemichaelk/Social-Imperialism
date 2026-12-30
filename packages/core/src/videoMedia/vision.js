'use strict';

/** Optional visual relevance check: one sampled frame per candidate, scored by Gemini. */
const cfg = require('./config');
const { sampleFrame } = require('./clips');

const deadModels = new Set();

function createVisionChecker({ key, bin, settings, fetchImpl, env = process.env, logger, frameSampler } = {}) {
  const enabled = !!key && cfg.flag('SI_VIDEO_VISION_CHECK', true, env) && settings.visionMaxCalls > 0;
  let calls = 0;
  const doFetch = fetchImpl || global.fetch;
  const models = [...new Set([env.SI_VIDEO_VISION_MODEL, fetchImpl ? null : 'gemini-3.5-flash-lite', fetchImpl ? null : 'gemini-3.1-flash-lite', 'gemini-flash-latest'].filter(Boolean))];
  const keys = [...new Set([key, ...(fetchImpl ? [] : cfg.providerKeys('image_broll', env))].filter(Boolean))];
  let failures = 0;
  const ask = async (body) => {
    for (const model of models) {
      if (deadModels.has(model)) continue;
      for (const k of keys) {
        const res = await doFetch('https://generativelanguage.googleapis.com/v1beta/models/' + model + ':generateContent', {
          method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': k }, body, signal: AbortSignal.timeout(15000),
        });
        if (res.ok) return res;
        if (res.status === 404) { deadModels.add(model); break; }
        if (![401, 403, 429].includes(res.status)) break;
      }
    }
    return null;
  };
  return {
    enabled,
    calls: () => calls,
    async check(file, { topic, scene }) {
      if (!enabled || calls >= settings.visionMaxCalls || failures >= 3) return null;
      calls += 1;
      try {
        const frame = await (frameSampler || sampleFrame)(bin, file);
        if (!frame) return null;
        const text = 'This frame is a candidate shot for a video about "' + topic + '". Scene: "' + String(scene || topic).slice(0, 300) + '". '
          + 'Score how well the picture shows the topic or scene from 0 to 1. Return JSON {"score": number, "reason": "short reason"}.';
        const res = await ask(JSON.stringify({
            contents: [{ role: 'user', parts: [{ inlineData: { mimeType: 'image/jpeg', data: frame.toString('base64') } }, { text }] }],
            generationConfig: { temperature: 0, responseMimeType: 'application/json' },
        }));
        if (!res) { failures += 1; return null; }
        failures = 0;
        const data = await res.json();
        const raw = ((data.candidates || [])[0]?.content?.parts || []).map((p) => p.text || '').join('');
        const parsed = JSON.parse(raw.slice(raw.indexOf('{'), raw.lastIndexOf('}') + 1));
        const score = Number(parsed.score);
        if (!Number.isFinite(score)) return null;
        const s = Math.max(0, Math.min(1, score));
        return { score: s, relevant: s >= settings.visionThreshold, reason: String(parsed.reason || '').slice(0, 120) };
      } catch (e) {
        failures += 1;
        if (logger) logger.log('vision_check_skipped', { error: String(e && e.message).slice(0, 80) });
        return null;
      }
    },
  };
}

module.exports = { createVisionChecker };
