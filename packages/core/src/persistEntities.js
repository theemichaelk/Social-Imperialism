/**
 * Sync structured desktop store keys → Prisma relational tables.
 * ProjectSetting rows remain the source for bulk JSON; this keeps
 * SocialAccount, Keyword, and ScheduledPost queryable.
 */
const { prisma } = require('@si/db');
const { isDemoLinkedAccount } = require('./projectDefaults');

function loadJson(store, key, fallback) {
  try {
    const raw = store.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

async function persistKeywords(store, projectId) {
  const all = loadJson(store, 'keywords', []);
  const mine = all.filter((k) => !k.campaignId || k.campaignId === projectId);
  const real = mine.filter((k) => k.term?.trim());

  await prisma.keyword.deleteMany({
    where: {
      projectId,
      term: { notIn: real.map((k) => k.term) },
    },
  });

  for (const kw of real) {
    const data = {
      term: kw.term,
      platformFlags: JSON.stringify(kw.platforms || kw.platformFlags || []),
      customPrompt: kw.customPrompt || kw.prompt || null,
      intentTags: JSON.stringify(kw.intentTags || kw.tags || []),
    };
    if (kw.id) {
      await prisma.keyword.upsert({
        where: { id: kw.id },
        update: data,
        create: { id: kw.id, projectId, ...data },
      });
    } else {
      const existing = await prisma.keyword.findFirst({
        where: { projectId, term: kw.term },
      });
      if (existing) {
        await prisma.keyword.update({ where: { id: existing.id }, data });
      } else {
        await prisma.keyword.create({ data: { projectId, ...data } });
      }
    }
  }
}

async function persistSocialAccounts(store, projectId) {
  const linkedKey = `linkedAccounts_${projectId}`;
  const accounts = loadJson(store, linkedKey, []).filter((a) => !isDemoLinkedAccount(a));

  const keepIds = accounts.map((a) => a.id).filter(Boolean);
  if (keepIds.length) {
    await prisma.socialAccount.deleteMany({
      where: { projectId, id: { notIn: keepIds } },
    });
  } else {
    await prisma.socialAccount.deleteMany({ where: { projectId } });
  }

  for (const acc of accounts) {
    const { tokens, accessToken, refreshToken, ...meta } = acc;
    const encrypted = tokens || accessToken || refreshToken
      ? JSON.stringify({ tokens, accessToken, refreshToken })
      : null;
    const data = {
      platform: acc.platform || 'Unknown',
      handle: acc.handle || acc.name || null,
      accountType: acc.type || acc.accountType || null,
      encryptedTokens: encrypted,
      metadata: JSON.stringify(meta),
      status: acc.status || 'connected',
    };
    if (acc.id) {
      await prisma.socialAccount.upsert({
        where: { id: acc.id },
        update: data,
        create: { id: acc.id, projectId, ...data },
      });
    } else {
      await prisma.socialAccount.create({ data: { projectId, ...data } });
    }
  }
}

async function persistScheduledPosts(store, projectId) {
  const posts = loadJson(store, 'scheduled_posts', []);
  const mine = posts.filter((p) => !p.campaignId || p.campaignId === projectId);

  const keepIds = mine.map((p) => p.id).filter(Boolean);
  if (keepIds.length) {
    await prisma.scheduledPost.deleteMany({
      where: { projectId, id: { notIn: keepIds } },
    });
  }

  for (const post of mine) {
    if (!post.content?.trim()) continue;
    const scheduledFor = post.scheduleTime || post.scheduledFor || post.scheduledAt;
    if (!scheduledFor) continue;
    const scheduledDate = new Date(scheduledFor);
    if (Number.isNaN(scheduledDate.getTime())) continue;

    const data = {
      platform: post.platform || null,
      accountId: post.accountId || null,
      socialAccountId: post.socialAccountId || null,
      content: post.content,
      mediaUrl: post.mediaUrl || post.imageUrl || null,
      scheduledFor: scheduledDate,
      status: post.status || 'scheduled',
      metadata: JSON.stringify({
        title: post.title,
        hashtags: post.hashtags,
        postType: post.postType,
        ...(post.campaignId ? { campaignId: post.campaignId } : {}),
        ...(post.source ? { source: post.source } : {}),
        ...(post.strictAccountMatch === true || post.source === 'qp_rss_autopost' ? { strictAccountMatch: true } : {}),
      }),
    };

    try {
      if (post.id) {
        await prisma.scheduledPost.upsert({
          where: { id: post.id },
          update: data,
          create: { id: post.id, projectId, ...data },
        });
      } else {
        await prisma.scheduledPost.create({ data: { projectId, ...data } });
      }
    } catch (e) {
      console.warn(`[persistEntities] scheduledPost skip (${post.id || 'new'}):`, e?.message || e);
    }
  }
}

const PERSIST_CHANNELS = new Set([
  'save-settings',
  'set-active-campaign',
  'save-global-keys',
  'connect-platform',
  'disconnect-platform',
  'save-linked-accounts',
  'finish-browser-platform-connect',
  'finish-platform-oauth-connect',
  'add-keyword',
  'update-keyword',
  'delete-keyword',
  'save-keywords',
  'generate-keywords',
  'schedule-post',
  'cancel-scheduled-post',
  'publish-post',
  'save-auto-rules',
  'save-auto-content-settings',
  'save-brand-guidelines',
  'seed-brand-from-website',
  'quick-create-isolated-profile',
  'audit-all-isolated-profiles',
  'run-deepsleep-sweep',
  'wake-isolated-profile',
  'set-profile-proxy-node',
  'check-profile-leak-guard',
  'import-encrypted-profile',
  'post-group-room-message',
  'resolve-approval-card',
  'ocr-scan-document',
  'ocr-batch-scan',
  'ocr-delete-scan',
  'ocr-send-to-brand',
]);

async function persistIsolatedProfiles(store, projectId) {
  if (!prisma.isolatedProfileRecord) return;
  const profiles = loadJson(store, 'isolatedAccountProfiles', []);
  if (!Array.isArray(profiles)) return;
  const keepIds = profiles.map((p) => p?.id).filter(Boolean);
  if (keepIds.length) {
    await prisma.isolatedProfileRecord.deleteMany({ where: { projectId, id: { notIn: keepIds } } }).catch(() => {});
  }
  for (const p of profiles.slice(0, 100)) {
    if (!p?.id) continue;
    const data = {
      handle: String(p.handle || p.id),
      displayName: String(p.displayName || p.handle || p.id),
      platform: String(p.platform || 'LinkedIn'),
      partitionId: String(p.partitionId || `persist:si-profile-${p.id}`),
      mediaDir: String(p.mediaDir || `accounts/${p.id}/media`),
      role: String(p.role || 'operator'),
      sleepState: String(p.sleepState || 'active'),
      ramEstMb: Number(p.ramEstMb) || 118,
      proxyCountry: String(p.proxy?.countryCode || 'DIRECT'),
      proxyScheme: p.proxy?.scheme ? String(p.proxy.scheme) : null,
      leakGuardState: String(p.leakGuard?.status || 'direct'),
      healthStatus: String(p.health?.status || 'ok'),
      healthScore: Number(p.health?.score) || 92,
      metadataJson: JSON.stringify({ proxy: p.proxy || null, standingRules: p.standingRules || null }),
    };
    await prisma.isolatedProfileRecord.upsert({
      where: { id: p.id },
      update: data,
      create: { id: p.id, projectId, ...data },
    }).catch(() => {});
  }
}

async function persistGroupRoomData(store, projectId) {
  if (prisma.groupRoomMessageRecord) {
    const rooms = loadJson(store, 'imperialGroupRooms', []);
    if (Array.isArray(rooms)) {
      for (const room of rooms.slice(0, 10)) {
        for (const m of (room.messages || []).slice(-40)) {
          if (!m?.id) continue;
          await prisma.groupRoomMessageRecord.upsert({
            where: { id: m.id },
            update: { text: String(m.text || '') },
            create: {
              id: m.id,
              projectId,
              roomId: String(room.id || 'room_command_hq'),
              senderProfileId: m.senderProfileId || null,
              senderHandle: String(m.senderHandle || 'system'),
              senderPlatform: String(m.senderPlatform || 'system'),
              proxyCountry: String(m.proxyCountry || 'DIRECT'),
              text: String(m.text || ''),
              wokeFromDeepSleep: Boolean(m.wokeFromDeepSleep),
            },
          }).catch(() => {});
        }
      }
    }
  }
  if (prisma.approvalCardRecord) {
    const cards = loadJson(store, 'imperialApprovalCards', []);
    if (Array.isArray(cards)) {
      for (const c of cards.slice(0, 60)) {
        if (!c?.id) continue;
        await prisma.approvalCardRecord.upsert({
          where: { id: c.id },
          update: {
            status: String(c.status || 'pending'),
            resolvedAt: c.resolvedAt ? new Date(c.resolvedAt) : null,
          },
          create: {
            id: c.id,
            projectId,
            roomId: String(c.roomId || 'room_command_hq'),
            profileId: String(c.profileId || 'unknown'),
            handle: String(c.handle || 'operator'),
            platform: String(c.platform || 'LinkedIn'),
            proxyCountry: String(c.proxyCountry || 'DIRECT'),
            actionType: String(c.actionType || 'publish_post'),
            summary: String(c.summary || ''),
            status: String(c.status || 'pending'),
            resolvedAt: c.resolvedAt ? new Date(c.resolvedAt) : null,
          },
        }).catch(() => {});
      }
    }
  }
}

async function persistDocumentOcrScans(store, projectId) {
  if (!prisma.documentOcrScanRecord) return;
  const scans = loadJson(store, 'imperialDocumentOcrScans', []);
  if (!Array.isArray(scans)) return;
  const keepIds = scans.map((s) => s?.id).filter(Boolean);
  if (keepIds.length) {
    await prisma.documentOcrScanRecord.deleteMany({ where: { projectId, id: { notIn: keepIds } } }).catch(() => {});
  }
  for (const s of scans.slice(0, 40)) {
    if (!s?.id) continue;
    const data = {
      fileName: String(s.fileName || 'document'),
      mimeType: String(s.mimeType || 'text/plain'),
      mode: String(s.mode || 'standard'),
      engineTier: String(s.engineTier || 'cloud_vision'),
      detectedLanguage: String(s.detectedLanguage || 'en'),
      qualityScore: Number(s.qualityScore) || 90,
      documentType: String(s.documentType || 'general'),
      tablesCount: Array.isArray(s.tables) ? s.tables.length : 0,
      markdown: String(s.markdown || ''),
      structuredJson: JSON.stringify({
        tables: s.tables || [],
        competitorTeardown: s.competitorTeardown || null,
        thumbnailAudit: s.thumbnailAudit || null,
      }),
      sentToBrandAt: s.sentToBrandAt ? new Date(s.sentToBrandAt) : null,
    };
    await prisma.documentOcrScanRecord.upsert({
      where: { id: s.id },
      update: data,
      create: { id: s.id, projectId, ...data },
    }).catch(() => {});
  }
}

async function persistEntitiesFromStore(store, projectId, channel) {
  if (channel && !PERSIST_CHANNELS.has(channel)) return;

  let campaigns = [];
  try { campaigns = JSON.parse(store.getItem('campaigns') || '[]'); } catch { /* ignore */ }
  const campaign = campaigns.find((c) => c.id === projectId);
  if (campaign?.brandName?.trim()) {
    const rawGuidelines = campaign.guidelines || campaign.brandGuidelines || null;
    const serializedGuidelines = rawGuidelines == null
      ? null
      : (typeof rawGuidelines === 'string' ? rawGuidelines : JSON.stringify(rawGuidelines));
    await prisma.project.update({
      where: { id: projectId },
      data: {
        name: campaign.brandName,
        brandName: campaign.brandName,
        domain: campaign.domain || '',
        description: campaign.description || '',
        tone: campaign.tone || 'Professional',
        guidelines: serializedGuidelines,
      },
    }).catch((e) => {
      console.warn('[persistEntities] project update skipped:', e?.message || e);
    });
  }

  await Promise.all([
    persistKeywords(store, projectId),
    persistSocialAccounts(store, projectId),
    persistScheduledPosts(store, projectId),
    persistIsolatedProfiles(store, projectId),
    persistGroupRoomData(store, projectId),
    persistDocumentOcrScans(store, projectId),
  ]);
}

module.exports = {
  persistEntitiesFromStore,
  persistKeywords,
  persistSocialAccounts,
  persistScheduledPosts,
  PERSIST_CHANNELS,
};