'use strict';
/**
 * Facebook AI label at upload — orchestration.
 *
 * Default ON for every Facebook publish (personal profile, Pages, Groups, stories).
 * Per-post override: post.aiLabel / post.facebookAiLabel / post.aiGenerated = false
 * (also accepts "false"/"off"/"0"/"no"). Global opt-out: SI_FACEBOOK_AI_LABEL=off.
 *
 * 1. Images (PNG/JPEG/WebP) get the IPTC DigitalSourceType XMP marker embedded in a
 *    temp copy before upload (API multipart upload or signed-in browser upload).
 *    Remote image URLs are downloaded, tagged and uploaded as a local file so the
 *    bytes Facebook receives carry the marker.
 * 2. Page posts published through the Graph API get Meta's self-disclosure set right
 *    after publishing: POST /v27.0/{page-post-id} is_ai_generated=true (Graph API
 *    v27.0 post-edit field). Page Reels get is_ai_generated=true in the publish call.
 * 3. The signed-in browser composer turns on "Add AI label" before posting.
 */

const fs = require('fs');
const os = require('os');
const path = require('path');
const meta = require('./facebookAiLabelMetadata');
const { resolveMediaSource, resolveLocalFilePath } = require('./platforms/localMedia');

const GRAPH_V27 = 'https://graph.facebook.com/v27.0';
const MAX_REMOTE_BYTES = 25 * 1024 * 1024;

function parseBool(v) {
  if (v === undefined || v === null || v === '') return null;
  if (typeof v === 'boolean') return v;
  const s = String(v).trim().toLowerCase();
  if (['false', 'off', '0', 'no', 'disabled'].includes(s)) return false;
  if (['true', 'on', '1', 'yes', 'enabled'].includes(s)) return true;
  return null;
}

function isFacebookPost(postData = {}) {
  const labels = [postData.platform, postData.accountPlatform, postData.targetPlatform]
    .map((v) => String(v || '').toLowerCase());
  if (labels.some((l) => l.includes('instagram'))) return false;
  return labels.some((l) => l.includes('facebook') || l === 'fb' || l === 'meta');
}

/** Decide whether the AI label applies to this post. */
function resolveAiLabelSetting(postData = {}, env = process.env) {
  for (const key of ['aiLabel', 'facebookAiLabel', 'aiGenerated', 'isAiGenerated']) {
    const v = parseBool(postData ? postData[key] : undefined);
    if (v !== null) return { enabled: v, source: 'post.' + key };
  }
  const g = parseBool(env.SI_FACEBOOK_AI_LABEL);
  if (g === false) return { enabled: false, source: 'env.SI_FACEBOOK_AI_LABEL' };
  return { enabled: true, source: 'default' };
}

function mediaFields(post) {
  return ['videoPath', 'mediaPath', 'mediaUrl'].filter((k) => typeof post[k] === 'string' && post[k].trim());
}

function rewriteMedia(post, newPath) {
  const next = { ...post };
  for (const k of mediaFields(post)) next[k] = newPath;
  if (Array.isArray(post.mediaUrls) && post.mediaUrls.length) {
    next.mediaUrls = [newPath, ...post.mediaUrls.slice(1)];
  }
  if (!mediaFields(post).length) next.mediaPath = newPath;
  next.mediaType = next.mediaType || 'image';
  return next;
}

