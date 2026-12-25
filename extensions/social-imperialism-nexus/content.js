/**
 * Social Imperialism Nexus Capture — feed, competitor, and viral-format extractor.
 */
(function siNexusContent() {
  function textOf(el) {
    return (el && (el.innerText || el.textContent) || '').replace(/\s+/g, ' ').trim();
  }

  function meta(property) {
    const el = document.querySelector(`meta[property="${property}"], meta[name="${property}"]`);
    return el ? (el.getAttribute('content') || '').trim() : '';
  }

  function detectPlatform(hostname) {
    const host = String(hostname || '').replace(/^www\./, '').toLowerCase();
    const map = [
      ['facebook.com', 'facebook'], ['instagram.com', 'instagram'], ['twitter.com', 'twitter'],
      ['x.com', 'twitter'], ['youtube.com', 'youtube'], ['tiktok.com', 'tiktok'],
      ['linkedin.com', 'linkedin'], ['reddit.com', 'reddit'], ['pinterest.com', 'pinterest'],
      ['threads.net', 'threads'], ['threads.com', 'threads'], ['bsky.app', 'bluesky'],
      ['tumblr.com', 'tumblr'], ['twitch.tv', 'twitch'], ['quora.com', 'quora'],
    ];
    for (const [h, id] of map) {
      if (host === h || host.endsWith('.' + h)) return id;
    }
    return 'web';
  }

  function collectFeedItems(limit) {
    const nodes = [
      ...document.querySelectorAll('article, [data-testid="tweet"], [role="article"], .feed-shared-update-v2, ytd-rich-item-renderer, [data-e2e="recommend-list-item-container"]'),
    ];
    const items = [];
    for (const node of nodes.slice(0, limit || 8)) {
      const caption = textOf(node).slice(0, 500);
      if (!caption) continue;
      const link = node.querySelector('a[href*="/status/"], a[href*="/p/"], a[href*="/watch"], a[href*="/reel/"], a[href*="/posts/"]');
      items.push({
        caption,
        url: link ? new URL(link.getAttribute('href'), location.href).href : location.href,
        author: textOf(node.querySelector('h2, h3, strong, [data-testid="User-Name"]')).slice(0, 80),
      });
    }
    return items;
  }

  function viralFormat(caption) {
    const text = String(caption || '');
    const lines = text.split(/\n+/).map((l) => l.trim()).filter(Boolean);
    const hook = lines[0] || text.slice(0, 80);
    const hashtags = [...text.matchAll(/#\w+/g)].map((m) => m[0]).slice(0, 12);
    const cta = /(comment|share|follow|link in bio|dm me|save this)/i.test(text);
    return {
      hook,
      lineCount: lines.length || 1,
      hashtags,
      hasCta: cta,
      mediaHint: document.querySelector('video') ? 'video' : (document.querySelector('img') ? 'image' : 'text'),
    };
  }

  function extractNexus() {
    const caption = meta('og:description') || textOf(document.querySelector('article, h1')) || document.title;
    const feed = collectFeedItems(8);
    return {
      source: 'social-imperialism-nexus',
      platform: detectPlatform(location.hostname),
      url: location.href,
      title: document.title,
      author: meta('og:site_name') || textOf(document.querySelector('h1, h2')),
      handle: (location.pathname.split('/').filter(Boolean)[0] || '').replace('@', ''),
      caption: String(caption).slice(0, 4000),
      text: String(caption).slice(0, 4000),
      images: [meta('og:image')].filter(Boolean),
      videos: [meta('og:video')].filter(Boolean),
      feed,
      competitor: {
        handle: (location.pathname.split('/').filter(Boolean)[0] || '').replace('@', ''),
        profileUrl: location.origin + location.pathname,
      },
      viralFormat: viralFormat(caption),
      capturedAt: new Date().toISOString(),
    };
  }

  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (msg && msg.type === 'SI_NEXUS_EXTRACT') {
      try {
        sendResponse({ ok: true, capture: extractNexus() });
      } catch (e) {
        sendResponse({ ok: false, error: e.message });
      }
      return true;
    }
    return false;
  });

  window.__SI_NEXUS_EXTRACT__ = extractNexus;
})();
