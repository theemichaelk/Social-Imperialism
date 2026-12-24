/**
 * Social Imperialism Nexus Capture — background worker.
 */
const DEFAULTS = {
  apiBase: 'https://socialimperialism.com',
  apiKey: '',
  inboundWebhookUrl: '',
  inboundWebhookSecret: '',
  defaultDestination: 'studio',
};

const HISTORY_KEY = 'siNexusHistory';
const SETTINGS_KEY = 'siNexusSettings';
const DESTINATIONS = new Set(['library', 'studio', 'campaigns', 'first-comment', 'commando']);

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
}

async function sendCapture(capture) {
  const settings = await getSettings();
  const destination = DESTINATIONS.has(capture.destination) ? capture.destination : settings.defaultDestination;
  const payload = { ...capture, destination, source: 'social-imperialism-nexus' };
  const base = normalizeBase(settings.apiBase);

  if (!settings.apiKey && !settings.inboundWebhookUrl) {
    throw new Error('Add a Partner API key or inbound webhook URL in Options.');
  }

  let apiResult = null;
  if (settings.apiKey) {
    const res = await fetch(`${base}/api/plugins/capture`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-SI-API-Key': settings.apiKey },
      body: JSON.stringify(payload),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(json.error || `Capture failed (${res.status})`);
    apiResult = json;
  }

  if (settings.inboundWebhookUrl) {
    const headers = { 'Content-Type': 'application/json' };
    if (settings.inboundWebhookSecret) headers['X-SI-Webhook-Secret'] = settings.inboundWebhookSecret;
    await fetch(settings.inboundWebhookUrl, {
      method: 'POST',
      headers,
      body: JSON.stringify({ event: 'nexus.capture', source: 'social-imperialism-nexus', data: payload }),
    });
  }

  await appendHistory({
    id: `nx_${Date.now()}`,
    at: new Date().toISOString(),
    destination,
    url: payload.url,
    caption: (payload.caption || '').slice(0, 140),
  });
  return { success: true, api: apiResult, destination };
}

async function testConnection() {
  const settings = await getSettings();
  if (!settings.apiKey) throw new Error('Partner API key is required to test the connection.');
  const res = await fetch(`${normalizeBase(settings.apiBase)}/api/v1/status`, {
    headers: { 'X-SI-API-Key': settings.apiKey },
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json.error || `Status ${res.status}`);
  return json;
}

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  (async () => {
    if (msg?.type === 'SI_GET_SETTINGS') return { ok: true, settings: await getSettings() };
    if (msg?.type === 'SI_SAVE_SETTINGS') {
      const next = { ...DEFAULTS, ...(msg.settings || {}) };
      await storageSet({ [SETTINGS_KEY]: next });
      return { ok: true, settings: next };
    }
    if (msg?.type === 'SI_GET_HISTORY') {
      const data = await storageGet([HISTORY_KEY]);
      return { ok: true, history: data[HISTORY_KEY] || [] };
    }
    if (msg?.type === 'SI_SEND_CAPTURE') return { ok: true, ...(await sendCapture(msg.capture || {})) };
    if (msg?.type === 'SI_TEST_CONNECTION') return { ok: true, status: await testConnection() };
    return { ok: false, error: 'Unknown message type' };
  })()
    .then(sendResponse)
    .catch((e) => sendResponse({ ok: false, error: e.message }));
  return true;
});
