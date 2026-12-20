/**
 * Workspace storage connections.
 * Secrets are sealed before they are saved. A provider is healthy only after its own test succeeds.
 */
const crypto = require('crypto');
const { prisma } = require('@si/db');
const { S3Client, HeadBucketCommand } = require('@aws-sdk/client-s3');
const { seal, open, sealString } = require('./storage/crypto');

const HUB_KEY = 'storage_hub';
const OAUTH_PREFIX = 'storage_oauth:';
const STATE_PREFIX = 'stg';
const OAUTH_TTL_MS = 15 * 60 * 1000;
const GOOGLE_DRIVE_FILE_SCOPE = 'https://www.googleapis.com/auth/drive.file';
const GOOGLE_DRIVE_OAUTH_SCOPE = `${GOOGLE_DRIVE_FILE_SCOPE} https://www.googleapis.com/auth/userinfo.email`;

function hasDriveFileScope(scope) {
  if (typeof scope !== 'string' || !scope.trim()) return false;
  return scope
    .trim()
    .split(/\s+/)
    .some((part) => part === GOOGLE_DRIVE_FILE_SCOPE || part === 'drive.file');
}

const PROVIDERS = [
  { id: 'google_drive', label: 'Google Drive', kind: 'oauth' },
  { id: 'onedrive', label: 'OneDrive', kind: 'oauth' },
  { id: 'dropbox', label: 'Dropbox', kind: 'oauth' },
  { id: 'amazon_s3', label: 'Amazon S3', kind: 's3' },
  { id: 's3_compatible', label: 'S3-compatible', kind: 's3', hint: 'Wasabi, MinIO, Backblaze B2, Floci, or any S3 endpoint' },
  { id: 'webdav', label: 'WebDAV', kind: 'webdav', hint: 'Nextcloud, ownCloud, or another WebDAV folder' },
  { id: 'box', label: 'Box', kind: 'token' },
];

function isStorageState(state) {
  return String(state || '').startsWith(STATE_PREFIX);
}

function redirectUri() {
  const web = (process.env.WEB_URL || 'http://localhost:3000').replace(/\/$/, '');
  return `${web}/oauth/callback`;
}

function parseClientBundle(raw) {
  const out = [];
  String(raw || '').split('|').forEach((part) => {
    const trimmed = part.trim();
    const sep = trimmed.indexOf(':');
    if (sep < 1) return;
    const email = trimmed.slice(0, sep).trim().toLowerCase();
    const rest = trimmed.slice(sep + 1).split('/').map((piece) => piece.trim());
    if (email && rest[0] && rest[1]) out.push({ email, clientId: rest[0], clientSecret: rest[1] });
  });
  return out;
}

function googleApp() {
  const clientId = process.env.GOOGLE_CLIENT_ID || process.env.YOUTUBE_CLIENT_ID || '';
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET || process.env.YOUTUBE_CLIENT_SECRET || '';
  if (clientId && clientSecret) return { clientId, clientSecret };
  const first = parseClientBundle(process.env.GOOGLE_CLIENTS_BUNDLE)[0];
  if (first) return { clientId: first.clientId, clientSecret: first.clientSecret };
  return null;
}

function microsoftApp() {
  const clientId = process.env.MICROSOFT_CLIENT_ID || process.env.AZURE_CLIENT_ID || process.env.ONEDRIVE_CLIENT_ID || '';
  const clientSecret = process.env.MICROSOFT_CLIENT_SECRET || process.env.AZURE_CLIENT_SECRET || process.env.ONEDRIVE_CLIENT_SECRET || '';
  if (!clientId || !clientSecret) return null;
  return { clientId, clientSecret };
}

function dropboxApp() {
  const clientId = process.env.DROPBOX_APP_KEY || process.env.DROPBOX_CLIENT_ID || '';
  const clientSecret = process.env.DROPBOX_APP_SECRET || process.env.DROPBOX_CLIENT_SECRET || '';
  if (!clientId || !clientSecret) return null;
  return { clientId, clientSecret };
}

function oauthReady() {
  return {
    google_drive: !!googleApp(),
    onedrive: !!microsoftApp(),
    dropbox: !!dropboxApp(),
  };
}

