const { normalizeFacebookPlacement, normalizeFacebookTarget } = require('./platforms/facebookStories');
/**
 * Signed-in browser automation publishing (posts, images, videos, Threads chains).
 *
 * Drives the desktop app's own stealth browser stack:
 *   nativeBrowserLauncher -> nodriverBridge -> stealthBrowser/nodriver_worker.py
 * using a persistent native browser profile (Settings -> Native Browser), so a
 * platform the user signed into there stays signed in for automated publishing.
 *
 * Page interaction goes through small DOM scripts evaluated in the page, so the
 * same flows work with the nodriver page wrapper and with test doubles.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { resolveMediaSource, resolveLocalFilePath } = require('./platforms/localMedia');

const VIDEO_EXT_RE = /\.(mp4|mov|webm|m4v|avi|mkv)(\?|#|$)/i;
const IMAGE_EXT_RE = /\.(png|jpe?g|webp|gif|bmp)(\?|#|$)/i;
const THREADS_MAX_CHARS = 500;
const MAX_THREAD_ITEMS = 25;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, Math.max(0, ms || 0)));

function cleanString(value) {
  return typeof value === 'string' ? value.trim() : '';
}

// ---------------------------------------------------------------------------
// Platform normalisation
// ---------------------------------------------------------------------------

function canonicalBrowserPlatform(platform) {
  const compact = String(platform || '').trim().toLowerCase().replace(/[\s_\-/]+/g, '');
  if (!compact) return '';
  if (compact === 'x' || compact === 'twitter' || compact === 'twitterx' || compact === 'xtwitter') return 'Twitter';
  if (compact.startsWith('facebook') || compact === 'fb' || compact === 'meta') return 'Facebook';
  if (compact.startsWith('instagram') || compact === 'ig') return 'Instagram';
  if (compact.startsWith('threads')) return 'Threads';
  if (compact.startsWith('linkedin')) return 'LinkedIn';
  if (compact.startsWith('youtube') || compact === 'yt') return 'YouTube';
  if (compact.startsWith('tumblr')) return 'Tumblr';
  if (compact.startsWith('tiktok')) return 'TikTok';
  if (compact.startsWith('pinterest')) return 'Pinterest';
  if (compact.startsWith('reddit')) return 'Reddit';
  if (compact.startsWith('quora')) return 'Quora';
  return '';
}

const BROWSER_PUBLISH_PLATFORMS = Object.freeze([
  'Facebook', 'Instagram', 'Threads', 'LinkedIn', 'Twitter', 'YouTube', 'Tumblr', 'TikTok', 'Pinterest', 'Reddit', 'Quora',
]);

function isBrowserPublishSupported(platform) {
  return BROWSER_PUBLISH_PLATFORMS.includes(canonicalBrowserPlatform(platform));
}

// ---------------------------------------------------------------------------
// Payload normalisation
// ---------------------------------------------------------------------------

function mediaKindFor(item, ref) {
  const declared = String(item?.mediaType || '').toLowerCase();
  if (item?.isVideo === true || declared === 'video') return 'video';
  if (declared === 'image') return 'image';
  const mime = String(item?.mimeType || '').toLowerCase();
  if (mime.startsWith('video/')) return 'video';
  if (mime.startsWith('image/')) return 'image';
  if (VIDEO_EXT_RE.test(String(ref || ''))) return 'video';
  if (IMAGE_EXT_RE.test(String(ref || ''))) return 'image';
  return '';
}

function extForKind(kind, contentType) {
  const ct = String(contentType || '').toLowerCase();
  if (ct.includes('mp4')) return '.mp4';
  if (ct.includes('quicktime')) return '.mov';
  if (ct.includes('webm')) return '.webm';
  if (ct.includes('png')) return '.png';
  if (ct.includes('webp')) return '.webp';
  if (ct.includes('gif')) return '.gif';
  if (ct.includes('jpeg') || ct.includes('jpg')) return '.jpg';
  return kind === 'video' ? '.mp4' : '.jpg';
}

async function downloadRemoteMedia(url, kind, options = {}) {
  const fetchImpl = options.fetch || globalThis.fetch;
  if (typeof fetchImpl !== 'function') {
    throw new Error('Remote media cannot be downloaded for browser upload (fetch unavailable).');
  }
  const controller = typeof AbortController === 'function' ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), options.downloadTimeoutMs || 120000) : null;
  try {
    const res = await fetchImpl(url, controller ? { signal: controller.signal } : {});
    if (!res || !res.ok) {
      throw new Error('Remote media download failed (HTTP ' + (res ? res.status : 'no response') + ').');
    }
    const contentType = res.headers && typeof res.headers.get === 'function' ? res.headers.get('content-type') : '';
    const buffer = Buffer.from(await res.arrayBuffer());
    if (!buffer.length) throw new Error('Remote media download returned an empty file.');
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'si-browser-media-'));
    let ext = '';
    try { ext = path.extname(new URL(url).pathname || '').toLowerCase(); } catch (e) { ext = ''; }
    if (!/^\.[a-z0-9]{2,5}$/.test(ext)) ext = extForKind(kind, contentType);
    const file = path.join(dir, 'media' + ext);
    fs.writeFileSync(file, buffer);
    const detected = kind
      || (String(contentType).startsWith('video/') ? 'video' : (String(contentType).startsWith('image/') ? 'image' : mediaKindFor({}, file)));
    return {
      kind: detected || 'image',
      localPath: file,
      cleanup: () => { try { fs.rmSync(dir, { recursive: true, force: true }); } catch (e) { /* ignore */ } },
    };
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/**
 * Resolve the media attached to one post item.
 * Returns { kind: 'video'|'image'|'', localPath, remoteUrl, cleanup }.
 */
async function resolveItemMedia(item, options = {}) {
  if (!item || item.hasMedia === false) return { kind: '', localPath: null, remoteUrl: null };
  const media = resolveMediaSource(item);
  const explicit = cleanString(item.videoPath) || cleanString(item.mediaPath);
  const candidate = explicit || media.candidate;
  if (!candidate) return { kind: '', localPath: null, remoteUrl: null };
  const localPath = resolveLocalFilePath(candidate);
  const kind = mediaKindFor(item, candidate) || (media.isVideo ? 'video' : (media.isImage ? 'image' : ''));
  if (localPath) return { kind: kind || 'image', localPath, remoteUrl: null };
  if (/^https?:\/\//i.test(candidate)) {
    if (options.downloadRemoteMedia === false) return { kind, localPath: null, remoteUrl: candidate };
    const downloaded = await downloadRemoteMedia(candidate, kind, options);
    return { ...downloaded, remoteUrl: candidate };
  }
  return { kind, localPath: null, remoteUrl: null };
}

function normalizeThreadEntry(entry) {
  if (entry == null) return null;
  if (typeof entry === 'string') return { content: entry };
  if (typeof entry !== 'object') return { content: String(entry) };
  return { ...entry };
}

/**
 * Ordered Threads chain:
 * - threadPosts / threadItems: the full chain (first entry is the root post).
 * - replies: replies chained under the root post (postData itself).
 */
function collectThreadEntries(post) {
  const p = post && typeof post === 'object' ? post : {};
  const full = Array.isArray(p.threadPosts) && p.threadPosts.length ? p.threadPosts
    : (Array.isArray(p.threadItems) && p.threadItems.length ? p.threadItems : null);
  if (full) return full.map(normalizeThreadEntry).filter(Boolean);
  if (Array.isArray(p.replies) && p.replies.length) {
    const root = { ...p };
    delete root.replies;
    delete root.threadPosts;
    delete root.threadItems;
    return [root, ...p.replies.map(normalizeThreadEntry).filter(Boolean)];
  }
  return [p];
}

