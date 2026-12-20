/**
 * Social Imperialism — Multi-Account Group Room, @mention Auto-Relay,
 * and Cross-Room Account-Badged Interactive Approval Cards (Live SSE Push).
 */

const crypto = require('crypto');
const {
  loadIsolatedProfiles,
  wakeIsolatedProfile,
} = require('./multiAccountIsolationEngine');

const ROOMS_KEY = 'siGroupRooms';
const APPROVALS_KEY = 'siApprovalCards';
const MAX_RELAY_DEPTH = 4;

function makeId(prefix) {
  return `${prefix}_${Date.now().toString(36)}_${crypto.randomBytes(3).toString('hex')}`;
}

function loadRooms(store) {
  try {
    const raw = JSON.parse(store.getItem(ROOMS_KEY) || '[]');
    if (Array.isArray(raw) && raw.length) return raw;
  } catch { /* ignore */ }

  const profiles = loadIsolatedProfiles(store);
  const defaultRoom = {
    id: 'room_command_hq',
    name: 'Imperial Growth Command Room',
    description: 'Shared multi-account workspace — @mention any isolated profile to auto-wake and relay tasks.',
    memberProfileIds: profiles.slice(0, 6).map((p) => p.id),
    messages: [
      {
        id: 'msg_welcome',
        roomId: 'room_command_hq',
        senderHandle: 'system',
        senderPlatform: 'Command HQ',
        proxyCountry: 'DIRECT',
        text: 'Group Room online. Mention any isolated account with @handle (e.g. "@brand_lead publish today\'s explainer") to wake sleeping profiles, auto-relay tasks, and trigger Account-Badged Approval Cards.',
        mentions: [],
        createdAt: new Date().toISOString(),
      },
    ],
    createdAt: new Date().toISOString(),
  };
  saveRooms(store, [defaultRoom]);
  return [defaultRoom];
}

function saveRooms(store, rooms) {
  store.setItem(ROOMS_KEY, JSON.stringify(rooms));
  if (typeof store.flush === 'function') Promise.resolve(store.flush()).catch(() => {});
}

function loadApprovals(store) {
  try {
    const raw = JSON.parse(store.getItem(APPROVALS_KEY) || '[]');
    return Array.isArray(raw) ? raw : [];
  } catch {
    return [];
  }
}

function saveApprovals(store, list) {
  store.setItem(APPROVALS_KEY, JSON.stringify(list.slice(0, 100)));
  if (typeof store.flush === 'function') Promise.resolve(store.flush()).catch(() => {});
}

function emitCrossRoomEvent(type, data) {
  try {
    const bus = require('./eventBus');
    if (typeof bus?.emit === 'function') {
      bus.emit(type, data);
    }
  } catch { /* optional in standalone desktop/tests */ }
}

function listGroupRooms(store) {
  const rooms = loadRooms(store);
  const profiles = loadIsolatedProfiles(store);
  const approvals = loadApprovals(store);
  return {
    success: true,
    rooms,
    profiles: profiles.map((p) => ({
      id: p.id,
      handle: p.handle,
      displayName: p.displayName,
      platform: p.platform,
      sleepState: p.sleepState,
      countryCode: p.proxy?.countryCode || 'DIRECT',
      leakGuardStatus: p.leakGuard?.status || 'direct',
    })),
    pendingApprovals: approvals.filter((a) => a.status === 'pending'),
  };
}

function createApprovalCard(store, payload = {}) {
  const approvals = loadApprovals(store);
  const card = {
    id: makeId('appr'),
    roomId: payload.roomId || 'room_command_hq',
    profileId: payload.profileId || 'unknown',
    handle: payload.handle || 'account',
    platform: payload.platform || 'Social',
    proxyCountry: payload.proxyCountry || 'DIRECT',
    actionType: payload.actionType || 'publish_post',
    summary: String(payload.summary || 'Execute sensitive account action').slice(0, 260),
    payloadPreview: payload.payloadPreview || null,
    status: 'pending',
    createdAt: new Date().toISOString(),
    resolvedAt: null,
    resolvedBy: null,
  };
  approvals.unshift(card);
  saveApprovals(store, approvals);
  emitCrossRoomEvent('approval.created', card);
  return card;
}

