const PRESETS = [
  'https://socialimperialism.com',
  'https://api.socialimperialism.com',
  'http://127.0.0.1:8787',
  'http://127.0.0.1:4000',
];

function sendMessage(payload) {
  return new Promise((resolve) => chrome.runtime.sendMessage(payload, resolve));
}

function setMsg(text, kind) {
  const el = document.getElementById('msg');
  el.textContent = text;
  el.className = kind || '';
}

async function load() {
  const res = await sendMessage({ type: 'SI_GET_SETTINGS' });
  const s = res?.settings || {};
  const apiBase = s.apiBase || 'https://socialimperialism.com';
  document.getElementById('apiBase').value = apiBase;
  document.getElementById('preset').value = PRESETS.includes(apiBase) ? apiBase : 'custom';
  document.getElementById('apiKey').value = s.apiKey || '';
  document.getElementById('defaultDestination').value = s.defaultDestination || 'studio';
  document.getElementById('inboundWebhookUrl').value = s.inboundWebhookUrl || '';
  document.getElementById('inboundWebhookSecret').value = s.inboundWebhookSecret || '';
}

document.getElementById('preset').addEventListener('change', (e) => {
  if (e.target.value !== 'custom') document.getElementById('apiBase').value = e.target.value;
});

document.getElementById('form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const settings = {
    apiBase: document.getElementById('apiBase').value.trim() || 'https://socialimperialism.com',
    apiKey: document.getElementById('apiKey').value.trim(),
    defaultDestination: document.getElementById('defaultDestination').value,
    inboundWebhookUrl: document.getElementById('inboundWebhookUrl').value.trim(),
    inboundWebhookSecret: document.getElementById('inboundWebhookSecret').value.trim(),
  };
  const res = await sendMessage({ type: 'SI_SAVE_SETTINGS', settings });
  setMsg(res?.ok ? 'Saved.' : (res?.error || 'Save failed'), res?.ok ? 'ok' : 'err');
});

document.getElementById('testBtn').addEventListener('click', async () => {
  setMsg('Testing…');
  const res = await sendMessage({ type: 'SI_TEST_CONNECTION' });
  if (res?.ok) setMsg(`Connected. ${res.status?.connected ?? 0} services reporting.`, 'ok');
  else setMsg(res?.error || 'Connection failed', 'err');
});

document.addEventListener('DOMContentLoaded', load);