function hasThreadChain(post) {
  if (!post || typeof post !== 'object') return false;
  return (Array.isArray(post.threadPosts) && post.threadPosts.length > 1)
    || (Array.isArray(post.threadItems) && post.threadItems.length > 1)
    || (Array.isArray(post.replies) && post.replies.length > 0);
}

function truncateGraphemes(value, maxUnits) {
  const text = String(value == null ? '' : value);
  if (text.length <= maxUnits) return text;
  let out = '';
  if (typeof Intl !== 'undefined' && typeof Intl.Segmenter === 'function') {
    const segmenter = new Intl.Segmenter(undefined, { granularity: 'grapheme' });
    for (const { segment } of segmenter.segment(text)) {
      if (out.length + segment.length > maxUnits) break;
      out += segment;
    }
    return out;
  }
  for (const ch of text) {
    if (out.length + ch.length > maxUnits) break;
    out += ch;
  }
  return out;
}

/**
 * Build a platform-neutral browser publish job from a post payload.
 */
async function buildBrowserPublishJob(postData, platform, account, options = {}) {
  const post = postData && typeof postData === 'object' ? postData : {};
  const canonical = canonicalBrowserPlatform(platform || post.platform || account?.platform);
  const cleanups = [];
  const aiLabelSetting = canonical === 'Facebook'
    ? { ...require('./facebookAiLabel').resolveAiLabelSetting(post), metadata: null }
    : { enabled: false };
  const entries = canonical === 'Threads' ? collectThreadEntries(post) : [post];
  if (entries.length > MAX_THREAD_ITEMS) {
    throw new Error('A Threads chain can contain at most ' + MAX_THREAD_ITEMS + ' posts.');
  }
  const items = [];
  try {
    for (const entry of entries) {
      const media = await resolveItemMedia(entry, options);
      if (typeof media.cleanup === 'function') cleanups.push(media.cleanup);
      // Facebook AI label at upload: make sure the file the browser uploads carries the
      // IPTC DigitalSourceType marker (covers jobs built outside publisher.publishPost).
      if (canonical === 'Facebook' && media.localPath && media.kind !== 'video' && aiLabelSetting.enabled) {
        try {
          const metaMod = require('./facebookAiLabelMetadata');
          const tagged = metaMod.tagAiFile(media.localPath, { composite: String(post.aiComposite).toLowerCase() === 'true' });
          if (tagged.tagged) {
            media.localPath = tagged.path;
            if (typeof tagged.cleanup === 'function') cleanups.push(tagged.cleanup);
            aiLabelSetting.metadata = tagged.alreadyTagged ? 'already_tagged' : 'embedded';
          } else {
            aiLabelSetting.metadata = tagged.reason || 'not_tagged';
          }
        } catch (e) {
          aiLabelSetting.metadata = 'error';
        }
      }
      let text = String(entry.content ?? entry.text ?? entry.caption ?? '').trim();
      if (canonical === 'Threads') text = truncateGraphemes(text, THREADS_MAX_CHARS);
      items.push({
        text,
        mediaPath: media.localPath || null,
        mediaKind: media.localPath ? (media.kind || 'image') : '',
        remoteMediaUrl: media.remoteUrl || null,
        title: cleanString(entry.title) || cleanString(post.title),
      });
    }
  } catch (err) {
    cleanups.forEach((fn) => fn());
    throw err;
  }
  const first = items[0] || { text: '', mediaPath: null, mediaKind: '' };
  const hasVideo = items.some((i) => i.mediaKind === 'video');
  const hasImage = items.some((i) => i.mediaKind === 'image');
  return {
    platform: canonical,
    account: account || null,
    items,
    isThread: canonical === 'Threads' && items.length > 1,
    mediaType: hasVideo ? 'video' : (hasImage ? 'image' : 'text'),
    text: first.text,
    mediaPath: first.mediaPath,
    title: cleanString(post.title),
    link: cleanString(post.link) || cleanString(post.url),
    subreddit: cleanString(post.subreddit) || cleanString(account?.subreddit),
    boardName: cleanString(post.boardName) || cleanString(account?.boardName),
    privacyStatus: cleanString(post.privacyStatus) || cleanString(post.privacy),
    facebookPlacement: canonical === 'Facebook' ? normalizeFacebookPlacement(post, platform || post.platform) : null,
    facebookTarget: canonical === 'Facebook' ? normalizeFacebookTarget(post, account, platform || post.platform) : null,
    aiLabel: canonical === 'Facebook' ? aiLabelSetting : null,
    cleanup: () => { cleanups.forEach((fn) => fn()); },
  };
}

// ---------------------------------------------------------------------------
// DOM scripts (evaluated inside the page)
// ---------------------------------------------------------------------------

const DOM_HELPERS = [
  'const __visible = (el) => {',
  '  if (!el) return false;',
  '  const r = el.getBoundingClientRect();',
  '  if (r.width <= 0 || r.height <= 0) return false;',
  '  const s = window.getComputedStyle(el);',
  '  return s.visibility !== "hidden" && s.display !== "none";',
  '};',
  'const __all = (selector, root) => Array.from((root || document).querySelectorAll(selector));',
].join('\n');

function domScript(body) {
  return '() => {\n' + DOM_HELPERS + '\n' + body + '\n}';
}

const scriptHas = (selectors) => domScript(`
  const sels = ${JSON.stringify(selectors || [])};
  for (const s of sels) { try { if (__all(s).some(__visible)) return s; } catch (e) {} }
  return '';
`);

const scriptHasAttached = (selectors) => domScript(`
  const sels = ${JSON.stringify(selectors || [])};
  for (const s of sels) { try { if (document.querySelector(s)) return s; } catch (e) {} }
  return '';
`);

const scriptClick = (selectors, texts, scopeSelector) => domScript(`
  const sels = ${JSON.stringify(selectors || [])};
  const texts = ${JSON.stringify((texts || []).map((t) => String(t).toLowerCase()))};
  const scopeSel = ${JSON.stringify(scopeSelector || '')};
  let roots = [document];
  if (scopeSel) { const scoped = __all(scopeSel).filter(__visible); if (scoped.length) roots = [scoped[scoped.length - 1]]; }
  for (const root of roots) {
    for (const s of sels) {
      let found = [];
      try { found = __all(s, root).filter(__visible); } catch (e) {}
      if (found.length) {
        const target = found[0].closest('button, [role="button"], a') || found[0];
        if (target.getAttribute('aria-disabled') === 'true' || target.disabled) continue;
        target.scrollIntoView({ block: 'center' });
        target.click();
        return s;
      }
    }
  }
  if (texts.length) {
    const root = roots[0];
    const nodes = __all('button, [role="button"], a, div[tabindex], span, [aria-label]', root).filter(__visible);
    for (const exact of [true, false]) {
      for (const t of texts) {
        for (const el of nodes) {
          const aria = (el.getAttribute('aria-label') || '').trim().toLowerCase();
          const txt = (el.innerText || el.textContent || '').replace(/\\s+/g, ' ').trim().toLowerCase();
          const hit = exact
            ? (aria === t || txt === t)
            : ((aria && aria.includes(t)) || (txt && txt.length < 60 && txt.includes(t)));
          if (!hit) continue;
          const target = el.closest('button, [role="button"], a, [tabindex]') || el;
          if (target.getAttribute('aria-disabled') === 'true' || target.disabled) continue;
          target.scrollIntoView({ block: 'center' });
          target.click();
          return 'text:' + t;
        }
      }
    }
  }
  return '';
`);

