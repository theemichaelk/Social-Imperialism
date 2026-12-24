'use strict';
// Shared helpers for Engagement Commando test suites (COD-75).
const fs = require('fs');
const os = require('os');
const path = require('path');

const DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'si-commando-test-'));
process.env.SI_COMMANDO_DATA_DIR = DATA_DIR;
process.env.NODE_ENV = 'test';

let counter = 0;
function scope(tag = 'a') {
  counter += 1;
  return { organizationId: 'org-' + tag + '-' + counter, projectId: 'proj-' + tag + '-' + counter, campaignId: 'camp-' + tag + '-' + counter };
}

function memoryStore(initial = {}) {
  const data = { ...initial };
  return {
    getItem: (k) => (k in data ? data[k] : null),
    setItem: (k, v) => { data[k] = String(v); },
    removeItem: (k) => { delete data[k]; },
    flush: async () => {},
    _data: data,
  };
}

function status(fn) {
  try { fn(); } catch (e) { return e.status; }
  return 200;
}

async function statusAsync(fn) {
  try { await fn(); } catch (e) { return e.status; }
  return 200;
}

function candidate(platform, postId, text, extra = {}) {
  return { platform, postId, text, url: 'https://example.com/' + platform + '/' + postId, publishedAt: new Date().toISOString(), commentCount: 0, ...extra };
}

module.exports = { DATA_DIR, scope, memoryStore, status, statusAsync, candidate };