async function downloadRemote(url, fetchImpl) {
  const f = fetchImpl || globalThis.fetch;
  if (typeof f !== 'function') throw new Error('fetch unavailable');
  const controller = typeof AbortController === 'function' ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), 60000) : null;
  try {
    const res = await f(url, controller ? { signal: controller.signal } : {});
    if (!res || !res.ok) throw new Error('HTTP ' + (res ? res.status : 'no response'));
    const buf = Buffer.from(await res.arrayBuffer());
    if (!buf.length) throw new Error('empty download');
    if (buf.length > MAX_REMOTE_BYTES) throw new Error('remote image too large');
    return buf;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/**
 * Prepare a Facebook post so its image carries the AI marker.
 * Returns { postData, report, cleanup }.
 */
async function prepareFacebookAiLabel(postData = {}, options = {}) {
  const cleanups = [];
  const cleanup = () => { cleanups.forEach((fn) => { try { fn(); } catch (_) {} }); };
  const post = postData && typeof postData === 'object' ? postData : {};
  if (!isFacebookPost(post) && !options.forceFacebook) {
    return { postData, report: null, cleanup };
  }
  const setting = resolveAiLabelSetting(post, options.env || process.env);
  const report = { enabled: setting.enabled, settingSource: setting.source, metadata: 'not_applicable', disclosure: 'pending' };
  if (!setting.enabled) {
    report.metadata = 'disabled';
    report.disclosure = 'disabled';
    return { postData: { ...post, __aiLabel: report }, report, cleanup };
  }

  const media = resolveMediaSource(post);
  // Link previews (a webpage URL) and text-only posts carry no uploaded media.
  const linkPreview = Boolean(media.candidate) && !media.isVideo && !media.isImage;
  if (!media.candidate || media.isVideo || linkPreview) {
    report.metadata = media.isVideo ? 'video_no_image_metadata' : 'no_media';
    return { postData: { ...post, __aiLabel: report }, report, cleanup };
  }

  try {
    let localPath = media.localPath && fs.existsSync(media.localPath) ? media.localPath : null;
    if (!localPath && media.remoteUrl) {
      const buf = await downloadRemote(media.remoteUrl, options.fetch);
      const format = meta.detectFormat(buf);
      if (!format) {
        report.metadata = 'remote_unsupported_format';
        return { postData: { ...post, __aiLabel: report }, report, cleanup };
      }
      const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'si-ai-label-src-'));
      cleanups.push(() => fs.rmSync(dir, { recursive: true, force: true }));
      localPath = path.join(dir, 'remote.' + (format === 'jpeg' ? 'jpg' : format));
      fs.writeFileSync(localPath, buf);
      report.remoteDownloaded = true;
    }
    if (!localPath) {
      report.metadata = 'media_not_found';
      return { postData: { ...post, __aiLabel: report }, report, cleanup };
    }
    const composite = parseBool(post.aiComposite) === true;
    const tagged = meta.tagAiFile(localPath, { composite });
    cleanups.push(tagged.cleanup);
    if (!tagged.tagged) {
      report.metadata = tagged.reason || 'not_tagged';
      if (report.remoteDownloaded) {
        // Still upload the downloaded bytes unchanged.
        return { postData: { ...rewriteMedia(post, localPath), __aiLabel: report }, report, cleanup };
      }
      return { postData: { ...post, __aiLabel: report }, report, cleanup };
    }
    report.metadata = tagged.alreadyTagged ? 'already_tagged' : 'embedded';
    report.digitalSourceType = tagged.digitalSourceType;
    report.taggedFile = path.basename(tagged.path);
    return { postData: { ...rewriteMedia(post, tagged.path), __aiLabel: report }, report, cleanup };
  } catch (err) {
    report.metadata = 'error';
    report.metadataError = String(err && err.message ? err.message : err).slice(0, 200);
    return { postData: { ...post, __aiLabel: report }, report, cleanup };
  }
}

function isBrowserResult(result) {
  return Boolean(result && (result.publishedVia === 'browser_automation' || (result.via && result.via !== 'api')));
}

function errText(err) {
  const msg = err && err.response && err.response.data && err.response.data.error
    ? String(err.response.data.error.message || '')
    : String(err && err.message ? err.message : err);
  return msg.replace(/access_token=[^&\s]+/gi, 'access_token=[redacted]').slice(0, 200);
}

function isStoryResult(result) {
  return Boolean(result && (result.placement === 'story' || result.facebookPlacement === 'story'));
}

