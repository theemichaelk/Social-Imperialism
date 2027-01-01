const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

const podSvc = require('../apps/desktop/services/rssPodcastAutomation');
const { registerRssPodcastAutomationHandlers } = require('../apps/desktop/services/rssPodcastAutomationIpc');

function createMemoryStore(initial = {}) {
  const map = new Map(Object.entries(initial).map(([k, v]) => [k, typeof v === 'string' ? v : JSON.stringify(v)]));
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
  };
}

test('Parses RSS 2.0 XML with CDATA, entities, and filters unsafe SSRF links', async () => {
  const rssXml = `<?xml version="1.0" encoding="UTF-8"?>
  <rss version="2.0" xmlns:content="http://purl.org/rss/1.0/modules/content/">
    <channel>
      <title>Tech &amp; Strategy Feed</title>
      <description>Daily briefings</description>
      <item>
        <title><![CDATA[AI Audio Overviews Go Mainstream]]></title>
        <link>https://example.com/ai-audio</link>
        <guid>ep-guid-1</guid>
        <pubDate>Tue, 22 Dec 2026 09:00:00 GMT</pubDate>
        <description><![CDATA[<p>Podcast automation is scaling fast.</p>]]></description>
      </item>
      <item>
        <title>Unsafe Local Item</title>
        <link>http://127.0.0.1:8080/internal</link>
        <guid>ep-guid-bad</guid>
      </item>
    </channel>
  </rss>`;

  const parsed = await podSvc.parseRssFeedXml(rssXml, 'https://example.com/feed.xml');
  assert.equal(parsed.feedTitle, 'Tech & Strategy Feed');
  assert.equal(parsed.items.length, 1);
  assert.equal(parsed.items[0].title, 'AI Audio Overviews Go Mainstream');
  assert.equal(parsed.items[0].link, 'https://example.com/ai-audio');
});

test('Parses Atom XML feeds cleanly', async () => {
  const atomXml = `<?xml version="1.0" encoding="utf-8"?>
  <feed xmlns="http://www.w3.org/2005/Atom">
    <title>Atom Insights</title>
    <entry>
      <title>Next-Gen Creator Workflows</title>
      <id>urn:uuid:1234</id>
      <link rel="alternate" href="https://example.org/creator-workflows"/>
      <updated>2026-12-22T12:00:00Z</updated>
      <summary>How creators ship across video and podcast feeds simultaneously.</summary>
    </entry>
  </feed>`;

  const parsed = await podSvc.parseRssFeedXml(atomXml);
  assert.equal(parsed.feedTitle, 'Atom Insights');
  assert.equal(parsed.items.length, 1);
  assert.equal(parsed.items[0].link, 'https://example.org/creator-workflows');
});

test('Generates Two-Host Deep-Dive & Solo Narrator scripts plus Notebook Source Pack', async () => {
  const item = { title: 'Creator Economy 2026', link: 'https://example.com/ce', summary: 'Creators own their distribution.' };
  const brief = { title: 'Creator Economy 2026', summary: 'Creators own their distribution.', keyTakeaways: ['RSS is open', 'Video + Audio doubles reach'] };

  const twoHost = await podSvc.generatePodcastScript(item, brief, { hostStyle: 'two_host_deep_dive', showName: 'Imperial Pod' });
  assert.equal(twoHost.hostStyle, 'two_host_deep_dive');
  assert.ok(twoHost.turns.length >= 6);
  assert.ok(twoHost.turns.some((t) => t.speaker === 'Alex'));
  assert.ok(twoHost.turns.some((t) => t.speaker === 'Jordan'));

  const solo = await podSvc.generatePodcastScript(item, brief, { hostStyle: 'solo_narrator', showName: 'Imperial Pod' });
  assert.equal(solo.hostStyle, 'solo_narrator');
  assert.ok(solo.turns.every((t) => t.speaker === 'Alex'));

  const pack = podSvc.buildNotebookSourcePack(item, brief);
  assert.ok(pack.includes('Creator Economy 2026'));
  assert.ok(pack.includes('https://example.com/ce'));
});

