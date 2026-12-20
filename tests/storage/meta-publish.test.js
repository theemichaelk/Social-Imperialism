'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const axios = require('axios');
const meta = require('../../apps/desktop/services/platforms/meta');

test('meta.publish uploads image URLs to /{pageId}/photos with url and caption', async () => {
  const calls = [];
  const origPost = axios.post;
  axios.post = async (url, body, config) => {
    calls.push({ url, body, config });
    return { data: { id: 'photo_1', post_id: 'page_1_photo_1' } };
  };
  try {
    const res = await meta.publish(
      {
        content: 'Only sharp minds get this!',
        hasMedia: true,
        mediaUrl: 'https://cdn.example.com/puzzles/2026-12-22_1900_debate.png',
      },
      'tok_123',
      'page_1',
      'Page'
    );
    assert.deepEqual(res, { id: 'photo_1', post_id: 'page_1_photo_1' });
    assert.equal(calls.length, 1);
    assert.match(calls[0].url, /\/page_1\/photos$/);
    assert.equal(calls[0].config.params.url, 'https://cdn.example.com/puzzles/2026-12-22_1900_debate.png');
    assert.equal(calls[0].config.params.caption, 'Only sharp minds get this!');
    assert.equal(calls[0].config.params.access_token, 'tok_123');
    assert.equal(calls[0].config.params.link, undefined);
  } finally {
    axios.post = origPost;
  }
});

test('meta.publish uploads signed /api/media/public?t= links to /{pageId}/photos by default', async () => {
  const calls = [];
  const origPost = axios.post;
  axios.post = async (url, body, config) => {
    calls.push({ url, body, config });
    return { data: { id: 'photo_2' } };
  };
  try {
    await meta.publish(
      {
        content: 'Puzzle',
        hasMedia: true,
        mediaUrl: 'https://www.socialimperialism.com/api/media/public?t=abc.def',
      },
      'tok_123',
      'page_1',
      'Page'
    );
    assert.equal(calls.length, 1);
    assert.match(calls[0].url, /\/page_1\/photos$/);
    assert.equal(calls[0].config.params.url, 'https://www.socialimperialism.com/api/media/public?t=abc.def');
  } finally {
    axios.post = origPost;
  }
});

test('meta.publish uploads video URLs to /{pageId}/videos with file_url and description', async () => {
  const calls = [];
  const origPost = axios.post;
  axios.post = async (url, body, config) => {
    calls.push({ url, body, config });
    return { data: { id: 'vid_1' } };
  };
  try {
    await meta.publish(
      {
        content: 'Watch this clip',
        hasMedia: true,
        mediaType: 'video',
        mediaUrl: 'https://www.socialimperialism.com/api/media/public?t=xyz.sig',
      },
      'tok_123',
      'page_1',
      'Page'
    );
    assert.equal(calls.length, 1);
    assert.match(calls[0].url, /\/page_1\/videos$/);
    assert.equal(calls[0].config.params.file_url, 'https://www.socialimperialism.com/api/media/public?t=xyz.sig');
    assert.equal(calls[0].config.params.description, 'Watch this clip');
    assert.equal(calls[0].config.params.access_token, 'tok_123');
  } finally {
    axios.post = origPost;
  }
});

test('meta.publish keeps non-media webpage URLs as link previews on /{pageId}/feed', async () => {
  const calls = [];
  const origPost = axios.post;
  axios.post = async (url, body, config) => {
    calls.push({ url, body, config });
    return { data: { id: 'post_1' } };
  };
  try {
    await meta.publish(
      {
        content: 'Read this guide',
        hasMedia: true,
        mediaUrl: 'https://example.com/blog/puzzle-guide',
      },
      'tok_123',
      'page_1',
      'Page'
    );
    assert.equal(calls.length, 1);
    assert.match(calls[0].url, /\/page_1\/feed$/);
    assert.equal(calls[0].config.params.link, 'https://example.com/blog/puzzle-guide');
    assert.equal(calls[0].config.params.message, 'Read this guide');
  } finally {
    axios.post = origPost;
  }
});

test('meta.publish posts text-only messages to /{pageId}/feed', async () => {
  const calls = [];
  const origPost = axios.post;
  axios.post = async (url, body, config) => {
    calls.push({ url, body, config });
    return { data: { id: 'post_2' } };
  };
  try {
    await meta.publish({ content: 'Hello world' }, 'tok_123', 'page_1', 'Page');
    assert.equal(calls.length, 1);
    assert.match(calls[0].url, /\/page_1\/feed$/);
    assert.equal(calls[0].config.params.message, 'Hello world');
    assert.equal(calls[0].config.params.link, undefined);
  } finally {
    axios.post = origPost;
  }
});