const scriptFocusEditor = (selectors, index) => domScript(`
  const sels = ${JSON.stringify(selectors || [])};
  const idx = ${JSON.stringify(index)};
  for (const s of sels) {
    let found = [];
    try { found = __all(s).filter(__visible); } catch (e) {}
    if (!found.length) continue;
    const el = idx === 'last' ? found[found.length - 1] : found[Math.min(Number(idx) || 0, found.length - 1)];
    el.scrollIntoView({ block: 'center' });
    el.focus();
    el.click();
    if (el.isContentEditable) {
      const range = document.createRange();
      range.selectNodeContents(el);
      range.collapse(false);
      const sel = window.getSelection();
      sel.removeAllRanges();
      sel.addRange(range);
    }
    return s;
  }
  return '';
`);

const scriptEditorText = (selectors, index) => domScript(`
  const sels = ${JSON.stringify(selectors || [])};
  const idx = ${JSON.stringify(index)};
  for (const s of sels) {
    let found = [];
    try { found = __all(s).filter(__visible); } catch (e) {}
    if (!found.length) continue;
    const el = idx === 'last' ? found[found.length - 1] : found[Math.min(Number(idx) || 0, found.length - 1)];
    return String(el.isContentEditable ? (el.innerText || el.textContent || '') : (el.value || ''));
  }
  return null;
`);

const scriptInsertText = (selectors, index, text) => domScript(`
  const sels = ${JSON.stringify(selectors || [])};
  const idx = ${JSON.stringify(index)};
  const text = ${JSON.stringify(String(text || ''))};
  for (const s of sels) {
    let found = [];
    try { found = __all(s).filter(__visible); } catch (e) {}
    if (!found.length) continue;
    const el = idx === 'last' ? found[found.length - 1] : found[Math.min(Number(idx) || 0, found.length - 1)];
    el.focus();
    if (el.isContentEditable) {
      document.execCommand('insertText', false, text);
    } else if ('value' in el) {
      const proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
      const desc = Object.getOwnPropertyDescriptor(proto, 'value');
      if (desc && desc.set) desc.set.call(el, (el.value || '') + text); else el.value = (el.value || '') + text;
      el.dispatchEvent(new Event('input', { bubbles: true }));
    }
    return true;
  }
  return false;
`);

const scriptMarkFileInput = (acceptKind, scopeSelector) => domScript(`
  const kind = ${JSON.stringify(acceptKind || '')};
  const scopeSel = ${JSON.stringify(scopeSelector || '')};
  __all('input[data-si-upload]').forEach((el) => el.removeAttribute('data-si-upload'));
  let inputs = [];
  if (scopeSel) { for (const r of __all(scopeSel)) inputs.push(...__all('input[type="file"]', r)); }
  if (!inputs.length) inputs = __all('input[type="file"]');
  if (!inputs.length) return 0;
  let pick = null;
  if (kind) pick = inputs.find((i) => String(i.getAttribute('accept') || '').toLowerCase().includes(kind));
  if (!pick && kind) pick = inputs.find((i) => !String(i.getAttribute('accept') || '').trim());
  if (!pick) pick = inputs[inputs.length - 1];
  pick.setAttribute('data-si-upload', '1');
  return inputs.length;
`);

const scriptBodyHas = (phrases) => domScript(`
  const text = String(document.body ? (document.body.innerText || document.body.textContent || '') : '').toLowerCase();
  for (const p of ${JSON.stringify((phrases || []).map((x) => String(x).toLowerCase()))}) { if (text.includes(p)) return p; }
  return '';
`);

const scriptFindHref = (patterns) => domScript(`
  const pats = ${JSON.stringify(patterns || [])}.map((p) => new RegExp(p));
  const links = __all('a[href]');
  for (let i = links.length - 1; i >= 0; i -= 1) {
    const href = links[i].href || '';
    if (pats.some((p) => p.test(href))) return href;
  }
  return '';
`);

// ---------------------------------------------------------------------------
// Page driver
// ---------------------------------------------------------------------------

class BrowserPublishError extends Error {
  constructor(message, code) {
    super(message);
    this.name = 'BrowserPublishError';
    this.code = code || 'browser_publish_failed';
  }
}

function createDriver(page, options = {}) {
  const timing = {
    pollMs: options.pollMs ?? 500,
    settleMs: options.settleMs ?? 2500,
    stepTimeoutMs: options.stepTimeoutMs ?? 20000,
    scale: options.timingScale ?? 1,
  };
  const wait = (ms) => sleep((ms || 0) * timing.scale);
  // The nodriver bridge accepts a function or a script string; Playwright-style
  // pages only accept expressions, so always pass a self-invoking expression.
  const evaluate = async (script) => page.evaluate('(' + script + ')()');

  async function currentUrl() {
    try { return String((await page.url()) || ''); } catch (e) { return ''; }
  }

  async function waitFor(check, timeoutMs) {
    const budget = (timeoutMs ?? timing.stepTimeoutMs) * Math.max(timing.scale, 0.001);
    const deadline = Date.now() + budget;
    for (;;) {
      const value = await check();
      if (value) return value;
      if (Date.now() >= deadline) return value;
      await sleep(Math.max(1, timing.pollMs * timing.scale));
    }
  }

  async function has(selectors) {
    return evaluate(scriptHas(selectors));
  }

  async function click(selectors, texts, opts = {}) {
    const attempt = () => evaluate(scriptClick(selectors, texts, opts.scope));
    const hit = opts.timeoutMs === 0 ? await attempt() : await waitFor(attempt, opts.timeoutMs);
    if (!hit && opts.required) {
      throw new BrowserPublishError(
        opts.label ? ('Could not find ' + opts.label + ' in the signed-in browser.') : 'A required browser element was not found.',
        'element_not_found',
      );
    }
    if (hit) await wait(opts.afterMs ?? 800);
    return hit;
  }

  async function typeInto(selectors, text, opts = {}) {
    if (!text) return true;
    const index = opts.index ?? 0;
    const focused = await waitFor(() => evaluate(scriptFocusEditor(selectors, index)), opts.timeoutMs);
    if (!focused) {
      if (opts.required === false) return false;
      throw new BrowserPublishError(
        opts.label ? ('Could not find ' + opts.label + ' in the signed-in browser.') : 'The composer text box was not found.',
        'editor_not_found',
      );
    }
    const keyboard = page.keyboard;
    if (keyboard && typeof keyboard.type === 'function') {
      try { await keyboard.type(text); } catch (e) { /* fall back to DOM insertion */ }
    } else if (focused && typeof page.type === 'function') {
      try { await page.type(focused, text); } catch (e) { /* fall back to DOM insertion */ }
    }
    await wait(300);
    const current = await evaluate(scriptEditorText(selectors, index));
    const probe = text.trim().slice(0, 12);
    if (probe && (current == null || !String(current).includes(probe))) {
      await evaluate(scriptInsertText(selectors, index, text));
      await wait(300);
    }
    return true;
  }

  async function attachFile(filePath, opts = {}) {
    if (!filePath) return false;
    if (!fs.existsSync(filePath)) {
      throw new BrowserPublishError('Media file not found for browser upload: ' + path.basename(filePath), 'media_missing');
    }
    const marked = await waitFor(
      () => evaluate(scriptMarkFileInput(opts.kind || '', opts.scope || '')),
      opts.timeoutMs ?? timing.stepTimeoutMs,
    );
    if (!marked) {
      throw new BrowserPublishError('No file upload field was found in the ' + (opts.label || 'composer') + '.', 'file_input_not_found');
    }
    const input = await page.$('input[data-si-upload="1"]');
    if (!input || typeof input.uploadFile !== 'function') {
      throw new BrowserPublishError('The signed-in browser could not attach files.', 'upload_unsupported');
    }
    await input.uploadFile(filePath);
    await wait(opts.afterMs ?? 3000);
    return true;
  }

  async function bodyHas(phrases) {
    return evaluate(scriptBodyHas(phrases));
  }

  async function findHref(patterns) {
    try { return await evaluate(scriptFindHref(patterns)); } catch (e) { return ''; }
  }

  return { page, timing, wait, evaluate, currentUrl, waitFor, has, click, typeInto, attachFile, bodyHas, findHref };
}

