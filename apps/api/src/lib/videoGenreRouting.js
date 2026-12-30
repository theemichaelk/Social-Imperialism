'use strict';

/** Genre routing shared by the six Edit Your Video endpoints. */
const registry = require('@si/core/src/videoGenres');
const style = require('@si/core/src/videoGenres/style');

const CAPTION_ALIASES = {
  'bold-kinetic': 'imperial_gold',
  'clean-minimal': 'clean_minimal',
  'high-contrast': 'crimson_bold',
};
const CAPTION_STYLES = ['imperial_gold', 'cyber_cyan', 'clean_minimal', 'crimson_bold', 'emerald_pop'];

function normalizeCaptionStyle(raw) {
  const k = String(raw || '').trim();
  if (CAPTION_STYLES.includes(k)) return k;
  return CAPTION_ALIASES[k] || '';
}

/**
 * Pick the genre for one request. Upload tabs keep their legacy behaviour when no genre is sent.
 */
function routeGenre(tab, body = {}, { required = false, id, topic = '' } = {}) {
  const raw = String(id !== undefined ? id : (body.genreId || body.genre || '')).trim();
  if (!raw && !required) return { genre: null, source: 'legacy' };
  return registry.resolveGenre(tab, raw, topic || body.topic || body.title || '');
}

function genreReport(routed, extra = {}) {
  const g = routed && routed.genre;
  if (!g) return null;
  const pf = registry.preflightGenre(g);
  return {
    tab: g.tab,
    id: g.id,
    label: g.label,
    source: routed.source,
    ...(routed.requested ? { requested: routed.requested } : {}),
    pipeline: g.pipeline,
    mood: g.style.mood,
    music: g.music.mood,
    pacingSec: g.pacing.aslSec,
    readiness: { status: pf.status, message: pf.message },
    mcpTools: g.mcpTools,
    ...extra,
  };
}

/** Drop camera-style file names so they are not used as a topic. */
function cleanTopic(raw) {
  const t = String(raw || '').replace(/[_]+/g, ' ').replace(/\s+/g, ' ').trim();
  if (/^(img|vid|mov|mvi|dsc|dscf|pxl|gopr|gx|dji|video|clip|file|upload|recording|untitled|screen ?recording|whatsapp video|trim|output|final|export)[\s\d.:\-()]*$/i.test(t)) return '';
  if (/^[\d\s.:\-()]+$/.test(t) || /^[0-9a-f-]{16,}$/i.test(t)) return '';
  return t;
}

function musicFor(genre, enabled = true) {
  const musicId = enabled ? style.musicIdFor(genre) : 'none';
  return { musicId, musicVolume: musicId === 'none' ? 0 : (genre.music.volume || 0.12) };
}

/** Segments of a transcript that fall inside a clip window. */
function segmentsIn(segments, start, end) {
  return (segments || []).filter((s) => s.end > start && s.start < end);
}

let vaultAt = 0;
/** Load platform-admin vault keys into empty env slots. Never reads tenant vaults. */
async function loadAdminVault(prisma, { force = false } = {}) {
  if (!force && Date.now() - vaultAt < 60000) return [];
  vaultAt = Date.now();
  if (process.env.SI_VIDEO_VAULT_KEYS === '0') return [];
  if (registry.readEnv(['PLATFORM_SHARED_AI_KEYS']) === 'false') return [];
  try {
    const { getPlatformAdminEmails } = require('@si/core/src/platformAdmin');
    const emails = getPlatformAdminEmails();
    if (!emails.length) return [];
    const users = await prisma.user.findMany({ where: { email: { in: emails } }, select: { id: true } });
    if (!users.length) return [];
    const members = await prisma.organizationMember.findMany({ where: { userId: { in: users.map((u) => u.id) }, role: 'owner' }, select: { organizationId: true } });
    const orgIds = [...new Set(members.map((m) => m.organizationId))];
    if (!orgIds.length) return [];
    const rows = await prisma.orgSetting.findMany({ where: { organizationId: { in: orgIds }, key: 'globalApiKeys' } });
    const filled = [];
    for (const row of rows) {
      let map = null;
      try { map = JSON.parse(row.value || '{}'); } catch { continue; }
      filled.push(...registry.applyVaultKeys(map));
      filled.push(...require('@si/core/src/videoMedia/config').applyVaultKeys(map));
    }
    return filled;
  } catch { return []; }
}

/** Opt-in trend research through the governed live-data MCP gateway. */
async function researchHooks({ topic, project, email, gateway, billing }) {
  if (!topic) return [];
  try {
    const gw = gateway || require('@si/core/src/imperialLiveDataGateway');
    if (!gw.getGatewayConfigSnapshot().configured) return [];
    const access = billing ? null : require('../subscriptionAccess');
    const plan = billing || await access.getOrgBilling(project.organizationId);
    const { isPlatformAdminEmail } = require('@si/core/src/platformAdmin');
    const r = await gw.runViralAndAdIntelligence(null, {
      query: topic, limit: 5, organizationId: project.organizationId, projectId: project.id,
      planTier: (plan && plan.plan) || 'starter', isAdmin: !!(email && isPlatformAdminEmail(email)), source: 'interactive',
    });
    return (r && r.success ? r.items : []).map((i) => String(i.title || '').replace(/\s+/g, ' ').trim().slice(0, 100)).filter(Boolean).slice(0, 5);
  } catch { return []; }
}

module.exports = { cleanTopic, researchHooks, registry, style, CAPTION_ALIASES, normalizeCaptionStyle, routeGenre, genreReport, musicFor, segmentsIn, loadAdminVault };