test('Podcast RSS 2.0 + iTunes XML excludes future scheduled episodes and escapes XML/CDATA safely', () => {
  const show = {
    id: 'imperial-show',
    title: 'Tech & <Growth> Podcast',
    description: 'Notes with ]]> edge case',
    author: 'Michael & Team',
    ownerEmail: 'host@example.com',
    category: 'Technology',
    language: 'en-us',
    explicit: false,
    publicBaseUrl: 'https://socialimperialism.com',
  };

  const now = new Date('2026-12-22T12:00:00.000Z');
  const episodes = [
    {
      id: 'ep_live',
      title: 'Live Episode & More',
      showNotes: 'Safe notes ]]> here',
      audioPath: '/tmp/ep_live.mp3',
      fileSizeBytes: 512000,
      durationSeconds: 185,
      status: 'published',
      publishedAt: '2026-12-22T10:00:00.000Z',
    },
    {
      id: 'ep_due',
      title: 'Due Scheduled Episode',
      showNotes: 'Already due',
      audioPath: '/tmp/ep_due.mp3',
      fileSizeBytes: 256000,
      durationSeconds: 90,
      status: 'scheduled',
      scheduledPublishAt: '2026-12-22T11:30:00.000Z',
    },
    {
      id: 'ep_future',
      title: 'Future Scheduled Episode',
      showNotes: 'Must NOT appear yet',
      audioPath: '/tmp/ep_future.mp3',
      fileSizeBytes: 256000,
      durationSeconds: 90,
      status: 'scheduled',
      scheduledPublishAt: '2026-12-25T15:00:00.000Z',
    },
  ];

  const xml = podSvc.generatePodcastRssXml(show, episodes, { now });
  assert.ok(xml.includes('xmlns:itunes="http://www.itunes.com/dtds/podcast-1.0.dtd"'));
  assert.ok(xml.includes('Tech &amp; &lt;Growth&gt; Podcast'));
  assert.ok(xml.includes(']]]]><![CDATA[>'));
  assert.ok(xml.includes('ep_live'));
  assert.ok(xml.includes('ep_due'));
  assert.ok(!xml.includes('ep_future'), 'Future scheduled episode must be excluded from public RSS');
  assert.ok(xml.includes('<itunes:duration>00:03:05</itunes:duration>'));
  assert.ok(xml.includes('type="audio/mpeg"'));
});

test('End-to-end episode generation renders real MP3 + MP4, imports custom audio, and distributes to all platforms', async () => {
  const tmpOut = fs.mkdtempSync(path.join(os.tmpdir(), 'si-pod-test-'));
  try {
    const store = createMemoryStore();
    podSvc.saveShow(store, {
      id: 'dfw-pod',
      title: 'DFW Deep Dive',
      author: 'Studio Host',
      customWebhookUrl: 'https://hooks.example.com/podcast',
      podcastIndexApiKey: 'test-key',
      podcastIndexApiSecret: 'test-secret',
    });

    const ytCalls = [];
    const webhookCalls = [];
    const pingCalls = [];

    const gen = await podSvc.generateEpisodeFromItem(
      store,
      { guid: 'g1', title: 'Podcast Automation Deep Dive', link: 'https://example.com/pod', summary: 'Full automation.' },
      {
        hostStyle: 'two_host_deep_dive',
        generateVideo: true,
        generatePodcastAudio: true,
        videoAspectRatio: '16:9',
        publishImmediately: true,
      },
      {
        outputDir: tmpOut,
        skipRemoteTts: true,
        httpGet: async (url) => {
          if (url.includes('podcastindex.org')) {
            pingCalls.push(url);
            return { status: 200, data: { status: 'true' } };
          }
          return { status: 200, finalUrl: url, data: '<html><head><title>Podcast Automation</title></head><body><p>Audio and video podcasts grow reach by 3x across platforms.</p></body></html>' };
        },
        httpPost: async (url, body) => {
          webhookCalls.push({ url, body });
          return { status: 200, data: { ok: true } };
        },
        publishPost: async (post) => {
          ytCalls.push(post);
          return { success: true, url: 'https://youtube.com/watch?v=mock123' };
        },
      }
    );

    assert.equal(gen.success, true);
    assert.ok(gen.episode.audioPath && fs.existsSync(gen.episode.audioPath));
    assert.ok(gen.episode.fileSizeBytes > 1000);
    assert.ok(gen.episode.durationSeconds >= 5);
    assert.equal(gen.episode.distribution.apple_podcasts.status, 'syndicated_via_rss');
    assert.equal(gen.episode.distribution.spotify.status, 'syndicated_via_rss');
    assert.equal(gen.episode.distribution.youtube_podcasts.status, 'published_direct');
    assert.equal(gen.episode.distribution.podcast_index.status, 'pinged_live');
    assert.equal(gen.episode.distribution.custom_webhook.status, 'pinged_live');
    assert.equal(ytCalls.length, 1);
    assert.equal(ytCalls[0].isVideo, true);
    assert.equal(pingCalls.length, 1);
    assert.equal(webhookCalls.filter((c) => c.url === 'https://hooks.example.com/podcast').length, 1);
    assert.equal(webhookCalls.filter((c) => c.url === 'https://pubsubhubbub.appspot.com/').length, 1, 'WebSub hub publish ping sent on publish');

    // Path safety check
    assert.equal(podSvc.isPathInsideDir(gen.episode.audioPath, tmpOut), true);
    assert.equal(podSvc.isPathInsideDir(path.join(tmpOut, '..', 'outside.mp3'), tmpOut), false);
  } finally {
    fs.rmSync(tmpOut, { recursive: true, force: true });
  }
});

