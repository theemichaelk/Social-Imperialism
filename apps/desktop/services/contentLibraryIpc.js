const path = require('path');
const axios = require('axios');
const { coreRequire } = require('../coreRequire');
const { decodeHtmlEntities, stripHtmlForDisplay } = coreRequire('src/textUtils');

const API_STORAGE_DIR = path.join(__dirname, '../../api/src');

const EXT_BY_MIME = {
  'image/png': '.png',
  'image/jpeg': '.jpg',
  'image/jpg': '.jpg',
  'image/webp': '.webp',
  'image/gif': '.gif',
  'image/svg+xml': '.svg',
  'video/mp4': '.mp4',
  'video/quicktime': '.mov',
  'video/webm': '.webm',
  'audio/mpeg': '.mp3',
  'audio/wav': '.wav',
  'audio/mp4': '.m4a',
  'audio/ogg': '.ogg',
  'application/pdf': '.pdf',
};

function parseDataUrl(dataUrl) {
  const match = /^data:([^;,]+)(?:;[^,]*)?;base64,([\s\S]+)$/.exec(String(dataUrl || ''));
  if (!match) return null;
  return {
    contentType: match[1].trim() || 'application/octet-stream',
    buffer: Buffer.from(match[2].replace(/\s+/g, ''), 'base64'),
  };
}

function deriveAssetFilename(rawName, contentType) {
  const base = String(rawName || 'asset').trim() || 'asset';
  if (path.extname(base)) return base;
  const mime = String(contentType || '').split(';')[0].trim().toLowerCase();
  return `${base}${EXT_BY_MIME[mime] || '.bin'}`;
}

function getOrgId(store) {
  return store?._invokeContext?.orgId || null;
}

function getActiveProjectName(store) {
  try {
    const activeId = store.getItem('activeCampaignId') || 'default';
    const campaigns = JSON.parse(store.getItem('campaigns') || '[]');
    const campaign = Array.isArray(campaigns)
      ? (campaigns.find((c) => c && c.id === activeId) || campaigns[0])
      : null;
    return campaign?.brandName || campaign?.name || 'Untitled';
  } catch (e) {
    return 'Untitled';
  }
}

function loadStorageModule() {
  return require(path.join(API_STORAGE_DIR, 'storage'));
}

function loadLinksModule() {
  return require(path.join(API_STORAGE_DIR, 'storage/links'));
}

function loadRefsModule() {
  return require(path.join(API_STORAGE_DIR, 'storage/refs'));
}

function loadStorageHubModule() {
  return require(path.join(API_STORAGE_DIR, 'storageHub'));
}

async function persistMediaUrlForOrg(
  store,
  { url, name, filename, folder = 'media', storage, clearStorageOnExternalUrl = false } = {},
  deps = {},
) {
  const orgId = getOrgId(store);
  if (!orgId || typeof url !== 'string' || !url) {
    return { url, storage };
  }

  const isRefFn = deps.isRef || (() => {
    try { return loadRefsModule().isRef; } catch (e) { return () => false; }
  })();

  if (isRefFn(url)) {
    return {
      url: '',
      storage: { ref: url, provider: storage?.provider || null },
    };
  }

  if (!url.startsWith('data:')) {
    const isMediaUrlFn = deps.isMediaUrl || (() => {
      try { return loadLinksModule().isMediaUrl; } catch (e) { return () => false; }
    })();
    if (isMediaUrlFn(url) && storage?.ref) {
      return { url: '', storage };
    }
    if (clearStorageOnExternalUrl && !isMediaUrlFn(url)) {
      return { url, storage: undefined };
    }
    return { url, storage };
  }

  const parsed = parseDataUrl(url);
  if (!parsed) throw new Error('Invalid data URL');

  const storeMediaFn = deps.storeMedia || loadStorageModule().storeMedia;
  const stored = await storeMediaFn({
    orgId,
    projectName: getActiveProjectName(store),
    folder,
    filename: filename || deriveAssetFilename(name, parsed.contentType),
    buffer: parsed.buffer,
    contentType: parsed.contentType,
  });

  if (stored?.ref) {
    return {
      url: '',
      storage: { ref: stored.ref, provider: stored.provider || null },
    };
  }

  return {
    url: stored?.url || '',
    storage: undefined,
  };
}

