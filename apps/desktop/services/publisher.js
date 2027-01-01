const twitter = require('./platforms/twitter');
const linkedin = require('./platforms/linkedin');
const meta = require('./platforms/meta');
const tumblr = require('./platforms/tumblr');
const reddit = require('./platforms/reddit');
const tiktok = require('./platforms/tiktok');
const discord = require('./platforms/discord');
const pinterest = require('./platforms/pinterest');
const telegram = require('./platforms/telegram');
const whatsapp = require('./platforms/whatsapp');
const youtube = require('./platforms/youtube');
const quora = require('./platforms/quora');
const threads = require('./platforms/threads');
const { parseTokens } = require('./intelligenceProfile');
const { waitBeforeAction, humanizeContent } = require('./humanBehavior');
const { findAccountById } = require('./accountAutomation');
const { normalizePlatform } = require('./platformCatalog');
const { resolveMediaSource } = require('./platforms/localMedia');
const browserFallback = require('./browserPublishFallback');
const platformRegistry = require('../../../packages/core/src/platformRegistry');
const extended = require('./platforms/extendedPublishers');
const { hasThreadChain } = require('./browserAutomationPublisher');
const {
  isFacebookPlatform,
  isFacebookStoryPlatform,
  normalizeFacebookPlacement,
  normalizeFacebookTarget,
  redactMetaSecrets,
} = require('./platforms/facebookStories');

function buildMissingTokenError(account, platform) {
  const handle = account?.handle || account?.name || account?.id || platform;
  const status = String(account?.status || '').toLowerCase();
  const note = account?.oauthConfig?.note ? ` (${account.oauthConfig.note})` : '';

  if (status === 'configured') {
    return `Account "${handle}" (${platform}) has developer app keys configured but no user OAuth access token yet. Complete interactive OAuth sign-in in Settings -> Account Hub before publishing${note}.`;
  }
  if (status === 'pending_review') {
    return `Account "${handle}" (${platform}) is pending platform approval/verification and has no user OAuth access token yet${note}.`;
  }
  if (status === 'action_required') {
    return `Account "${handle}" (${platform}) requires action before publishing and has no user OAuth access token${note}.`;
  }
  return `No user OAuth access token found for "${handle}" (${platform}). Connect or re-authorize this account in Settings -> Account Hub.`;
}

function normalizePublishPayload(post, content) {
  const payload = { ...post, content };
  const hasExplicitVideo = Boolean(typeof payload.videoPath === 'string' && payload.videoPath.trim());
  const declaresVideo = payload.isVideo === true || String(payload.mediaType || '').toLowerCase() === 'video';
  if (payload.hasMedia === false && !hasExplicitVideo) {
    if (declaresVideo) payload.isVideo = true;
    return payload;
  }
  const media = resolveMediaSource(payload);

  // Keep the legacy isVideo flag in sync with detected video media so platform
  // publishers that still check postData.isVideo (e.g. YouTube) see video posts
  // described only by mediaType: 'video', videoPath, or a video file extension.
  if (media.isVideo || declaresVideo) {
    payload.isVideo = true;
    if (!payload.mediaType) payload.mediaType = 'video';
  }

  if (media.candidate) {
    payload.hasMedia = true;
    if (media.localPath) {
      if (media.isVideo && !payload.videoPath) {
        payload.videoPath = media.localPath;
      }
      if (!payload.mediaUrl || /^file:\/\//i.test(String(payload.mediaUrl))) {
        payload.mediaUrl = media.localPath;
      }
    } else if (media.remoteUrl && !payload.mediaUrl) {
      payload.mediaUrl = media.remoteUrl;
    }
    if (media.isVideo && !payload.mediaType) {
      payload.mediaType = 'video';
    }
  }

  return payload;
}

