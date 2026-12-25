const statusEl = document.getElementById('status');
const preview = document.getElementById('preview');
const captureBtn = document.getElementById('captureBtn');
const sendBtn = document.getElementById('sendBtn');
const historyEl = document.getElementById('history');
const destinationEl = document.getElementById('destination');

let currentCapture = null;

function setStatus(text, kind) {
  statusEl.textContent = text;
  statusEl.className = 'si-status' + (kind ? ' ' + kind : '');
}

function sendMessage(payload) {
  return new Promise((resolve) => chrome.runtime.sendMessage(payload, resolve));
}

function renderHistory(items) {
  historyEl.innerHTML = (items || []).slice(0, 8).map((item) => (
    `<li>${item.destination || 'studio'} · ${(item.caption || item.url || '').slice(0, 70)}</li>`
  )).join('') || '<li>No Nexus captures yet.</li>';
}

async function extractFromActiveTab() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id) throw new Error('No active tab');
  try {
    const res = await chrome.tabs.sendMessage(tab.id, { type: 'SI_NEXUS_EXTRACT' });
    if (res?.ok) return res.capture;
  } catch (e) { /* inject fallback */ }
  const [{ result }] = await chrome.scripting.executeScript({
    target: { tabId: tab.id },
    func: () => (typeof window.__SI_NEXUS_EXTRACT__ === 'function'
      ? window.__SI_NEXUS_EXTRACT__()
      : { url: location.href, caption: document.title, platform: 'web', source: 'social-imperialism-nexus' }),
  });
  return result;
}

captureBtn.addEventListener('click', async () => {
  setStatus('Scanning feed…');
  try {
    const capture = await extractFromActiveTab();
    currentCapture = capture;
    preview.hidden = false;
    document.getElementById('platform').textContent = capture.platform || 'web';
    document.getElementById('author').textContent = capture.author || capture.handle || 'Feed';
    document.getElementById('caption').textContent = capture.caption || '';
    const fmt = capture.viralFormat || {};
    document.getElementById('format').textContent = fmt.hook
      ? `Viral format: ${fmt.mediaHint || 'post'} · hook “${String(fmt.hook).slice(0, 60)}”`
      : `${(capture.feed || []).length} feed items captured`;
    sendBtn.disabled = false;
    setStatus('Ready to quick-send.', 'ok');
  } catch (e) {
    setStatus(e.message || 'Capture failed', 'err');
  }
});

sendBtn.addEventListener('click', async () => {
  if (!currentCapture) return;
  sendBtn.disabled = true;
  setStatus('Sending…');
  const res = await sendMessage({
    type: 'SI_SEND_CAPTURE',
    capture: { ...currentCapture, destination: destinationEl.value },
  });
  if (res?.ok) {
    setStatus(`Sent to ${res.destination}.`, 'ok');
    const hist = await sendMessage({ type: 'SI_GET_HISTORY' });
    renderHistory(hist?.history || []);
  } else {
    setStatus(res?.error || 'Send failed', 'err');
    sendBtn.disabled = false;
  }
});

document.addEventListener('DOMContentLoaded', async () => {
  const settings = await sendMessage({ type: 'SI_GET_SETTINGS' });
  if (settings?.settings?.defaultDestination) destinationEl.value = settings.settings.defaultDestination;
  const hist = await sendMessage({ type: 'SI_GET_HISTORY' });
  renderHistory(hist?.history || []);
});
