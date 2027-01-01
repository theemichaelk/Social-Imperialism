/**
 * Social Imperialism — Imperial Smart Memory & Blueprint Brain Engine.
 * Dedicated solely to the `social-imperialism` integrated index and
 * `social-imperialism-brain` assistant, isolated per brand/project namespace.
 */
const CONTROL_BASE = 'https://api.pinecone.io';
const API_VERSION = '2025-04';
const DEFAULT_INDEX = 'social-imperialism';
const DEFAULT_ASSISTANT = 'social-imperialism-brain';

const hostCache = new Map();

function resolvePineconeConfig(keys = {}) {
  const apiKey = keys?.pineconeApiKey || process.env.PINECONE_API_KEY || '';
  const indexName = keys?.pineconeIndexName || process.env.PINECONE_INDEX_NAME || DEFAULT_INDEX;
  const assistantName = keys?.pineconeAssistantName || process.env.PINECONE_ASSISTANT_NAME || DEFAULT_ASSISTANT;
  return { apiKey: String(apiKey).trim(), indexName: String(indexName).trim(), assistantName: String(assistantName).trim() };
}

function isPineconeConfigured(keys = {}) {
  return !!resolvePineconeConfig(keys).apiKey;
}

function brandNamespace(projectId) {
  const clean = String(projectId || 'default').replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 48);
  return `brand_${clean || 'default'}`;
}

function selfHealNamespace(projectId) {
  const clean = String(projectId || 'default').replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 48);
  return `selfheal_${clean || 'default'}`;
}

async function pcFetch(url, apiKey, opts = {}) {
  const res = await fetch(url, {
    ...opts,
    headers: {
      'Api-Key': apiKey,
      'X-Pinecone-API-Version': API_VERSION,
      ...(opts.headers || {}),
    },
    signal: opts.signal || AbortSignal.timeout(opts.timeoutMs || 15000),
  });
  const text = await res.text();
  let json = null;
  try { json = text ? JSON.parse(text) : null; } catch { /* ignore */ }
  if (!res.ok) {
    throw new Error(`Smart Memory ${res.status}: ${json?.error?.message || json?.message || text.slice(0, 200)}`);
  }
  return json;
}

async function getIndexHost(cfg) {
  const cacheKey = `idx:${cfg.indexName}`;
  const cached = hostCache.get(cacheKey);
  if (cached && Date.now() - cached.at < 10 * 60 * 1000) return cached.host;
  const info = await pcFetch(`${CONTROL_BASE}/indexes/${encodeURIComponent(cfg.indexName)}`, cfg.apiKey);
  if (!info?.host) throw new Error(`Index "${cfg.indexName}" host unavailable`);
  const host = info.host.startsWith('http') ? info.host.replace(/\/$/, '') : `https://${info.host.replace(/\/$/, '')}`;
  hostCache.set(cacheKey, { host, at: Date.now(), ready: !!info?.status?.ready, state: info?.status?.state });
  return host;
}

async function getAssistantHost(cfg) {
  const cacheKey = `asst:${cfg.assistantName}`;
  const cached = hostCache.get(cacheKey);
  if (cached && Date.now() - cached.at < 10 * 60 * 1000) return cached.host;
  const info = await pcFetch(`${CONTROL_BASE}/assistant/assistants/${encodeURIComponent(cfg.assistantName)}`, cfg.apiKey);
  const host = (info?.host || 'https://prod-1-data.ke.pinecone.io').replace(/\/$/, '');
  hostCache.set(cacheKey, { host, at: Date.now(), status: info?.status });
  return host;
}