const REGISTRY_PUBLISH_CASE = Object.freeze({
  facebook_business_page: 'Facebook Business Page',
  facebook_pages: 'Facebook Pages',
  facebook: 'Facebook',
  instagram: 'Instagram',
  x: 'Twitter',
  youtube_channel: 'YouTube Channel',
  tiktok: 'TikTok',
  pinterest: 'Pinterest',
  snapchat: 'Snapchat',
  threads: 'Threads',
  twitch: 'Twitch',
  bluesky: 'Bluesky',
  linkedin: 'LinkedIn',
  linkedin_company_page: 'LinkedIn Company Page',
  quora: 'Quora',
  google_business: 'Google Business',
  reddit: 'Reddit',
  discord: 'Discord',
  tumblr: 'Tumblr',
  flickr: 'Flickr',
  medium: 'Medium',
  whatsapp: 'WhatsApp',
  telegram: 'Telegram',
});

function firstString(...vals) {
  for (const v of vals) {
    if (typeof v === 'string' && v.trim()) return v.trim();
    if (typeof v === 'number') return String(v);
  }
  return null;
}

async function publishPostViaApi(postData, keys, linkedAccounts, options = {}) {
  const post = postData || {};
  const safeKeys = keys || {};
  const accounts = Array.isArray(linkedAccounts) ? linkedAccounts.filter((a) => a && typeof a === 'object') : [];
  const humanLike = options.humanLike !== false && post.humanLike !== false;
  const normalizedTarget = post.platform ? normalizePlatform(post.platform) : '';
  const strictAccountMatch = post.strictAccountMatch === true || post.source === 'qp_rss_autopost';
  const account = strictAccountMatch
    ? (post.accountId ? findAccountById(accounts, post.accountId) : null)
    : (findAccountById(accounts, post.accountId)
      || accounts.find((a) => a.platform === post.platform)
      || (post.platform ? accounts.find((a) => String(a.platform || '').trim().toLowerCase() === String(post.platform).trim().toLowerCase()) : null)
      || (normalizedTarget ? accounts.find((a) => normalizePlatform(a.platform) === normalizedTarget) : null));
  if (strictAccountMatch && !account) {
    return { success: false, error: `Exact account (${post.accountId || 'missing'}) not found for qp_rss_autopost — refusing platform fallback` };
  }
  const tokens = account ? parseTokens(account) : null;
  const accessToken = tokens?.access_token || tokens?.accessToken || tokens?.oauth_token || account?.accessToken || null;

  if (humanLike && account?.settings) {
    await waitBeforeAction(account.settings);
  }

  const content = humanLike && post.content
    ? humanizeContent(post.content, account?.settings)
    : post.content;

  const payload = normalizePublishPayload(post, content);
  const rawPlatform = post.platform || account?.platform;
  const normalizedPlatform = rawPlatform ? normalizePlatform(rawPlatform) : '';
  // Route every spelling of Threads ("threads", "THREADS", " Threads ") to the
  // Threads publisher. Other platforms keep their exact-case matching.
  const trimmedRaw = typeof rawPlatform === 'string' ? rawPlatform.trim() : rawPlatform;
  const platform = normalizedPlatform === 'Threads'
    ? 'Threads'
    : (String(trimmedRaw || '').toLowerCase() === 'tumblr' ? 'Tumblr' : trimmedRaw);
  // Instagram, Discord and YouTube callers may pass any casing/whitespace
  // ("instagram", " DISCORD "); route them to the same publisher.
  const canonicalPlatform = (() => {
    const lower = String(platform || '').trim().toLowerCase();
    if (lower === 'instagram') return 'Instagram';
    if (lower === 'discord') return 'Discord';
    if (lower === 'youtube') return 'YouTube';
    if (lower === 'youtube channel') return 'YouTube Channel';
    if (isFacebookStoryPlatform(lower) || lower === 'facebook profile' || lower === 'facebook_profile') return 'Facebook';
    // Registry routing: any other spelling / alias of the 23 supported platforms
    // (e.g. 'facebook_pages', 'bluesky', 'gbp', 'linkedin_company', 'telegram')
    // resolves to the publisher case below. Legacy exact-case routes above win first.
    const known = new Set([
      'Twitter', 'X', 'Twitter / X', 'LinkedIn', 'LinkedIn Page', 'LinkedIn Company Page', 'Facebook', 'Facebook Page',
      'Facebook Pages', 'Facebook Business Page', 'Facebook Group', 'Facebook Fanpage', 'Instagram', 'Tumblr', 'Reddit',
      'Discord', 'TikTok', 'Pinterest', 'Telegram', 'WhatsApp', 'YouTube', 'YouTube Channel', 'Quora', 'Threads',
      'Bluesky', 'Twitch', 'Google Business', 'Medium', 'Flickr', 'Snapchat',
    ]);
    if (known.has(platform)) return platform;
    const resolvedId = platformRegistry.resolvePlatformId(rawPlatform) || platformRegistry.resolvePlatformId(platform);
    if (resolvedId && REGISTRY_PUBLISH_CASE[resolvedId]) return REGISTRY_PUBLISH_CASE[resolvedId];
    return platform;
  })();

  switch (canonicalPlatform) {
    case 'Twitter':
    case 'X':
    case 'Twitter / X': {
      const hasFallbackKeys = Boolean(
        (safeKeys.twAccess && safeKeys.twAccessSecret && (safeKeys.twConsumerKey || safeKeys.twitterConsumerKey || safeKeys.twId))
        || safeKeys.twBearer
      );
      if (account && !accessToken && !hasFallbackKeys) {
        throw new Error(buildMissingTokenError(account, platform));
      }
      return twitter.publish(payload, safeKeys, accessToken);
    }

    case 'LinkedIn':
    case 'LinkedIn Page':
    case 'LinkedIn Company Page': {
      const resolvedToken = accessToken || safeKeys.linkedinAccessToken;
      if (account && !resolvedToken) {
        throw new Error(buildMissingTokenError(account, platform));
      }
      const isPage = account?.type === 'Page' || account?.type === 'Company Page' || platform === 'LinkedIn Company Page';
      return linkedin.publish({
        ...payload,
        accountType: isPage ? 'Page' : account?.type,
        pageId: isPage ? account?.id : null,
        orgUrn: account?.orgUrn || payload.orgUrn,
      }, resolvedToken);
    }

    case 'Facebook':
    case 'Facebook Page':
    case 'Facebook Pages':
    case 'Facebook Business Page':
    case 'Facebook Group':
    case 'Facebook Fanpage': {
      // Facebook Pages publish with the Page's own access token when one was saved from /me/accounts.
      const pageOwnToken = account && typeof account.pageAccessToken === 'string' && account.pageAccessToken.trim()
        && String(account.type || '').toLowerCase().includes('page')
        ? account.pageAccessToken.trim()
        : null;
      const resolvedToken = pageOwnToken || accessToken || safeKeys.metaAccess;
      if (account && !resolvedToken) {
        throw new Error(buildMissingTokenError(account, platform));
      }
      const isPageOrGroup = account?.type === 'Page'
        || account?.type === 'Business Page'
        || account?.type === 'Group'
        || platform === 'Facebook Business Page'
      || platform === 'Facebook Pages'
      || canonicalPlatform === 'Facebook Pages';
      const fbPayload = isFacebookStoryPlatform(rawPlatform) && !payload.facebookPlacement
        ? { ...payload, facebookPlacement: 'story' }
        : payload;
      return meta.publish(
        fbPayload,
        resolvedToken,
        isPageOrGroup ? account?.id : null,
        account?.type || post.targetType,
        options
      );
    }

    case 'Instagram': {
      // Instagram posts (images and Reels/video) go through the Instagram
      // content publishing flow, never the Facebook Page endpoints.
      // Instagram Business accounts linked to a Facebook Page can publish with that Page's token.
      const igPageToken = account && typeof account.pageAccessToken === 'string' && account.pageAccessToken.trim()
        ? account.pageAccessToken.trim()
        : null;
      const resolvedToken = igPageToken || accessToken || safeKeys.metaAccess;
      if (account && !resolvedToken) {
        throw new Error(buildMissingTokenError(account, platform));
      }
      const accountId = account?.id != null ? String(account.id).trim() : '';
      const igUserId = payload.igUserId
        || account?.igUserId
        || account?.instagramBusinessAccountId
        || account?.instagram_business_account?.id
        || (/^\d+$/.test(accountId) ? accountId : undefined);
      return meta.publishToInstagram(
        igUserId ? { ...payload, igUserId: String(igUserId) } : payload,
        resolvedToken,
        options,
      );
    }

    case 'Tumblr': {
      const resolvedToken = accessToken || safeKeys.tumblrAccessToken;
      if (account && !resolvedToken) {
        throw new Error(buildMissingTokenError(account, platform));
      }
      const blogIdentifier = payload.blogIdentifier || payload.blogName || account?.blogName || account?.handle || null;
      return tumblr.publish(payload, resolvedToken, blogIdentifier);
    }

    case 'Reddit': {
      if (account && !accessToken && !(safeKeys.rdId && safeKeys.rdSecret)) {
        throw new Error(buildMissingTokenError(account, platform));
      }
      const subreddit = payload.subreddit
        || account?.subreddit
        || (account?.type === 'Subreddit' ? account.id : null);
      return reddit.publish({ ...payload, subreddit }, safeKeys, accessToken);
    }

    case 'Discord': {
      const webhookUrl = firstString(payload.webhookUrl, account?.webhookUrl, safeKeys.discordWebhookUrl);
      const botToken = firstString(safeKeys.discordBotToken, tokens?.bot_token, accessToken);
      const channelId = payload.channelId || account?.channelId;
      if (webhookUrl && (!botToken || !channelId)) {
        return extended.publishDiscordWebhook(payload, webhookUrl);
      }
      return discord.publishToGuild(
        payload,
        safeKeys.discordBotToken,
        channelId,
        options,
      );
    }

    case 'TikTok': {
      if (account && !accessToken) {
        throw new Error(buildMissingTokenError(account, platform));
      }
      return tiktok.publish(payload, accessToken);
    }

    case 'Pinterest': {
      if (account && !accessToken) {
        throw new Error(buildMissingTokenError(account, platform));
      }
      return pinterest.publish({
        ...payload,
        boardId: account?.boardId || account?.id,
      }, accessToken);
    }

    case 'Telegram':
      return telegram.publish(payload, accessToken || safeKeys.telegramBotToken, payload.chatId || account?.chatId || account?.id);

    case 'WhatsApp':
      return whatsapp.publish(
        payload,
        accessToken || safeKeys.whatsappAccessToken || safeKeys.metaAccess,
        account?.phoneNumberId || tokens?.phone_number_id || safeKeys.whatsappPhoneNumberId
      );

    case 'YouTube':
    case 'YouTube Channel': {
      if (account && !accessToken) {
        throw new Error(buildMissingTokenError(account, platform));
      }
      return youtube.publish(
        payload,
        accessToken,
        account?.id && !String(account.id).startsWith('yt_') ? account.id : null,
      );
    }

    case 'Quora':
      return quora.publish(payload, tokens, account);

    case 'Threads': {
      const resolvedToken = accessToken || safeKeys.metaAccess;
      if (account && !resolvedToken) {
        throw new Error(buildMissingTokenError(account, platform));
      }
      // Linked Threads accounts get local ids like "th_<timestamp>"; only a
      // numeric id can be a real Threads user id. Otherwise fall back to "me".
      const accountId = account?.id != null ? String(account.id).trim() : '';
      const threadsUserId = payload.threadsUserId
        || tokens?.user_id
        || tokens?.threads_user_id
        || account?.threadsUserId
        || (/^\d+$/.test(accountId) ? accountId : undefined);
      return threads.publish(
        threadsUserId ? { ...payload, threadsUserId } : payload,
        resolvedToken,
      );
    }

    case 'Bluesky':
      return extended.publishBluesky(payload, {
        identifier: firstString(account?.blueskyHandle, account?.handle, safeKeys.blueskyHandle, tokens?.identifier, tokens?.handle),
        appPassword: firstString(tokens?.app_password, tokens?.appPassword, account?.appPassword, safeKeys.blueskyAppPassword),
        accessJwt: firstString(tokens?.accessJwt, accessToken),
        did: firstString(tokens?.did, account?.did),
      });

    case 'Twitch':
      return extended.publishTwitch(payload, {
        accessToken: firstString(accessToken, safeKeys.twitchAccessToken),
        clientId: firstString(safeKeys.twitchClientId, safeKeys.twitchId, account?.clientId),
        broadcasterId: firstString(account?.broadcasterId, account?.twitchUserId, /^[0-9]+$/.test(String(account?.id || '')) ? account.id : null),
        moderatorId: firstString(account?.moderatorId),
      });

    case 'Google Business':
      return extended.publishGoogleBusiness(payload, {
        accessToken: firstString(accessToken, safeKeys.googleBusinessAccessToken, safeKeys.gbpAccessToken),
        accountId: firstString(account?.gbpAccountId, account?.googleAccountId),
        locationId: firstString(account?.locationId, account?.gbpLocationId, /^[0-9]+$/.test(String(account?.id || '')) ? account.id : null),
      });

    case 'Medium':
      return extended.publishMedium(payload, {
        accessToken: firstString(accessToken, safeKeys.mediumToken, safeKeys.mediumAccessToken),
        authorId: firstString(account?.mediumAuthorId, account?.authorId),
        publicationId: firstString(payload.publicationId, account?.publicationId),
      });

    case 'Flickr':
      return extended.publishFlickr(payload, {
        consumerKey: firstString(safeKeys.flickrKey, safeKeys.flickrApiKey, tokens?.consumer_key),
        consumerSecret: firstString(safeKeys.flickrSecret, safeKeys.flickrApiSecret, tokens?.consumer_secret),
        token: firstString(tokens?.oauth_token, accessToken, safeKeys.flickrAccessToken),
        tokenSecret: firstString(tokens?.oauth_token_secret, tokens?.token_secret, account?.oauthTokenSecret, safeKeys.flickrAccessTokenSecret),
      });

    case 'Snapchat':
      return extended.queueHandoff('Snapchat', payload, { handoffDir: options.handoffDir });

    default:
      throw new Error(`Publishing to ${canonicalPlatform || 'unknown'} is not supported. Link the account and configure API keys in Settings.`);
  }
}

