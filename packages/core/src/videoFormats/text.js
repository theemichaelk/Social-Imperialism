'use strict';

/** Fast JSON text generation for format planning, falling back to the genre text chain. */
const cfg = require('../videoMedia/config');

const cooldown = new Map();

async function formatText(opts) {
  const fallback = () => require('../videoGenres/director').generateGenreText(opts);
  if (process.env.NODE_TEST_CONTEXT || process.env.SI_VIDEO_PREFER_CLI === '1') return fallback();
  const keys = cfg.providerKeys('image_broll');
  const models = [...new Set([process.env.SI_FORMAT_TEXT_MODEL, 'gemini-3.5-flash-lite', 'gemini-3.1-flash-lite', 'gemini-3-flash-preview'].filter(Boolean))];
  for (const model of models) {
    for (const key of keys) {
      const id = model + '|' + key;
      if ((cooldown.get(id) || 0) > Date.now()) continue;
      try {
        const r = await fetch('https://generativelanguage.googleapis.com/v1beta/models/' + model + ':generateContent', {
          method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
          body: JSON.stringify({
            contents: [{ role: 'user', parts: [{ text: opts.prompt }] }],
            ...(opts.systemInstruction ? { systemInstruction: { parts: [{ text: opts.systemInstruction }] } } : {}),
            generationConfig: { temperature: opts.temperature ?? 0.65, responseMimeType: 'application/json' },
          }),
          signal: AbortSignal.timeout(30000),
        });
        if (!r.ok) { cooldown.set(id, Date.now() + 5 * 60000); continue; }
        const d = await r.json();
        const text = ((d.candidates || [])[0]?.content?.parts || []).filter((p) => !p.thought).map((p) => p.text || '').join('').trim();
        if (text) return { text, model, provider: 'gemini' };
      } catch { cooldown.set(id, Date.now() + 2 * 60000); }
    }
  }
  return fallback();
}

module.exports = { formatText };
