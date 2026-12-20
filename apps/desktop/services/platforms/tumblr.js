/**
 * Tumblr platform discovery adapter (OAuth 2.0 Bearer token -> user + blogs).
 */
const axios = require('axios');

async function discoverAccounts(accessToken, fallbackHandle = '') {
  if (!accessToken) {
    throw new Error('Tumblr access token required. Connect via OAuth or paste your Tumblr OAuth token.');
  }
  try {
    const res = await axios.get('https://api.tumblr.com/v2/user/info', {
      headers: { Authorization: `Bearer ${accessToken}` },
      timeout: 12000,
    });
    const user = res.data?.response?.user;
    if (!user) throw new Error('Tumblr returned no user profile.');
    const accounts = [];
    const blogs = Array.isArray(user.blogs) ? user.blogs : [];
    for (const blog of blogs) {
      accounts.push({
        id: `tumblr_${blog.uuid || blog.name}`,
        platform: 'Tumblr',
        handle: blog.name ? `${blog.name}.tumblr.com` : (user.name || fallbackHandle || 'tumblr-blog'),
        displayName: blog.title || blog.name || user.name,
        type: blog.primary ? 'Profile' : 'Blog',
        url: blog.url || (blog.name ? `https://${blog.name}.tumblr.com` : null),
        followers: blog.followers ?? null,
        accessToken,
      });
    }
    if (!accounts.length) {
      accounts.push({
        id: `tumblr_${user.name || Date.now()}`,
        platform: 'Tumblr',
        handle: user.name || fallbackHandle || 'tumblr-user',
        displayName: user.name || 'Tumblr Account',
        type: 'Profile',
        accessToken,
      });
    }
    return accounts;
  } catch (err) {
    const msg = err.response?.data?.meta?.msg || err.response?.data?.errors?.[0]?.detail || err.message;
    throw new Error(`Tumblr API discovery failed: ${msg}`);
  }
}

module.exports = { discoverAccounts };