function resolvePublishContext(postData, linkedAccounts) {
  const post = postData || {};
  const accounts = Array.isArray(linkedAccounts) ? linkedAccounts.filter((a) => a && typeof a === 'object') : [];
  const normalizedTarget = post.platform ? normalizePlatform(post.platform) : '';
  const strictAccountMatch = post.strictAccountMatch === true || post.source === 'qp_rss_autopost';
  const account = strictAccountMatch
    ? (post.accountId ? findAccountById(accounts, post.accountId) : null)
    : (findAccountById(accounts, post.accountId)
      || accounts.find((a) => a.platform === post.platform)
      || (post.platform ? accounts.find((a) => String(a.platform || '').trim().toLowerCase() === String(post.platform).trim().toLowerCase()) : null)
      || (normalizedTarget ? accounts.find((a) => normalizePlatform(a.platform) === normalizedTarget) : null)
      || null);
  const rawPlatform = post.platform || account?.platform;
  const platform = rawPlatform ? String(rawPlatform).trim() : '';
  return { post, account, platform };
}

/**
 * Publish a post through the official API first, with signed-in browser
 * automation as the automatic second route:
 * - personal Facebook profiles go to the signed-in browser first (Graph API
 *   publishing is not available for personal profiles);
 * - Threads chains (threadPosts / threadItems / replies) go to the browser
 *   first, because the Threads API publisher only posts a single item;
 * - any eligible API failure (missing/expired token, permission denied,
 *   pending review, quota/tier limits, media the API cannot host) falls back
 *   to the signed-in browser when browser automation is available.
 * Opt out per call with options.disableBrowserFallback or postData.disableBrowserFallback.
 */