function providerOrThrow(id) {
  const provider = PROVIDERS.find((row) => row.id === id);
  if (!provider) {
    const err = new Error('Choose Google Drive, OneDrive, Dropbox, Amazon S3, S3-compatible, WebDAV, or Box.');
    err.status = 400;
    throw err;
  }
  return provider;
}

async function readHub(orgId) {
  const row = await prisma.orgSetting.findUnique({
    where: { organizationId_key: { organizationId: orgId, key: HUB_KEY } },
  });
  if (!row?.value) return { defaultId: null, connections: [] };
  try {
    const parsed = JSON.parse(row.value);
    return {
      defaultId: parsed.defaultId || null,
      connections: Array.isArray(parsed.connections) ? parsed.connections : [],
    };
  } catch {
    return { defaultId: null, connections: [] };
  }
}

async function writeHub(orgId, hub) {
  const value = JSON.stringify({ defaultId: hub.defaultId || null, connections: hub.connections || [] });
  await prisma.orgSetting.upsert({
    where: { organizationId_key: { organizationId: orgId, key: HUB_KEY } },
    create: { organizationId: orgId, key: HUB_KEY, value },
    update: { value },
  });
}

function scrubCredsText(message, creds) {
  let text = String(message || '');
  if (!text || !creds || typeof creds !== 'object') return text;
  const secrets = [
    creds.accessToken,
    creds.refreshToken,
    creds.clientSecret,
    creds.secretAccessKey,
    creds.accessKeyId,
    creds.password,
  ].filter((val) => typeof val === 'string' && val.length > 0);
  for (const secret of secrets) {
    if (text.includes(secret)) {
      text = text.split(secret).join('[redacted]');
    }
  }
  return text;
}

function publicConnection(row, hub = null) {
  const healthy = row.healthy === true;
  const isDefault = Boolean(hub && hub.defaultId === row.id);
  const needsReconnect = row.provider === 'google_drive' && !hasDriveFileScope(row.scope);
  return {
    id: row.id,
    provider: row.provider,
    label: row.label,
    healthy,
    status: row.status || (healthy ? 'connected' : 'error'),
    email: row.email || null,
    detail: row.detail || null,
    testedAt: row.testedAt || null,
    lastOkAt: row.lastOkAt || (healthy ? (row.testedAt || null) : null),
    lastError: row.lastError ?? (healthy ? null : (row.note || null)),
    note: row.note || null,
    scope: row.scope || null,
    needsReconnect,
    isDefault,
    usedForMedia: isDefault,
  };
}

function publicHub(hub) {
  return {
    defaultId: hub.defaultId || null,
    connections: (hub.connections || []).map((row) => publicConnection(row, hub)),
  };
}

async function mirrorGoogleDrive(orgId, creds, check) {
  if (!creds?.accessToken) return;
  const value = JSON.stringify({
    token: sealString(creds.accessToken),
    healthy: check.healthy === true,
    email: check.email || null,
    testedAt: new Date().toISOString(),
  });
  await prisma.orgSetting.upsert({
    where: { organizationId_key: { organizationId: orgId, key: 'google_drive' } },
    create: { organizationId: orgId, key: 'google_drive', value },
    update: { value },
  });
}

async function googleAccessToken(creds) {
  if (creds.refreshToken && creds.clientId && creds.clientSecret) {
    const body = new URLSearchParams({
      grant_type: 'refresh_token',
      refresh_token: creds.refreshToken,
      client_id: creds.clientId,
      client_secret: creds.clientSecret,
    });
    const response = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body,
    });
    const json = await response.json().catch(() => ({}));
    if (response.ok && json.access_token) return json.access_token;
  }
  if (!creds.accessToken) throw new Error('Google Drive has no token to test.');
  return creds.accessToken;
}

async function getDefaultGoogleToken(orgId) {
  const hub = await readHub(orgId);
  const defaultConn = hub.defaultId ? (hub.connections || []).find((item) => item.id === hub.defaultId) : null;
  if (!defaultConn || defaultConn.provider !== 'google_drive' || defaultConn.healthy !== true) {
    return null;
  }
  const { hub: freshHub, row, creds } = await withSaved(orgId, defaultConn.id);
  const accessToken = await googleAccessToken(creds);
  if (accessToken && accessToken !== creds.accessToken) {
    const updatedCreds = { ...creds, accessToken };
    row.secret = seal(updatedCreds);
    await writeHub(orgId, freshHub);
    await mirrorGoogleDrive(orgId, updatedCreds, { healthy: true, email: row.email || null });
  }
  return { accessToken, connectionId: row.id, email: row.email || null };
}