test('Podcast IPC handlers register and serve show, platforms, and RSS XML', async () => {
  const store = createMemoryStore();
  const handlers = {};
  const ipcMain = {
    handle: (ch, fn) => { handlers[ch] = fn; },
    removeHandler: (ch) => { delete handlers[ch]; },
  };
  registerRssPodcastAutomationHandlers({ ipcMain, store });

  const plat = await handlers['podcast-get-platforms']({});
  assert.equal(plat.success, true);
  assert.equal(plat.platforms.length, 14);

  const xmlRes = await handlers['podcast-get-rss-xml']({});
  assert.equal(xmlRes.success, true);
  assert.ok(xmlRes.xml.includes('<rss version="2.0"'));
});

test('importExternalAudio attaches custom Audio Overview MP3 and rejects unsupported extensions', async () => {
  const tmpOut = fs.mkdtempSync(path.join(os.tmpdir(), 'si-pod-imp-'));
  try {
    const store = createMemoryStore();
    const gen = await podSvc.generateEpisodeFromItem(
      store,
      { guid: 'imp1', title: 'Import Test', link: '', summary: 'Testing external overview import' },
      { generateVideo: false, generatePodcastAudio: false },
      { outputDir: tmpOut }
    );
    const fakeMp3 = Buffer.from([0x49, 0x44, 0x33, 0x03, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00]).toString('base64');
    const imp = await podSvc.importExternalAudio(store, gen.episode.id, {
      fileName: 'deep-dive-overview.mp3',
      fileBase64: fakeMp3,
    }, { outputDir: tmpOut });
    assert.equal(imp.success, true);
    assert.equal(imp.episode.audioSource, 'imported_overview');
    assert.ok(fs.existsSync(imp.episode.audioPath));
    await assert.rejects(() => podSvc.importExternalAudio(store, gen.episode.id, { fileName: 'bad.exe', fileBase64: fakeMp3 }, { outputDir: tmpOut }), /Only .mp3/i);
  } finally {
    fs.rmSync(tmpOut, { recursive: true, force: true });
  }
});