async function hydrateLibraryAssetsForOrg(store, assets, deps = {}) {
  const orgId = getOrgId(store);
  if (!orgId || !Array.isArray(assets) || !assets.length) {
    return assets;
  }

  let refsMod = null;
  if (!deps.isRef || !deps.parseRef) {
    try { refsMod = loadRefsModule(); } catch (e) { refsMod = null; }
  }
  const isRefFn = deps.isRef || refsMod?.isRef || (() => false);
  const parseRefFn = deps.parseRef || refsMod?.parseRef || ((ref) => {
    if (typeof ref !== 'string' || !ref.startsWith('sto:')) return null;
    const parts = ref.split(':');
    return parts.length === 3 && parts[1] ? { connectionId: parts[1], key: parts[2] } : null;
  });

  const hasRefs = assets.some((a) => a?.storage?.ref && isRefFn(a.storage.ref));
  if (!hasRefs) return assets;

  let hubAvailable = true;
  const connections = new Map();
  try {
    const readHubFn = deps.readHub || loadStorageHubModule().readHub;
    const hub = await readHubFn(orgId);
    for (const conn of (hub?.connections || [])) {
      if (conn && conn.id) connections.set(conn.id, conn);
    }
  } catch (e) {
    hubAvailable = false;
  }

  let mintMediaUrlFn = deps.mintMediaUrl || null;
  if (!mintMediaUrlFn) {
    try { mintMediaUrlFn = loadLinksModule().mintMediaUrl; } catch (e) { mintMediaUrlFn = null; }
  }

  return assets.map((asset) => {
    const ref = asset?.storage?.ref;
    if (!ref || !isRefFn(ref)) return asset;

    const parsed = parseRefFn(ref);
    const conn = hubAvailable && parsed ? connections.get(parsed.connectionId) : null;
    if (!conn || conn.healthy !== true || conn.status === 'error' || conn.status === 'revoked' || !mintMediaUrlFn) {
      return { ...asset, url: '', storageMissing: true };
    }

    try {
      const signedUrl = mintMediaUrlFn({ orgId, ref });
      return { ...asset, url: signedUrl };
    } catch (e) {
      return { ...asset, url: '', storageMissing: true };
    }
  });
}

function libraryKey(store) {
  const activeId = store.getItem('activeCampaignId') || 'default';
  return `contentLibrary_${activeId}`;
}

function getLibrary(store) {
  try {
    return JSON.parse(store.getItem(libraryKey(store)) || '[]');
  } catch (e) {
    return [];
  }
}

function saveLibrary(store, assets) {
  store.setItem(libraryKey(store), JSON.stringify(assets));
}

