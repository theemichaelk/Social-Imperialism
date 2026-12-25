'use strict';

const $ = (id) => document.getElementById(id);
const DEFAULT_API = 'https://socialimperialism.com';

function setResult(text, ok) {
  const el = $('result');
  el.textContent = text;
  el.className = ok === true ? 'ok' : ok === false ? 'err' : '';
}

async function loadSettings() {
  const s = await chrome.storage.local.get(['apiBase', 'token']);
  $('apiBase').value = s.apiBase || DEFAULT_API;
  $('token').value = s.token || '';
  $('connState').textContent = s.token ? 'Token saved on this device.' : 'No token saved yet. Generate one in Auto-Source & Publish.';
}

async function saveSettings() {
  const apiBase = ($('apiBase').value || DEFAULT_API).trim().replace(/\/+$/, '');
  let u;
  try { u = new URL(apiBase); } catch (_) { setResult('Enter a valid API base URL.', false); return; }
  if (u.protocol !== 'https:' && !(u.protocol === 'http:' && /^(localhost|127\.0\.0\.1)$/.test(u.hostname))) {
    setResult('API base URL must use https (or http on localhost).', false);
    return;
  }
  await chrome.storage.local.set({ apiBase, token: $('token').value.trim() });
  await loadSettings();
  setResult('Connection saved.', true);
}

async function clearToken() {
  await chrome.storage.local.remove('token');
  $('token').value = '';
  await loadSettings();
  setResult('Token forgotten on this device. Revoke it in Auto-Source & Publish to disable it everywhere.', true);
}

async function captureFromTab(type) {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab || !tab.id) throw new Error('No active tab.');
  if (!/^https?:/i.test(tab.url || '')) throw new Error('Open a public social profile or post page first.');
  await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ['content.js'] });
  const res = await chrome.tabs.sendMessage(tab.id, { type });
  if (!res || !res.ok) throw new Error((res && res.error) || 'Could not read this page.');
  return res.data;
}

async function send(path, body) {
  const s = await chrome.storage.local.get(['apiBase', 'token']);
  if (!s.token) throw new Error('Save your extension token first.');
  const base = (s.apiBase || DEFAULT_API).replace(/\/+$/, '');
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 30000);
  let res;
  try {
    res = await fetch(base + '/api/commando/sourcing/extension/' + path, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: 'Bearer ' + s.token },
      body: JSON.stringify(body),
      signal: ctrl.signal,
    });
  } catch (err) {
    if (err && err.name === 'AbortError') throw new Error('The server took too long to respond. Try again.');
    throw new Error('Could not reach the API. Check the API base URL and your connection.');
  } finally {
    clearTimeout(timer);
  }
  let json = null;
  try { json = await res.json(); } catch (_) { json = null; }
  if (!res.ok || !json || json.ok === false) {
    const msg = json && json.error ? json.error : 'Request failed (' + res.status + ')';
    throw new Error(res.status === 401 ? 'Token rejected. Generate a new token in Auto-Source & Publish.' : msg);
  }
  return json;
}

async function withBusy(fn) {
  const buttons = Array.from(document.querySelectorAll('button'));
  buttons.forEach((b) => { b.disabled = true; });
  setResult('Working…');
  try { await fn(); } catch (err) { setResult(String((err && err.message) || 'Something went wrong'), false); }
  finally { buttons.forEach((b) => { b.disabled = false; }); }
}

$('saveSettings').addEventListener('click', () => withBusy(saveSettings));
$('clearToken').addEventListener('click', () => withBusy(clearToken));
$('captureProfile').addEventListener('click', () => withBusy(async () => {
  const data = await captureFromTab('SI_CAPTURE_PROFILE');
  const out = await send('capture-profile', data);
  const p = out.profile;
  if (!p) { setResult(out.message || 'Nothing captured. Select or scroll to visible posts and try again.', false); return; }
  const top = (p.topPosts || []).slice(0, 3).map((t, i) => (i + 1) + '. ' + String(t.text || '').slice(0, 90) + ' (score ' + t.engagementScore + ')').join('\n');
  setResult('Profile captured: ' + (p.displayName || p.url) + '\nPosts analyzed: ' + p.postCount + '\n' + top, true);
}));
$('capturePost').addEventListener('click', () => withBusy(async () => {
  const data = await captureFromTab('SI_CAPTURE_POST');
  const category = $('category').value;
  const out = await send('capture-post', { ...data, categories: category ? [category] : [] });
  setResult('Saved to Viral Template Library: ' + out.template.formatName + '\nCategories: ' + (out.template.categories || []).join(', ') + (out.deconstruct && out.deconstruct.kitId ? '\nFormat kit: ' + out.deconstruct.kitId : ''), true);
}));

loadSettings();

$('saveResearch').addEventListener('click', () => withBusy(async () => {
  const data = await captureFromTab('SI_CAPTURE_RESEARCH');
  if (!data || !Array.isArray(data.posts) || data.posts.length === 0) {
    setResult('No visible posts found on this tab. Scroll to the posts and try again.', false);
    return;
  }
  const out = await send('research-capture', data);
  const posts = Array.isArray(out.posts) ? out.posts : [];
  const outliers = posts.filter((p) => p && p.outlier);
  const top = posts.slice().sort((a, b) => (b.outlierRatio || 0) - (a.outlierRatio || 0))[0];
  const lines = [
    'Saved to Research Library: ' + posts.length + ' post(s) (' + (out.created || 0) + ' new, ' + (out.updated || 0) + ' refreshed)',
    'Outliers (>= 2.0x profile median): ' + outliers.length,
  ];
  if (top) lines.push('Top: ' + String(top.content || '').slice(0, 90) + ' (' + (top.outlierRatio == null ? 'no baseline yet' : top.outlierRatio + 'x') + ')');
  setResult(lines.join('\n'), true);
}));