async function getPineconeStatus(keys = {}, projectId = 'default') {
  const cfg = resolvePineconeConfig(keys);
  if (!cfg.apiKey) {
    return {
      configured: false,
      indexName: cfg.indexName,
      assistantName: cfg.assistantName,
      message: 'Add your Imperial Smart Memory key in Settings or Integrations to enable Smart Memory.',
    };
  }

  const out = {
    configured: true,
    indexName: cfg.indexName,
    assistantName: cfg.assistantName,
    namespace: brandNamespace(projectId),
    indexReady: false,
    assistantReady: false,
    totalRecords: 0,
    brandRecords: 0,
    assistantFileCount: 0,
  };

  try {
    const idxInfo = await pcFetch(`${CONTROL_BASE}/indexes/${encodeURIComponent(cfg.indexName)}`, cfg.apiKey, { timeoutMs: 8000 });
    out.indexReady = !!idxInfo?.status?.ready;
    out.indexState = idxInfo?.status?.state || 'Unknown';
    if (idxInfo?.host) {
      const host = idxInfo.host.startsWith('http') ? idxInfo.host.replace(/\/$/, '') : `https://${idxInfo.host.replace(/\/$/, '')}`;
      hostCache.set(`idx:${cfg.indexName}`, { host, at: Date.now() });
      const stats = await pcFetch(`${host}/describe_index_stats`, cfg.apiKey, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: '{}',
        timeoutMs: 8000,
      }).catch(() => null);
      if (stats) {
        out.totalRecords = stats.totalVectorCount || 0;
        out.brandRecords = stats.namespaces?.[out.namespace]?.vectorCount || 0;
        out.selfHealRecords = stats.namespaces?.[selfHealNamespace(projectId)]?.vectorCount || 0;
      }
    }
  } catch (e) {
    out.indexError = e.message;
  }

  try {
    const asstInfo = await pcFetch(`${CONTROL_BASE}/assistant/assistants/${encodeURIComponent(cfg.assistantName)}`, cfg.apiKey, { timeoutMs: 8000 });
    out.assistantReady = asstInfo?.status === 'Ready';
    out.assistantState = asstInfo?.status || 'Unknown';
    const dataHost = (asstInfo?.host || 'https://prod-1-data.ke.pinecone.io').replace(/\/$/, '');
    const filesRes = await pcFetch(`${dataHost}/assistant/files/${encodeURIComponent(cfg.assistantName)}`, cfg.apiKey, { timeoutMs: 8000 }).catch(() => null);
    out.assistantFileCount = Array.isArray(filesRes?.files) ? filesRes.files.length : 0;
  } catch (e) {
    out.assistantError = e.message;
  }

  return out;
}

function cleanText(val, maxLen = 1800) {
  return String(val || '').replace(/\s+/g, ' ').trim().slice(0, maxLen);
}

async function upsertRecords(keys, namespace, records = []) {
  const cfg = resolvePineconeConfig(keys);
  if (!cfg.apiKey || !records.length) return { success: false, upserted: 0, skipped: true };

  const valid = records
    .map((r) => ({
      _id: String(r._id || r.id || `rec_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`).slice(0, 128),
      chunk_text: cleanText(r.chunk_text || r.text || '', 2000),
      category: String(r.category || 'general').slice(0, 40),
      title: cleanText(r.title || '', 180),
      sourceId: String(r.sourceId || '').slice(0, 120),
      platform: String(r.platform || '').slice(0, 40),
      updatedAt: r.updatedAt || new Date().toISOString(),
    }))
    .filter((r) => r.chunk_text.length >= 8);

  if (!valid.length) return { success: true, upserted: 0 };

  const host = await getIndexHost(cfg);
  const BATCH_SIZE = 50;
  let upserted = 0;

  for (let i = 0; i < valid.length; i += BATCH_SIZE) {
    const batch = valid.slice(i, i + BATCH_SIZE);
    const ndjson = batch.map((item) => JSON.stringify(item)).join('\n');
    await pcFetch(`${host}/records/namespaces/${encodeURIComponent(namespace)}/upsert`, cfg.apiKey, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-ndjson' },
      body: ndjson,
      timeoutMs: 20000,
    });
    upserted += batch.length;
  }

  return { success: true, upserted, namespace };
}

