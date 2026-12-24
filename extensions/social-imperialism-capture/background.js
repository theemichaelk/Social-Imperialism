/**
 * Social Imperialism Capture — MV3 background worker.
 * Stores settings, keeps capture history, and posts captures to the SI API.
 */
const DEFAULTS = {
  apiBase: 'https://socialimperialism.com',
  apiKey: '',
  inboundWebhookUrl: '',
  inboundWebhookSecret: '',
  autoSend: false,
};

const HISTORY_KEY = 'siCaptureHistory';
const SETTINGS_KEY = 'siCaptureSettings';

function storageGet(keys) {
  return new Promise((resolve) => chrome.storage.local.get(keys, resolve));
}

function storageSet(obj) {
  return new Promise((resolve) => chrome.storage.local.set(obj, resolve));
}

async function getSettings() {
  const data = await storageGet([SETTINGS_KEY]);
  return { ...DEFAULTS, ...(data[SETTINGS_KEY] || {}) };
}

function normalizeBase(url) {
  return String(url || DEFAULTS.apiBase).replace(/\/$/, '');
}

async function appendHistory(entry) {
  const data = await storageGet([HISTORY_KEY]);
  const history = Array.isArray(data[HISTORY_KEY]) ? data[HISTORY_KEY] : [];
  history.unshift(entry);
  await storageSet({ [HISTORY_KEY]: history.slice(0, 50) });
  return history.slice(0, 50);
}

async function sendCapture(capture) {
  const settings = await getSettings();
  const base = normalizeBase(settings.apiBase);
  const headers = { 'Content-Type': 'application/json' };
  if (settings.apiKey) headers['X-SI-API-Key'] = settings.apiKey;

  const payload = {
    ...capture,
    source: capture.source || 'social-imperialism-capture',
    destination: capture.destination || 'library',
  };

  let apiResult = null;
  if (settings.apiKey) {
    const res = await fetch(`${base}/api/plugins/capture`, {
      method: 'POST',
      headers,
      body: JSON.stringify(payload),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(json.error || `Capture failed (${res.status})`);
    }
    apiResult = json;
  }

  if (settings.inboundWebhookUrl) {
    const hookHeaders = { 'Content-Type': 'application/json' };
    if (settings.inboundWebhookSecret) hookHeaders['X-SI-Webhook-Secret'] = settings.inboundWebhookSecret;
    const hookRes = await fetch(settings.inboundWebhookUrl, {
      method: 'POST',
      headers: hookHeaders,
      body: JSON.stringify({
        event: 'extension.capture',
        source: 'social-imperialism-capture',
        data: payload,
      }),
    });
    if (!hookRes.ok && !apiResult) {
      throw new Error(`Inbound webhook failed (${hookRes.status})`);
    }
  }

  if (!apiResult && !settings.inboundWebhookUrl) {
    throw new Error('Add a Partner API key or inbound webhook URL in Options.');
  }

  const record = {
    id: `cap_${Date.now()}`,
    at: new Date().toISOString(),
    platform: payload.platform,
    url: payload.url,
    caption: (payload.caption || '').slice(0, 140),
    ok: true,
    destination: payload.destination,
  };
  await appendHistory(record);
  return { success: true, api: apiResult, history: record };
}

async function testConnection() {
  const settings = await getSettings();
  const base = normalizeBase(settings.apiBase);
  if (!settings.apiKey) throw new Error('Partner API key is required to test the connection.');
  const res = await fetch(`${base}/api/v1/status`, {
    headers: { 'X-SI-API-Key': settings.apiKey },
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json.error || `Status ${res.status}`);
  return json;
}

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  (async () => {
    if (!msg || !msg.type) return { ok: false, error: 'Unknown message' };
    if (msg.type === 'SI_GET_SETTINGS') return { ok: true, settings: await getSettings() };
    if (msg.type === 'SI_SAVE_SETTINGS') {
      const next = { ...DEFAULTS, ...(msg.settings || {}) };
      await storageSet({ [SETTINGS_KEY]: next });
      return { ok: true, settings: next };
    }
    if (msg.type === 'SI_GET_HISTORY') {
      const data = await storageGet([HISTORY_KEY]);
      return { ok: true, history: data[HISTORY_KEY] || [] };
    }
    if (msg.type === 'SI_SEND_CAPTURE') return { ok: true, ...(await sendCapture(msg.capture || {})) };
    if (msg.type === 'SI_TEST_CONNECTION') return { ok: true, status: await testConnection() };
    return { ok: false, error: 'Unknown message type' };
  })()
    .then(sendResponse)
    .catch((e) => sendResponse({ ok: false, error: e.message }));
  return true;
});