/**
 * Turn on Facebook's composer AI label ("AI label off" -> "Add AI label").
 * Best-effort: never throws, returns a status string for the publish report.
 */
async function enableFacebookComposerAiLabel(driver, scope) {
  try {
    const already = await driver.evaluate(scriptAiLabelState());
    if (already === 'on') return 'already_on';
    const opened = await driver.click(
      ['[aria-label^="AI label" i]', '[aria-label*="AI label" i]', 'div[role="button"][aria-label*="AI info" i]'],
      ['ai label off', 'ai label'],
      { scope, timeoutMs: 4000 },
    );
    if (!opened && already !== 'off') return 'control_not_found';
    await driver.wait(800);
    let toggled = await driver.evaluate(scriptTurnOnAddAiLabel());
    if (!toggled) {
      toggled = await driver.click(
        ['[role="switch"][aria-label*="Add AI label" i]', 'input[type="checkbox"][aria-label*="Add AI label" i]', '[aria-label="Add AI label"]'],
        ['add ai label'],
        { timeoutMs: 4000 },
      );
      if (!toggled) return 'toggle_not_found';
    }
    await driver.wait(600);
    // Close the AI label sheet if it stayed open (Done), so the Post button is reachable.
    await driver.click(['div[role="dialog"] [aria-label="Done"]', '[aria-label="Done"]'], ['done'], { timeoutMs: 2000 });
    const state = await driver.evaluate(scriptAiLabelState());
    return state === 'off' ? 'toggle_unconfirmed' : 'turned_on';
  } catch (e) {
    return 'error';
  }
}

function scriptAiLabelState() {
  return domScript([
    "const els = __all('[aria-label], span, div').filter(__visible);",
    "const textOf = (el) => ((el.getAttribute('aria-label') || '') + ' ' + (el.childElementCount === 0 ? (el.textContent || '') : '')).trim().toLowerCase();",
    "if (els.some((el) => /^ai label on\\b/.test(textOf(el)))) return 'on';",
    "if (els.some((el) => /^ai label off\\b/.test(textOf(el)))) return 'off';",
    "return 'unknown';",
  ].join('\n'));
}

function scriptTurnOnAddAiLabel() {
  return domScript([
    "const labelMatch = (el) => (((el.getAttribute && el.getAttribute('aria-label')) || '') + ' ' + (el.textContent || '')).toLowerCase().includes('add ai label');",
    "const switches = __all('[role=\"switch\"], input[type=\"checkbox\"]').filter(__visible);",
    "for (const sw of switches) {",
    "  const row = sw.closest('label, [role=\"listitem\"], div');",
    "  const container = row && row.parentElement ? row.parentElement : row;",
    "  if (!labelMatch(sw) && !(row && labelMatch(row)) && !(container && labelMatch(container))) continue;",
    "  const checked = sw.getAttribute('aria-checked') === 'true' || sw.checked === true;",
    "  if (!checked) sw.click();",
    "  return checked ? 'already_on' : 'clicked';",
    "}",
    "return false;",
  ].join('\n'));
}

// ---------------------------------------------------------------------------
// Platform flows
// ---------------------------------------------------------------------------

const LOGIN_URL_RE = /(\/login|\/signin|\/sign-in|\/i\/flow\/login|accounts\.google\.com|\/accounts\/login|\/checkpoint|\/authwall|\/uas\/login|\/challenge)/i;

const FLOWS = {
  Threads: {
    home: 'https://www.threads.com/',
    loggedIn: ['svg[aria-label="Create"]', 'a[href="/activity"]', 'svg[aria-label="Notifications"]', 'svg[aria-label="Home"]'],
    loggedOut: ['input[autocomplete="username"]', 'input[name="username"]', 'a[href*="/login"]'],
  },
  Facebook: {
    home: 'https://www.facebook.com/',
    loggedIn: ['[aria-label="Your profile"]', '[aria-label^="What\'s on your mind"]', '[aria-label="Account"]', 'div[role="banner"] [aria-label="Your profile"]'],
    loggedOut: ['input[name="email"]', '#login_form', 'input[name="pass"]'],
  },
  Instagram: {
    home: 'https://www.instagram.com/',
    loggedIn: ['svg[aria-label="New post"]', 'svg[aria-label="Home"]', 'a[href="/direct/inbox/"]'],
    loggedOut: ['input[name="username"]', 'input[name="password"]'],
  },
  Twitter: {
    home: 'https://x.com/home',
    loggedIn: ['[data-testid="SideNav_NewTweet_Button"]', '[data-testid="tweetTextarea_0"]', '[data-testid="AppTabBar_Home_Link"]'],
    loggedOut: ['a[href="/login"]', 'input[autocomplete="username"]'],
  },
  LinkedIn: {
    home: 'https://www.linkedin.com/feed/',
    loggedIn: ['.share-box-feed-entry__trigger', 'button.share-box-feed-entry__trigger', '.global-nav__me', 'img.global-nav__me-photo'],
    loggedOut: ['input#username', 'input[name="session_key"]', '.authwall'],
  },
  YouTube: {
    home: 'https://studio.youtube.com/',
    loggedIn: ['#create-icon', 'ytcp-button#create-icon', 'ytcp-app'],
    loggedOut: [],
  },
  Tumblr: {
    home: 'https://www.tumblr.com/new/text',
    loggedIn: ['.editor-plaintext', 'button[aria-label="Post"]', '.post-form--new', 'a[href="/dashboard"]'],
    loggedOut: ['input[name="email"]', 'a[href*="/login"]'],
  },
  TikTok: {
    home: 'https://www.tiktok.com/tiktokstudio/upload',
    loggedIn: ['input[type="file"]', '[data-e2e="upload-btn"]', '.upload-card'],
    loggedOut: [],
  },
  Pinterest: {
    home: 'https://www.pinterest.com/pin-builder/',
    loggedIn: ['input[type="file"]', '[data-test-id="storyboard-selector-title"]', '[data-test-id="header-profile"]'],
    loggedOut: ['[data-test-id="login-button"]', 'input#email'],
  },
  Reddit: {
    home: 'https://www.reddit.com/submit',
    loggedIn: ['#USER_DROPDOWN_ID', 'textarea[name="title"]', 'faceplate-textarea-input[name="title"]', 'shreddit-composer'],
    loggedOut: ['a[href*="/login"]', 'input[name="username"]'],
  },
  Quora: {
    home: 'https://www.quora.com/',
    loggedIn: ['[href*="/profile/"]', '.q-box img[alt*="rofile"]'],
    loggedOut: ['input[type="password"]'],
  },
};