async function searchMemory(keys, namespace, { query, topK = 6, topN = 5, category = null, rerank = true } = {}) {
  const cfg = resolvePineconeConfig(keys);
  const q = cleanText(query, 500);
  if (!cfg.apiKey || !q) return { success: false, hits: [], configured: !!cfg.apiKey };

  const host = await getIndexHost(cfg);
  const body = {
    query: {
      inputs: { text: q },
      top_k: Math.min(Math.max(Number(topK) || 6, 1), 30),
    },
    fields: ['chunk_text', 'category', 'title', 'sourceId', 'platform', 'updatedAt'],
  };
  if (category && category !== 'all') {
    body.query.filter = { category: { $eq: String(category) } };
  }
  if (rerank) {
    body.rerank = {
      model: 'bge-reranker-v2-m3',
      rank_fields: ['chunk_text'],
      top_n: Math.min(Number(topN) || 5, body.query.top_k),
    };
  }

  const res = await pcFetch(`${host}/records/namespaces/${encodeURIComponent(namespace)}/search`, cfg.apiKey, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    timeoutMs: 12000,
  });

  const hits = (res?.result?.hits || []).map((h) => ({
    id: h._id,
    score: typeof h._score === 'number' ? Number(h._score.toFixed(4)) : 0,
    text: h.fields?.chunk_text || '',
    category: h.fields?.category || 'general',
    title: h.fields?.title || '',
    sourceId: h.fields?.sourceId || '',
    platform: h.fields?.platform || '',
    updatedAt: h.fields?.updatedAt || '',
  }));

  return { success: true, namespace, query: q, hits };
}