function listApprovalCards(store, { status = 'all' } = {}) {
  const approvals = loadApprovals(store);
  const filtered = status === 'all' ? approvals : approvals.filter((a) => a.status === status);
  return {
    success: true,
    pendingCount: approvals.filter((a) => a.status === 'pending').length,
    approvals: filtered,
  };
}

function resolveApprovalCard(store, { approvalId, decision, resolvedBy = 'workspace-operator' } = {}) {
  const approvals = loadApprovals(store);
  const idx = approvals.findIndex((a) => a.id === approvalId);
  if (idx < 0) return { success: false, error: 'Approval card not found' };
  const normalized = String(decision || '').toLowerCase() === 'allow' || String(decision || '').toLowerCase() === 'approved'
    ? 'approved'
    : 'denied';

  approvals[idx].status = normalized;
  approvals[idx].resolvedAt = new Date().toISOString();
  approvals[idx].resolvedBy = resolvedBy;
  saveApprovals(store, approvals);

  // Append resolution receipt directly into originating Group Room timeline
  const rooms = loadRooms(store);
  const rIdx = rooms.findIndex((r) => r.id === approvals[idx].roomId);
  if (rIdx >= 0) {
    rooms[rIdx].messages.push({
      id: makeId('msg'),
      roomId: rooms[rIdx].id,
      senderHandle: approvals[idx].handle,
      senderPlatform: approvals[idx].platform,
      proxyCountry: approvals[idx].proxyCountry,
      text: normalized === 'approved'
        ? `APPROVED (${approvals[idx].actionType}): Proceeding inside isolated profile @${approvals[idx].handle} (${approvals[idx].platform} · ${approvals[idx].proxyCountry}).`
        : `DENIED (${approvals[idx].actionType}): Action halted cleanly for @${approvals[idx].handle}.`,
      approvalId: approvals[idx].id,
      createdAt: new Date().toISOString(),
    });
    saveRooms(store, rooms);
  }

  emitCrossRoomEvent('approval.resolved', approvals[idx]);
  return { success: true, approval: approvals[idx] };
}

/**
 * Post a message to a Group Room with automatic @mention detection, DeepSleep on-demand wake,
 * bounded auto-relay (depth <= 4), and Account-Badged Approval Card generation.
 */
