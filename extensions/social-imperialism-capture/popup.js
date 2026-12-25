const statusEl = document.getElementById('status');
const preview = document.getElementById('preview');
const captureBtn = document.getElementById('captureBtn');
const sendBtn = document.getElementById('sendBtn');
const historyEl = document.getElementById('history');

let currentCapture = null;

function setStatus(text, kind) {
  statusEl.textContent = text;
  statusEl.className = 'si-status' + (kind ? ' ' + kind : '');
}

function renderPreview(capture) {
  currentCapture = capture;
  preview.hidden = false;
  document.getElementById('platform').textContent = capture.platform || 'web';
  document.getElementById('author').textContent = capture.author || capture.handle || 'Unknown';
  document.getElementById('caption').textContent = capture.caption || capture.title || '';
  document.getElementById('url').textContent = capture.url || '';
  sendBtn.disabled = false;
}

function renderHistory(items) {
  historyEl.innerHTML = (items || []).slice(0, 8).map((item) => (
    `<li>${item.platform || 'web'} · ${(item.caption || item.url || '').slice(0, 70)}</li>`
  )).join('') || '<li>No captures yet.</li>';
}

function sendMessage(payload) {
  return new Promise((resolve) => chrome.runtime.sendMessage(payload, resolve));
}

async function extractFromActiveTab() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id) throw new Error('No active tab');
  try {
    const res = await chrome.tabs.sendMessage(tab.id, { type: 'SI_EXTRACT_CAPTURE' });
    if (res?.ok) return res.capture;
  } catch (e) {
    /* content script may not be injected on this page */
  }
  const [{ result }] = await chrome.scripting.executeScript({
    target: { tabId: tab.id },
    func: () => {
      if (typeof window.__SI_CAPTURE_EXTRACT__ === 'function') return window.__SI_CAPTURE_EXTRACT__();
      return {
        source: 'social-imperialism-capture',
        platform: 'web',
        url: location.href,
        title: document.title,
        author: '',
        handle: '',
        caption: document.title,
        text: document.title,
        images: [],
        videos: [],
        engagement: {},
        capturedAt: new Date().toISOString(),
        destination: 'library',
      };
    },
  });
  return result;
}

captureBtn.addEventListener('click', async () => {
  setStatus('Capturing…');
  try {
    const capture = await extractFromActiveTab();
    renderPreview(capture);
    setStatus('Captured. Review, then send to Social Imperialism.', 'ok');
  } catch (e) {
    setStatus(e.message || 'Could not capture this tab', 'err');
  }
});

sendBtn.addEventListener('click', async () => {
  if (!currentCapture) return;
  setStatus('Sending…');
  sendBtn.disabled = true;
  const res = await sendMessage({ type: 'SI_SEND_CAPTURE', capture: currentCapture });
  if (res?.ok) {
    setStatus('Sent to Social Imperialism library.', 'ok');
    const hist = await sendMessage({ type: 'SI_GET_HISTORY' });
    renderHistory(hist?.history || []);
  } else {
    setStatus(res?.error || 'Send failed', 'err');
    sendBtn.disabled = false;
  }
});

document.addEventListener('DOMContentLoaded', async () => {
  const hist = await sendMessage({ type: 'SI_GET_HISTORY' });
  renderHistory(hist?.history || []);
});