function collectStoreBrandRecords(store, projectId) {
  const records = [];
  const activeId = projectId || store.getItem('activeCampaignId') || 'default';

  const safeParse = (key, fallback) => {
    try { return JSON.parse(store.getItem(key) || JSON.stringify(fallback)); } catch { return fallback; }
  };

  // 1. Brand profile & guidelines
  const campaigns = safeParse('campaigns', []);
  const camp = Array.isArray(campaigns) ? (campaigns.find((c) => c.id === activeId) || campaigns[0]) : null;
  const guidelines = safeParse(`brandGuidelines_${activeId}`, null) || safeParse('brandGuidelines', {});
  if (camp || Object.keys(guidelines || {}).length) {
    const brandText = [
      camp?.brandName ? `Brand: ${camp.brandName}` : '',
      camp?.domain ? `Website: ${camp.domain}` : '',
      camp?.description ? `About: ${camp.description}` : '',
      camp?.audience ? `Audience: ${camp.audience}` : '',
      camp?.tone ? `Tone: ${camp.tone}` : '',
      guidelines?.voiceRules ? `Voice rules: ${guidelines.voiceRules}` : '',
      guidelines?.sampleMessages ? `Sample brand messages: ${guidelines.sampleMessages}` : '',
      guidelines?.affiliateLinks ? `Affiliate links: ${guidelines.affiliateLinks}` : '',
    ].filter(Boolean).join(' | ');
    if (brandText.length >= 12) {
      records.push({
        _id: `brand_profile_${activeId}`,
        chunk_text: brandText,
        category: 'brand',
        title: camp?.brandName || 'Brand Profile & Guidelines',
        sourceId: activeId,
      });
    }
  }

  // 2. Content Library assets (per-campaign key + legacy fallback)
  const libRaw = safeParse(`contentLibrary_${activeId}`, null)
    || safeParse('contentLibrary', null)
    || safeParse('content_library_v1', null)
    || {};
  const assets = Array.isArray(libRaw) ? libRaw : (Array.isArray(libRaw.assets) ? libRaw.assets : []);
  assets.slice(0, 120).forEach((a) => {
    const text = [
      a.name ? `Asset: ${a.name}` : '',
      a.text || a.content || '',
      a.imageAnalysis?.content?.whatItSays || '',
      a.url ? `URL: ${a.url}` : '',
      Array.isArray(a.tags) && a.tags.length ? `Tags: ${a.tags.join(', ')}` : '',
    ].filter(Boolean).join(' — ');
    if (text.length >= 12) {
      records.push({
        _id: `lib_${a.id || Math.random().toString(36).slice(2, 10)}`,
        chunk_text: text,
        category: 'library',
        title: a.name || 'Library Asset',
        sourceId: String(a.id || ''),
      });
    }
  });

  // 3. Prompt Vault items (per-campaign key + legacy fallback)
  const vaultRaw = safeParse(`promptVault_${activeId}`, null) || safeParse('promptVault', []);
  const prompts = Array.isArray(vaultRaw) ? vaultRaw : (Array.isArray(vaultRaw.prompts) ? vaultRaw.prompts : []);
  prompts.slice(0, 120).forEach((p) => {
    const text = [
      p.title ? `Prompt: ${p.title}` : '',
      p.body || '',
      Array.isArray(p.keywords) && p.keywords.length ? `Keywords: ${p.keywords.join(', ')}` : '',
    ].filter(Boolean).join(' — ');
    if (text.length >= 12) {
      records.push({
        _id: `pv_${p.id || Math.random().toString(36).slice(2, 10)}`,
        chunk_text: text,
        category: 'prompt',
        title: p.title || 'Prompt Template',
        sourceId: String(p.id || ''),
        platform: p.platform || p.feature || '',
      });
    }
  });

  // 4. Approved / Published AI Replies (winning replies)
  const replies = safeParse('aiRepliesHistory', []);
  (Array.isArray(replies) ? replies : [])
    .filter((r) => r && r.replyContent && ['approved', 'published', 'sent', 'draft'].includes(String(r.status || '').toLowerCase()))
    .slice(0, 80)
    .forEach((r, idx) => {
      const text = [
        r.originalPost ? `Question/Post: ${String(r.originalPost).slice(0, 300)}` : '',
        `Brand Reply: ${String(r.replyContent).slice(0, 900)}`,
      ].filter(Boolean).join(' | ');
      records.push({
        _id: `reply_${r.id || idx}`,
        chunk_text: text,
        category: 'reply',
        title: `Reply on ${r.platform || 'Social'}`,
        sourceId: String(r.id || idx),
        platform: r.platform || '',
      });
    });

  // 5. Published / Scheduled Posts (freshness & winners)
  const posts = [
    ...safeParse('postHistory', []),
    ...safeParse('scheduled_posts', []),
  ];
  posts.slice(0, 80).forEach((p, idx) => {
    const body = p?.content || p?.text || p?.caption || '';
    if (String(body).trim().length < 15) return;
    records.push({
      _id: `post_${p.id || idx}`,
      chunk_text: String(body),
      category: 'post',
      title: `${p.platform || 'Social'} post`,
      sourceId: String(p.id || idx),
      platform: p.platform || '',
    });
  });

  return records;
}

async function syncBrandMemoryFromStore(store, keys, projectId) {
  const pid = projectId || store.getItem('activeCampaignId') || 'default';
  const records = collectStoreBrandRecords(store, pid);
  const ns = brandNamespace(pid);
  if (!records.length) {
    return { success: true, upserted: 0, namespace: ns, counts: {}, message: 'No brand items to sync yet — add brand details, library items, or prompts first.' };
  }

  const res = await upsertRecords(keys, ns, records);
  const counts = {};
  records.forEach((r) => { counts[r.category] = (counts[r.category] || 0) + 1; });

  return {
    success: true,
    upserted: res.upserted,
    namespace: ns,
    counts,
    syncedAt: new Date().toISOString(),
  };
}

