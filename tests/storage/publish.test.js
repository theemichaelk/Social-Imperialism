'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '../..');
const { makeRef } = require(path.join(ROOT, 'apps/api/src/storage/refs'));
const { mintMediaUrl, verifyMediaToken } = require(path.join(ROOT, 'apps/api/src/storage/links'));
const { registerCalendarHandlers } = require(path.join(ROOT, 'apps/desktop/services/calendarIpc'));

function withEnv(vars, fn) {
  const prev = {};
  for (const key of Object.keys(vars)) {
    prev[key] = process.env[key];
    if (vars[key] === undefined) delete process.env[key];
    else process.env[key] = vars[key];
  }
  return Promise.resolve()
    .then(fn)
    .finally(() => {
      for (const key of Object.keys(vars)) {
        if (prev[key] === undefined) delete process.env[key];
        else process.env[key] = prev[key];
      }
    });
}

function createFakeStore(initial = {}, invokeContext = null) {
  const data = new Map(Object.entries(initial));
  return {
    _invokeContext: invokeContext,
    getItem(key) {
      return data.has(key) ? data.get(key) : null;
    },
    setItem(key, value) {
      data.set(key, String(value));
    },
    removeItem(key) {
      data.delete(key);
    },
  };
}

function createFakeIpc() {
  const handlers = {};
  return {
    handlers,
    ipcMain: {
      handle(channel, fn) {
        handlers[channel] = fn;
      },
      removeHandler(channel) {
        delete handlers[channel];
      },
    },
  };
}

function setupCalendar({ invokeContext = null, publishPost } = {}) {
  const store = createFakeStore(
    {
      activeCampaignId: 'camp_1',
      linkedAccounts_camp_1: JSON.stringify([{ id: 'acc_1', platform: 'Twitter' }]),
    },
    invokeContext
  );
  const { ipcMain } = createFakeIpc();
  const captured = [];
  const defaultPublish = async (postData, globalKeys, linkedAccounts, options) => {
    captured.push({ postData, globalKeys, linkedAccounts, options });
    return { success: true, id: 'ext_1' };
  };
  const api = registerCalendarHandlers({
    ipcMain,
    store,
    resolveKeys: (k) => k,
    buildApiMetrics: () => ({}),
    integrations: { publishPost: publishPost || defaultPublish },
  });
  return { api, store, captured };
}

test('executePublishPost refreshes an expired minted mediaUrl before calling platform publisher', async () => {
  await withEnv(
    {
      MEDIA_LINK_SECRET: 'publish-test-secret-0123456789abcdef',
      API_PUBLIC_URL: 'https://api.example.test',
    },
    async () => {
      const ref = makeRef('sto_conn1', 'Social Imperialism/Brand/media/hero.png');
      const pastNow = Date.now() - 2 * 86400 * 1000;
      const expiredUrl = mintMediaUrl({ orgId: 'org_1', ref, now: pastNow });
      const expiredToken = new URL(expiredUrl).searchParams.get('t');
      assert.equal(verifyMediaToken(expiredToken), null);

      const { api, captured } = setupCalendar({ invokeContext: null });
      const result = await api.executePublishPost({
        accountId: 'acc_1',
        platform: 'Twitter',
        content: 'Fresh link check',
        hasMedia: true,
        mediaUrl: expiredUrl,
      });

      assert.equal(result.success, true);
      assert.equal(captured.length, 1);
      const publishedUrl = captured[0].postData.mediaUrl;
      assert.notEqual(publishedUrl, expiredUrl);
      assert.ok(publishedUrl.startsWith('https://api.example.test/api/media/public?t='));
      const freshToken = new URL(publishedUrl).searchParams.get('t');
      assert.deepEqual(verifyMediaToken(freshToken), { orgId: 'org_1', ref });
    }
  );
});

