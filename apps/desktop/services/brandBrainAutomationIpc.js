/**
 * IPC handlers for Brand Brain & SaaS Automations (Brand Brains, Content Listeners,
 * Automation Recipes, signed Bridge outbox, suppressions, 7-platform preview).
 */
const service = require('./brandBrainAutomation');

const CHANNELS = [
  'brand-brain-list',
  'brand-brain-create',
  'brand-brain-update',
  'brand-brain-delete',
  'brand-brain-refresh',
  'brand-brain-seed',
  'brand-brain-list-listeners',
  'brand-brain-update-listener',
  'brand-brain-poll-listeners',
  'brand-brain-list-recipes',
  'brand-brain-update-recipe',
  'brand-brain-run-recipe',
  'brand-brain-list-outbox',
  'brand-brain-approve-draft',
  'brand-brain-reject-draft',
  'brand-brain-list-suppressions',
  'brand-brain-suppress',
  'brand-brain-preview-variants',
  'brand-brain-bridge-status',
  'brand-brain-run-due',
];

function registerBrandBrainAutomationHandlers({ ipcMain, store, generateAI, publishPost, useAiEnhancer = false }) {
  for (const ch of CHANNELS) {
    try { ipcMain.removeHandler(ch); } catch { /* ignore */ }
  }

  const deps = () => ({
    publishPost,
    llmEnhancer: useAiEnhancer ? service.createSiLlmEnhancer(generateAI) : null,
  });

  const handle = (channel, fn) => {
    ipcMain.handle(channel, async (_event, payload) => {
      try {
        return await fn(payload == null ? {} : payload);
      } catch (e) {
        return { success: false, error: e.message };
      }
    });
  };

  handle('brand-brain-list', (p) => {
    if (!service.listBrandBrains(store).length) service.seedBrandBrains(store);
    const brains = service.listBrandBrains(store, { brand_group: p.brand_group || p.brandGroup });
    const groups = [...new Set(service.listBrandBrains(store).map((b) => b.brand_group))];
    return { success: true, brains, brand_groups: groups, total: brains.length };
  });

  handle('brand-brain-create', async (p) => {
    const res = await service.createOrCrawlBrandBrain(store, p, {});
    return { success: true, ...res };
  });

  handle('brand-brain-update', (p) => {
    const siteId = p.site_id || p.siteId;
    const patch = p.patch && typeof p.patch === 'object' ? p.patch : p;
    return { success: true, brain: service.updateBrandBrain(store, siteId, patch) };
  });

  handle('brand-brain-delete', (p) => ({ success: true, ...service.deleteBrandBrain(store, typeof p === 'string' ? p : (p.site_id || p.siteId)) }));

  handle('brand-brain-refresh', async (p) => ({
    success: true,
    brain: await service.refreshBrandBrain(store, typeof p === 'string' ? p : (p.site_id || p.siteId), {}),
  }));

  handle('brand-brain-seed', () => ({ success: true, ...service.seedBrandBrains(store) }));

  handle('brand-brain-list-listeners', () => ({ success: true, ...service.getListenerOverview(store) }));

  handle('brand-brain-update-listener', (p) => ({ success: true, listener: service.updateListener(store, p.id, p) }));

  handle('brand-brain-poll-listeners', async (p) => service.pollContentListeners(store, { ...p, force: p.force !== false }, deps()));

  handle('brand-brain-list-recipes', (p) => ({ success: true, recipes: service.listRecipes(store, p), definitions: service.RECIPE_DEFINITIONS }));

  handle('brand-brain-update-recipe', (p) => ({ success: true, recipe: service.updateRecipe(store, p.id, p.patch && typeof p.patch === 'object' ? p.patch : p) }));

  handle('brand-brain-run-recipe', async (p) => {
    const key = p.recipe_key || p.recipeKey;
    const payload = p.payload && typeof p.payload === 'object' ? p.payload : p;
    if (key === 'evergreen_content_recycler') {
      return { success: true, ...(await service.runEvergreenRecycler(store, deps(), { force: true, brand_group: p.brand_group })) };
    }
    if (key === 'multi_brand_cross_promo') return { success: true, ...(await service.runCrossPromo(store, payload, deps())) };
    if (key === 'new_content_omnichannel_blast') {
      const item = service.normalizeWebhookPayload(payload, store);
      return { success: true, ...(await service.runNewContentBlast(store, item, deps())) };
    }
    const eventMap = {
      purchase_milestone_social_proof: p.event || 'paid_order',
      lead_magnet_crm_sync: 'lead',
      refund_unsubscribe_suppression: p.event || 'unsubscribe',
    };
    if (eventMap[key]) return { success: true, ...(await service.handleAutomationEvent(store, eventMap[key], payload, deps())) };
    if (p.event) return { success: true, ...(await service.handleAutomationEvent(store, p.event, payload, deps())) };
    return { success: false, error: 'Unknown recipe: ' + key };
  });

  handle('brand-brain-list-outbox', (p) => {
    const rows = service.listOutbox(store, p).slice(0, Math.min(Number(p.limit) || 100, 500));
    return { success: true, outbox: rows, total: rows.length };
  });

  handle('brand-brain-approve-draft', async (p) => service.approveOutboxDraft(store, p.id, deps(), { publish: p.publish === true }));

  handle('brand-brain-reject-draft', async (p) => service.rejectOutboxDraft(store, p.id));

  handle('brand-brain-list-suppressions', () => ({
    success: true,
    suppressions: service.publicSuppressions(store),
    enrollments: service.publicEnrollments(store),
  }));

  handle('brand-brain-suppress', (p) => {
    const r = service.suppressEmail(store, p.email, p.reason || 'manual', 'manual');
    return { success: r.suppressed, ...r, email_masked: service.maskEmail(p.email) };
  });

  handle('brand-brain-preview-variants', async (p) => {
    let brain = p.site_id ? service.getBrandBrain(store, p.site_id) : null;
    if (!brain && p.url) brain = service.listBrandBrains(store).find((b) => b.domain === service.normalizeDomain(p.url)) || null;
    if (!brain) brain = service.listBrandBrains(store)[0];
    if (!brain) return { success: false, error: 'No Brand Brain available. Seed or add a Brand Brain first.' };
    let item;
    if (p.seen_id) {
      const row = service.listSeen(store).find((s) => s.id === p.seen_id || s.canonical_url === p.seen_id);
      if (!row) return { success: false, error: 'Seen content item not found' };
      item = service.makeContentItem({ ...row, url: row.url || row.canonical_url });
      brain = service.getBrandBrain(store, row.site_id) || brain;
    } else {
      const url = String(p.url || brain.url || ('https://' + brain.domain + '/'));
      item = service.makeContentItem({
        site_id: brain.site_id,
        brand_group: brain.brand_group,
        source_type: 'preview',
        title: p.title || brain.brand_name,
        url,
        summary: p.summary || brain.summary || '',
        key_points: Array.isArray(p.key_points) ? p.key_points : [],
        media_url: p.media_url || null,
        published_at: 'preview',
      });
    }
    const d = p.use_ai && typeof generateAI === 'function' ? { llmEnhancer: service.createSiLlmEnhancer(generateAI) } : {};
    const variants = await service.generateAllVariants(item, brain, d, { platforms: p.platforms });
    return { success: true, site_id: brain.site_id, brand_group: brain.brand_group, item, variants };
  });

  handle('brand-brain-bridge-status', () => ({ success: true, ...service.getBridgeStatus(store) }));

  handle('brand-brain-run-due', async () => service.runDueBrandBrainAutomations(store, deps()));

  return { channels: CHANNELS };
}

module.exports = { registerBrandBrainAutomationHandlers, CHANNELS };
