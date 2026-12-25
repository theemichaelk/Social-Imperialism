/**
 * Social Imperialism Capture — content extractor for 17+ social platforms.
 * Runs in the page and returns a structured capture payload.
 */
(function siCaptureContent() {
  const PLATFORMS = [
    { id: 'facebook', hosts: ['facebook.com'] },
    { id: 'instagram', hosts: ['instagram.com'] },
    { id: 'twitter', hosts: ['twitter.com', 'x.com'] },
    { id: 'youtube', hosts: ['youtube.com', 'youtu.be'] },
    { id: 'tiktok', hosts: ['tiktok.com'] },
    { id: 'linkedin', hosts: ['linkedin.com'] },
    { id: 'reddit', hosts: ['reddit.com'] },
    { id: 'pinterest', hosts: ['pinterest.com'] },
    { id: 'snapchat', hosts: ['snapchat.com'] },
    { id: 'tumblr', hosts: ['tumblr.com'] },
    { id: 'twitch', hosts: ['twitch.tv'] },
    { id: 'flickr', hosts: ['flickr.com'] },
    { id: 'medium', hosts: ['medium.com'] },
    { id: 'quora', hosts: ['quora.com'] },
    { id: 'threads', hosts: ['threads.net', 'threads.com'] },
    { id: 'bluesky', hosts: ['bsky.app'] },
    { id: 'vimeo', hosts: ['vimeo.com'] },
  ];

  function detectPlatform(hostname) {
    const host = String(hostname || '').replace(/^www\./, '').toLowerCase();
    for (const p of PLATFORMS) {
      if (p.hosts.some((h) => host === h || host.endsWith('.' + h))) return p.id;
    }
    return 'web';
  }

  function textOf(el) {
    return (el && (el.innerText || el.textContent) || '').replace(/\s+/g, ' ').trim();
  }

  function attr(el, name) {
    return el ? (el.getAttribute(name) || '') : '';
  }

  function meta(property) {
    const el = document.querySelector(`meta[property="${property}"], meta[name="${property}"]`);
    return el ? (el.getAttribute('content') || '').trim() : '';
  }

  function unique(list) {
    return [...new Set((list || []).filter(Boolean))];
  }

  function absUrl(url) {
    try { return new URL(url, location.href).href; } catch (e) { return url || ''; }
  }

  function collectMedia() {
    const images = [];
    const videos = [];
    document.querySelectorAll('img[src], img[data-src]').forEach((img) => {
      const src = img.currentSrc || img.src || img.getAttribute('data-src');
      if (src && !src.startsWith('data:') && (img.naturalWidth || img.width || 0) >= 80) {
        images.push(absUrl(src));
      }
    });
    document.querySelectorAll('video[src], video source[src], source[src]').forEach((node) => {
      const src = node.src || node.getAttribute('src');
      if (src) videos.push(absUrl(src));
    });
    const ogImage = meta('og:image');
    const ogVideo = meta('og:video') || meta('og:video:url');
    if (ogImage) images.unshift(absUrl(ogImage));
    if (ogVideo) videos.unshift(absUrl(ogVideo));
    return { images: unique(images).slice(0, 12), videos: unique(videos).slice(0, 8) };
  }

  function parseCount(raw) {
    if (raw == null) return null;
    const s = String(raw).replace(/,/g, '').trim();
    const m = s.match(/([\d.]+)\s*([KMB])?/i);
    if (!m) return null;
    let n = parseFloat(m[1]);
    const unit = (m[2] || '').toUpperCase();
    if (unit === 'K') n *= 1e3;
    if (unit === 'M') n *= 1e6;
    if (unit === 'B') n *= 1e9;
    return Number.isFinite(n) ? Math.round(n) : null;
  }

  function firstText(selectors) {
    for (const sel of selectors) {
      const el = document.querySelector(sel);
      const t = textOf(el);
      if (t) return t;
    }
    return '';
  }

  function firstAttr(selectors, name) {
    for (const sel of selectors) {
      const el = document.querySelector(sel);
      const v = attr(el, name);
      if (v) return v;
    }
    return '';
  }

  const EXTRACTORS = {
    facebook: () => ({
      author: firstText(['h2 a', 'strong a', '[data-ad-preview="message"]'] ) || meta('og:title'),
      handle: firstAttr(['h2 a', 'a[href*="facebook.com/"]'], 'href'),
      caption: firstText(['[data-ad-preview="message"]', '[data-testid="post_message"]', 'div[dir="auto"]']),
    }),
    instagram: () => ({
      author: firstText(['header a', 'a[href*="/"] span']) || meta('og:title'),
      handle: (location.pathname.split('/').filter(Boolean)[0] || '').replace('@', ''),
      caption: firstText(['h1', 'article span', 'meta[property="og:description"]']) || meta('og:description'),
    }),
    twitter: () => ({
      author: firstText(['[data-testid="User-Name"] span', 'article a[role="link"] span']),
      handle: firstText(['[data-testid="User-Name"]', 'a[href^="/"]']).replace(/^@/, ''),
      caption: firstText(['[data-testid="tweetText"]', 'article div[lang]']),
      likes: parseCount(firstText(['[data-testid="like"]', '[aria-label*="Like"]'])),
      comments: parseCount(firstText(['[data-testid="reply"]'])),
      shares: parseCount(firstText(['[data-testid="retweet"]'])),
    }),
    youtube: () => ({
      author: firstText(['#channel-name a', 'ytd-channel-name a', '#owner #text']),
      handle: firstAttr(['#channel-name a', 'ytd-channel-name a'], 'href'),
      caption: firstText(['h1.ytd-watch-metadata', 'h1 yt-formatted-string', 'h1']) || document.title,
      views: parseCount(firstText(['.view-count', '#info span'])),
    }),
    tiktok: () => ({
      author: firstText(['[data-e2e="browse-username"]', '[data-e2e="user-title"]', 'h2']),
      handle: firstText(['[data-e2e="browse-username"]', 'a[href*="/@"]']),
      caption: firstText(['[data-e2e="browse-video-desc"]', '[data-e2e="video-desc"]', 'h1']),
    }),
    linkedin: () => ({
      author: firstText(['.update-components-actor__name', '.feed-shared-actor__name', 'h1']),
      handle: firstAttr(['.update-components-actor__container a', 'a.app-aware-link'], 'href'),
      caption: firstText(['.feed-shared-update-v2__description', '.update-components-text', 'article']),
    }),
    reddit: () => ({
      author: firstText(['[data-testid="post_author_link"]', 'a[href*="/user/"]', '.author']),
      handle: firstText(['[data-testid="post_author_link"]', '.author']),
      caption: firstText(['h1', '[slot="title"]', 'a.title']) || document.title,
      comments: parseCount(firstText(['[data-testid="comment-count"]', '.comments'])),
    }),
    pinterest: () => ({
      author: firstText(['[data-test-id="creator-profile-name"]', 'h1']),
      caption: firstText(['[data-test-id="pin-closeup-description"]', 'h1']) || meta('og:description'),
    }),
    snapchat: () => ({
      author: firstText(['h1', 'h2']) || meta('og:title'),
      caption: meta('og:description') || document.title,
    }),
    tumblr: () => ({
      author: firstText(['.post-header a', 'header a', 'h1']),
      caption: firstText(['article', '.post-content', 'h1']) || meta('og:description'),
    }),
    twitch: () => ({
      author: firstText(['h1', '[data-a-target="stream-title"]']) || meta('og:title'),
      caption: firstText(['[data-a-target="stream-title"]', 'h2']) || meta('og:description'),
    }),
    flickr: () => ({
      author: firstText(['.owner-name', 'a.avatar + a', 'h1']),
      caption: firstText(['.photo-title', 'h1']) || document.title,
    }),
    medium: () => ({
      author: firstText(['[data-testid="authorName"]', 'a[rel="noopener follow"]', 'h2']),
      caption: firstText(['h1']) || document.title,
    }),
    quora: () => ({
      author: firstText(['.puppeteer_test_question_author', 'a[href*="/profile/"]']),
      caption: firstText(['.puppeteer_test_question_title', 'h1']) || document.title,
    }),
    threads: () => ({
      author: firstText(['header a', 'h1', 'span[dir="auto"]']),
      caption: firstText(['article span', 'h1']) || meta('og:description'),
    }),
    bluesky: () => ({
      author: firstText(['[data-testid="profileHeaderDisplayName"]', 'h1', 'a[href*="/profile/"]']),
      handle: firstText(['[data-testid="profileHeaderHandle"]', 'div']),
      caption: firstText(['[data-testid="postText"]', 'article']) || meta('og:description'),
    }),
    vimeo: () => ({
      author: firstText(['.owner a', 'a[href*="vimeo.com/"]', 'h2']),
      caption: firstText(['h1']) || document.title,
    }),
  };

  function extractCapture() {
    const platform = detectPlatform(location.hostname);
    const extra = (EXTRACTORS[platform] && EXTRACTORS[platform]()) || {};
    const media = collectMedia();
    const caption = extra.caption || meta('og:description') || meta('description') || document.title;
    const author = extra.author || meta('og:site_name') || '';
    const handle = String(extra.handle || '').replace(/^https?:\/\/[^/]+\//, '').replace(/^@/, '').slice(0, 120);
    return {
      source: 'social-imperialism-capture',
      platform,
      url: location.href,
      title: document.title,
      author,
      handle,
      caption: String(caption || '').slice(0, 4000),
      text: String(caption || '').slice(0, 4000),
      images: media.images,
      videos: media.videos,
      engagement: {
        likes: extra.likes ?? null,
        comments: extra.comments ?? null,
        shares: extra.shares ?? null,
        views: extra.views ?? null,
      },
      capturedAt: new Date().toISOString(),
      destination: 'library',
    };
  }

  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (msg && msg.type === 'SI_EXTRACT_CAPTURE') {
      try {
        sendResponse({ ok: true, capture: extractCapture() });
      } catch (e) {
        sendResponse({ ok: false, error: e.message });
      }
      return true;
    }
    return false;
  });

  window.__SI_CAPTURE_EXTRACT__ = extractCapture;
})();
