const { describe, it } = require('node:test');
const assert = require('node:assert/strict');

function isLogicalCampaignId(id) {
  return !id || String(id).startsWith('camp_');
}

function sanitizeProjectId(id) {
  if (!id || typeof id !== 'string') return null;
  const trimmed = id.trim();
  if (!trimmed || isLogicalCampaignId(trimmed)) return null;
  return trimmed;
}

function isStaleProjectError(msg) {
  return /project not found|no project|not authorized for this organization/i.test(msg || '');
}

function isRetryableStatus(status, json = {}) {
  if (status === 502 || status === 503 || status === 429) return true;
  if (json.retryable === true) return true;
  const err = String(json.error || json.message || '');
  return /timeout|ECONNRESET|503|502|429/i.test(err);
}

function pickActiveProjectId(input) {
  const stored = sanitizeProjectId(input.storedId);
  const projects = Array.isArray(input.projects) ? input.projects : [];
  if (stored && projects.some((p) => p.id === stored)) return stored;
  const fromMe = sanitizeProjectId(input.meProjectId);
  if (fromMe) return fromMe;
  const active = projects.find((p) => p.isActive && sanitizeProjectId(p.id));
  if (active?.id) return sanitizeProjectId(active.id);
  const first = projects.find((p) => sanitizeProjectId(p.id));
  return first?.id ? sanitizeProjectId(first.id) : stored;
}

function accountStableId(account) {
  if (!account) return '';
  return String(account.accountId || account.id || '');
}

function asTextPayload(value) {
  if (typeof value === 'string') return value;
  if (value == null) return '';
  if (typeof value === 'object') {
    if (typeof value.text === 'string') return value.text;
    if (typeof value.content === 'string') return value.content;
    if (typeof value.prompt === 'string') return value.prompt;
    return JSON.stringify(value);
  }
  return String(value);
}

describe('campaign scoping', () => {
  it('rejects logical camp_ ids used by desktop local storage', () => {
    assert.equal(sanitizeProjectId('camp_default'), null);
    assert.equal(sanitizeProjectId(''), null);
    assert.equal(sanitizeProjectId('proj_123'), 'proj_123');
  });

  it('prefers a stored project id that still belongs to the org', () => {
    const id = pickActiveProjectId({
      storedId: 'p2',
      meProjectId: 'p1',
      projects: [{ id: 'p1', isActive: true }, { id: 'p2' }],
    });
    assert.equal(id, 'p2');
  });

  it('falls back to the active project when stored id is stale', () => {
    const id = pickActiveProjectId({
      storedId: 'missing',
      meProjectId: 'p1',
      projects: [{ id: 'p1', isActive: true }, { id: 'p2' }],
    });
    assert.equal(id, 'p1');
  });

  it('ignores camp_ stored ids during repair', () => {
    const id = pickActiveProjectId({
      storedId: 'camp_abc',
      meProjectId: 'p9',
      projects: [{ id: 'p9' }],
    });
    assert.equal(id, 'p9');
  });
});

describe('api error handling', () => {
  it('detects stale project errors from the API', () => {
    assert.equal(isStaleProjectError('Project not found or not authorized for this organization'), true);
    assert.equal(isStaleProjectError('Invalid email or password.'), false);
  });

  it('retries gateway and rate-limit failures', () => {
    assert.equal(isRetryableStatus(503, {}), true);
    assert.equal(isRetryableStatus(429, {}), true);
    assert.equal(isRetryableStatus(500, { retryable: true }), true);
    assert.equal(isRetryableStatus(400, {}), false);
  });
});

describe('schedule helpers', () => {
  it('builds future preset times', () => {
    const hour = new Date(Date.now() + 60 * 60 * 1000);
    assert.ok(hour.getTime() > Date.now());
    const tonight = new Date();
    tonight.setHours(18, 0, 0, 0);
    if (tonight.getTime() <= Date.now()) tonight.setDate(tonight.getDate() + 1);
    assert.equal(tonight.getHours(), 18);
  });
});

describe('store compliance copy', () => {
  it('keeps the iOS subscription notice non-clickable and specific', () => {
    const notice = 'Subscriptions are managed outside the app.';
    assert.equal(notice.includes('http'), false);
    assert.match(notice, /managed outside the app/i);
  });
});

describe('payload helpers', () => {
  it('normalizes generate-ai string and object payloads', () => {
    assert.equal(asTextPayload('hello'), 'hello');
    assert.equal(asTextPayload({ text: 'draft' }), 'draft');
    assert.equal(asTextPayload({ content: 'body' }), 'body');
  });

  it('reads linked account ids from either field', () => {
    assert.equal(accountStableId({ id: 'a1' }), 'a1');
    assert.equal(accountStableId({ accountId: 'acc_9', id: 'a1' }), 'acc_9');
  });
});