function newAsset(partial = {}) {
  const now = new Date().toISOString();
  const asset = {
    id: partial.id || `asset_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    name: partial.name || 'Untitled',
    type: partial.type || 'image',
    url: partial.url || '',
    text: partial.text || '',
    tags: partial.tags || [],
    source: partial.source || 'upload',
    createdAt: partial.createdAt || now,
    updatedAt: now,
  };
  if (partial.storage) asset.storage = partial.storage;
  return asset;
}

async function importWebsiteToLibrary(store, generateAI, { url } = {}, deps = {}) {
  const raw = String(url || '').trim().replace(/\/$/, '');
  if (!raw) return { success: false, error: 'Enter a website URL' };
  const target = raw.startsWith('http') ? raw : `https://${raw}`;
  try {
    const res = await axios.get(target, {
      timeout: 15000,
      headers: { 'User-Agent': 'SocialImperialism/1.0' },
      maxRedirects: 5,
    });
    const html = String(res.data || '');
    const title = (html.match(/<title[^>]*>([^<]+)<\/title>/i) || [])[1]?.trim() || '';
    const desc = (html.match(/<meta[^>]+name=["']description["'][^>]+content=["']([^"']+)["']/i) || [])[1]?.trim()
      || (html.match(/<meta[^>]+property=["']og:description["'][^>]+content=["']([^"']+)["']/i) || [])[1]?.trim()
      || '';
    const ogImage = (html.match(/<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)["']/i) || [])[1]?.trim() || '';
    const bodyText = html.replace(/<script[\s\S]*?<\/script>/gi, '').replace(/<style[\s\S]*?<\/style>/gi, '')
      .replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 2000);

    const lib = getLibrary(store);
    const domain = new URL(target).hostname.replace(/^www\./, '');
    const assets = [];

    if (title || desc) {
      assets.push(newAsset({
        name: `${domain} — brand summary`,
        type: 'copy',
        text: [title, desc].filter(Boolean).join('\n\n'),
        tags: ['website', 'brand', domain],
        source: 'website',
      }));
    }
    if (ogImage) {
      const persisted = await persistMediaUrlForOrg(
        store,
        { url: ogImage, name: `${domain}-og-image`, folder: 'media' },
        deps,
      );
      assets.push(newAsset({
        name: `${domain} — og image`,
        type: 'image',
        url: persisted.url,
        ...(persisted.storage ? { storage: persisted.storage } : {}),
        tags: ['website', 'image', domain],
        source: 'website',
      }));
    }
    if (bodyText.length > 80) {
      assets.push(newAsset({
        name: `${domain} — page excerpt`,
        type: 'copy',
        text: bodyText.slice(0, 1200),
        tags: ['website', 'excerpt', domain],
        source: 'website',
      }));
    }

    if (generateAI && assets.length) {
      try {
        const summary = await generateAI(
          `Summarize brand voice, audience, and 5 content topics for website ${target}. Title: ${title}. Description: ${desc}. Return concise bullets.`,
        );
        assets.unshift(newAsset({
          name: `${domain} — AI brand voice`,
          type: 'copy',
          text: String(summary || '').trim(),
          tags: ['website', 'brand-voice', domain],
          source: 'website-ai',
        }));
      } catch (e) { /* optional */ }
    }

    saveLibrary(store, [...assets, ...lib].slice(0, 500));
    return { success: true, assets, count: getLibrary(store).length, domain, title };
  } catch (e) {
    if (e?.code === 'STORAGE_UNAVAILABLE') throw e;
    return { success: false, error: e.message || 'Could not fetch website' };
  }
}

function registerContentLibraryHandlers({
  ipcMain, store, generateAI, storeMedia, mintMediaUrl, isMediaUrl, isRef, parseRef, readHub,
}) {
  const storageDeps = { storeMedia, mintMediaUrl, isMediaUrl, isRef, parseRef, readHub };
  const channels = [
    'get-content-library',
    'save-content-asset',
    'delete-content-asset',
    'import-website-to-library',
    'import-rss-to-library',
    'import-text-to-library',
  ];
  channels.forEach((ch) => {
    try { ipcMain.removeHandler(ch); } catch (e) { /* noop */ }
  });

  ipcMain.handle('get-content-library', async () => {
    const rawAssets = getLibrary(store);
    const assets = await hydrateLibraryAssetsForOrg(store, rawAssets, storageDeps);
    return {
      success: true,
      assets,
      count: rawAssets.length,
    };
  });

  ipcMain.handle('save-content-asset', async (event, payload = {}) => {
    const lib = getLibrary(store);
    const existing = lib.findIndex((a) => a.id === payload.id);
    const merged = {
      ...(existing >= 0 ? lib[existing] : {}),
      ...payload,
      updatedAt: new Date().toISOString(),
    };

    const persisted = await persistMediaUrlForOrg(
      store,
      {
        url: payload.url !== undefined ? payload.url : merged.url,
        name: merged.name,
        filename: payload.filename,
        folder: payload.folder || 'media',
        storage: payload.storage !== undefined ? payload.storage : merged.storage,
        clearStorageOnExternalUrl: payload.url !== undefined && payload.storage === undefined,
      },
      storageDeps,
    );

    if (payload.url !== undefined || persisted.storage !== undefined) {
      merged.url = persisted.url;
      if (persisted.storage) merged.storage = persisted.storage;
      else if (payload.url !== undefined && !persisted.storage) delete merged.storage;
    }

    const asset = newAsset(merged);
    if (existing >= 0) lib[existing] = asset;
    else lib.unshift(asset);
    saveLibrary(store, lib.slice(0, 500));
    return { success: true, asset, count: lib.length };
  });

  ipcMain.handle('delete-content-asset', (event, { id } = {}) => {
    const lib = getLibrary(store).filter((a) => a.id !== id);
    saveLibrary(store, lib);
    return { success: true, count: lib.length };
  });

  ipcMain.handle('import-text-to-library', (event, { text, name, tags, source } = {}) => {
    if (!text?.trim()) return { success: false, error: 'No text provided' };
    const lib = getLibrary(store);
    const asset = newAsset({
      name: name || 'Imported copy',
      type: 'copy',
      text: text.trim(),
      tags: tags || ['import'],
      source: source || 'paste',
    });
    lib.unshift(asset);
    saveLibrary(store, lib);
    return { success: true, asset, count: lib.length };
  });

  ipcMain.handle('import-website-to-library', async (event, payload) => importWebsiteToLibrary(store, generateAI, payload, storageDeps));

  ipcMain.handle('import-rss-to-library', async (event, { feedUrl, limit = 5 } = {}) => {
    const url = String(feedUrl || '').trim();
    if (!url) return { success: false, error: 'Enter an RSS feed URL' };
    try {
      const res = await axios.get(url, { timeout: 15000 });
      const xml = String(res.data || '');
      const items = [];
      const itemBlocks = xml.match(/<item[\s\S]*?<\/item>/gi) || xml.match(/<entry[\s\S]*?<\/entry>/gi) || [];
      const lib = getLibrary(store);
      const existingKeys = new Set(
        lib.map((a) => `${stripHtmlForDisplay(a.name, 120)}|${stripHtmlForDisplay(a.text, 160)}`),
      );
      let skipped = 0;
      for (const block of itemBlocks.slice(0, limit * 3)) {
        if (items.length >= limit) break;
        const rawTitle = (block.match(/<title[^>]*>(?:<!\[CDATA\[)?([\s\S]*?)(?:\]\]>)?<\/title>/i) || [])[1]?.trim() || '';
        const link = (block.match(/<link[^>]*>([^<]+)<\/link>/i) || block.match(/<link[^>]+href=["']([^"']+)["']/i) || [])[1]?.trim() || '';
        const rawDesc = (block.match(/<description[^>]*>(?:<!\[CDATA\[)?([\s\S]*?)(?:\]\]>)?<\/description>/i) || [])[1]?.trim() || '';
        const title = stripHtmlForDisplay(decodeHtmlEntities(rawTitle), 80);
        const desc = stripHtmlForDisplay(decodeHtmlEntities(rawDesc), 500);
        if (!title) continue;
        const body = [title, desc, link].filter(Boolean).join('\n\n');
        const dedupeKey = `${title}|${body.slice(0, 160)}`;
        if (existingKeys.has(dedupeKey)) {
          skipped += 1;
          continue;
        }
        existingKeys.add(dedupeKey);
        items.push(newAsset({
          name: title,
          type: 'copy',
          text: body,
          tags: ['rss', 'import'],
          source: 'rss',
          url: link || '',
        }));
      }
      if (!items.length) return { success: false, error: skipped ? 'RSS items already in library' : 'No RSS items found' };
      saveLibrary(store, [...items, ...lib].slice(0, 500));
      return { success: true, assets: items, count: getLibrary(store).length, skippedDuplicates: skipped };
    } catch (e) {
      return { success: false, error: e.message || 'RSS import failed' };
    }
  });
}

module.exports = { registerContentLibraryHandlers, getLibrary, libraryKey, importWebsiteToLibrary };