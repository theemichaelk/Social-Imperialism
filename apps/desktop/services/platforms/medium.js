/**
 * Medium platform discovery adapter (Integration Token or OAuth Bearer -> Profile + Publications).
 */
const axios = require('axios');

async function discoverAccounts(accessToken, fallbackHandle = '') {
  if (!accessToken) {
    throw new Error('Medium Integration Token or OAuth token required. Paste your Medium token in the password field.');
  }
  try {
    const headers = {
      Authorization: `Bearer ${accessToken}`,
      Accept: 'application/json',
      'Accept-Charset': 'utf-8',
    };
    const meRes = await axios.get('https://api.medium.com/v1/me', { headers, timeout: 12000 });
    const me = meRes.data?.data;
    if (!me?.id) throw new Error('Medium returned no user profile.');

    const accounts = [{
      id: `medium_${me.id}`,
      platform: 'Medium',
      handle: me.username ? `@${me.username}` : (fallbackHandle || me.name),
      displayName: me.name || me.username || 'Medium Author',
      url: me.url || null,
      avatar: me.imageUrl || null,
      type: 'Profile',
      accessToken,
    }];

    // Also pull all Medium Publications owned/contributed to by this author
    try {
      const pubRes = await axios.get(`https://api.medium.com/v1/users/${me.id}/publications`, { headers, timeout: 12000 });
      const pubs = Array.isArray(pubRes.data?.data) ? pubRes.data.data : [];
      for (const pub of pubs) {
        accounts.push({
          id: `medium_pub_${pub.id}`,
          platform: 'Medium',
          handle: pub.name,
          displayName: pub.name,
          url: pub.url || null,
          avatar: pub.imageUrl || null,
          type: 'Publication',
          accessToken,
        });
      }
    } catch {
      /* publications optional */
    }

    return accounts;
  } catch (err) {
    const msg = err.response?.data?.errors?.[0]?.message || err.message;
    throw new Error(`Medium API discovery failed: ${msg}`);
  }
}

module.exports = { discoverAccounts };