async function publishSinglePost(postData, keys, linkedAccounts, options = {}) {
  const opts = options || {};
  const { post, account, platform } = resolvePublishContext(postData, linkedAccounts);
  if ((post.strictAccountMatch === true || post.source === 'qp_rss_autopost') && !account) {
    return { success: false, error: `Exact account (${post.accountId || 'missing'}) not found for qp_rss_autopost — refusing platform fallback` };
  }
  const apiAttempt = () => publishPostViaApi(postData, keys, linkedAccounts, opts);
  const personalProfile = browserFallback.isPersonalFacebookProfile(account, post, platform);
  const threadsChain = String(platform || account?.platform || '').toLowerCase().includes('threads') && hasThreadChain(post);
  const chainApiAttempt = threadsChain
    ? async () => {
      throw new Error('Publishing a multi-post Threads chain requires signed-in browser automation, which is not available for this request (enable it in the desktop app, or publish each post separately). Nothing was published.');
    }
    : apiAttempt;
  return browserFallback.publishWithBrowserFallback(chainApiAttempt, {
    postData: post,
    platform: platform || account?.platform || '',
    account,
    options: opts,
    browserFirst: personalProfile || threadsChain,
    browserFirstReason: personalProfile ? 'facebook_personal_profile' : (threadsChain ? 'threads_chain' : null),
  });
}

