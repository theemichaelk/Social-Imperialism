'use strict';
/*
 * Injected on demand (activeTab) into the current tab. Reads the visible profile metadata and
 * posts, or the focused/visible single post. Returns plain data only; nothing is sent anywhere
 * from the page itself.
 */
(() => {
  if (window.__siCompanionCapture) return;
  window.__siCompanionCapture = true;

  const clean = (s, max = 3000) => String(s || '').replace(/\r\n?/g, '\n').replace(/[^\S\n]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim().slice(0, max);
  const meta = (key) => {
    const el = document.querySelector(`meta[property="${key}"], meta[name="${key}"]`);
    return el ? clean(el.getAttribute('content'), 1000) : '';
  };
  const abs = (u) => { try { return u ? new URL(u, location.href).toString() : null; } catch (_) { return null; } };

  function parseCount(text) {
    const m = /([\d.,]+)\s*([KkMm])?/.exec(String(text || '').replace(/,/g, ''));
    if (!m) return 0;
    const n = parseFloat(m[1]);
    if (!Number.isFinite(n)) return 0;
    return Math.round(n * (m[2] && /k/i.test(m[2]) ? 1e3 : m[2] && /m/i.test(m[2]) ? 1e6 : 1));
  }

  function engagementOf(el) {
    const out = { likes: 0, comments: 0, shares: 0, views: 0 };
    const labels = [];
    el.querySelectorAll('[aria-label]').forEach((n) => labels.push(n.getAttribute('aria-label')));
    labels.push(el.innerText || '');
    const text = labels.join(' | ');
    const pick = (re) => { const m = re.exec(text); return m ? parseCount(m[1]) : 0; };
    out.likes = pick(/([\d.,]+\s*[KkMm]?)\s*(?:likes?|reactions?)/i) || pick(/(?:likes?|reactions?)\s*:?\s*([\d.,]+\s*[KkMm]?)/i);
    out.comments = pick(/([\d.,]+\s*[KkMm]?)\s*(?:comments?|repl(?:y|ies))/i);
    out.shares = pick(/([\d.,]+\s*[KkMm]?)\s*(?:shares?|reposts?)/i);
    out.views = pick(/([\d.,]+\s*[KkMm]?)\s*(?:views?|plays?)/i);
    return out;
  }

  function postUrlOf(el) {
    const links = Array.from(el.querySelectorAll('a[href]')).map((a) => a.getAttribute('href') || '');
    const hit = links.find((h) => /\/(posts?|status|p|reel|reels|video|watch|comments|pin|pulse)\//i.test(h) || /[?&]v=/.test(h));
    return abs(hit || null);
  }

  function imageOf(el) {
    const imgs = Array.from(el.querySelectorAll('img')).filter((img) => (img.naturalWidth || img.width || 0) >= 150);
    return imgs.length ? abs(imgs[0].currentSrc || imgs[0].src) : null;
  }

  function postTextOf(el) {
    const candidates = Array.from(el.querySelectorAll('[data-ad-preview="message"], [data-testid="tweetText"], [dir="auto"], p, h1, h2, h3'))
      .map((n) => clean(n.innerText, 3000)).filter((t) => t.length >= 8);
    candidates.sort((a, b) => b.length - a.length);
    return candidates[0] || clean(el.innerText, 1500);
  }

  function collectPosts() {
    const selectors = ['article', '[role="article"]', '[data-testid="tweet"]', 'ytd-rich-item-renderer', 'ytd-grid-video-renderer', '.feed-shared-update-v2', 'shreddit-post', '[data-test-id="pin"]'];
    const nodes = [];
    for (const sel of selectors) document.querySelectorAll(sel).forEach((n) => { if (!nodes.includes(n)) nodes.push(n); });
    const posts = [];
    for (const el of nodes.slice(0, 60)) {
      const text = postTextOf(el);
      if (!text) continue;
      const time = el.querySelector('time');
      posts.push({
        text,
        url: postUrlOf(el),
        image: imageOf(el),
        publishedAt: time ? (time.getAttribute('datetime') || clean(time.innerText, 40)) : undefined,
        engagement: engagementOf(el),
      });
      if (posts.length >= 40) break;
    }
    return posts;
  }

  function platformOf() {
    const h = location.hostname.toLowerCase();
    const map = [['facebook', 'facebook'], ['instagram', 'instagram'], ['linkedin', 'linkedin'], ['threads', 'threads'], ['tiktok', 'tiktok'], ['youtube', 'youtube'], ['pinterest', 'pinterest'], ['reddit', 'reddit'], ['bsky', 'bluesky'], ['x.com', 'x'], ['twitter', 'x']];
    const hit = map.find(([k]) => h.includes(k));
    return hit ? hit[1] : 'web';
  }

  function captureProfile() {
    return {
      kind: 'profile',
      url: location.href.split('#')[0],
      platform: platformOf(),
      displayName: meta('og:title') || clean(document.title, 200),
      bio: meta('og:description') || meta('description'),
      image: abs(meta('og:image')),
      posts: collectPosts(),
    };
  }

  function capturePost() {
    const selection = clean(String(window.getSelection ? window.getSelection() : ''), 3000);
    const posts = collectPosts();
    const score = (p) => p.engagement.likes + p.engagement.comments * 2 + p.engagement.shares * 3;
    const isPostPage = /\/(posts?|status|p|reel|reels|video|watch|comments|pin)\//i.test(location.pathname) || /[?&]v=/.test(location.search);
    let best = null;
    if (isPostPage && posts.length) best = posts[0];
    else if (posts.length) best = posts.slice().sort((a, b) => score(b) - score(a))[0];
    const caption = selection || (best && best.text) || meta('og:description') || meta('description') || clean(document.title, 500);
    return {
      kind: 'post',
      url: (best && best.url) || location.href.split('#')[0],
      caption,
      imageUrl: (best && best.image) || abs(meta('og:image')),
      author: meta('og:title') || clean(document.title, 200),
      platform: platformOf(),
      engagement: best ? best.engagement : null,
    };
  }

  // Research Library capture: files only what is visible on the tab the user already has open.
  function captureResearch() {
    const profile = captureProfile();
    const single = capturePost();
    const isPostPage = /\/(posts?|status|p|reel|reels|video|watch|comments|pin)\//i.test(location.pathname) || /[?&]v=/.test(location.search);
    const eng = (e, k) => (e && e[k]) || 0;
    const posts = isPostPage
      ? [{ content: single.caption, url: single.url, mediaUrl: single.imageUrl || undefined, platform: single.platform, reactions: eng(single.engagement, 'likes'), comments: eng(single.engagement, 'comments'), shares: eng(single.engagement, 'shares'), views: eng(single.engagement, 'views') }]
      : profile.posts.map((p) => ({ content: p.text, url: p.url || undefined, mediaUrl: p.image || undefined, postedAt: p.publishedAt || undefined, platform: profile.platform, reactions: eng(p.engagement, 'likes'), comments: eng(p.engagement, 'comments'), shares: eng(p.engagement, 'shares'), views: eng(p.engagement, 'views') }));
    return {
      kind: 'research',
      profile: { name: profile.displayName, url: profile.url, platform: profile.platform },
      posts,
      source: 'companion-extension',
    };
  }

  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    try {
      if (msg && msg.type === 'SI_CAPTURE_PROFILE') sendResponse({ ok: true, data: captureProfile() });
      else if (msg && msg.type === 'SI_CAPTURE_POST') sendResponse({ ok: true, data: capturePost() });
      else if (msg && msg.type === 'SI_CAPTURE_RESEARCH') sendResponse({ ok: true, data: captureResearch() });
      else sendResponse({ ok: false, error: 'Unknown capture request' });
    } catch (err) {
      sendResponse({ ok: false, error: String((err && err.message) || 'Capture failed') });
    }
    return false;
  });
})();
