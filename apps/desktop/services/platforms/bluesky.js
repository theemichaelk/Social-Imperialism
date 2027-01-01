/**
 * Bluesky (AT Protocol) native App Password session & profile discovery.
 */
const axios = require('axios');

async function createSessionAndDiscover(identifier, appPassword) {
  const id = String(identifier || '').replace(/^@/, '').trim();
  const pw = String(appPassword || '').trim();
  if (!id || !pw) {
    throw new Error('Bluesky requires your handle (e.g. name.bsky.social) and an App Password from Settings → App Passwords.');
  }
  try {
    const res = await axios.post('https://bsky.social/xrpc/com.atproto.server.createSession', {
      identifier: id,
      password: pw,
    }, { timeout: 12000 });
    const session = res.data;
    if (!session?.did) throw new Error('Bluesky did not return a valid session.');
    return {
      session,
      accounts: [{
        id: `bsky_${session.did}`,
        platform: 'Bluesky',
        handle: `@${session.handle || id}`,
        displayName: session.handle || id,
        did: session.did,
        type: 'Profile',
        accessToken: session.accessJwt,
      }],
    };
  } catch (err) {
    const msg = err.response?.data?.message || err.message;
    throw new Error(`Bluesky login failed: ${msg}`);
  }
}

module.exports = { createSessionAndDiscover };