/**
 * Collect Page post ids from a publish result. Photo uploads return post_id; when only
 * the photo id is returned, look up page_story_id (the feed post id). Browser results
 * and stories are skipped (stories have no documented API disclosure field).
 */
async function collectPostIds(result, ctx, out = [], unresolved = []) {
  if (!result || typeof result !== 'object') return out;
  if (result.success === false || result.error) return out;
  const nested = ['feedResult', 'storyResult', 'pageResult', 'personalResult'].filter((k) => result[k]);
  if (nested.length) {
    for (const k of nested) await collectPostIds(result[k], ctx, out, unresolved);
    return out;
  }
  if (isBrowserResult(result) || isStoryResult(result)) return out;
  const pid = result.post_id || (typeof result.postId === 'string' && result.postId.includes('_') ? result.postId : null);
  if (pid) {
    out.push(String(pid));
    return out;
  }
  if (result.id) {
    // Feed and video publishes return the post id itself (pageId_postId). A bare photo id
    // cannot be edited, so it is reported as unresolved instead of guessed.
    if (/^\d+_\d+$/.test(String(result.id))) out.push(String(result.id));
    else unresolved.push(String(result.id));
  }
  return out;
}

function containsStoryOnly(result) {
  if (!result || typeof result !== 'object') return false;
  const nested = ['feedResult', 'storyResult', 'pageResult', 'personalResult'].filter((k) => result[k]);
  if (nested.length) return nested.every((k) => containsStoryOnly(result[k]) || isStoryResult(result[k]));
  return isStoryResult(result);
}

function containsBrowserOnly(result) {
  if (!result || typeof result !== 'object') return false;
  const nested = ['feedResult', 'storyResult', 'pageResult', 'personalResult'].filter((k) => result[k]);
  if (nested.length) return nested.every((k) => isBrowserResult(result[k]));
  return isBrowserResult(result);
}

/**
 * Set Meta's AI self-disclosure on freshly published Page posts (Graph API v27.0 edit).
 * Never throws; failures are recorded in the report.
 */
async function applyFacebookAiDisclosure(result, { accessToken, http, report, target } = {}) {
  if (!report || !report.enabled) return report;
  if (!result || typeof result !== 'object') return report;
  if (containsBrowserOnly(result)) {
    if (report.disclosure === 'pending') report.disclosure = result.aiLabelToggle || 'browser_toggle';
    return report;
  }
  if (report.metadata === 'no_media') {
    report.disclosure = 'skipped_no_media';
    return report;
  }
  if (!accessToken) {
    report.disclosure = 'no_token';
    return report;
  }
  const client = http || require('axios');
  const unresolved = [];
  const ids = [...new Set(await collectPostIds(result, { client, accessToken }, [], unresolved))];
  if (!ids.length) {
    report.disclosure = containsStoryOnly(result) ? 'story_metadata_only' : (unresolved.length ? 'photo_id_only' : 'no_post_id');
    if (unresolved.length) report.unresolvedMediaIds = unresolved;
    return report;
  }
  const outcomes = [];
  for (const id of ids) {
    try {
      await client.post(GRAPH_V27 + '/' + encodeURIComponent(id), null, {
        params: { is_ai_generated: 'true', access_token: accessToken },
        timeout: 30000,
      });
      outcomes.push({ id, applied: true });
    } catch (err) {
      outcomes.push({ id, applied: false, error: errText(err) });
    }
  }
  report.disclosure = outcomes.every((o) => o.applied) ? 'applied' : (outcomes.some((o) => o.applied) ? 'partial' : 'failed');
  report.disclosureResults = outcomes;
  if (target) report.target = target;
  return report;
}

module.exports = {
  GRAPH_V27,
  isFacebookPost,
  resolveAiLabelSetting,
  prepareFacebookAiLabel,
  applyFacebookAiDisclosure,
  collectPostIds,
};
