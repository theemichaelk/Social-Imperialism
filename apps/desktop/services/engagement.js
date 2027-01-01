const twitter = require('./platforms/twitter');
const linkedin = require('./platforms/linkedin');
const meta = require('./platforms/meta');
const quora = require('./platforms/quora');
const reddit = require('./platforms/reddit');
const { parseTokens } = require('./intelligenceProfile');
const { pickEngagementAccount } = require('./accountAutomation');
const { waitBeforeAction } = require('./humanBehavior');

function resolveEngagementAccount(linkedAccounts, payload, rules, store) {
  if (payload.accountId) {
    return linkedAccounts.find((a) => a.id === payload.accountId) || null;
  }
  return pickEngagementAccount(linkedAccounts, payload.platform, rules, store);
}

async function engagePost(payload, keys, linkedAccounts, rules = null, store = null) {
  // Commando: normalise platform aliases and route every Commando platform (all 23) through the 3-tier transport router.
  const commandoProfiles = require(pathForCommando());
  const canonical = commandoProfiles.resolvePlatformId(payload && payload.platform);
  const legacySix = isLegacyEngagementPlatform(payload && payload.platform);
  if (canonical && !legacySix) {
    const { engageOnPlatform } = require(pathForCommandoRouter());
    return engageOnPlatform({ ...payload, platform: canonical }, {
      apiEngage: (p) => engageViaPlatformService(p, keys, linkedAccounts, rules, store),
      browserEngage: async (p) => {
        const bpf = require('./browserPublishFallback');
        return bpf.commentWithBrowserFallback({ ...p, keys, linkedAccounts });
      },
    });
  }
  return engageViaPlatformService(payload, keys, linkedAccounts, rules, store);
}

function isLegacyEngagementPlatform(platform) {
  return ['Twitter', 'X', 'Twitter / X', 'LinkedIn', 'Facebook', 'Facebook Group', 'Facebook Page', 'Facebook Fanpage', 'Instagram', 'Reddit', 'Quora'].includes(platform) || !platform;
}

function pathForCommando() { return require('path').join(__dirname, '..', '..', '..', 'packages', 'core', 'src', 'commando', 'platformProfiles.js'); }
function pathForCommandoRouter() { return require('path').join(__dirname, '..', '..', '..', 'packages', 'core', 'src', 'commando', 'transportRouter.js'); }

async function engageViaPlatformService(payload, keys, linkedAccounts, rules = null, store = null) {
  const account = resolveEngagementAccount(linkedAccounts, payload, rules, store);
  const tokens = account ? parseTokens(account) : null;
  const accessToken = tokens?.access_token;

  if (account?.settings?.automationEnabled !== false && store) {
    await waitBeforeAction(account.settings);
  }

  const platform = payload.platform || account?.platform;

  switch (platform) {
    case 'Twitter':
    case 'X':
    case 'Twitter / X':
      return twitter.engage(payload, keys, accessToken);

    case 'LinkedIn':
      return linkedin.engage({
        ...payload,
        action: payload.action === 'reply' ? 'comment' : payload.action,
        accessToken: accessToken || keys.linkedinAccessToken,
      }, accessToken || keys.linkedinAccessToken);

    case 'Facebook':
    case 'Facebook Group':
    case 'Facebook Page':
    case 'Facebook Fanpage':
      return meta.engage(payload, accessToken || keys.metaAccess);

    case 'Instagram':
      return meta.engage(payload, accessToken || keys.metaAccess);

    case 'Reddit':
      return reddit.engage(payload, keys, accessToken);

    case 'Quora':
      return quora.engage(payload, keys, tokens, account);

    default:
      throw new Error(`Engagement not supported for ${platform}. Link an account in Account Hub.`);
  }
}

module.exports = { engagePost, engageViaPlatformService, resolveEngagementAccount };