function findFacebookAccountForTarget(accounts, selectedAccount, target) {
  const fbAccounts = (Array.isArray(accounts) ? accounts : []).filter((a) => a && isFacebookPlatform(a.platform));
  if (target === 'personal') {
    const existingPersonal = fbAccounts.find((a) => browserFallback.isPersonalFacebookProfile(a, {}, a.platform));
    return existingPersonal || { id: 'facebook_personal_profile', platform: 'Facebook', type: 'Profile', handle: 'Personal Profile' };
  }
  if (target === 'page') {
    if (selectedAccount && isFacebookPlatform(selectedAccount.platform) && !browserFallback.isPersonalFacebookProfile(selectedAccount, {}, selectedAccount.platform)) {
      return selectedAccount;
    }
    return fbAccounts.find((a) => !browserFallback.isPersonalFacebookProfile(a, {}, a.platform)) || selectedAccount || null;
  }
  return selectedAccount || null;
}

async function publishFacebookPlacements(basePost, keys, linkedAccounts, options, target) {
  const placement = normalizeFacebookPlacement(basePost, basePost.platform);
  if (placement !== 'both') {
    const single = { ...basePost, facebookPlacement: placement };
    if (target) single.facebookTarget = target;
    return publishSinglePost(single, keys, linkedAccounts, options);
  }
  let feedResult = null;
  let storyResult = null;
  const warnings = [];
  const feedPost = { ...basePost, facebookPlacement: 'feed', alsoPostToStory: false };
  const storyPost = { ...basePost, facebookPlacement: 'story', alsoPostToStory: false };
  if (target) {
    feedPost.facebookTarget = target;
    storyPost.facebookTarget = target;
  }
  try {
    feedResult = await publishSinglePost(feedPost, keys, linkedAccounts, options);
  } catch (err) {
    const msg = redactMetaSecrets(err?.message || String(err));
    feedResult = { success: false, error: msg, placement: 'feed', facebookTarget: target || null };
    warnings.push((target ? 'Facebook ' + target + ' Feed' : 'Facebook Feed') + ' failed: ' + msg);
  }
  try {
    storyResult = await publishSinglePost(storyPost, keys, linkedAccounts, options);
  } catch (err) {
    const msg = redactMetaSecrets(err?.message || String(err));
    storyResult = { success: false, error: msg, placement: 'story', facebookTarget: target || null };
    warnings.push((target ? 'Facebook ' + target + ' Story' : 'Facebook Story') + ' failed: ' + msg);
  }
  const feedOk = Boolean(feedResult && feedResult.success !== false && !feedResult.error);
  const storyOk = Boolean(storyResult && storyResult.success !== false && !storyResult.error);
  if (!feedOk && !storyOk) {
    throw new Error('Facebook Feed & Story publish failed: ' + warnings.join('; '));
  }
  const primaryId = (feedOk ? (feedResult.id || feedResult.postId || feedResult.post_id) : null)
    || (storyOk ? (storyResult.postId || storyResult.id) : null);
  return {
    success: true,
    id: primaryId,
    postId: primaryId,
    platform: 'Facebook',
    placement: 'both',
    facebookPlacement: 'both',
    facebookTarget: target || null,
    feedResult,
    storyResult,
    partialFailure: !(feedOk && storyOk),
    warnings,
  };
}