async function postGroupRoomMessage(store, { roomId = 'room_command_hq', senderProfileId, text, generateAI } = {}) {
  const cleanText = String(text || '').trim();
  if (!cleanText) return { success: false, error: 'Message text is required' };

  const rooms = loadRooms(store);
  let rIdx = rooms.findIndex((r) => r.id === roomId);
  if (rIdx < 0) rIdx = 0;
  const room = rooms[rIdx];

  const profiles = loadIsolatedProfiles(store);
  const sender = profiles.find((p) => p.id === senderProfileId) || null;
  if (sender && sender.sleepState === 'deep_sleep') {
    wakeIsolatedProfile(store, { profileId: sender.id, reason: 'group_room_send' });
  }

  // Extract @handle mentions
  const rawMentions = Array.from(cleanText.matchAll(/@([a-zA-Z0-9_.-]+)/g)).map((m) => m[1].toLowerCase());
  const uniqueMentions = Array.from(new Set(rawMentions)).slice(0, MAX_RELAY_DEPTH);

  const userMsg = {
    id: makeId('msg'),
    roomId: room.id,
    senderProfileId: sender?.id || null,
    senderHandle: sender?.handle || 'operator',
    senderPlatform: sender?.platform || 'Workspace',
    proxyCountry: sender?.proxy?.countryCode || 'DIRECT',
    text: cleanText,
    mentions: uniqueMentions,
    createdAt: new Date().toISOString(),
  };
  room.messages.push(userMsg);

  const relays = [];
  const createdApprovals = [];
  const needsApprovalTrigger = /\b(publish|post|schedule|reply|dm|send|launch|kie|spend|bulk)\b/i.test(cleanText);

  for (const mention of uniqueMentions) {
    const target = profiles.find((p) => p.handle.toLowerCase() === mention || p.displayName.toLowerCase().replace(/\s+/g, '_') === mention);
    if (!target) continue;

    // Auto-wake sleeping profile on @mention
    const wake = wakeIsolatedProfile(store, { profileId: target.id, reason: `mention_in_${room.id}` });

    // Respect IP Leak Guard before executing relay
    if (target.leakGuard?.status === 'leak_blocked') {
      const blockedMsg = {
        id: makeId('msg'),
        roomId: room.id,
        senderProfileId: target.id,
        senderHandle: target.handle,
        senderPlatform: target.platform,
        proxyCountry: target.proxy?.countryCode || 'DIRECT',
        text: `Relay halted by Active IP-Leak Guard on @${target.handle}. Verify proxy node before executing.`,
        relayedFrom: userMsg.id,
        createdAt: new Date().toISOString(),
      };
      room.messages.push(blockedMsg);
      relays.push(blockedMsg);
      continue;
    }

    let replyText = '';
    if (needsApprovalTrigger && target.standingRules?.requireApprovalForPublish !== false) {
      const card = createApprovalCard(store, {
        roomId: room.id,
        profileId: target.id,
        handle: target.handle,
        platform: target.platform,
        proxyCountry: target.proxy?.countryCode || 'DIRECT',
        actionType: /\breply|dm\b/i.test(cleanText) ? 'inbox_reply' : /\bkie|spend\b/i.test(cleanText) ? 'paid_ai_generation' : 'publish_post',
        summary: `@${target.handle} (${target.platform}) requests permission: "${cleanText.slice(0, 140)}"`,
      });
      createdApprovals.push(card);
      replyText = `${wake.wasSleeping ? '[Woke from DeepSleep] ' : ''}Queued Account-Badged Approval Card (${card.id}) for @${target.handle} (${target.platform} · ${target.proxy?.countryCode || 'DIRECT'}). Click Allow in any active room to proceed.`;
    } else {
      if (typeof generateAI === 'function') {
        try {
          const raw = await generateAI(
            `You are operating inside isolated Social Imperialism profile @${target.handle} (${target.platform}, role: ${target.role}, media folder: ${target.mediaDir}). Respond concisely (1-2 sentences) confirming how you handled this relayed Group Room request: "${cleanText}"`,
            { maxTokens: 160, temperature: 0.4 },
          );
          replyText = String(typeof raw === 'string' ? raw : (raw?.text || raw?.content || '')).trim();
        } catch { /* fallback below */ }
      }
      if (!replyText) {
        replyText = `${wake.wasSleeping ? '[Woke from DeepSleep] ' : ''}Relayed inside isolated partition ${target.partitionId} (${target.platform} · ${target.proxy?.countryCode || 'DIRECT'}). Assets isolated to ${target.mediaDir}.`;
      }
    }

    const relayMsg = {
      id: makeId('msg'),
      roomId: room.id,
      senderProfileId: target.id,
      senderHandle: target.handle,
      senderPlatform: target.platform,
      proxyCountry: target.proxy?.countryCode || 'DIRECT',
      text: replyText,
      relayedFrom: userMsg.id,
      wokeFromDeepSleep: Boolean(wake.wasSleeping),
      createdAt: new Date().toISOString(),
    };
    room.messages.push(relayMsg);
    relays.push(relayMsg);
  }

  room.messages = room.messages.slice(-150);
  saveRooms(store, rooms);
  emitCrossRoomEvent('grouproom.message', { roomId: room.id, message: userMsg, relayCount: relays.length });

  return {
    success: true,
    roomId: room.id,
    message: userMsg,
    relays,
    createdApprovals,
  };
}

module.exports = {
  listGroupRooms,
  postGroupRoomMessage,
  listApprovalCards,
  createApprovalCard,
  resolveApprovalCard,
};
