'use strict';

/** Load platform-admin vault keys for video media into empty env slots. Never reads tenant vaults. */
const cfg = require('@si/core/src/videoMedia/config');

let loadedAt = 0;
async function loadVideoMediaVault(prisma, { force = false } = {}) {
  if (!force && Date.now() - loadedAt < 60000) return [];
  loadedAt = Date.now();
  if (process.env.SI_VIDEO_VAULT_KEYS === '0') return [];
  if (cfg.readEnv(['PLATFORM_SHARED_AI_KEYS']) === 'false') return [];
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
      const reg = cfg.registry();
      if (reg && reg.applyVaultKeys) filled.push(...reg.applyVaultKeys(map));
      filled.push(...cfg.applyVaultKeys(map));
    }
    return filled;
  } catch { return []; }
}

module.exports = { loadVideoMediaVault };