function signInError(platform) {
  return new BrowserPublishError(
    platform + ' is not signed in inside the app\'s native browser profile. Sign in to ' + platform
      + ' in Settings -> Native Browser, then retry.',
    'not_signed_in',
  );
}

async function ensureSignedIn(driver, platform) {
  const flow = FLOWS[platform];
  const url = await driver.currentUrl();
  if (LOGIN_URL_RE.test(url)) throw signInError(platform);
  const loggedIn = flow.loggedIn.length ? await driver.waitFor(() => driver.has(flow.loggedIn), 12000) : '';
  if (loggedIn) return true;
  const after = await driver.currentUrl();
  if (LOGIN_URL_RE.test(after)) throw signInError(platform);
  const loggedOut = flow.loggedOut.length ? await driver.has(flow.loggedOut) : '';
  if (loggedOut) throw signInError(platform);
  if (platform === 'YouTube' || platform === 'TikTok') {
    // Both redirect signed-out visitors to a login page; no upload control means not signed in.
    throw signInError(platform);
  }
  // Signed-in markers change with site redesigns; continue and let later steps fail clearly.
  return false;
}

function validateJob(job) {
  const platform = job.platform;
  if (!BROWSER_PUBLISH_PLATFORMS.includes(platform)) {
    throw new BrowserPublishError('Browser automation publishing is not supported for ' + (platform || 'this platform') + '.', 'unsupported_platform');
  }
  for (const item of job.items) {
    if (item.remoteMediaUrl && !item.mediaPath) {
      throw new BrowserPublishError('The attached media is a remote link that could not be downloaded for browser upload.', 'remote_media_unavailable');
    }
    if (item.mediaPath && !fs.existsSync(item.mediaPath)) {
      throw new BrowserPublishError('Media file not found for browser upload: ' + path.basename(item.mediaPath), 'media_missing');
    }
  }
  const first = job.items[0] || {};
  if (platform === 'Threads') {
    job.items.forEach((item, i) => {
      if (!item.text && !item.mediaPath) {
        throw new BrowserPublishError('Threads post ' + (i + 1) + ' needs text or an image/video. Nothing was published.', 'empty_post');
      }
    });
    return;
  }
  if (platform === 'YouTube' || platform === 'TikTok') {
    if (!first.mediaPath || first.mediaKind !== 'video') {
      throw new BrowserPublishError(platform + ' browser publishing needs a local video file.', 'media_required');
    }
    return;
  }
  if (platform === 'Instagram' || platform === 'Pinterest') {
    if (!first.mediaPath) {
      throw new BrowserPublishError(platform + ' browser publishing needs a local image or video file.', 'media_required');
    }
    return;
  }
  if (!first.text && !first.mediaPath) {
    throw new BrowserPublishError('Nothing to publish: the post has no text and no media.', 'empty_post');
  }
}

async function confirmPublished(driver, { composerSelectors, successPhrases, timeoutMs = 60000 }) {
  const ok = await driver.waitFor(async () => {
    if (successPhrases && successPhrases.length) {
      const hit = await driver.bodyHas(successPhrases);
      if (hit) return 'toast';
    }
    if (composerSelectors && composerSelectors.length && !(await driver.has(composerSelectors))) return 'closed';
    return '';
  }, timeoutMs);
  return ok || '';
}