async function publishPost(postData, keys, linkedAccounts, options = {}) {
  const budgetHold = reserveCommandoScheduledBudget(postData, linkedAccounts, options);
  if (budgetHold && budgetHold.deferred) return budgetHold.result;
  // Facebook AI label at upload (default ON, per-post override aiLabel/facebookAiLabel=false):
  // embed the IPTC DigitalSourceType marker in the image before the API or browser upload.
  const aiLabel = require('./facebookAiLabel');
  let aiPrepared = { postData, report: null, cleanup: () => {} };
  try {
    aiPrepared = await aiLabel.prepareFacebookAiLabel(postData, options.aiLabelOptions || {});
  } catch (_) { /* never block publishing on labeling prep */ }
  postData = aiPrepared.postData;
  try {
    const result = await publishPostWithBudget(postData, keys, linkedAccounts, options);
    if (aiPrepared.report && result && typeof result === 'object') {
      try {
        const token = resolveFacebookTokenForDisclosure(postData, keys, linkedAccounts);
        await aiLabel.applyFacebookAiDisclosure(result, {
          accessToken: token,
          http: options.aiLabelOptions && options.aiLabelOptions.http,
          report: aiPrepared.report,
        });
      } catch (_) { /* disclosure is best-effort */ }
      result.aiLabel = aiPrepared.report;
    }
    aiPrepared.cleanup();
    settleCommandoBudget(budgetHold, !(result && result.success === false));
    return result;
  } catch (err) {
    aiPrepared.cleanup();
    settleCommandoBudget(budgetHold, false);
    if (err && (err.status === 429 || /rate[- ]?limit|too many requests/i.test(String(err.message || ''))) && budgetHold && budgetHold.scope) {
      try { budgetHold.budget.recordPlatformRateLimit(budgetHold.scope, budgetHold.platform, { source: 'scheduled' }); } catch (_) {}
    }
    throw err;
  }
}