async function testCredentials(providerId, creds) {
  if (providerId === 'google_drive') {
    const accessToken = await googleAccessToken(creds);
    const response = await fetch('https://www.googleapis.com/drive/v3/about?fields=user', {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    if (!response.ok) {
      return { healthy: false, email: null, note: `Google Drive refused the sign-in (${response.status}). Nothing was marked healthy.` };
    }
    const body = await response.json();
    return { healthy: true, email: body?.user?.emailAddress || null, note: null, accessToken };
  }

  if (providerId === 'onedrive') {
    const response = await fetch('https://graph.microsoft.com/v1.0/me', {
      headers: { Authorization: `Bearer ${creds.accessToken}` },
    });
    if (!response.ok) return { healthy: false, email: null, note: `OneDrive refused the sign-in (${response.status}). Nothing was marked healthy.` };
    const body = await response.json();
    return { healthy: true, email: body.mail || body.userPrincipalName || null, note: null };
  }

  if (providerId === 'dropbox') {
    const response = await fetch('https://api.dropboxapi.com/2/users/get_current_account', {
      method: 'POST',
      headers: { Authorization: `Bearer ${creds.accessToken}` },
    });
    if (!response.ok) return { healthy: false, email: null, note: `Dropbox refused the sign-in (${response.status}). Nothing was marked healthy.` };
    const body = await response.json();
    return { healthy: true, email: body.email || null, note: null };
  }

  if (providerId === 'box') {
    const response = await fetch('https://api.box.com/2.0/users/me', {
      headers: { Authorization: `Bearer ${creds.accessToken}` },
    });
    if (!response.ok) return { healthy: false, email: null, note: `Box refused the sign-in (${response.status}). Nothing was marked healthy.` };
    const body = await response.json();
    return { healthy: true, email: body.login || null, note: null };
  }

  if (providerId === 'amazon_s3' || providerId === 's3_compatible') {
    const client = new S3Client({
      region: creds.region || 'us-east-1',
      endpoint: creds.endpoint || undefined,
      forcePathStyle: !!creds.endpoint,
      credentials: {
        accessKeyId: creds.accessKeyId,
        secretAccessKey: creds.secretAccessKey,
      },
    });
    try {
      await client.send(new HeadBucketCommand({ Bucket: creds.bucket }));
      const where = creds.endpoint ? creds.endpoint : `${creds.bucket} in ${creds.region || 'us-east-1'}`;
      return { healthy: true, email: null, detail: where, note: null };
    } catch (err) {
      const status = err.$metadata?.httpStatusCode;
      return { healthy: false, email: null, note: `The bucket check failed${status ? ` (${status})` : ''}. Nothing was marked healthy.` };
    }
  }

  if (providerId === 'webdav') {
    const headers = { Depth: '0' };
    if (creds.username || creds.password) {
      headers.Authorization = `Basic ${Buffer.from(`${creds.username || ''}:${creds.password || ''}`).toString('base64')}`;
    }
    const response = await fetch(creds.url, { method: 'PROPFIND', headers });
    if (response.status !== 207 && response.status !== 200) {
      return { healthy: false, email: null, note: `WebDAV refused the folder (${response.status}). Nothing was marked healthy.` };
    }
    return { healthy: true, email: creds.username || null, detail: creds.url, note: null };
  }

  return { healthy: false, email: null, note: 'That storage type cannot be tested yet.' };
}

function credentialsFromBody(providerId, body) {
  if (providerId === 'amazon_s3' || providerId === 's3_compatible') {
    const accessKeyId = String(body.accessKeyId || '').trim();
    const secretAccessKey = String(body.secretAccessKey || '').trim();
    const bucket = String(body.bucket || '').trim();
    const region = String(body.region || 'us-east-1').trim();
    const endpoint = String(body.endpoint || '').trim();
    if (!accessKeyId || !secretAccessKey || !bucket) {
      const err = new Error('Enter the access key, secret key, and bucket. Nothing was saved.');
      err.status = 400;
      throw err;
    }
    return { accessKeyId, secretAccessKey, bucket, region, endpoint };
  }
  if (providerId === 'webdav') {
    const url = String(body.url || '').trim();
    if (!url) {
      const err = new Error('Enter the WebDAV folder address. Nothing was saved.');
      err.status = 400;
      throw err;
    }
    return { url, username: String(body.username || '').trim(), password: String(body.password || '') };
  }
  const accessToken = String(body.accessToken || '').trim();
  if (!accessToken) {
    const err = new Error('Paste an access token, or use the sign-in button. Nothing was saved.');
    err.status = 400;
    throw err;
  }
  return { accessToken };
}

async function rememberConnection(orgId, providerId, creds, check) {
  const provider = providerOrThrow(providerId);
  const hub = await readHub(orgId);
  const id = `sto_${crypto.randomBytes(8).toString('hex')}`;
  const now = new Date().toISOString();
  const healthy = check.healthy === true;
  const cleanNote = check.note ? scrubCredsText(check.note, creds) : null;
  const rawScope = check.scope ?? creds.scope ?? null;
  const scope = typeof rawScope === 'string' && rawScope.trim() ? rawScope.trim() : null;
  const row = {
    id,
    provider: provider.id,
    label: provider.label,
    healthy,
    status: healthy ? 'connected' : 'error',
    email: check.email || null,
    detail: check.detail || null,
    note: cleanNote,
    scope,
    testedAt: now,
    lastOkAt: healthy ? now : null,
    lastError: healthy ? null : (cleanNote || scrubCredsText(check.error, creds) || 'The storage test failed.'),
    secret: seal(creds),
  };
  hub.connections = [row, ...(hub.connections || []).filter((item) => item.provider !== provider.id || item.email !== row.email || item.detail !== row.detail)];
  if (check.healthy && !hub.defaultId) hub.defaultId = id;
  await writeHub(orgId, hub);
  if (provider.id === 'google_drive') await mirrorGoogleDrive(orgId, { ...creds, accessToken: check.accessToken || creds.accessToken }, check);
  return row;
}

async function listForOrg(orgId) {
  const hub = await readHub(orgId);
  return {
    ok: true,
    providers: PROVIDERS,
    oauth: oauthReady(),
    redirectUri: redirectUri(),
    ...publicHub(hub),
  };
}

async function saveManual(orgId, body) {
  const provider = providerOrThrow(String(body.provider || ''));
  const creds = credentialsFromBody(provider.id, body || {});
  let check;
  try {
    check = await testCredentials(provider.id, creds);
  } catch (err) {
    check = { healthy: false, email: null, note: scrubCredsText(err.message, creds) || 'The storage test failed. Nothing was marked healthy.' };
  }
  const row = await rememberConnection(orgId, provider.id, creds, check);
  const hub = await readHub(orgId);
  return { ok: true, connection: publicConnection(row, hub), note: row.note };
}

async function withSaved(orgId, id) {
  const hub = await readHub(orgId);
  const row = (hub.connections || []).find((item) => item.id === id);
  if (!row) {
    const err = new Error('That storage connection is not on this workspace.');
    err.status = 404;
    throw err;
  }
  let creds = {};
  let needsRewrap = false;
  try {
    ({ value: creds, needsRewrap } = open(row.secret));
  } catch {
    const err = new Error('The saved storage secret could not be read. Disconnect it and connect again.');
    err.status = 400;
    throw err;
  }
  if (needsRewrap) {
    row.secret = seal(creds);
    await writeHub(orgId, hub);
  }
  return { hub, row, creds };
}

async function retest(orgId, id) {
  const { hub, row, creds } = await withSaved(orgId, id);
  let check;
  try {
    check = await testCredentials(row.provider, creds);
  } catch (err) {
    check = { healthy: false, email: row.email || null, note: scrubCredsText(err.message, creds) || 'The storage test failed.' };
  }
  const now = new Date().toISOString();
  const healthy = check.healthy === true;
  const cleanNote = check.note ? scrubCredsText(check.note, creds) : null;
  row.healthy = healthy;
  row.status = healthy ? 'connected' : 'error';
  row.email = check.email || row.email || null;
  row.detail = check.detail || row.detail || null;
  row.note = cleanNote;
  row.testedAt = now;
  if (healthy) {
    row.lastOkAt = now;
    row.lastError = null;
  } else {
    row.lastError = cleanNote || scrubCredsText(check.error, creds) || 'The storage test failed.';
  }
  if (check.accessToken) row.secret = seal({ ...creds, accessToken: check.accessToken });
  if (typeof check.scope === 'string' && check.scope.trim()) row.scope = check.scope.trim();
  await writeHub(orgId, hub);
  if (row.provider === 'google_drive') await mirrorGoogleDrive(orgId, { ...creds, accessToken: check.accessToken || creds.accessToken }, check);
  return { ok: true, connection: publicConnection(row, hub), note: row.note };
}

async function disconnect(orgId, id) {
  const hub = await readHub(orgId);
  const row = (hub.connections || []).find((item) => item.id === id);
  hub.connections = (hub.connections || []).filter((item) => item.id !== id);
  if (hub.defaultId === id) hub.defaultId = hub.connections.find((item) => item.healthy)?.id || null;
  await writeHub(orgId, hub);
  if (row?.provider === 'google_drive') {
    await prisma.orgSetting.deleteMany({ where: { organizationId: orgId, key: 'google_drive' } });
  }
  return { ok: true };
}

async function setDefault(orgId, id) {
  const { hub, row } = await withSaved(orgId, id);
  if (row.healthy !== true) {
    const err = new Error('Only a storage connection that passed its test can be the workspace default.');
    err.status = 400;
    throw err;
  }
  hub.defaultId = id;
  await writeHub(orgId, hub);
  return { ok: true, defaultId: id };
}

function pkcePair() {
  const verifier = crypto.randomBytes(32).toString('base64url');
  const challenge = crypto.createHash('sha256').update(verifier).digest('base64url');
  return { verifier, challenge };
}

async function startOAuth(orgId, body) {
  const provider = providerOrThrow(String(body.provider || 'google_drive'));
  const loginHint = String(body.loginHint || '').trim();
  const callback = redirectUri();
  const state = `${STATE_PREFIX}${crypto.randomBytes(16).toString('hex')}`;
  const pkce = pkcePair();
  let client = null;
  let url = '';

  if (provider.id === 'google_drive') {
    client = googleApp();
    if (!client) {
      const err = new Error('Google sign-in is not configured. Paste a Drive access token, or add the Google app keys.');
      err.status = 400;
      throw err;
    }
    const params = new URLSearchParams({
      client_id: client.clientId,
      redirect_uri: callback,
      response_type: 'code',
      scope: GOOGLE_DRIVE_OAUTH_SCOPE,
      access_type: 'offline',
      prompt: 'consent select_account',
      state,
      code_challenge: pkce.challenge,
      code_challenge_method: 'S256',
    });
    if (loginHint) params.set('login_hint', loginHint);
    url = `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`;
  } else if (provider.id === 'onedrive') {
    client = microsoftApp();
    if (!client) {
      const err = new Error('OneDrive sign-in is not configured. Paste a Microsoft Graph token, or add the Microsoft app keys.');
      err.status = 400;
      throw err;
    }
    const params = new URLSearchParams({
      client_id: client.clientId,
      redirect_uri: callback,
      response_type: 'code',
      response_mode: 'query',
      scope: 'offline_access Files.ReadWrite User.Read',
      state,
      code_challenge: pkce.challenge,
      code_challenge_method: 'S256',
    });
    if (loginHint) params.set('login_hint', loginHint);
    url = `https://login.microsoftonline.com/common/oauth2/v2.0/authorize?${params.toString()}`;
  } else if (provider.id === 'dropbox') {
    client = dropboxApp();
    if (!client) {
      const err = new Error('Dropbox sign-in is not configured. Paste a Dropbox token, or add the Dropbox app keys.');
      err.status = 400;
      throw err;
    }
    const params = new URLSearchParams({
      client_id: client.clientId,
      redirect_uri: callback,
      response_type: 'code',
      token_access_type: 'offline',
      state,
      code_challenge: pkce.challenge,
      code_challenge_method: 'S256',
    });
    url = `https://www.dropbox.com/oauth2/authorize?${params.toString()}`;
  } else {
    const err = new Error('This storage uses keys, not a sign-in window.');
    err.status = 400;
    throw err;
  }

  const value = JSON.stringify({
    provider: provider.id,
    redirectUri: callback,
    verifier: pkce.verifier,
    loginHint: loginHint || null,
    sealedClient: seal(client),
    createdAt: new Date().toISOString(),
  });
  await prisma.orgSetting.upsert({
    where: { organizationId_key: { organizationId: orgId, key: `${OAUTH_PREFIX}${state}` } },
    create: { organizationId: orgId, key: `${OAUTH_PREFIX}${state}`, value },
    update: { value },
  });
  return { ok: true, url, provider: provider.id };
}

async function exchangeCode(providerId, client, code, callback, verifier) {
  if (providerId === 'google_drive') {
    const body = new URLSearchParams({
      grant_type: 'authorization_code',
      code,
      redirect_uri: callback,
      client_id: client.clientId,
      client_secret: client.clientSecret,
      code_verifier: verifier,
    });
    const response = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body,
    });
    const json = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(json.error_description || 'Google did not return a Drive token.');
    return {
      accessToken: json.access_token,
      refreshToken: json.refresh_token || '',
      clientId: client.clientId,
      clientSecret: client.clientSecret,
      ...(typeof json.scope === 'string' && json.scope.trim() ? { scope: json.scope.trim() } : {}),
    };
  }
  if (providerId === 'onedrive') {
    const body = new URLSearchParams({
      grant_type: 'authorization_code',
      code,
      redirect_uri: callback,
      client_id: client.clientId,
      client_secret: client.clientSecret,
      code_verifier: verifier,
    });
    const response = await fetch('https://login.microsoftonline.com/common/oauth2/v2.0/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body,
    });
    const json = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(json.error_description || 'Microsoft did not return an OneDrive token.');
    return { accessToken: json.access_token, refreshToken: json.refresh_token || '', clientId: client.clientId, clientSecret: client.clientSecret };
  }
  const basic = Buffer.from(`${client.clientId}:${client.clientSecret}`).toString('base64');
  const body = new URLSearchParams({
    grant_type: 'authorization_code',
    code,
    redirect_uri: callback,
    code_verifier: verifier,
  });
  const response = await fetch('https://api.dropboxapi.com/oauth2/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', Authorization: `Basic ${basic}` },
    body,
  });
  const json = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(json.error_description || 'Dropbox did not return a token.');
  return { accessToken: json.access_token, refreshToken: json.refresh_token || '', clientId: client.clientId, clientSecret: client.clientSecret };
}

