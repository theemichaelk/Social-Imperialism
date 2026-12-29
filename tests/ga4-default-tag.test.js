const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const service = require('../apps/desktop/services/siteTrackingSettings');

const keys = ['PLATFORM_GA4_MEASUREMENT_ID', 'GA4_MEASUREMENT_ID', 'NEXT_PUBLIC_GA4_ID'];
const saved = Object.fromEntries(keys.map((k) => [k, process.env[k]]));

test.beforeEach(() => { for (const k of keys) delete process.env[k]; });
test.after(() => {
  for (const k of keys) {
    if (saved[k] === undefined) delete process.env[k];
    else process.env[k] = saved[k];
  }
});

function store() {
  const data = new Map();
  return { getItem: (k) => data.get(k) || null, setItem: (k, v) => data.set(k, v) };
}

test('unconfigured Social Imperialism uses the platform GA4 tag', () => {
  for (const route of ['/', '/dashboard', '/login', '/blog']) {
    const payload = service.getPublicSiteTrackingPayload(service.emptySettings(), route);
    assert.equal(payload.ga4MeasurementId, 'G-PHQRD7HEVV');
    assert.equal(payload.ga4Disabled, false);
  }
});

test('saved settings and environment variables override the default', () => {
  process.env.NEXT_PUBLIC_GA4_ID = 'G-PUBLIC123';
  assert.equal(service.getPublicSiteTrackingPayload(service.emptySettings()).ga4MeasurementId, 'G-PUBLIC123');
  process.env.GA4_MEASUREMENT_ID = 'G-SECOND123';
  assert.equal(service.getPublicSiteTrackingPayload(service.emptySettings()).ga4MeasurementId, 'G-SECOND123');
  process.env.PLATFORM_GA4_MEASUREMENT_ID = 'G-FIRST123';
  assert.equal(service.getPublicSiteTrackingPayload(service.emptySettings()).ga4MeasurementId, 'G-FIRST123');
  const s = { ...service.emptySettings(), ga4MeasurementId: 'G-CUSTOM123', ga4Enabled: true };
  assert.equal(service.getPublicSiteTrackingPayload(s).ga4MeasurementId, 'G-CUSTOM123');
});

test('admin can disable and re-enable GA4, and unrelated saves keep the default', () => {
  const db = store();
  let result = service.saveSiteTrackingSettings(db, service.emptySettings()).settings;
  assert.equal(service.getPublicSiteTrackingPayload(result).ga4MeasurementId, 'G-PHQRD7HEVV');

  result = service.saveSiteTrackingSettings(db, { ...result, ga4Enabled: false, ga4DisabledByAdmin: true }).settings;
  let payload = service.getPublicSiteTrackingPayload(result);
  assert.equal(payload.ga4MeasurementId, '');
  assert.equal(payload.ga4Disabled, true);

  result = service.saveSiteTrackingSettings(db, { globalHeaderHtml: '<!-- unrelated -->' }).settings;
  assert.equal(service.getPublicSiteTrackingPayload(result).ga4MeasurementId, '');

  result = service.saveSiteTrackingSettings(db, { ...result, ga4Enabled: true, ga4DisabledByAdmin: false }).settings;
  payload = service.getPublicSiteTrackingPayload(result);
  assert.equal(payload.ga4MeasurementId, 'G-PHQRD7HEVV');

  const legacy = { ...service.emptySettings(), ga4MeasurementId: 'G-CUSTOM123', ga4Enabled: false };
  assert.equal(service.getPublicSiteTrackingPayload(legacy).ga4MeasurementId, '');
});

test('web resolver and renderer use one GA4 tag and preserve crawler paths', (t) => {
  let ts;
  try {
    ts = require('typescript');
  } catch {
    t.skip('TypeScript is not installed');
    return;
  }
  const vm = require('node:vm');
  const root = path.join(__dirname, '..');
  function load(rel, modules = {}) {
    const source = fs.readFileSync(path.join(root, rel), 'utf8');
    const { outputText } = ts.transpileModule(source, {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, jsx: ts.JsxEmit.ReactJSX },
    });
    const module = { exports: {} };
    vm.runInNewContext(outputText, {
      module, exports: module.exports, process, encodeURIComponent,
      require: (name) => {
        if (name in modules) return modules[name];
        throw new Error('Unexpected module: ' + name);
      },
    });
    return module.exports;
  }
  const tracking = load('apps/web/src/lib/siteTracking.ts');
  assert.equal(tracking.resolveSiteGa4Id(null), 'G-PHQRD7HEVV');
  assert.equal(tracking.resolveSiteGa4Id({ ga4MeasurementId: '', updatedAt: null }), 'G-PHQRD7HEVV');
  assert.equal(tracking.resolveSiteGa4Id({ ga4MeasurementId: '', ga4Disabled: true, updatedAt: 'x' }), '');
  assert.equal(tracking.resolveSiteGa4Id({ ga4MeasurementId: 'G-CUSTOM123', updatedAt: 'x' }), 'G-CUSTOM123');

  const React = { createElement: (type, props, ...children) => ({ type, props, children }), Fragment: 'fragment' };
  const jsx = (type, props, key) => ({ type, props, children: props ? [props.children] : [] });
  const render = load('apps/web/src/lib/siteTrackingRender.tsx', {
    'react/jsx-runtime': { jsx, jsxs: jsx, Fragment: 'fragment' },
  });
  const tree = render.TrackingHeadTags({ tracking: tracking.emptyPublicSiteTracking('/') });
  const found = [];
  (function walk(n) {
    if (Array.isArray(n)) return n.forEach(walk);
    if (!n || typeof n !== 'object') return;
    if (n.type === 'script') found.push(n.props);
    if (typeof n.type === 'function') walk(n.type(n.props));
    walk(n.children);
  })(tree);
  assert.equal(found.filter((p) => p && p.id === 'si-ga4-loader').length, 1);
  assert.equal(found.filter((p) => p && p.id === 'si-ga4-config').length, 1);

  const { isPublicPath } = load('apps/web/src/lib/publicPaths.ts');
  for (const p of ['/feed.xml', '/rss', '/sitemap.xml']) assert.equal(isPublicPath(p), true);
});
