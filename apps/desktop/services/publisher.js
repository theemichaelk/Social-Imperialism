const twitter = require('./platforms/twitter');
const linkedin = require('./platforms/linkedin');
const meta = require('./platforms/meta');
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

async function publishPost(postData, keys, linkedAccounts, options = {}) {
  const post = postData || {};
  const safeKeys = keys || {};
  const accounts = Array.isArray(linkedAccounts) ? linkedAccounts.filter((a) => a && typeof a === 'object') : [];
  const humanLike = options.humanLike !== false && post.humanLike !== false;
  const normalizedTarget = post.platform ? normalizePlatform(post.platform) : '';
  const account = findAccountById(accounts, post.accountId)
    || accounts.find((a) => a.platform === post.platform)
    || (normalizedTarget ? accounts.find((a) => normalizePlatform(a.platform) === normalizedTarget) : null);
  const tokens = account ? parseTokens(account) : null;
  const accessToken = tokens?.access_token;

  if (humanLike && account?.settings) {
    await waitBeforeAction(account.settings);
  }

  const content = humanLike && post.content
    ? humanizeContent(post.content, account?.settings)
    : post.content;

  const payload = { ...post, content };
  const rawPlatform = post.platform || account?.platform;
  // Route every spelling of Threads ("threads", "THREADS", " Threads ") to the
  // Threads publisher. Other platforms keep their exact-case matching.
  const platform = rawPlatform && normalizePlatform(rawPlatform) === 'Threads' ? 'Threads' : rawPlatform;

  switch (platform) {
    case 'Twitter':
    case 'X':
    case 'Twitter / X':
      return twitter.publish(payload, safeKeys, accessToken);

    case 'LinkedIn':
    case 'LinkedIn Page':
      return linkedin.publish({
        ...payload,
        accountType: account?.type,
        pageId: account?.type === 'Page' ? account.id : null,
        orgUrn: account?.orgUrn,
      }, accessToken || safeKeys.linkedinAccessToken);

    case 'Facebook':
    case 'Facebook Page':
    case 'Facebook Group':
    case 'Instagram':
    case 'Facebook Fanpage':
      return meta.publish(
        payload,
        accessToken || safeKeys.metaAccess,
        account?.type === 'Page' || account?.type === 'Group' ? account.id : null,
        account?.type || post.targetType
      );

    case 'Reddit': {
      const subreddit = payload.subreddit
        || account?.subreddit
        || (account?.type === 'Subreddit' ? account.id : null);
      return reddit.publish({ ...payload, subreddit }, safeKeys, accessToken);
    }

    case 'Discord':
      return discord.publishToGuild(payload, safeKeys.discordBotToken, payload.channelId || account?.channelId);

    case 'TikTok':
      return tiktok.publish(payload, accessToken);

    case 'Pinterest':
      return pinterest.publish({
        ...payload,
        boardId: account?.boardId || account?.id,
      }, accessToken);

    case 'Telegram':
      return telegram.publish(payload, accessToken || safeKeys.telegramBotToken, payload.chatId || account?.chatId || account?.id);

    case 'WhatsApp':
      return whatsapp.publish(
        payload,
        accessToken || safeKeys.whatsappAccessToken || safeKeys.metaAccess,
        account?.phoneNumberId || tokens?.phone_number_id || safeKeys.whatsappPhoneNumberId
      );

    case 'YouTube':
    case 'YouTube Channel':
      return youtube.publish(
        payload,
        accessToken,
        account?.id && !String(account.id).startsWith('yt_') ? account.id : null,
      );

    case 'Quora':
      return quora.publish(payload, tokens, account);

    case 'Threads': {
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
        accessToken || safeKeys.metaAccess,
      );
    }

    default:
      throw new Error(`Publishing to ${platform || 'unknown'} is not supported. Link the account and configure API keys in Settings.`);
  }
}

module.exports = { publishPost };
