const axios = require('axios');
const fs = require('fs');
const path = require('path');
const FormData = require('form-data');
const { resolveMediaSource, validateLocalMediaFile, guessMimeType } = require('./localMedia');

// Discord's default upload limit for non-boosted servers is 10 MiB; many servers
// allow more. Keep the historical 25 MiB default and allow overrides through
// options.maxBytes or DISCORD_MAX_UPLOAD_BYTES.
const DEFAULT_DISCORD_MAX_UPLOAD_BYTES = 25 * 1024 * 1024;
const DISCORD_MAX_CONTENT_LENGTH = 2000;

function resolveMaxUploadBytes(options = {}) {
  const candidates = [options.maxBytes, process.env.DISCORD_MAX_UPLOAD_BYTES];
  for (const c of candidates) {
    const n = Number(c);
    if (Number.isFinite(n) && n > 0) return n;
  }
  return DEFAULT_DISCORD_MAX_UPLOAD_BYTES;
}

function describeDiscordError(err) {
  const data = err?.response?.data;
  if (data && typeof data === 'object') {
    const code = data.code != null ? ' (code ' + data.code + ')' : '';
    if (data.message) return String(data.message) + code;
  }
  return err?.message || 'Unknown Discord API error';
}

async function discoverGuilds(accessToken) {
  if (!accessToken) return [];
  try {
    const res = await axios.get('https://discord.com/api/users/@me/guilds', {
      headers: { Authorization: 'Bearer ' + accessToken },
    });
    return (res.data || []).map((g) => ({
      platform: 'Discord',
      handle: g.name + ' (Server)',
      type: 'Server',
      id: g.id,
      accessToken,
    }));
  } catch (e) {
    console.error('Discord guild discovery error:', e.message);
    return [];
  }
}

async function discoverAccounts(accessToken, botToken, username) {
  const accounts = [];

  if (accessToken) {
    try {
      const res = await axios.get('https://discord.com/api/users/@me', {
        headers: { Authorization: 'Bearer ' + accessToken },
      });
      const d = res.data;
      accounts.push({
        platform: 'Discord',
        handle: d.global_name || d.username || username,
        type: 'Profile',
        id: d.id,
        accessToken,
      });
      accounts.push(...await discoverGuilds(accessToken));
    } catch (e) {
      console.error('Discord user error:', e.message);
    }
  }

  if (botToken) {
    try {
      const res = await axios.get('https://discord.com/api/v10/users/@me', {
        headers: { Authorization: 'Bot ' + botToken },
      });
      const d = res.data;
      accounts.push({
        platform: 'Discord',
        handle: d.global_name || d.username || 'Discord Bot',
        type: 'Bot',
        id: d.id || 'dc_bot_' + Date.now(),
        accessToken: botToken,
      });
    } catch (e) {
      console.error('Discord bot error:', e.message);
      accounts.push({ platform: 'Discord', handle: 'Bot Application', type: 'Bot', id: 'dc_bot_' + Date.now(), accessToken: botToken });
    }
  }

  if (accounts.length) return accounts;
  return [{ platform: 'Discord', handle: username || 'Discord User', type: 'Profile', id: 'dc_' + Date.now() }];
}

async function getProfile(accessToken) {
  if (!accessToken) return null;
  try {
    const res = await axios.get('https://discord.com/api/users/@me', {
      headers: { Authorization: 'Bearer ' + accessToken },
    });
    return {
      followers: 'N/A',
      likes: 'N/A',
      bestTime: 'Server peak hours vary',
      topTrendingNiche: 'Server-specific',
      growthVelocity: 'Track server analytics',
      suggestedGroups: ['Discord servers in your niche'],
      raw: res.data,
    };
  } catch (e) {
    return null;
  }
}

function appendRemoteUrl(content, remoteUrl) {
  const text = content == null ? '' : String(content);
  if (!remoteUrl || text.includes(remoteUrl)) return text;
  return text.trim() ? text + '\n' + remoteUrl : remoteUrl;
}

async function publishToGuild(postData, botToken, channelId, options = {}) {
  if (!botToken) throw new Error('Discord bot token required to post to server channels');
  if (!channelId) throw new Error('Discord channel ID required');
  postData = postData || {};
  options = options || {};

  const url = 'https://discord.com/api/channels/' + channelId + '/messages';
  const media = postData.hasMedia === false && !(typeof postData.videoPath === 'string' && postData.videoPath.trim())
    ? { candidate: '', localPath: null, remoteUrl: null, isVideo: false, isImage: false }
    : resolveMediaSource(postData);
  const baseContent = postData.content == null ? '' : String(postData.content);

  if (media.localPath) {
    if (baseContent.length > DISCORD_MAX_CONTENT_LENGTH) {
      throw new Error('Discord message exceeds the ' + DISCORD_MAX_CONTENT_LENGTH + '-character limit (' + baseContent.length + ').');
    }
    const label = media.isVideo ? 'Discord video' : 'Discord attachment';
    const maxBytes = resolveMaxUploadBytes(options);
    const stat = validateLocalMediaFile(media.localPath, { maxBytes, label });
    const filename = path.basename(media.localPath);
    const contentType = guessMimeType(media.localPath, media.isVideo ? 'video/mp4' : 'application/octet-stream');

    const form = new FormData();
    form.append('payload_json', JSON.stringify({ content: baseContent }));
    form.append('files[0]', fs.createReadStream(media.localPath), { filename, contentType });

    let res;
    try {
      res = await axios.post(url, form, {
        headers: { ...form.getHeaders(), Authorization: 'Bot ' + botToken },
        maxBodyLength: Infinity,
        maxContentLength: Infinity,
        timeout: options.timeoutMs || 300000,
      });
    } catch (err) {
      const status = err?.response?.status;
      if (status === 413) {
        throw new Error('Discord rejected the upload of ' + filename + ' (' + (stat.size / (1024 * 1024)).toFixed(1) + ' MB) as too large for this server. Use a smaller file or raise the server boost level.');
      }
      throw new Error('Discord media upload failed: ' + describeDiscordError(err));
    }

    const attachments = Array.isArray(res.data?.attachments) ? res.data.attachments : [];
    if (!attachments.length) {
      throw new Error('Discord accepted the message but did not attach ' + filename + '. The file was not uploaded; check the bot permissions (Attach Files) and try again.');
    }
    return res.data;
  }

  if (media.candidate && !media.remoteUrl) {
    // A media reference that is neither a local path nor an http(s) URL (e.g. a data: URL).
    throw new Error('Discord media must be a local file or an http(s) URL: ' + String(media.candidate).slice(0, 80));
  }

  // Remote media: include the URL in the message so Discord renders/embeds it
  // instead of silently dropping it.
  const content = media.remoteUrl ? appendRemoteUrl(baseContent, media.remoteUrl) : baseContent;
  if (content.length > DISCORD_MAX_CONTENT_LENGTH) {
    throw new Error('Discord message exceeds the ' + DISCORD_MAX_CONTENT_LENGTH + '-character limit (' + content.length + ').');
  }

  try {
    const res = await axios.post(
      url,
      { content },
      { headers: { Authorization: 'Bot ' + botToken, 'Content-Type': 'application/json' } }
    );
    return res.data;
  } catch (err) {
    throw new Error('Discord post failed: ' + describeDiscordError(err));
  }
}

module.exports = { discoverAccounts, discoverGuilds, getProfile, publishToGuild, DEFAULT_DISCORD_MAX_UPLOAD_BYTES };
