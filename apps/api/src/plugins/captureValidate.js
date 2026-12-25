const PLATFORMS = new Set([
  'facebook', 'instagram', 'twitter', 'youtube', 'tiktok', 'linkedin', 'reddit',
  'pinterest', 'snapchat', 'tumblr', 'twitch', 'flickr', 'medium', 'quora',
  'threads', 'bluesky', 'vimeo', 'web',
]);

const DESTINATIONS = new Set(['library', 'studio', 'campaigns', 'first-comment', 'commando']);

function isHttpUrl(value) {
  try {
    const u = new URL(String(value || ''));
    return u.protocol === 'http:' || u.protocol === 'https:';
  } catch (e) {
    return false;
  }
}

function clip(value, max) {
  return String(value || '').slice(0, max);
}

function validateCapturePayload(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { ok: false, error: 'Capture body must be an object' };
  }
  const url = clip(body.url, 2000);
  if (!isHttpUrl(url)) {
    return { ok: false, error: 'A valid http(s) url is required' };
  }
  const platform = clip(body.platform || 'web', 40).toLowerCase();
  if (!PLATFORMS.has(platform)) {
    return { ok: false, error: `Unsupported platform: ${platform}` };
  }
  const destination = clip(body.destination || 'library', 40).toLowerCase();
  if (!DESTINATIONS.has(destination)) {
    return { ok: false, error: `Unsupported destination: ${destination}` };
  }
  const images = Array.isArray(body.images) ? body.images.filter(isHttpUrl).slice(0, 12) : [];
  const videos = Array.isArray(body.videos) ? body.videos.filter(isHttpUrl).slice(0, 8) : [];
  const caption = clip(body.caption || body.text || body.title || '', 4000);
  if (!caption && !body.title) {
    return { ok: false, error: 'Capture needs a caption, text, or title' };
  }
  return {
    ok: true,
    capture: {
      source: clip(body.source || 'plugin-capture', 80),
      platform,
      url,
      title: clip(body.title || '', 300),
      author: clip(body.author || '', 200),
      handle: clip(body.handle || '', 120),
      caption,
      text: caption,
      images,
      videos,
      engagement: body.engagement && typeof body.engagement === 'object' ? body.engagement : {},
      feed: Array.isArray(body.feed) ? body.feed.slice(0, 20) : [],
      competitor: body.competitor && typeof body.competitor === 'object' ? body.competitor : null,
      viralFormat: body.viralFormat && typeof body.viralFormat === 'object' ? body.viralFormat : null,
      destination,
      capturedAt: body.capturedAt || new Date().toISOString(),
    },
  };
}

module.exports = { PLATFORMS, DESTINATIONS, validateCapturePayload, isHttpUrl };