async function finishOAuth({ code, state, error }) {
  const row = await prisma.orgSetting.findFirst({ where: { key: `${OAUTH_PREFIX}${state}` } });
  if (!row) throw new Error('This storage sign-in expired. Start it again from Settings.');
  let pending;
  try {
    pending = JSON.parse(row.value);
  } catch {
    throw new Error('This storage sign-in could not be read. Start it again from Settings.');
  }
  const age = Date.now() - new Date(pending.createdAt || 0).getTime();
  await prisma.orgSetting.deleteMany({ where: { organizationId: row.organizationId, key: row.key } });
  if (age > OAUTH_TTL_MS) throw new Error('This storage sign-in expired. Start it again from Settings.');
  if (error) throw new Error('The storage sign-in was cancelled. Nothing was marked healthy.');
  if (!code) throw new Error('The storage sign-in did not return a code. Nothing was marked healthy.');
  const { value: client } = open(pending.sealedClient);
  const creds = await exchangeCode(pending.provider, client, code, pending.redirectUri, pending.verifier);
  const check = await testCredentials(pending.provider, creds);
  const saved = await rememberConnection(row.organizationId, pending.provider, creds, check);
  return { ...saved, provider: pending.provider };
}

module.exports = {
  PROVIDERS,
  isStorageState,
  readHub,
  writeHub,
  withSaved,
  publicConnection,
  listForOrg,
  saveManual,
  retest,
  disconnect,
  setDefault,
  startOAuth,
  finishOAuth,
  googleAccessToken,
  getDefaultGoogleToken,
};