const flows = {
  async Threads(driver, job) {
    await driver.click(
      ['svg[aria-label="Create"]', 'a[href="/intent/post"]'],
      ['create', "what's new?", 'new thread', 'start a thread'],
      { required: true, label: 'the Threads "Create" button' },
    );
    const editor = [
      'div[role="dialog"] div[contenteditable="true"]',
      'div[contenteditable="true"][role="textbox"]',
      'div[contenteditable="true"]',
    ];
    const dialog = 'div[role="dialog"]';
    await driver.waitFor(() => driver.has(editor), 15000);
    for (let i = 0; i < job.items.length; i += 1) {
      const item = job.items[i];
      if (i > 0) {
        await driver.click([], ['add to thread'], { scope: dialog, required: true, label: 'the "Add to thread" button' });
        await driver.wait(600);
      }
      await driver.typeInto(editor, item.text, { index: 'last', required: !item.mediaPath, label: 'the Threads composer' });
      if (item.mediaPath) {
        const hasInput = await driver.evaluate(scriptHasAttached(['div[role="dialog"] input[type="file"]', 'input[type="file"]']));
        if (!hasInput) {
          await driver.click(
            ['div[role="dialog"] svg[aria-label="Attach media"]', 'svg[aria-label="Attach media"]', 'svg[aria-label*="Attach"]'],
            ['attach media'],
            { scope: dialog, timeoutMs: 5000 },
          );
        }
        await driver.attachFile(item.mediaPath, { kind: item.mediaKind, scope: dialog, label: 'Threads composer' });
      }
    }
    const submitTexts = job.isThread ? ['post all', 'post'] : ['post'];
    await driver.click(['div[role="dialog"] [aria-label="Post"]'], submitTexts, { scope: dialog, required: true, label: 'the Threads "Post" button' });
    const confirmed = await confirmPublished(driver, {
      composerSelectors: ['div[role="dialog"] div[contenteditable="true"]'],
      successPhrases: ['posted'],
    });
    if (!confirmed) throw new BrowserPublishError('Threads did not confirm the post (the composer stayed open).', 'not_confirmed');
    const url = await driver.findHref(['threads\\.(com|net)/@[^/]+/post/']);
    return { url: url || null, confirmed, threadCount: job.items.length };
  },

  async Facebook(driver, job) {
    const item = job.items[0];
    const account = job.account || {};
    const explicitTarget = job.facebookTarget || null;
    const isPersonal = explicitTarget === 'personal';
    const isPage = !isPersonal && (
      explicitTarget === 'page'
      || /page|fanpage/i.test(String(account.type || ''))
      || /page|fanpage/i.test(String(account.platform || ''))
    );

    if (job.facebookPlacement === 'story') {
      if (isPage && account.id && /^\d+$/.test(String(account.id))) {
        await driver.page.goto('https://www.facebook.com/' + String(account.id), { waitUntil: 'domcontentloaded', timeout: 90000 });
        await driver.wait(driver.timing.settleMs);
      }
      await driver.page.goto('https://www.facebook.com/stories/create', { waitUntil: 'domcontentloaded', timeout: 90000 });
      await driver.wait(driver.timing.settleMs);

      if (item.mediaPath) {
        const hasInput = await driver.evaluate(scriptHasAttached(['input[type="file"]']));
        if (!hasInput) {
          await driver.click(
            ['[aria-label*="Create a photo story" i]', '[aria-label*="photo story" i]'],
            ['create a photo story', 'photo story'],
            { timeoutMs: 8000, label: 'Facebook Photo/Video Story button' },
          );
        }
        await driver.attachFile(item.mediaPath, { kind: item.mediaKind, label: 'Facebook Story creator' });
        if (item.mediaKind === 'video') await driver.wait(4000);
        if (item.text) {
          const addedTextBtn = await driver.click(
            ['[aria-label="Add text"]', '[aria-label="Add Text"]'],
            ['add text'],
            { timeoutMs: 3000 },
          );
          if (addedTextBtn) {
            await driver.typeInto(
              ['textarea', 'div[contenteditable="true"][role="textbox"]', 'div[contenteditable="true"]'],
              item.text.slice(0, 180),
              { required: false, label: 'Facebook Story text overlay' },
            );
          }
        }
      } else {
        await driver.click(
          ['[aria-label*="Create a text story" i]', '[aria-label*="text story" i]'],
          ['create a text story', 'text story'],
          { required: true, label: 'Facebook Text Story button' },
        );
        await driver.typeInto(
          ['textarea', 'div[contenteditable="true"][role="textbox"]', 'div[contenteditable="true"]'],
          item.text,
          { required: true, label: 'Facebook Text Story editor' },
        );
      }

      const shared = await driver.click(
        ['[aria-label="Share to story"]', '[aria-label="Share to Story"]', 'div[role="button"][aria-label*="Share to" i]'],
        ['share to story', 'share'],
        { timeoutMs: 12000, label: 'Facebook "Share to story" button' },
      );
      if (!shared) throw new BrowserPublishError('Could not find the Facebook "Share to story" button.', 'element_not_found');

      const confirmed = await confirmPublished(driver, {
        composerSelectors: ['[aria-label="Share to story"]', '[aria-label="Share to Story"]'],
        successPhrases: ['shared to your story', 'your story', 'story added', 'posted'],
        timeoutMs: item.mediaKind === 'video' ? 120000 : 60000,
      });
      if (!confirmed) throw new BrowserPublishError('Facebook did not confirm the Story publish.', 'not_confirmed');
      const url = await driver.findHref(['facebook\\.com/stories/']);
      return {
        url: url || 'https://www.facebook.com/stories/',
        confirmed,
        placement: 'story',
        facebookPlacement: 'story',
        facebookTarget: isPersonal ? 'personal' : (isPage ? 'page' : 'personal'),
      };
    }

    if (isPage && account.id && /^\d+$/.test(String(account.id))) {
      await driver.page.goto('https://www.facebook.com/' + String(account.id), { waitUntil: 'domcontentloaded', timeout: 90000 });
      await driver.wait(driver.timing.settleMs);
    }
    await driver.click(
      ['[aria-label^="What\'s on your mind"]', '[aria-label="Create a post"]', 'div[role="button"][aria-label*="mind"]'],
      ["what's on your mind", 'create a post'],
      { required: true, label: 'the Facebook post composer' },
    );
    const dialog = 'div[role="dialog"]';
    const editor = ['div[role="dialog"] div[contenteditable="true"][role="textbox"]', 'div[role="dialog"] div[contenteditable="true"]'];
    await driver.typeInto(editor, item.text, { required: !item.mediaPath, label: 'the Facebook composer text box' });
    if (item.mediaPath) {
      await driver.click(['div[role="dialog"] [aria-label="Photo/video"]'], ['photo/video'], { scope: dialog, timeoutMs: 6000 });
      await driver.attachFile(item.mediaPath, { scope: dialog, label: 'Facebook composer' });
      if (item.mediaKind === 'video') await driver.wait(4000);
    }
    // Facebook AI label at upload: turn on "Add AI label" in the composer before posting.
    let aiLabelToggle = 'skipped_disabled';
    if (!job.aiLabel || job.aiLabel.enabled !== false) {
      aiLabelToggle = await enableFacebookComposerAiLabel(driver, dialog);
    }
    let posted = await driver.click(['div[role="dialog"] [aria-label="Post"]'], ['post'], { scope: dialog, timeoutMs: 8000 });
    if (!posted) {
      await driver.click(['div[role="dialog"] [aria-label="Next"]'], ['next'], { scope: dialog, timeoutMs: 8000 });
      posted = await driver.click(
        ['div[role="dialog"] [aria-label="Post"]', 'div[role="dialog"] [aria-label="Share"]', 'div[role="dialog"] [aria-label="Publish"]'],
        ['post', 'share', 'publish'],
        { scope: dialog, timeoutMs: 10000 },
      );
    }
    if (!posted) throw new BrowserPublishError('Could not find the Facebook "Post" button.', 'element_not_found');
    const confirmed = await confirmPublished(driver, {
      composerSelectors: editor,
      successPhrases: item.mediaKind === 'video' ? ['your reel', 'being processed', 'video is being', 'posted'] : [],
      timeoutMs: item.mediaKind === 'video' ? 120000 : 60000,
    });
    if (!confirmed) throw new BrowserPublishError('Facebook did not confirm the post (the composer stayed open).', 'not_confirmed');
    const url = await driver.findHref(['facebook\\.com/.+/(posts|videos|reel)/', 'facebook\\.com/reel/']);
    return {
      url: url || null,
      confirmed,
      placement: 'feed',
      facebookPlacement: 'feed',
      facebookTarget: isPersonal ? 'personal' : (isPage ? 'page' : 'personal'),
      aiLabelToggle,
      aiLabelMetadata: job.aiLabel ? job.aiLabel.metadata : null,
    };
  },

  async Instagram(driver, job) {
    const item = job.items[0];
    await driver.click(['svg[aria-label="New post"]', '[aria-label="New post"]'], ['new post', 'create'], { required: true, label: 'the Instagram "New post" button' });
    await driver.click([], ['post'], { timeoutMs: 2500 });
    const dialog = 'div[role="dialog"]';
    const hasInput = await driver.evaluate(scriptHasAttached(['input[type="file"]']));
    if (!hasInput) await driver.click([], ['select from computer'], { scope: dialog, timeoutMs: 6000 });
    await driver.attachFile(item.mediaPath, { kind: item.mediaKind, label: 'Instagram composer' });
    await driver.wait(1500);
    await driver.click([], ['ok'], { timeoutMs: 1500 });
    for (let step = 0; step < 3; step += 1) {
      const next = await driver.click([], ['next'], { scope: dialog, timeoutMs: 8000 });
      if (!next) break;
    }
    await driver.typeInto(
      ['div[role="dialog"] [aria-label^="Write a caption"]', 'div[role="dialog"] div[contenteditable="true"]'],
      item.text,
      { required: false },
    );
    await driver.click([], ['share'], { scope: dialog, required: true, label: 'the Instagram "Share" button' });
    const confirmed = await driver.waitFor(
      () => driver.bodyHas(['your post has been shared', 'your reel has been shared', 'post shared', 'reel shared']),
      item.mediaKind === 'video' ? 180000 : 60000,
    );
    if (!confirmed) throw new BrowserPublishError('Instagram did not confirm the post was shared.', 'not_confirmed');
    const url = await driver.findHref(['instagram\\.com/(p|reel)/']);
    return { url: url || null, confirmed };
  },

  async Twitter(driver, job) {
    const item = job.items[0];
    const editor = ['[data-testid="tweetTextarea_0"]', 'div[contenteditable="true"][role="textbox"]'];
    if (!(await driver.has(editor))) {
      await driver.page.goto('https://x.com/compose/post', { waitUntil: 'domcontentloaded', timeout: 90000 });
      await driver.wait(driver.timing.settleMs);
    }
    await driver.typeInto(editor, item.text, { required: !item.mediaPath, label: 'the X composer' });
    if (item.mediaPath) await driver.attachFile(item.mediaPath, { kind: item.mediaKind, label: 'X composer' });
    await driver.click(['[data-testid="tweetButtonInline"]', '[data-testid="tweetButton"]'], ['post'], { required: true, label: 'the X "Post" button' });
    const confirmed = await confirmPublished(driver, {
      composerSelectors: ['[data-testid="tweetButton"]'],
      successPhrases: ['your post was sent', 'was sent'],
      timeoutMs: item.mediaKind === 'video' ? 180000 : 45000,
    });
    if (!confirmed) throw new BrowserPublishError('X did not confirm the post was sent.', 'not_confirmed');
    const url = await driver.findHref(['(x|twitter)\\.com/[^/]+/status/\\d+']);
    return { url: url || null, confirmed };
  },

  async LinkedIn(driver, job) {
    const item = job.items[0];
    await driver.click(['.share-box-feed-entry__trigger', 'button.share-box-feed-entry__trigger'], ['start a post'], { required: true, label: 'the LinkedIn "Start a post" button' });
    const editor = ['div.ql-editor[contenteditable="true"]', 'div[role="dialog"] div[contenteditable="true"]', 'div[role="textbox"][contenteditable="true"]'];
    if (item.mediaPath) {
      await driver.click(['[aria-label*="Add media"]', 'button[aria-label*="media"]'], ['add media'], { timeoutMs: 6000 });
      await driver.attachFile(item.mediaPath, { kind: item.mediaKind, label: 'LinkedIn composer' });
      await driver.click([], ['next', 'done'], { timeoutMs: 8000 });
    }
    await driver.typeInto(editor, item.text, { required: !item.mediaPath, label: 'the LinkedIn composer' });
    await driver.click(['button.share-actions__primary-action'], ['post'], { required: true, label: 'the LinkedIn "Post" button' });
    const confirmed = await confirmPublished(driver, {
      composerSelectors: editor,
      successPhrases: ['post successful', 'posted'],
      timeoutMs: item.mediaKind === 'video' ? 180000 : 60000,
    });
    if (!confirmed) throw new BrowserPublishError('LinkedIn did not confirm the post.', 'not_confirmed');
    const url = await driver.findHref(['linkedin\\.com/(feed/update|posts)/']);
    return { url: url || null, confirmed };
  },

  async YouTube(driver, job) {
    const item = job.items[0];
    await driver.click(['#create-icon', 'ytcp-button#create-icon'], ['create'], { required: true, label: 'the YouTube Studio "Create" button' });
    await driver.click(['tp-yt-paper-item#text-item-0'], ['upload videos'], { required: true, label: 'the "Upload videos" menu item' });
    await driver.attachFile(item.mediaPath, { kind: 'video', label: 'YouTube upload dialog' });
    const titleBox = ['ytcp-video-title #textbox', '#title-textarea #textbox'];
    await driver.waitFor(() => driver.has(titleBox), 60000);
    const title = item.title || (item.text ? item.text.split('\n')[0].slice(0, 100) : '') || path.parse(item.mediaPath).name;
    // The title box is pre-filled with the file name; replace it.
    await driver.evaluate(domScript(`
      const sels = ${JSON.stringify(titleBox)};
      for (const s of sels) {
        const el = __all(s).filter(__visible)[0];
        if (!el) continue;
        el.focus();
        document.execCommand('selectAll', false, null);
        document.execCommand('delete', false, null);
        return true;
      }
      return false;
    `));
    await driver.typeInto(titleBox, title, { required: false });
    if (item.text) await driver.typeInto(['ytcp-video-description #textbox', '#description-textarea #textbox'], item.text, { required: false });
    await driver.click(['tp-yt-paper-radio-button[name="VIDEO_MADE_FOR_KIDS_NOT_MFK"]', '[name="VIDEO_MADE_FOR_KIDS_NOT_MFK"]'], ["no, it's not made for kids"], { timeoutMs: 8000 });
    for (let i = 0; i < 3; i += 1) {
      await driver.click(['#next-button'], ['next'], { timeoutMs: 10000 });
    }
    const privacy = String(job.privacyStatus || 'unlisted').toLowerCase();
    const privacyName = privacy === 'public' ? 'PUBLIC' : (privacy === 'private' ? 'PRIVATE' : 'UNLISTED');
    await driver.click(['tp-yt-paper-radio-button[name="' + privacyName + '"]', '[name="' + privacyName + '"]'], [privacyName.toLowerCase()], { timeoutMs: 8000 });
    await driver.click(['#done-button'], ['save', 'publish'], { required: true, label: 'the YouTube "Save" button' });
    const url = await driver.waitFor(() => driver.findHref(['youtu\\.be/[\\w-]{6,}', 'youtube\\.com/(watch|shorts)']), 60000);
    const confirmed = url || await driver.bodyHas(['video published', 'video uploaded', 'processing']);
    if (!confirmed) throw new BrowserPublishError('YouTube Studio did not confirm the upload.', 'not_confirmed');
    return { url: url || null, confirmed: confirmed || 'submitted', privacyStatus: privacyName.toLowerCase() };
  },

  async Tumblr(driver, job) {
    const item = job.items[0];
    if (item.mediaPath) {
      const target = item.mediaKind === 'video' ? 'https://www.tumblr.com/new/video' : 'https://www.tumblr.com/new/photo';
      await driver.page.goto(target, { waitUntil: 'domcontentloaded', timeout: 90000 });
      await driver.wait(driver.timing.settleMs);
      await driver.attachFile(item.mediaPath, { kind: item.mediaKind, label: 'Tumblr editor' });
    }
    await driver.typeInto(
      ['.editor-plaintext[contenteditable="true"]', 'div[contenteditable="true"]', '[role="textbox"]'],
      item.text,
      { index: 'last', required: !item.mediaPath, label: 'the Tumblr editor' },
    );
    await driver.click(['button[aria-label="Post"]', '.create_post_button'], ['post now', 'post'], { required: true, label: 'the Tumblr "Post" button' });
    const confirmed = await driver.waitFor(async () => {
      const url = await driver.currentUrl();
      if (!/\/new\//.test(url)) return 'navigated';
      return driver.bodyHas(['posted']);
    }, item.mediaKind === 'video' ? 180000 : 45000);
    if (!confirmed) throw new BrowserPublishError('Tumblr did not confirm the post.', 'not_confirmed');
    const url = await driver.findHref(['tumblr\\.com/post/\\d+', 'tumblr\\.com/[^/]+/\\d+']);
    return { url: url || null, confirmed };
  },

  async TikTok(driver, job) {
    const item = job.items[0];
    await driver.attachFile(item.mediaPath, { kind: 'video', label: 'TikTok Studio upload' });
    await driver.wait(5000);
    await driver.typeInto(
      ['[data-e2e="caption-input"] div[contenteditable="true"]', 'div[contenteditable="true"]', '.public-DraftEditor-content'],
      item.text,
      { required: false },
    );
    await driver.click(['button[data-e2e="post_video_button"]', '[data-e2e="post_video_button"]'], ['post'], { required: true, label: 'the TikTok "Post" button' });
    await driver.click([], ['post now'], { timeoutMs: 4000 });
    const confirmed = await driver.waitFor(async () => {
      const url = await driver.currentUrl();
      if (/tiktokstudio\/content|\/content/.test(url)) return 'navigated';
      return driver.bodyHas(['uploaded']);
    }, 240000);
    if (!confirmed) throw new BrowserPublishError('TikTok did not confirm the upload.', 'not_confirmed');
    return { url: null, confirmed };
  },

  async Pinterest(driver, job) {
    const item = job.items[0];
    await driver.attachFile(item.mediaPath, { label: 'Pin builder' });
    await driver.wait(3000);
    const title = item.title || (item.text ? item.text.split('\n')[0].slice(0, 100) : '');
    await driver.typeInto(['#storyboard-selector-title', 'textarea[placeholder*="title" i]', 'input[placeholder*="title" i]'], title, { required: false });
    await driver.typeInto(
      ['div[aria-label*="escription"][contenteditable="true"]', 'textarea[placeholder*="escription"]'],
      item.text,
      { required: false },
    );
    await driver.click(['[data-test-id="board-dropdown-select-button"]'], ['select', 'choose a board'], { timeoutMs: 6000 });
    if (job.boardName) await driver.click([], [job.boardName], { timeoutMs: 5000 });
    else await driver.click(['[data-test-id="board-row"]'], [], { timeoutMs: 5000 });
    await driver.click(
      ['[data-test-id="board-dropdown-save-button"]', 'button[data-test-id="storyboard-creation-nav-done"]'],
      ['publish', 'save'],
      { required: true, label: 'the Pinterest "Publish" button' },
    );
    const confirmed = await driver.waitFor(
      async () => (await driver.bodyHas(['saved to', 'published', 'see your pin'])) || driver.findHref(['pinterest\\.[a-z.]+/pin/\\d+']),
      item.mediaKind === 'video' ? 180000 : 60000,
    );
    if (!confirmed) throw new BrowserPublishError('Pinterest did not confirm the Pin was published.', 'not_confirmed');
    const url = await driver.findHref(['pinterest\\.[a-z.]+/pin/\\d+']);
    return { url: url || null, confirmed };
  },

  async Reddit(driver, job) {
    const item = job.items[0];
    if (job.subreddit) {
      const sub = job.subreddit.replace(/^\/?r\//i, '');
      await driver.page.goto('https://www.reddit.com/r/' + encodeURIComponent(sub) + '/submit', { waitUntil: 'domcontentloaded', timeout: 90000 });
      await driver.wait(driver.timing.settleMs);
    }
    const title = item.title || (item.text ? item.text.split('\n')[0].slice(0, 300) : '') || 'New post';
    await driver.typeInto(
      ['textarea[name="title"]', 'faceplate-textarea-input[name="title"] textarea', '[placeholder*="Title"]'],
      title,
      { required: true, label: 'the Reddit title field' },
    );
    if (item.mediaPath) {
      await driver.click([], ['images & video', 'images &amp; video'], { timeoutMs: 5000 });
      await driver.attachFile(item.mediaPath, { kind: item.mediaKind, label: 'Reddit composer' });
    } else if (item.text && item.text !== title) {
      await driver.typeInto(['shreddit-composer div[contenteditable="true"]', 'div[contenteditable="true"]', 'textarea[name="body"]'], item.text, { index: 'last', required: false });
    }
    await driver.click(['button[type="submit"]', '#submit-post-button'], ['post'], { required: true, label: 'the Reddit "Post" button' });
    const confirmed = await driver.waitFor(async () => {
      const url = await driver.currentUrl();
      return /\/comments\//.test(url) ? url : '';
    }, 60000);
    if (!confirmed) throw new BrowserPublishError('Reddit did not confirm the post.', 'not_confirmed');
    return { url: confirmed, confirmed: 'navigated' };
  },

  async Quora(driver, job) {
    const item = job.items[0];
    await driver.click([], ['add question', 'post'], { timeoutMs: 6000 });
    await driver.click([], ['create post'], { timeoutMs: 6000, required: true, label: 'the Quora "Create Post" option' });
    await driver.typeInto(['div[contenteditable="true"]', 'div[role="textbox"]'], item.text, { required: !item.mediaPath, label: 'the Quora post editor' });
    if (item.mediaPath) {
      await driver.click(['[aria-label*="mage"]'], [], { timeoutMs: 4000 });
      await driver.attachFile(item.mediaPath, { kind: item.mediaKind, label: 'Quora post editor' });
    }
    await driver.click([], ['post'], { required: true, label: 'the Quora "Post" button' });
    const confirmed = await confirmPublished(driver, { composerSelectors: ['div[role="dialog"] div[contenteditable="true"]'], successPhrases: ['posted'] });
    if (!confirmed) throw new BrowserPublishError('Quora did not confirm the post.', 'not_confirmed');
    const url = await driver.findHref(['quora\\.com/[^/]+/posts?/']);
    return { url: url || null, confirmed };
  },
};

/**
 * Run the platform flow on an already launched page.
 */
async function publishJobOnPage(page, job, options = {}) {
  validateJob(job);
  const driver = createDriver(page, options);
  const flow = FLOWS[job.platform];
  await page.goto(flow.home, { waitUntil: 'domcontentloaded', timeout: 90000 });
  await driver.wait(driver.timing.settleMs);
  await ensureSignedIn(driver, job.platform);
  const outcome = await flows[job.platform](driver, job);
  return outcome || {};
}

// ---------------------------------------------------------------------------
// Signed-in browser session (native browser launcher + persistent profile)
// ---------------------------------------------------------------------------

function resolveUserDataPath(options = {}) {
  const explicit = cleanString(options.userDataPath) || cleanString(process.env.SI_USER_DATA_PATH);
  if (explicit) return explicit;
  try {
    // Only resolvable inside the Electron main process.
    const electron = require('electron');
    if (electron && typeof electron === 'object' && electron.app && typeof electron.app.getPath === 'function') {
      return electron.app.getPath('userData');
    }
  } catch (e) { /* not running in Electron */ }
  const appData = process.env.APPDATA;
  if (appData) {
    for (const name of ['Social Imperialism', 'desktop']) {
      const dir = path.join(appData, name);
      if (fs.existsSync(dir)) return dir;
    }
  }
  return null;
}

let sessionChain = Promise.resolve();

// One automated publishing browser at a time: a persistent profile cannot be
// opened by two browser processes at once.
function withBrowserLock(fn) {
  const run = sessionChain.then(fn, fn);
  sessionChain = run.catch(() => {});
  return run;
}

async function defaultSessionFactory(options = {}) {
  const nativeBrowser = options.nativeBrowser || require('./nativeBrowserLauncher');
  const userDataPath = resolveUserDataPath(options);
  if (!userDataPath) {
    throw new BrowserPublishError('The desktop app data folder for the signed-in browser profile could not be located.', 'no_profile_dir');
  }
  const store = options.store && typeof options.store.getItem === 'function'
    ? options.store
    : { getItem: () => null, setItem: () => {} };
  return nativeBrowser.launchNativeBrowser({
    store,
    userDataPath,
    // 'default' is the persistent profile the Native Browser settings open, so
    // platforms signed in there are available to automated publishing.
    profileKey: options.browserProfileKey || 'default',
    headless: options.browserHeadless === true,
    // Never attach to, or close, a window the user is browsing in.
    reuseActive: false,
  });
}

/**
 * Publish a job with the signed-in browser.
 * `options.browserSessionFactory` may return { page, close } (used by tests);
 * otherwise the native browser launcher opens the persistent profile.
 */
async function publishViaBrowser(job, options = {}) {
  const factory = typeof options.browserSessionFactory === 'function' ? options.browserSessionFactory : defaultSessionFactory;
  return withBrowserLock(async () => {
    let session = null;
    try {
      session = await factory(options);
      if (!session || !session.page) {
        throw new BrowserPublishError('The signed-in browser session could not be started.', 'no_session');
      }
      return await publishJobOnPage(session.page, job, options);
    } finally {
      if (session) {
        try {
          if (typeof session.close === 'function') await session.close();
          else if (session.browser && typeof session.browser.close === 'function') await session.browser.close();
        } catch (e) { /* ignore */ }
      }
    }
  });
}

module.exports = {
  BROWSER_PUBLISH_PLATFORMS,
  BrowserPublishError,
  FLOWS,
  canonicalBrowserPlatform,
  isBrowserPublishSupported,
  buildBrowserPublishJob,
  collectThreadEntries,
  hasThreadChain,
  publishJobOnPage,
  publishViaBrowser,
  resolveUserDataPath,
  truncateGraphemes,
};
