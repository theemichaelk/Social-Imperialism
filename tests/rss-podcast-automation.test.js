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
    assert.equal(gen.episode.distribution.apple_podcasts.status, 'rss_live');
    assert.equal(gen.episode.distribution.spotify.status, 'rss_live');
    assert.equal(gen.episode.distribution.youtube_podcasts.status, 'published');
    assert.equal(gen.episode.distribution.podcast_index.status, 'published');
    assert.equal(gen.episode.distribution.custom_webhook.status, 'published');
    assert.equal(ytCalls.length, 1);
    assert.equal(ytCalls[0].isVideo, true);
    assert.equal(pingCalls.length, 1);
    assert.equal(webhookCalls.length, 1);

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
  assert.equal(plat.platforms.length, 10);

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