test('Multi-platform feed XML includes Apple, Spotify, Google/YouTube, Podcasting 2.0, Media RSS and WebSub hub tags', async () => {
  const show = {
    id: 'multi-show',
    title: 'Multi Platform Show',
    description: 'Distributed everywhere',
    author: 'Host Name',
    ownerEmail: 'owner@example.com',
    category: 'Technology',
    coverImageUrl: 'https://cdn.example.com/cover.jpg',
    countryOfOrigin: 'US',
    spotifyLimit: 25,
    podcastVerifyToken: 'verify-token-123',
    publicBaseUrl: 'https://socialimperialism.com',
  };
  const episodes = [
    {
      id: 'ep_multi',
      title: 'Episode With Transcript',
      showNotes: 'Notes',
      audioPath: '/tmp/ep_multi.mp3',
      fileSizeBytes: 1000,
      durationSeconds: 61,
      status: 'published',
      publishedAt: '2026-12-22T10:00:00.000Z',
      transcriptUrl: 'https://cdn.example.com/ep_multi.txt',
    },
  ];
  const xml = podSvc.generatePodcastRssXml(show, episodes, { now: new Date('2026-12-22T12:00:00.000Z') });
  for (const ns of [
    'xmlns:itunes="http://www.itunes.com/dtds/podcast-1.0.dtd"',
    'xmlns:atom="http://www.w3.org/2005/Atom"',
    'xmlns:spotify="http://www.spotify.com/ns/rss"',
    'xmlns:googleplay="http://www.google.com/schemas/play-podcasts/1.0"',
    'xmlns:podcast="https://podcastindex.org/namespace/1.0"',
    'xmlns:media="http://search.yahoo.com/mrss/"',
  ]) assert.ok(xml.includes(ns), 'missing ' + ns);
  assert.ok(xml.includes('rel="self"'));
  assert.ok(xml.includes('<atom:link href="https://pubsubhubbub.appspot.com/" rel="hub"/>'));
  assert.ok(xml.includes('<itunes:email>owner@example.com</itunes:email>'));
  assert.ok(xml.includes('<itunes:image href="https://cdn.example.com/cover.jpg"/>'));
  assert.ok(xml.includes('<spotify:countryOfOrigin>us</spotify:countryOfOrigin>'));
  assert.ok(xml.includes('<spotify:limit recentCount="25"/>'));
  assert.ok(xml.includes('<googleplay:author>Host Name</googleplay:author>'));
  assert.ok(xml.includes('<googleplay:email>owner@example.com</googleplay:email>'));
  assert.ok(xml.includes('<podcast:medium>podcast</podcast:medium>'));
  assert.ok(xml.includes('<podcast:locked owner="owner@example.com">yes</podcast:locked>'));
  assert.ok(xml.includes('<podcast:txt purpose="verify">verify-token-123</podcast:txt>'));
  assert.ok(xml.includes('<podcast:transcript url="https://cdn.example.com/ep_multi.txt" type="text/plain"/>'));
  assert.ok(xml.includes('<media:content '));
  const guidMatch = xml.match(/<podcast:guid>([^<]+)<\/podcast:guid>/);
  assert.ok(guidMatch);
  assert.match(guidMatch[1], /^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  // Stable across builds
  assert.equal(podSvc.computePodcastGuid('https://socialimperialism.com/api/podcasts/multi-show/feed.xml'), guidMatch[1]);

  // Whole document parses as XML
  const xml2js = require('xml2js');
  const parsed = await xml2js.parseStringPromise(xml);
  assert.equal(parsed.rss.channel[0].item.length, 1);

  // Disabling WebSub removes the hub link
  const noHub = podSvc.generatePodcastRssXml({ ...show, websubEnabled: false }, episodes);
  assert.ok(!noHub.includes('rel="hub"'));
  // Unsafe custom hub falls back to default hub instead of emitting a private URL
  const badHub = podSvc.generatePodcastRssXml({ ...show, websubHubUrl: 'http://127.0.0.1:9999/hub' }, episodes);
  assert.ok(!badHub.includes('127.0.0.1'));
  assert.ok(badHub.includes('rel="hub"'));
});

test('Platform directory covers 14 destinations and migrates legacy all-enabled shows', async () => {
  const ids = podSvc.PODCAST_PLATFORMS.map((p) => p.id);
  for (const id of ['spotify', 'apple_podcasts', 'youtube_podcasts', 'amazon_music', 'pocket_casts', 'iheartradio', 'castbox', 'overcast', 'deezer', 'tunein', 'podchaser', 'podcast_index', 'websub_hub', 'custom_webhook']) {
    assert.ok(ids.includes(id), 'missing platform ' + id);
  }
  assert.equal(ids.length, 14);
  assert.ok(podSvc.PODCAST_PLATFORMS.every((p) => p.deliveryMode && p.deliveryLabel));

  const legacyAll = createMemoryStore({
    rssPodcast_show: { id: 'legacy', enabledPlatforms: ['apple_podcasts', 'spotify', 'youtube_podcasts', 'amazon_music', 'pocket_casts', 'iheartradio', 'castbox', 'overcast', 'podcast_index', 'custom_webhook'] },
  });
  assert.equal(podSvc.getShow(legacyAll).enabledPlatforms.length, 14);

  const legacySubset = createMemoryStore({ rssPodcast_show: { id: 'legacy2', enabledPlatforms: ['spotify', 'apple_podcasts'] } });
  assert.deepEqual(podSvc.getShow(legacySubset).enabledPlatforms, ['spotify', 'apple_podcasts']);

  // Explicit deselect-all after upgrade is respected
  const store = createMemoryStore();
  const saved = podSvc.saveShow(store, { enabledPlatforms: [] });
  assert.deepEqual(saved.enabledPlatforms, []);
  assert.deepEqual(podSvc.getShow(store).enabledPlatforms, []);

  assert.throws(() => podSvc.saveShow(store, { websubHubUrl: 'http://localhost:8080/hub' }), /WebSub Hub/);
  assert.throws(() => podSvc.saveShow(store, { countryOfOrigin: 'USA' }), /Country of Origin/);
  assert.throws(() => podSvc.saveShow(store, { ownerEmail: 'not-an-email' }), /Owner Email/);
  const ok = podSvc.saveShow(store, { countryOfOrigin: 'GB', ownerEmail: 'me@example.com', enabledPlatforms: ['spotify', 'deezer', 'bogus'] });
  assert.equal(ok.countryOfOrigin, 'gb');
  assert.deepEqual(ok.enabledPlatforms, ['spotify', 'deezer']);
});

test('Publishing actively pings WebSub + Podcast Index + webhook and records honest per-platform statuses', async () => {
  const tmpOut = fs.mkdtempSync(path.join(os.tmpdir(), 'si-pod-dist-'));
  try {
    const store = createMemoryStore();
    podSvc.saveShow(store, {
      id: 'dist-show',
      title: 'Distribution Show',
      ownerEmail: 'owner@example.com',
      customWebhookUrl: 'https://hooks.example.com/podcast',
    });
    const gen = await podSvc.generateEpisodeFromItem(
      store,
      { guid: 'd1', title: 'Distribution Episode', link: '', summary: 'Distribute me' },
      { generateVideo: false, generatePodcastAudio: true },
      { outputDir: tmpOut, skipRemoteTts: true }
    );
    assert.equal(gen.episode.status, 'scheduled');

    const posts = [];
    const gets = [];
    const deps = {
      httpPost: async (url, body, cfg) => {
        posts.push({ url, body, cfg });
        if (url.includes('pubsubhubbub')) return { status: 204 };
        return { status: 200, data: { ok: true } };
      },
      httpGet: async (url, cfg) => {
        gets.push({ url, cfg });
        return { status: 200, data: { status: 'true' } };
      },
    };
    const res = await podSvc.distributeEpisode(store, gen.episode.id, deps);
    assert.equal(res.success, true);
    const d = res.distribution;
    assert.equal(Object.keys(d).length, 14);
    for (const id of ['spotify', 'apple_podcasts', 'amazon_music', 'pocket_casts', 'iheartradio', 'castbox', 'overcast', 'deezer', 'tunein', 'podchaser']) {
      assert.equal(d[id].status, 'syndicated_via_rss', id);
      assert.ok(d[id].updatedAt);
    }
    assert.equal(d.websub_hub.status, 'pinged_live');
    assert.equal(d.podcast_index.status, 'pinged_live');
    assert.equal(d.custom_webhook.status, 'pinged_live');
    assert.equal(d.youtube_podcasts.status, 'syndicated_via_rss');

    const hubPost = posts.find((p) => p.url === 'https://pubsubhubbub.appspot.com/');
    assert.ok(hubPost, 'WebSub hub publish POST sent');
    assert.equal(hubPost.cfg.headers['Content-Type'], 'application/x-www-form-urlencoded');
    const params = new URLSearchParams(hubPost.body);
    assert.equal(params.get('hub.mode'), 'publish');
    assert.equal(params.get('hub.url'), 'https://socialimperialism.com/api/podcasts/dist-show/feed.xml');
    assert.equal(posts.filter((p) => p.url === 'https://hooks.example.com/podcast').length, 1);
    assert.equal(gets.length, 1);
    assert.ok(gets[0].url.startsWith('https://api.podcastindex.org/api/1.0/hub/pubnotify?url='));
    assert.equal(gets[0].cfg.headers.Authorization, undefined, 'no keys configured -> public ping fallback');
    assert.equal(res.summary.total, 14);
    assert.equal(res.summary.failed, 0);
  } finally {
    fs.rmSync(tmpOut, { recursive: true, force: true });
  }
});

test('Distribution isolates per-platform failures and reports exact reasons', async () => {
  const tmpOut = fs.mkdtempSync(path.join(os.tmpdir(), 'si-pod-fail-'));
  try {
    const store = createMemoryStore();
    podSvc.saveShow(store, { id: 'fail-show', customWebhookUrl: 'https://hooks.example.com/podcast' });
    const gen = await podSvc.generateEpisodeFromItem(
      store,
      { guid: 'f1', title: 'Failure Episode', link: '', summary: 'x' },
      { generateVideo: false, generatePodcastAudio: true },
      { outputDir: tmpOut, skipRemoteTts: true }
    );
    const res = await podSvc.distributeEpisode(store, gen.episode.id, {
      httpPost: async (url) => {
        if (url.includes('pubsubhubbub')) {
          const err = new Error('Request failed with status code 502');
          err.response = { status: 502, data: 'hub down' };
          throw err;
        }
        return { status: 500 };
      },
      httpGet: async () => ({ status: 200, data: { status: 'false', description: 'feed not found' } }),
    });
    const d = res.distribution;
    assert.equal(d.websub_hub.status, 'failed');
    assert.match(d.websub_hub.error, /HTTP 502/);
    assert.equal(d.custom_webhook.status, 'failed');
    assert.match(d.custom_webhook.error, /HTTP 500/);
    assert.equal(d.podcast_index.status, 'failed');
    assert.match(d.podcast_index.error, /feed not found/);
    assert.equal(d.spotify.status, 'syndicated_via_rss', 'RSS directories unaffected by ping failures');
    assert.equal(res.summary.failed, 3);

    // Ping directories now updates show-level record
    const ping = await podSvc.pingDirectoriesNow(store, { episodeId: gen.episode.id }, {
      httpPost: async () => ({ status: 204 }),
      httpGet: async () => ({ status: 200, data: {} }),
    });
    assert.equal(ping.results.websub_hub.status, 'pinged_live');
    assert.equal(ping.results.podcast_index.status, 'pinged_live');
    assert.equal(podSvc.getShow(store).lastDirectoryPing.results.websub_hub.status, 'pinged_live');
    const ep = podSvc.listEpisodes(store).find((e) => e.id === gen.episode.id);
    assert.equal(ep.distribution.websub_hub.status, 'pinged_live');

    // Disabled WebSub is reported as not_configured, not as success
    podSvc.saveShow(store, { websubEnabled: false });
    const ping2 = await podSvc.pingDirectoriesNow(store, {}, { httpPost: async () => ({ status: 204 }), httpGet: async () => ({ status: 200 }) });
    assert.equal(ping2.results.websub_hub.status, 'not_configured');
  } finally {
    fs.rmSync(tmpOut, { recursive: true, force: true });
  }
});

test('Public podcast routes answer HEAD for feed and audio with validators, and serve byte ranges', async () => {
  const Module = require('module');
  const http = require('http');
  const express = require('express');
  const routePath = require.resolve('../apps/api/src/routes/podcastPublic.js');
  const mediaDir = podSvc.resolvePodcastMediaDir();
  const audioPath = path.join(mediaDir, 'head_test_' + Date.now() + '.mp3');
  const audioBytes = Buffer.alloc(4096, 7);
  fs.writeFileSync(audioPath, audioBytes);

  const mem = createMemoryStore({
    rssPodcast_show: { id: 'head-show', title: 'Head Show', ownerEmail: 'owner@example.com' },
    rssPodcast_episodes: [
      { id: 'ep_head', title: 'Head Episode', audioPath, fileSizeBytes: audioBytes.length, durationSeconds: 10, status: 'published', publishedAt: '2026-12-20T00:00:00.000Z' },
      { id: 'ep_sched', title: 'Future', audioPath, status: 'scheduled', scheduledPublishAt: '2099-01-01T00:00:00.000Z' },
    ],
  });
  const origLoad = Module._load;
  Module._load = function (request, parent, isMain) {
    if (request === '@si/db') return { prisma: { project: { findMany: async () => [{ id: 'p1' }] } } };
    if (request === '@si/core') return { createPrismaStore: async () => mem };
    return origLoad.call(this, request, parent, isMain);
  };
  let router;
  try {
    delete require.cache[routePath];
    router = require(routePath);
  } finally {
    Module._load = origLoad;
  }

  const app = express();
  app.use('/api/podcasts', router);
  const server = await new Promise((resolve) => { const s = app.listen(0, '127.0.0.1', () => resolve(s)); });
  const port = server.address().port;
  const req = (method, url, headers = {}) => new Promise((resolve, reject) => {
    const r = http.request({ host: '127.0.0.1', port, method, path: url, headers }, (resp) => {
      const chunks = [];
      resp.on('data', (c) => chunks.push(c));
      resp.on('end', () => resolve({ status: resp.statusCode, headers: resp.headers, body: Buffer.concat(chunks) }));
    });
    r.on('error', reject);
    r.end();
  });

  try {
    const feedGet = await req('GET', '/api/podcasts/head-show/feed.xml');
    assert.equal(feedGet.status, 200);
    assert.match(feedGet.headers['content-type'], /application\/rss\+xml/);
    assert.ok(feedGet.body.toString('utf8').includes('rel="hub"'));

    const feedHead = await req('HEAD', '/api/podcasts/head-show/feed.xml');
    assert.equal(feedHead.status, 200);
    assert.match(feedHead.headers['content-type'], /application\/rss\+xml/);
    assert.equal(Number(feedHead.headers['content-length']), feedGet.body.length);
    assert.ok(feedHead.headers.etag);
    assert.ok(feedHead.headers['last-modified']);
    assert.equal(feedHead.headers['accept-ranges'], 'bytes');
    assert.equal(feedHead.body.length, 0);

    const feed304 = await req('GET', '/api/podcasts/head-show/feed.xml', { 'If-None-Match': feedHead.headers.etag });
    assert.equal(feed304.status, 304);

    const audioHead = await req('HEAD', '/api/podcasts/head-show/episodes/ep_head/audio.mp3');
    assert.equal(audioHead.status, 200);
    assert.equal(audioHead.headers['content-type'], 'audio/mpeg');
    assert.equal(audioHead.headers['accept-ranges'], 'bytes');
    assert.equal(Number(audioHead.headers['content-length']), audioBytes.length);
    assert.ok(audioHead.headers.etag);
    assert.ok(audioHead.headers['last-modified']);
    assert.equal(audioHead.body.length, 0);

    const ranged = await req('GET', '/api/podcasts/head-show/episodes/ep_head/audio.mp3', { Range: 'bytes=100-199' });
    assert.equal(ranged.status, 206);
    assert.equal(ranged.headers['content-range'], 'bytes 100-199/' + audioBytes.length);
    assert.equal(ranged.body.length, 100);

    const suffix = await req('GET', '/api/podcasts/head-show/episodes/ep_head/audio.mp3', { Range: 'bytes=-50' });
    assert.equal(suffix.status, 206);
    assert.equal(suffix.body.length, 50);

    const rangeHead = await req('HEAD', '/api/podcasts/head-show/episodes/ep_head/audio.mp3', { Range: 'bytes=0-9' });
    assert.equal(rangeHead.status, 206);
    assert.equal(Number(rangeHead.headers['content-length']), 10);
    assert.equal(rangeHead.body.length, 0);

    const bad = await req('GET', '/api/podcasts/head-show/episodes/ep_head/audio.mp3', { Range: 'bytes=99999-' });
    assert.equal(bad.status, 416);

    const future = await req('HEAD', '/api/podcasts/head-show/episodes/ep_sched/audio.mp3');
    assert.equal(future.status, 404);
    const missing = await req('HEAD', '/api/podcasts/nope/feed.xml');
    assert.equal(missing.status, 404);
  } finally {
    await new Promise((resolve) => server.close(resolve));
    fs.rmSync(audioPath, { force: true });
  }
});

test('IPC keeps 16 channels and exposes ping-directories via action on existing handlers', async () => {
  const store = createMemoryStore();
  const handlers = {};
  const ipcMain = { handle: (ch, fn) => { handlers[ch] = fn; }, removeHandler: (ch) => { delete handlers[ch]; } };
  registerRssPodcastAutomationHandlers({ ipcMain, store });
  assert.equal(Object.keys(handlers).length, 16);
  const plat = await handlers['podcast-get-platforms']({}, undefined);
  assert.equal(plat.platforms.length, 14);
  assert.ok(Array.isArray(plat.enabledPlatforms));
});

test('Self-audit: feed XML is stable across requests, legacy episode targets expand, and concurrent distribution is locked', async () => {
  const show = { id: 'stable', title: 'Stable', updatedAt: '2026-12-21T00:00:00.000Z' };
  const eps = [{ id: 'e1', title: 'E1', audioPath: '/tmp/e1.mp3', status: 'published', publishedAt: '2026-12-22T10:00:00.000Z' }];
  const a = podSvc.generatePodcastRssXml(show, eps, { now: new Date('2026-12-22T12:00:00.000Z') });
  const b = podSvc.generatePodcastRssXml(show, eps, { now: new Date('2026-12-22T12:05:00.000Z') });
  assert.equal(a, b, 'identical content must produce identical XML for stable ETags');
  assert.ok(a.includes('<lastBuildDate>' + new Date('2026-12-22T10:00:00.000Z').toUTCString() + '</lastBuildDate>'));

  const tmpOut = fs.mkdtempSync(path.join(os.tmpdir(), 'si-pod-audit-'));
  try {
    const store = createMemoryStore();
    podSvc.saveShow(store, { id: 'audit-show' });
    const gen = await podSvc.generateEpisodeFromItem(
      store,
      { guid: 'a1', title: 'Legacy Targets', link: '', summary: 'x' },
      { generateVideo: false, generatePodcastAudio: true },
      { outputDir: tmpOut, skipRemoteTts: true }
    );
    // Simulate an episode created by a legacy feed that targeted all 10 original platforms
    const epsStored = JSON.parse(store.getItem('rssPodcast_episodes'));
    const target = epsStored.find((e) => e.id === gen.episode.id);
    target.targetPodcastPlatforms = ['apple_podcasts', 'spotify', 'youtube_podcasts', 'amazon_music', 'pocket_casts', 'iheartradio', 'castbox', 'overcast', 'podcast_index', 'custom_webhook'];
    delete target.platformsSchemaVersion;
    store.setItem('rssPodcast_episodes', JSON.stringify(epsStored));

    const deps = { httpPost: async () => ({ status: 204 }), httpGet: async () => ({ status: 200, data: {} }) };
    const [first, second] = await Promise.allSettled([
      podSvc.distributeEpisode(store, gen.episode.id, deps),
      podSvc.distributeEpisode(store, gen.episode.id, deps),
    ]);
    const fulfilled = [first, second].filter((r) => r.status === 'fulfilled');
    const rejected = [first, second].filter((r) => r.status === 'rejected');
    assert.equal(fulfilled.length, 1, 'only one concurrent distribution runs');
    assert.match(rejected[0].reason.message, /already being distributed/);
    const d = fulfilled[0].value.distribution;
    for (const id of ['deezer', 'tunein', 'podchaser', 'websub_hub']) assert.ok(d[id], 'legacy episode expanded to ' + id);
    assert.equal(Object.keys(d).length, 14, 'legacy list expanded to all 14 destinations');

    // Lock released afterwards: redistribution works
    const again = await podSvc.distributeEpisode(store, gen.episode.id, deps);
    assert.equal(again.success, true);
  } finally {
    fs.rmSync(tmpOut, { recursive: true, force: true });
  }
});

test('extractFeedLinksFromHtml discovers RSS/Atom links, decodes &amp;, and blocks SSRF targets', () => {
  const html = [
    '<html><head>',
    '<link rel="stylesheet" href="/app.css" />',
    '<link rel="alternate" type="application/rss+xml" title="Blog RSS" href="/feed.xml?cat=ai&amp;fmt=rss" />',
    '<link type="application/atom+xml" rel="alternate" href="https://example.com/atom.xml" />',
    '<link rel="alternate" type="application/rss+xml" href="http://127.0.0.1/internal.xml" />',
    '</head><body>Hello</body></html>',
  ].join('\n');
  const links = podSvc.extractFeedLinksFromHtml(html, 'https://example.com/blog/');
  assert.deepEqual(links, [
    'https://example.com/feed.xml?cat=ai&fmt=rss',
    'https://example.com/atom.xml',
  ]);
});

test('fetchRssFeed auto-discovers RSS feed from bare website HTML and fallback paths', async () => {
  const sampleRss = '<?xml version="1.0"?><rss version="2.0"><channel><title>Discovered Feed</title><item><title>Post 1</title><link>https://example.com/p1</link><guid>p1</guid></item></channel></rss>';
  const htmlWithLink = '<!doctype html><html><head><link rel="alternate" type="application/rss+xml" href="/custom-rss.xml"/></head><body>Home</body></html>';
  const parsed1 = await podSvc.fetchRssFeed('https://example.com', {
    httpGet: async (url) => {
      if (url === 'https://example.com/') return { data: htmlWithLink };
      if (url === 'https://example.com/custom-rss.xml') return { data: sampleRss };
      throw new Error('404');
    },
  });
  assert.equal(parsed1.feedTitle, 'Discovered Feed');
  assert.equal(parsed1.resolvedFeedUrl, 'https://example.com/custom-rss.xml');
  assert.equal(parsed1.discoveredFrom, 'https://example.com/');
  assert.equal(parsed1.items.length, 1);

  const parsed2 = await podSvc.fetchRssFeed('https://example.org', {
    httpGet: async (url) => {
      if (url === 'https://example.org/') return { data: '<html><body>No link tag</body></html>' };
      if (url === 'https://example.org/feed.xml') return { data: sampleRss };
      throw new Error('404');
    },
  });
  assert.equal(parsed2.resolvedFeedUrl, 'https://example.org/feed.xml');
  assert.equal(parsed2.items.length, 1);

  await assert.rejects(
    () => podSvc.fetchRssFeed('https://nofeed.example', {
      httpGet: async () => ({ data: '<html><body>Plain page</body></html>' }),
    }),
    /No RSS 2\.0 or Atom feed found/
  );
});