async function buildBrandMemoryContext(keys, projectId, query, { topK = 5, topN = 3, category = null } = {}) {
  try {
    if (!isPineconeConfigured(keys) || !query) return '';
    const res = await searchMemory(keys, brandNamespace(projectId), { query, topK, topN, category, rerank: true });
    if (!res.success || !res.hits.length) return '';
    const lines = res.hits
      .filter((h) => h.text)
      .slice(0, topN)
      .map((h, i) => `${i + 1}. [${h.category}${h.title ? ` — ${h.title}` : ''}] ${h.text.slice(0, 420)}`);
    if (!lines.length) return '';
    return `\nRELEVANT BRAND MEMORY (from Imperial Smart Memory — weave in naturally when helpful):\n${lines.join('\n')}\n`;
  } catch {
    return '';
  }
}

async function checkDuplicateContent(keys, projectId, text, threshold = 0.62) {
  const cfg = resolvePineconeConfig(keys);
  const clean = cleanText(text, 800);
  if (!cfg.apiKey) {
    return { success: true, configured: false, isDuplicate: false, matches: [], note: 'Imperial Smart Memory not configured' };
  }
  if (clean.length < 15) {
    return { success: true, configured: true, isDuplicate: false, matches: [], note: 'Draft too short to compare' };
  }
  const res = await searchMemory(keys, brandNamespace(projectId), {
    query: clean,
    topK: 5,
    topN: 3,
    category: 'post',
    rerank: true,
  });
  const matches = (res.hits || []).filter((h) => h.score >= threshold);
  return {
    success: true,
    configured: true,
    isDuplicate: matches.length > 0,
    topScore: res.hits?.[0]?.score || 0,
    threshold,
    matches,
    message: matches.length
      ? `Found ${matches.length} very similar recent post(s) — consider a fresh angle.`
      : 'Looks fresh — no close duplicate found in your recent posts.',
  };
}

async function askBlueprintAssistant(keys, question, { fastContext = false } = {}) {
  const cfg = resolvePineconeConfig(keys);
  const q = cleanText(question, 1000);
  if (!cfg.apiKey) return { success: false, configured: false, error: 'Imperial Smart Memory key not configured' };
  if (!q) return { success: false, configured: true, error: 'Question is required' };

  const dataHost = await getAssistantHost(cfg);
  if (fastContext) {
    const ctxRes = await pcFetch(`${dataHost}/assistant/chat/${encodeURIComponent(cfg.assistantName)}/context`, cfg.apiKey, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ query: q, top_k: 4 }),
      timeoutMs: 12000,
    });
    const snippets = Array.isArray(ctxRes?.snippets) ? ctxRes.snippets : [];
    const citations = [...new Set(snippets.map((s) => String(s?.reference?.file?.name || '').replace(/__/g, '/')).filter(Boolean))];
    const answer = snippets.map((s) => `[${String(s?.reference?.file?.name || '').replace(/__/g, '/')}] ${String(s?.content || '').slice(0, 380)}`).join('\n\n');
    return { success: true, configured: true, assistant: cfg.assistantName, answer, citations, mode: 'context' };
  }

  const res = await pcFetch(`${dataHost}/assistant/chat/${encodeURIComponent(cfg.assistantName)}`, cfg.apiKey, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      messages: [{ role: 'user', content: q }],
      model: 'gpt-4o',
    }),
    timeoutMs: 45000,
  });

  const answer = res?.message?.content || '';
  const citations = [];
  const seen = new Set();
  for (const c of (res?.citations || [])) {
    for (const ref of (c?.references || [])) {
      const name = ref?.file?.name || ref?.file?.metadata?.source_path;
      if (name && !seen.has(name)) {
        seen.add(name);
        citations.push(String(name).replace(/__/g, '/'));
      }
    }
  }

  return {
    success: true,
    configured: true,
    assistant: cfg.assistantName,
    answer,
    citations,
  };
}