/** Hook 2 shared platform rate-limit budget (source 'scheduled'). Never consumes the 'user' reservation. */
function commandoRateBudget() {
  return require('../../../packages/core/src/commando/rateBudgetCoordinator');
}

function commandoBudgetScope(postData, options) {
  const src = { ...(postData || {}), ...((options && options.commandoScope) || {}) };
  const organizationId = src.organizationId || src.orgId;
  const projectId = src.projectId;
  if (!organizationId || !projectId) return null;
  return { organizationId, projectId, campaignId: src.campaignId || 'default' };
}

function reserveCommandoScheduledBudget(postData, linkedAccounts, options) {
  try {
    if (options && options.skipCommandoRateBudget === true) return null;
    const scope = commandoBudgetScope(postData, options);
    if (!scope) return null;
    const budget = commandoRateBudget();
    const profiles = require('../../../packages/core/src/commando/platformProfiles');
    const platform = profiles.resolvePlatformId((postData && postData.platform) || '');
    if (!platform) return null;
    const source = options && options.userTriggered === true ? 'user' : 'scheduled';
    const r = budget.reserve(scope, platform, { source });
    if (!r.allowed) {
      return { deferred: true, result: { success: false, deferred: true, retryAfterMs: r.retryAfterMs, reason: r.reason, error: 'Shared platform rate budget exhausted; publish deferred.' } };
    }
    return { budget, scope, platform, reservationId: r.reservationId };
  } catch (_) {
    return null;
  }
}

function resolveFacebookTokenForDisclosure(postData, keys, linkedAccounts) {
  try {
    const { account } = resolvePublishContext(postData, linkedAccounts);
    const pageOwn = account && typeof account.pageAccessToken === 'string' && account.pageAccessToken.trim()
      && String(account.type || '').toLowerCase().includes('page')
      ? account.pageAccessToken.trim()
      : null;
    const tokens = account ? parseTokens(account) : null;
    return pageOwn || tokens?.access_token || tokens?.accessToken || account?.accessToken || (keys && keys.metaAccess) || null;
  } catch (_) {
    return (keys && keys.metaAccess) || null;
  }
}

