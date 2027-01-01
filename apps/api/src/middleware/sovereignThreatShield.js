/**
 * API-edge Sovereign Threat Capture — scan, contain, block before invoke reaches handlers.
 * THEE_MICHAEL (platform admin emails) bypass all holds and auto-release pending review.
 */
const {
  scanRequestSurface,
  captureThreatEvent,
  readContainment,
  reconcileContainment,
  releasePendingThreatsForPlatformAdmin,
  PROTECTED_CHANNELS,
  SITE_DOMAIN,
} = require('@si/core/src/sovereignThreatCapture');
const { isPlatformAdminEmail } = require('@si/core/src/platformAdmin');
const { createPrismaStore } = require('@si/core');

const rateMap = new Map();
const RATE_WINDOW_MS = 60_000;
const RATE_MAX_ANON = 80;
const RATE_MAX_AUTH = 500;
const RATE_MAX_PARTNER = 300;

function rateKey(req) {
  return `${req.ip || req.headers['x-forwarded-for'] || 'unknown'}:${req.user?.userId || 'anon'}`;
}

function checkRate(req) {
  const key = rateKey(req);
  const max = req.partner ? RATE_MAX_PARTNER : (req.user?.userId ? RATE_MAX_AUTH : RATE_MAX_ANON);
  const now = Date.now();
  if (rateMap.size > 5000) {
    for (const [k, v] of rateMap) {
      if (now - v.start > RATE_WINDOW_MS) rateMap.delete(k);
    }
  }
  let entry = rateMap.get(key);
  if (!entry || now - entry.start > RATE_WINDOW_MS) {
    entry = { start: now, count: 0 };
    rateMap.set(key, entry);
  }
  entry.count += 1;
  if (entry.count > max) {
    return { exceeded: true, count: entry.count, max };
  }
  return { exceeded: false, count: entry.count, max };
}

async function getProjectStore(req) {
  const orgId = req.user?.orgId || req.partner?.organizationId;
  const projectId = req.partner?.projectId || req.body?.projectId || req.headers['x-project-id'];
  if (!orgId || !projectId) return null;
  try {
    return await createPrismaStore({ projectId, organizationId: orgId });
  } catch {
    return null;
  }
}

function requestActor(req) {
  if (req.user) {
    return {
      userId: req.user.userId,
      orgId: req.user.orgId,
      email: req.user.email,
    };
  }
  if (req.partner) {
    return { userId: `partner:${req.partner.projectId}`, orgId: req.partner.organizationId };
  }
  return {};
}

function isTheeMichael(req) {
  return isPlatformAdminEmail(req.user?.email);
}

async function sovereignThreatShield(req, res, next) {
  try {
    const adminBypass = isTheeMichael(req);

    if (!adminBypass) {
      const rate = checkRate(req);
      if (rate.exceeded) {
        return res.status(429).json({
          error: 'Rate limit exceeded — request held for THEE_MICHAEL review',
          code: 'SOVEREIGN_CONTAINED',
          domain: SITE_DOMAIN,
        });
      }
    }

    const hits = scanRequestSurface(req);
    if (hits.length > 0 && !adminBypass) {
      const worst = hits.sort((a, b) => (a.severity === 'critical' ? -1 : 1))[0];
      const store = await getProjectStore(req);
      if (store) {
        captureThreatEvent(store, {
          source: 'api_edge',
          surface: req.path,
          module: 'API Gateway',
          channel: req.params?.channel,
          severity: worst.severity,
          vector: worst.vector,
          summary: `Blocked ${worst.vector} probe on ${req.path}`,
          requestMeta: { path: req.path, method: req.method, ip: req.ip, userAgent: req.headers['user-agent'] },
          userContext: requestActor(req),
          autoContain: worst.severity === 'critical' || worst.severity === 'high',
        });
        await store.flush?.().catch(() => {});
      }
      return res.status(403).json({
        error: 'Request held — THEE_MICHAEL must approve or deny before this action is final',
        code: 'SOVEREIGN_THREAT_CAPTURED',
        severity: worst.severity,
      });
    }

    if (req.params?.channel) {
      const store = await getProjectStore(req);
      if (store) {
        if (adminBypass) {
          releasePendingThreatsForPlatformAdmin(store, req.user.email);
        }
        reconcileContainment(store);
        await store.flush?.().catch(() => {});
        if (!adminBypass) {
          const containment = readContainment(store);
          if (containment.liveFrozen && PROTECTED_CHANNELS.has(req.params.channel)) {
            return res.status(423).json({
              error: 'Live paths frozen — administrator kinetic verification required before this channel',
              code: 'SOVEREIGN_LIVE_FROZEN',
              adminIdentity: 'THEE_MICHAEL',
            });
          }
          if (containment.blockedChannels?.includes(req.params.channel)) {
            return res.status(423).json({
              error: 'Channel contained — threat isolation active',
              code: 'SOVEREIGN_CHANNEL_BLOCKED',
            });
          }
        }
      }
    }

    next();
  } catch (e) {
    console.error('[sovereignThreatShield]', e.message);
    next();
  }
}

async function sovereignAuthFailureCapture(req, reason) {
  if (isPlatformAdminEmail(req.body?.email)) return;
  const hits = scanRequestSurface(req);
  if (!hits.length && reason !== 'brute_force') return;
  console.warn(`[sovereign] auth failure captured: ${reason} ${req.path}`);
  const email = req.body?.email;
  if (!email) return;
  try {
    const { prisma } = require('@si/db');
    const user = await prisma.user.findUnique({ where: { email: String(email).toLowerCase() } });
    if (!user) return;
    const membership = await prisma.organizationMember.findFirst({ where: { userId: user.id } });
    if (!membership) return;
    const project = await prisma.project.findFirst({
      where: { organizationId: membership.organizationId, isActive: true },
    }) || await prisma.project.findFirst({ where: { organizationId: membership.organizationId } });
    if (!project) return;
    const store = await createPrismaStore({ projectId: project.id, organizationId: membership.organizationId });
    captureThreatEvent(store, {
      source: 'auth',
      surface: req.path,
      module: 'Authentication',
      severity: reason === 'brute_force' ? 'high' : 'medium',
      vector: reason === 'brute_force' ? 'auth_brute_force' : 'auth_anomaly',
      summary: `Auth failure (${reason}) on ${req.path}`,
      requestMeta: { path: req.path, method: req.method, ip: req.ip, userAgent: req.headers['user-agent'] },
      userContext: { userId: user.id, orgId: membership.organizationId, email: user.email },
      autoContain: false,
    });
    await store.flush?.().catch(() => {});
  } catch (e) {
    console.warn('[sovereign] auth capture store failed:', e.message);
  }
}

module.exports = { sovereignThreatShield, sovereignAuthFailureCapture, checkRate };