test('executePublishPost mints a raw sto: ref using store._invokeContext.orgId or postData.orgId', async () => {
  await withEnv(
    {
      MEDIA_LINK_SECRET: 'publish-test-secret-0123456789abcdef',
      API_PUBLIC_URL: 'https://api.example.test',
    },
    async () => {
      const ref = makeRef('sto_drive1', 'drive-file-id-42');

      const { api: apiCtx, captured: capturedCtx } = setupCalendar({
        invokeContext: { orgId: 'org_ctx' },
      });
      const resCtx = await apiCtx.executePublishPost({
        accountId: 'acc_1',
        platform: 'Twitter',
        content: 'Raw ref with invokeContext',
        hasMedia: true,
        mediaUrl: ref,
      });
      assert.equal(resCtx.success, true);
      assert.equal(capturedCtx.length, 1);
      const tokenCtx = new URL(capturedCtx[0].postData.mediaUrl).searchParams.get('t');
      assert.deepEqual(verifyMediaToken(tokenCtx), { orgId: 'org_ctx', ref });

      const { api: apiPost, captured: capturedPost } = setupCalendar({ invokeContext: null });
      const resPost = await apiPost.executePublishPost({
        accountId: 'acc_1',
        platform: 'Twitter',
        content: 'Raw ref with postData.orgId',
        hasMedia: true,
        mediaUrl: ref,
        orgId: 'org_post',
      });
      assert.equal(resPost.success, true);
      assert.equal(capturedPost.length, 1);
      const tokenPost = new URL(capturedPost[0].postData.mediaUrl).searchParams.get('t');
      assert.deepEqual(verifyMediaToken(tokenPost), { orgId: 'org_post', ref });
    }
  );
});

test('executePublishPost passes external URLs through unchanged', async () => {
  await withEnv(
    {
      MEDIA_LINK_SECRET: 'publish-test-secret-0123456789abcdef',
      API_PUBLIC_URL: 'https://api.example.test',
    },
    async () => {
      const externalUrl = 'https://cdn.example.com/assets/banner.jpg?v=2';
      const { api, captured } = setupCalendar({ invokeContext: { orgId: 'org_1' } });
      const result = await api.executePublishPost({
        accountId: 'acc_1',
        platform: 'Twitter',
        content: 'External URL post',
        hasMedia: true,
        mediaUrl: externalUrl,
      });

      assert.equal(result.success, true);
      assert.equal(captured.length, 1);
      assert.equal(captured[0].postData.mediaUrl, externalUrl);
    }
  );
});

test('executePublishPost normalizes every entry of mediaUrls if present', async () => {
  await withEnv(
    {
      MEDIA_LINK_SECRET: 'publish-test-secret-0123456789abcdef',
      API_PUBLIC_URL: 'https://api.example.test',
    },
    async () => {
      const ref1 = makeRef('sto_1', 'folder/img1.png');
      const ref2 = makeRef('sto_2', 'folder/img2.png');
      const expiredUrl = mintMediaUrl({
        orgId: 'org_carousel',
        ref: ref1,
        now: Date.now() - 2 * 86400 * 1000,
      });
      const externalUrl = 'https://images.example.org/photo.webp';

      const injectedCalls = [];
      const { api } = setupCalendar({ invokeContext: { orgId: 'org_carousel' } });
      const result = await api.executePublishPost(
        {
          accountId: 'acc_1',
          platform: 'Instagram',
          content: 'Carousel',
          hasMedia: true,
          mediaUrl: expiredUrl,
          mediaUrls: [expiredUrl, ref2, externalUrl],
        },
        {
          publishPost: async (postData) => {
            injectedCalls.push(postData);
            return { success: true };
          },
        }
      );

      assert.equal(result.success, true);
      assert.equal(injectedCalls.length, 1);
      const sent = injectedCalls[0];

      assert.notEqual(sent.mediaUrl, expiredUrl);
      assert.deepEqual(
        verifyMediaToken(new URL(sent.mediaUrl).searchParams.get('t')),
        { orgId: 'org_carousel', ref: ref1 }
      );

      assert.equal(sent.mediaUrls.length, 3);
      assert.deepEqual(
        verifyMediaToken(new URL(sent.mediaUrls[0]).searchParams.get('t')),
        { orgId: 'org_carousel', ref: ref1 }
      );
      assert.deepEqual(
        verifyMediaToken(new URL(sent.mediaUrls[1]).searchParams.get('t')),
        { orgId: 'org_carousel', ref: ref2 }
      );
      assert.equal(sent.mediaUrls[2], externalUrl);
    }
  );
});