function settleCommandoBudget(hold, ok) {
  if (!hold || !hold.reservationId) return;
  try { if (ok) hold.budget.commit(hold.scope, hold.reservationId); else hold.budget.release(hold.scope, hold.reservationId); } catch (_) {}
}

async function publishPostWithBudget(postData, keys, linkedAccounts, options = {}) {
  const opts = options || {};
  const { post, account, platform } = resolvePublishContext(postData, linkedAccounts);
  const effectivePlatform = platform || account?.platform || '';

  if (isFacebookPlatform(effectivePlatform)) {
    const fbTarget = normalizeFacebookTarget(post, account, effectivePlatform);
    const fbPlacement = normalizeFacebookPlacement(post, effectivePlatform);

    if (fbTarget === 'both') {
      const accounts = Array.isArray(linkedAccounts) ? linkedAccounts : [];
      const pageAcc = findFacebookAccountForTarget(accounts, account, 'page');
      const personalAcc = findFacebookAccountForTarget(accounts, account, 'personal');
      const pageAccounts = pageAcc && !accounts.includes(pageAcc) ? [...accounts, pageAcc] : accounts;
      const personalAccounts = personalAcc && !accounts.includes(personalAcc) ? [...accounts, personalAcc] : accounts;
      const pagePost = {
        ...post,
        platform: pageAcc?.platform || 'Facebook Page',
        accountId: pageAcc?.id || post.accountId,
        facebookTarget: 'page',
        facebookPlacement: fbPlacement,
      };
      const personalPost = {
        ...post,
        platform: 'Facebook',
        accountId: personalAcc?.id || 'facebook_personal_profile',
        targetType: 'Profile',
        facebookTarget: 'personal',
        facebookPlacement: fbPlacement,
      };

      let pageResult = null;
      let personalResult = null;
      const warnings = [];

      try {
        pageResult = await publishFacebookPlacements(pagePost, keys, pageAccounts, opts, 'page');
        if (Array.isArray(pageResult?.warnings) && pageResult.warnings.length) warnings.push(...pageResult.warnings);
      } catch (err) {
        const msg = redactMetaSecrets(err?.message || String(err));
        pageResult = { success: false, error: msg, facebookTarget: 'page' };
        warnings.push('Facebook Page failed: ' + msg);
      }

      try {
        personalResult = await publishFacebookPlacements(personalPost, keys, personalAccounts, opts, 'personal');
        if (Array.isArray(personalResult?.warnings) && personalResult.warnings.length) warnings.push(...personalResult.warnings);
      } catch (err) {
        const msg = redactMetaSecrets(err?.message || String(err));
        personalResult = { success: false, error: msg, facebookTarget: 'personal' };
        warnings.push('Facebook Personal Profile failed: ' + msg);
      }

      const pageOk = Boolean(pageResult && pageResult.success !== false && !pageResult.error);
      const personalOk = Boolean(personalResult && personalResult.success !== false && !personalResult.error);
      if (!pageOk && !personalOk) {
        throw new Error('Facebook Page & Personal Profile publish failed: ' + warnings.join('; '));
      }
      const primaryId = (pageOk ? (pageResult.id || pageResult.postId) : null)
        || (personalOk ? (personalResult.id || personalResult.postId) : null);
      return {
        success: true,
        id: primaryId,
        postId: primaryId,
        platform: 'Facebook',
        placement: fbPlacement,
        facebookPlacement: fbPlacement,
        facebookTarget: 'both',
        pageResult,
        personalResult,
        partialFailure: !(pageOk && personalOk) || Boolean(pageResult?.partialFailure) || Boolean(personalResult?.partialFailure),
        warnings,
      };
    }

    if (fbPlacement === 'both') {
      return publishFacebookPlacements(post, keys, linkedAccounts, opts, fbTarget);
    }
  }

  return publishSinglePost(post, keys, linkedAccounts, opts);
}

module.exports = { publishPost, publishPostViaApi, buildMissingTokenError, normalizePublishPayload, REGISTRY_PUBLISH_CASE };

