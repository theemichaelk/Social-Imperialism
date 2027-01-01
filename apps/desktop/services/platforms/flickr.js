/**
 * Flickr platform discovery adapter (Flickr REST API key + username / OAuth token).
 */
const axios = require('axios');

async function discoverAccounts(apiKey, usernameOrEmail = '', accessToken = null) {
  const cleanHandle = String(usernameOrEmail || '').replace(/^@/, '').trim();
  if (!apiKey && !accessToken) {
    throw new Error('Flickr API Key required. Add FLICKR_API_KEY in Settings → API Integrations or paste your key/token.');
  }

  if (apiKey && cleanHandle) {
    try {
      const method = cleanHandle.includes('@') ? 'flickr.people.findByEmail' : 'flickr.people.findByUsername';
      const paramKey = cleanHandle.includes('@') ? 'find_email' : 'username';
      const res = await axios.get('https://www.flickr.com/services/rest/', {
        params: {
          method,
          api_key: apiKey,
          [paramKey]: cleanHandle,
          format: 'json',
          nojsoncallback: 1,
        },
        timeout: 12000,
      });
      if (res.data?.stat === 'ok' && res.data?.user?.nsid) {
        const u = res.data.user;
        return [{
          id: `flickr_${u.nsid}`,
          platform: 'Flickr',
          handle: u.username?._content || cleanHandle,
          displayName: u.username?._content || cleanHandle,
          nsid: u.nsid,
          type: 'Profile',
          accessToken: accessToken || apiKey,
        }];
      }
    } catch {
      /* fallback cleanly if username lookup fails */
    }
  }

  return [{
    id: `flickr_${(cleanHandle || 'account').replace(/[^a-zA-Z0-9_-]/g, '_')}_${Date.now().toString(36)}`,
    platform: 'Flickr',
    handle: cleanHandle || 'flickr-account',
    displayName: cleanHandle || 'Flickr Account',
    type: 'Profile',
    accessToken: accessToken || apiKey,
  }];
}

module.exports = { discoverAccounts };