test('executePublishPost throws cleanly when minting a raw sto: ref without an orgId', async () => {
  await withEnv(
    {
      MEDIA_LINK_SECRET: 'publish-test-secret-0123456789abcdef',
      API_PUBLIC_URL: 'https://api.example.test',
    },
    async () => {
      const ref = makeRef('sto_1', 'folder/secret.png');
      const { api, captured } = setupCalendar({ invokeContext: null });

      await assert.rejects(
        () =>
          api.executePublishPost({
            accountId: 'acc_1',
            platform: 'Twitter',
            content: 'Missing org',
            hasMedia: true,
            mediaUrl: ref,
          }),
        /orgId/i
      );
      assert.equal(captured.length, 0);
    }
  );
});

test('contentStudioIpc publishNow and automationEngine Publish node normalize media via normalizePublishMedia', async () => {
  await withEnv(
    {
      MEDIA_LINK_SECRET: 'publish-test-secret-0123456789abcdef',
      API_PUBLIC_URL: 'https://api.example.test',
    },
    async () => {
      const { normalizePublishMedia } = require(path.join(ROOT, 'apps/desktop/services/calendarIpc'));
      assert.equal(typeof normalizePublishMedia, 'function');

      const { registerContentStudioHandlers } = require(path.join(ROOT, 'apps/desktop/services/contentStudioIpc'));
      const contentStudio = require(path.join(ROOT, 'apps/desktop/services/contentStudio'));
      const publisher = require(path.join(ROOT, 'apps/desktop/services/publisher'));
      const automationEngine = require(path.join(ROOT, 'apps/desktop/services/automationEngine'));

      const ref = makeRef('sto_studio', 'Social Imperialism/Proj/media/cs.png');
      const expiredUrl = mintMediaUrl({ orgId: 'org_studio', ref, now: Date.now() - 2 * 86400 * 1000 });

      const store = createFakeStore(
        {
          activeCampaignId: 'camp_1',
          linkedAccounts_camp_1: JSON.stringify([{ id: 'acc_1', platform: 'Twitter' }]),
        },
        { orgId: 'org_studio' }
      );
      const { ipcMain, handlers } = createFakeIpc();
      const studioPublished = [];
      const origGen = contentStudio.generateContentBatch;
      contentStudio.generateContentBatch = async () => ({
        success: true,
        count: 1,
        items: [{ accountId: 'acc_1', platform: 'Twitter', content: 'hi', mediaUrl: expiredUrl }],
      });
      try {
        registerContentStudioHandlers({
          ipcMain,
          store,
          publishPost: async (postData) => {
            studioPublished.push(postData);
            return { success: true };
          },
        });
        const res = await handlers['run-content-studio'](null, { scheduleConfig: { mode: 'now' } });
        assert.equal(res.published.length, 1);
        assert.equal(studioPublished.length, 1);
        assert.notEqual(studioPublished[0].mediaUrl, expiredUrl);
        assert.deepEqual(
          verifyMediaToken(new URL(studioPublished[0].mediaUrl).searchParams.get('t')),
          { orgId: 'org_studio', ref }
        );
      } finally {
        contentStudio.generateContentBatch = origGen;
      }

      const origPublishPost = publisher.publishPost;
      const autoPublished = [];
      publisher.publishPost = async (postData) => {
        autoPublished.push(postData);
        return { success: true };
      };
      // automationEngine captured publishPost at require time; reload with stubbed publisher
      const autoPath = require.resolve(path.join(ROOT, 'apps/desktop/services/automationEngine'));
      delete require.cache[autoPath];
      const freshAutomation = require(autoPath);
      try {
        await freshAutomation.executeActionNode(
          { id: 'n2', type: 'action', title: 'Publish Post', config: { account: 'acc_1' } },
          { content: 'flow post', mediaUrl: ref, platform: 'Twitter' },
          {
            store,
            generateAI: async () => '',
            sendNotification: async () => {},
            keys: {},
            campaign: { brandName: 'Brand' },
            linkedAccounts: [{ id: 'acc_1', platform: 'Twitter' }],
          }
        );
        assert.equal(autoPublished.length, 1);
        assert.deepEqual(
          verifyMediaToken(new URL(autoPublished[0].mediaUrl).searchParams.get('t')),
          { orgId: 'org_studio', ref }
        );
      } finally {
        publisher.publishPost = origPublishPost;
        delete require.cache[autoPath];
      }
      void automationEngine;
    }
  );
});
