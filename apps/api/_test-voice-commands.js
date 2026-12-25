/**
 * Voice Commands API tests: intent parsing, role gates, dry-run, create, auth.
 * Run: node apps/api/_test-voice-commands.js
 */
const express = require('express');
const { parseVoiceIntent } = require('./src/voice/intentParser');
const { suggestionsForRole } = require('./src/voice/suggestions');
const { createMemoryVoiceStore } = require('./src/voice/memoryStore');
const { runVoiceCommand } = require('./src/voice/executor');
const { createVoiceRouter } = require('./src/routes/voiceCommands');
const { requireAuth } = require('./src/middleware/auth');
const { transcribeAudio } = require('./src/voice/transcribe');

let passed = 0;
let failed = 0;

function assert(label, condition, extra) {
  if (condition) {
    passed += 1;
    console.log(`  ✓ ${label}`);
  } else {
    failed += 1;
    console.error(`  ✗ ${label}${extra ? ` — ${extra}` : ''}`);
  }
}

function listen(app) {
  return new Promise((resolve) => {
    const server = app.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      resolve({ server, port });
    });
  });
}

async function request(port, { method = 'GET', path, body, token } = {}) {
  const res = await fetch(`http://127.0.0.1:${port}${path}`, {
    method,
    headers: {
      Accept: 'application/json',
      ...(body ? { 'Content-Type': 'application/json' } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const json = await res.json().catch(() => ({}));
  return { status: res.status, json };
}

function makeAuthedApp(user, store) {
  const app = express();
  app.use(express.json({ limit: '2mb' }));
  app.use((req, _res, next) => {
    req.user = user;
    next();
  });
  app.use('/api/mobile/voice', createVoiceRouter({ getStore: () => store }));
  return app;
}

(async () => {
  console.log('\n=== Intent parsing ===');
  {
    const post = parseVoiceIntent('Create a post draft about our summer sale');
    assert('parses create post draft', post.name === 'create_post_draft');
    assert('extracts post topic', /summer sale/i.test(post.slots.topic || ''));

    const campaign = parseVoiceIntent('Launch a campaign called Spring Launch');
    assert('parses launch campaign', campaign.name === 'create_campaign' && campaign.slots.launch === true);
    assert('extracts campaign name', /Spring Launch/i.test(campaign.slots.name || ''));

    const video = parseVoiceIntent('Generate a video script about customer success');
    assert('parses video script intent', video.name === 'create_video_idea');

    const scheduled = parseVoiceIntent('Schedule a post for tomorrow about our new product');
    assert('parses schedule post', scheduled.name === 'schedule_post');
    assert('schedule requires confirmation', scheduled.requiresConfirmation === true);

    const lead = parseVoiceIntent('Create a lead named Jordan Lee with email jordan@example.com');
    assert('parses create lead', lead.name === 'create_lead');
    assert('extracts lead email', lead.slots.email === 'jordan@example.com');

    const brand = parseVoiceIntent('Create a brand profile called Northwind Coffee');
    assert('parses create brand', brand.name === 'create_brand');

    const hub = parseVoiceIntent("Generate content hub ideas for this week's campaign");
    assert('parses content hub generation', hub.name === 'content_hub_generate');

    const audit = parseVoiceIntent('Run an analytics summary for this brand');
    assert('parses audit summary', audit.name === 'audit_summary');

    const health = parseVoiceIntent('Check system health and sovereign status');
    assert('parses admin health intent', health.name === 'system_health' && health.adminOnly === true);

    const users = parseVoiceIntent('Show workspace and user summary');
    assert('parses workspace summary', users.name === 'workspace_summary' && users.adminOnly === true);

    const broadcast = parseVoiceIntent('Broadcast an admin campaign update to the workspace');
    assert('parses admin broadcast', broadcast.name === 'admin_broadcast' && broadcast.adminOnly === true);
  }

  console.log('\n=== Role-aware suggestions ===');
  {
    const client = suggestionsForRole('client');
    const admin = suggestionsForRole('admin');
    assert('client suggestions exclude admin-only prompts', client.suggestions.every((s) => !['workspace_summary', 'system_health', 'admin_broadcast'].includes(s.intent)));
    assert('admin suggestions include health check', admin.suggestions.some((s) => s.intent === 'system_health'));
    assert('admin suggestions still include client create actions', admin.suggestions.some((s) => s.intent === 'create_post_draft'));
  }

  console.log('\n=== Dry-run preview + create execution (memory store) ===');
  {
    const store = createMemoryVoiceStore();
    const user = { userId: 'user_client', orgId: 'org_demo', email: 'client@example.com' };
    const preview = await runVoiceCommand({
      transcript: 'Create a post draft about our summer sale',
      dryRun: true,
      store,
      user,
      role: 'client',
    });
    assert('dry-run does not create a record id', preview.dryRun === true && preview.createdId == null);
    assert('dry-run returns a plan', Array.isArray(preview.plan?.steps) && preview.plan.steps.length > 0);
    assert('memory store still empty after dry-run', store.state.posts.length === 0);

    const created = await runVoiceCommand({
      transcript: 'Create a post draft about our summer sale',
      dryRun: false,
      store,
      user,
      role: 'client',
    });
    assert('execute returns created id', typeof created.createdId === 'string' && created.createdId.length > 3);
    assert('execute returns deep link', created.deepLink === '/(tabs)/content');
    assert('execute persists draft post', store.state.posts.some((p) => p.id === created.createdId && p.status === 'draft'));

    const lead = await runVoiceCommand({
      transcript: 'Create a lead named Jordan Lee with email jordan@example.com',
      dryRun: false,
      store,
      user,
      role: 'client',
    });
    assert('creates lead record', store.state.leads.some((l) => l.id === lead.createdId));

    const campaign = await runVoiceCommand({
      transcript: 'Launch a campaign called Spring Launch',
      dryRun: false,
      store,
      user,
      role: 'client',
    });
    assert('creates campaign record', store.state.campaigns.some((c) => c.id === campaign.createdId && c.status === 'running'));
  }

  console.log('\n=== Client vs admin role enforcement ===');
  {
    const store = createMemoryVoiceStore();
    const client = { userId: 'user_client', orgId: 'org_demo', email: 'client@example.com' };
    let blocked = false;
    try {
      await runVoiceCommand({
        transcript: 'Check system health and sovereign status',
        dryRun: false,
        store,
        user: client,
        role: 'client',
      });
    } catch (e) {
      blocked = e.status === 403 && e.code === 'ROLE_FORBIDDEN';
    }
    assert('client cannot run admin health intent', blocked);

    const admin = { userId: 'user_admin', orgId: 'org_demo', email: 'admin@example.com' };
    const health = await runVoiceCommand({
      transcript: 'Check system health and sovereign status',
      dryRun: false,
      store,
      user: admin,
      role: 'admin',
    });
    assert('admin can run system health', health.success === true && health.result?.type === 'system_health');
  }

  console.log('\n=== HTTP auth, roles, dry-run, create ===');
  const clientStore = createMemoryVoiceStore();
  const adminStore = createMemoryVoiceStore();
  const unauthApp = express();
  unauthApp.use(express.json());
  unauthApp.use('/api/mobile/voice', requireAuth, createVoiceRouter({ getStore: () => createMemoryVoiceStore() }));
  const clientApp = makeAuthedApp(
    { userId: 'user_client', orgId: 'org_demo', email: 'client@example.com' },
    clientStore,
  );
  const adminApp = makeAuthedApp(
    { userId: 'user_admin', orgId: 'org_demo', email: process.env.ADMIN_EMAILS ? process.env.ADMIN_EMAILS.split(',')[0] : 'theesaintmichael@gmail.com' },
    adminStore,
  );

  const unauth = await listen(unauthApp);
  const clientSrv = await listen(clientApp);
  const adminSrv = await listen(adminApp);

  try {
    const noAuth = await request(unauth.port, {
      method: 'POST',
      path: '/api/mobile/voice/command',
      body: { transcript: 'Create a post draft about our summer sale' },
    });
    assert('command without JWT returns 401', noAuth.status === 401);

    const noAuthSuggest = await request(unauth.port, { path: '/api/mobile/voice/suggestions' });
    assert('suggestions without JWT returns 401', noAuthSuggest.status === 401);

    const noAuthTranscribe = await request(unauth.port, {
      method: 'POST',
      path: '/api/mobile/voice/transcribe',
      body: { audioBase64: 'AAAA' },
    });
    assert('transcribe without JWT returns 401', noAuthTranscribe.status === 401);

    const suggestions = await request(clientSrv.port, { path: '/api/mobile/voice/suggestions' });
    assert('client suggestions succeed', suggestions.status === 200 && suggestions.json.role === 'client');

    const preview = await request(clientSrv.port, {
      method: 'POST',
      path: '/api/mobile/voice/command',
      body: { transcript: 'Schedule a post for tomorrow about our new product', dryRun: true },
    });
    assert('HTTP dry-run preview succeeds', preview.status === 200 && preview.json.dryRun === true);
    assert('HTTP dry-run does not create', clientStore.state.posts.length === 0);

    const created = await request(clientSrv.port, {
      method: 'POST',
      path: '/api/mobile/voice/command',
      body: { transcript: 'Create a post draft about our summer sale', dryRun: false },
    });
    assert('HTTP create execution succeeds', created.status === 200 && !!created.json.createdId);
    assert('HTTP create returns confirmation summary', typeof created.json.summary === 'string' && created.json.summary.length > 8);
    assert('HTTP create returns deep link', typeof created.json.deepLink === 'string');

    const forbidden = await request(clientSrv.port, {
      method: 'POST',
      path: '/api/mobile/voice/command',
      body: { transcript: 'Show workspace and user summary', dryRun: false },
    });
    assert('HTTP client admin intent returns 403', forbidden.status === 403 && forbidden.json.code === 'ROLE_FORBIDDEN');

    const adminHealth = await request(adminSrv.port, {
      method: 'POST',
      path: '/api/mobile/voice/command',
      body: { transcript: 'Check system health and sovereign status', dryRun: false },
    });
    assert('HTTP admin health succeeds', adminHealth.status === 200 && adminHealth.json.role === 'admin');

    const fallback = await transcribeAudio({ body: { audioBase64: Buffer.from('fake-audio').toString('base64'), mimeType: 'audio/m4a' } });
    if (!process.env.OPENAI_API_KEY && !process.env.GROQ_API_KEY && !process.env.GEMINI_API_KEY && !process.env.GOOGLE_API_KEY) {
      assert('transcribe fallback is explicit when no provider is configured', fallback.fallback === true && /speech-to-text is not configured/i.test(fallback.error || ''));
    } else {
      assert('transcribe attempts configured provider or returns a clear error', typeof fallback.success === 'boolean');
    }
  } finally {
    unauth.server.close();
    clientSrv.server.close();
    adminSrv.server.close();
  }

  console.log(`\nVoice command tests: ${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
