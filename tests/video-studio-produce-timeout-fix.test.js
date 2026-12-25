const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const REPO = path.resolve(__dirname, '..');

test('imperialLabStepsApi supports async /video/produce-mode jobs and status polling', () => {
  const apiPath = path.join(REPO, 'apps/api/src/routes/imperialLabStepsApi.js');
  const src = fs.readFileSync(apiPath, 'utf8');
  assert.ok(src.includes("router.post('/video/produce-mode'"), 'must expose POST /video/produce-mode');
  assert.ok(src.includes("router.get('/video/produce-mode/jobs/:jobId'"), 'must expose GET /video/produce-mode/jobs/:jobId');
  assert.ok(src.includes('return res.status(202).json('), 'async mode must return 202 Accepted immediately');
  assert.ok(src.includes('PRODUCE_MODE_JOBS'), 'must track produce-mode jobs');
  assert.ok(src.includes('module.exports.runProduceModeJob = runProduceModeJob;'), 'must export runProduceModeJob');
});

test('StudioHomeSection uses async job polling for all /video/produce-mode flows', () => {
  const homePath = path.join(REPO, 'apps/web/src/components/dashboard/StudioHomeSection.tsx');
  const src = fs.readFileSync(homePath, 'utf8');
  assert.ok(src.includes('produceVideoWithPolling'), 'must define produceVideoWithPolling');
  assert.ok(src.includes('async: true'), 'must request async mode from /video/produce-mode');
  assert.ok(src.includes("'/video/produce-mode/jobs/'"), 'must poll /video/produce-mode/jobs/:jobId');
  const pollingCalls = src.match(/produceVideoWithPolling</g) || [];
  assert.equal(pollingCalls.length, 4, 'all 4 StudioHomeSection produce-mode handlers must use produceVideoWithPolling');
});

test('imperialVideoLabEngine uses -filter_script:v and resilient FFmpeg timeouts for 75-180s videos', () => {
  const engPath = path.join(REPO, 'packages/core/src/imperialVideoLabEngine.js');
  const src = fs.readFileSync(engPath, 'utf8');
  assert.ok(src.includes("'-filter_script:v', filterScriptPath"), 'must pass long videoFilter via -filter_script:v to avoid ENAMETOOLONG');
  assert.ok(src.includes('function runFfmpeg(bin, args, cwd, timeoutMs = 180000)'), 'default runFfmpeg timeout must be >= 180s');
  assert.ok(src.includes('const renderTimeoutMs = Math.max(240000, Math.round(duration * 3000));'), 'main render timeout must scale with duration');
});

test('Elastic Beanstalk nginx timeout config aligns with ALB 300s idle timeout', () => {
  const confPath = path.join(REPO, '.platform/nginx/conf.d/timeouts.conf');
  assert.ok(fs.existsSync(confPath), '.platform/nginx/conf.d/timeouts.conf must exist');
  const src = fs.readFileSync(confPath, 'utf8');
  assert.ok(src.includes('proxy_read_timeout 300s;'), 'nginx proxy_read_timeout must be 300s');
  assert.ok(src.includes('proxy_send_timeout 300s;'), 'nginx proxy_send_timeout must be 300s');
});