async function recordSelfHealMemory(keys, projectId, entry) {
  try {
    if (!isPineconeConfigured(keys) || !entry) return { skipped: true };
    const text = [
      entry.errorCode ? `Error: ${entry.errorCode}` : '',
      entry.message ? `Symptom: ${entry.message}` : '',
      entry.fixAction ? `Fix: ${entry.fixAction}` : '',
      entry.learning ? `Lesson: ${entry.learning}` : '',
    ].filter(Boolean).join(' | ');
    if (text.length < 12) return { skipped: true };
    return await upsertRecords(keys, selfHealNamespace(projectId), [{
      _id: `sh_${entry.id || Date.now()}`,
      chunk_text: text,
      category: 'selfheal',
      title: entry.errorCode || 'Self-Heal Fix',
      sourceId: String(entry.id || ''),
    }]);
  } catch {
    return { skipped: true };
  }
}

async function findSimilarSelfHealFixes(keys, projectId, query) {
  try {
    if (!isPineconeConfigured(keys) || !query) return [];
    const res = await searchMemory(keys, selfHealNamespace(projectId), { query, topK: 4, topN: 2, rerank: true });
    return res.hits || [];
  } catch {
    return [];
  }
}

function registerPineconeHandlers({ ipcMain, store, resolveKeys }) {
  const channels = [
    'get-pinecone-status',
    'sync-pinecone-brand-memory',
    'search-pinecone-memory',
    'check-pinecone-duplicate',
    'ask-pinecone-brain',
  ];
  channels.forEach((ch) => {
    try { ipcMain.removeHandler(ch); } catch { /* noop */ }
  });

  const getKeys = () => {
    try {
      return resolveKeys(JSON.parse(store.getItem('globalApiKeys') || '{}'));
    } catch {
      return resolveKeys({});
    }
  };
  const getPid = () => store.getItem('activeCampaignId') || 'default';

  ipcMain.handle('get-pinecone-status', async () => getPineconeStatus(getKeys(), getPid()));

  ipcMain.handle('sync-pinecone-brand-memory', async () => syncBrandMemoryFromStore(store, getKeys(), getPid()));

  ipcMain.handle('search-pinecone-memory', async (_event, payload = {}) => {
    const q = typeof payload === 'string' ? payload : (payload?.query || '');
    const category = typeof payload === 'object' ? (payload?.category || null) : null;
    const topN = typeof payload === 'object' ? (payload?.topN || 6) : 6;
    return searchMemory(getKeys(), brandNamespace(getPid()), { query: q, topK: Math.max(topN * 2, 8), topN, category, rerank: true });
  });

  ipcMain.handle('check-pinecone-duplicate', async (_event, payload = {}) => {
    const text = typeof payload === 'string' ? payload : (payload?.text || payload?.content || '');
    const threshold = typeof payload === 'object' && payload?.threshold ? Number(payload.threshold) : 0.62;
    return checkDuplicateContent(getKeys(), getPid(), text, threshold);
  });

  ipcMain.handle('ask-pinecone-brain', async (_event, payload = {}) => {
    const question = typeof payload === 'string' ? payload : (payload?.question || payload?.query || '');
    const fastContext = typeof payload === 'object' && !!payload?.fastContext;
    return askBlueprintAssistant(getKeys(), question, { fastContext });
  });

  console.log('[pineconeMemory] Registered: get-pinecone-status, sync-pinecone-brand-memory, search-pinecone-memory, check-pinecone-duplicate, ask-pinecone-brain');
}

module.exports = {
  resolvePineconeConfig,
  isPineconeConfigured,
  brandNamespace,
  selfHealNamespace,
  getPineconeStatus,
  upsertRecords,
  searchMemory,
  syncBrandMemoryFromStore,
  buildBrandMemoryContext,
  checkDuplicateContent,
  askBlueprintAssistant,
  recordSelfHealMemory,
  findSimilarSelfHealFixes,
  registerPineconeHandlers,
};
