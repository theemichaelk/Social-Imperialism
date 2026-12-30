'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const root = path.join(__dirname, '..');
const web = path.join(root, 'apps/web');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const publicFile = (src) => path.join(web, 'public', src.replace(/^\//, ''));

function imageSize(file) {
  const b = fs.readFileSync(file);
  if (b.slice(0, 4).toString() === 'RIFF' && b.slice(8, 12).toString() === 'WEBP') {
    const chunk = b.slice(12, 16).toString();
    if (chunk === 'VP8 ') return { w: b.readUInt16LE(26) & 0x3fff, h: b.readUInt16LE(28) & 0x3fff };
    if (chunk === 'VP8L') {
      const bits = b.readUInt32LE(21);
      return { w: (bits & 0x3fff) + 1, h: ((bits >> 14) & 0x3fff) + 1 };
    }
    if (chunk === 'VP8X') return { w: 1 + b.readUIntLE(24, 3), h: 1 + b.readUIntLE(27, 3) };
  }
  if (b[0] === 0xff && b[1] === 0xd8) {
    let i = 2;
    while (i < b.length) {
      if (b[i] !== 0xff) { i += 1; continue; }
      const marker = b[i + 1];
      const len = b.readUInt16BE(i + 2);
      if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
        return { h: b.readUInt16BE(i + 5), w: b.readUInt16BE(i + 7) };
      }
      i += 2 + len;
    }
  }
  return null;
}

test('every studio-home "Start from a format" card has its own existing preview image', () => {
  const home = read('apps/web/src/components/dashboard/StudioHomeSection.tsx');
  const lib = read('apps/web/src/lib/formatPreviewImages.ts');
  const block = home.slice(home.indexOf('const FORMAT_TEMPLATES'), home.indexOf('const HERO_TABS'));
  const names = [...block.matchAll(/name: ['"](.+?)['"],/g)].map((m) => m[1]);
  const ids = [...block.matchAll(/previewId: '([^']+)'/g)].map((m) => m[1]);
  assert.equal(names.length, 14, 'studio home lists 14 format cards');
  assert.equal(ids.length, names.length, 'every format card declares a previewId');
  assert.equal(new Set(ids).size, ids.length, 'preview ids are unique');
  assert.ok(home.includes('videoFormatPreviewSrc(fmt.previewId)'), 'cards render their preview image');
  assert.ok(home.includes('<FormatPreviewImage'), 'cards use the shared preview image component');
  const known = [...lib.matchAll(/^  '([a-z0-9-]+)',$/gm)].map((m) => m[1]);
  const hashes = new Set();
  for (const id of ids) {
    assert.ok(known.includes(id), `preview id ${id} is registered in formatPreviewImages.ts`);
    const file = publicFile(`/formats/video-${id}.webp`);
    assert.ok(fs.existsSync(file), `missing preview file for ${id}: ${file}`);
    const size = fs.statSync(file).size;
    assert.ok(size > 5000, `${id} preview looks empty (${size} bytes)`);
    assert.ok(size <= 82 * 1024, `${id} preview is too heavy (${size} bytes)`);
    const dim = imageSize(file);
    assert.ok(dim && dim.w >= 480 && dim.w <= 800, `${id} preview width ${dim && dim.w}`);
    assert.ok(dim.h > dim.w, `${id} preview should be portrait`);
    hashes.add(crypto.createHash('md5').update(fs.readFileSync(file)).digest('hex'));
  }
  assert.equal(hashes.size, ids.length, 'each format card has a distinct preview image');
});

test('Design Studio and Create format galleries map every template id to an existing preview file', () => {
  const lib = read('apps/web/src/lib/formatPreviewImages.ts');
  const start = lib.indexOf('const FORMAT_PREVIEW_IMAGES');
  const mapBlock = lib.slice(start, lib.indexOf('};', start));
  const mapped = Object.fromEntries([...mapBlock.matchAll(/'?([\w-]+)'?:\s*'(\/formats\/[^']+)'/g)].map((m) => [m[1], m[2]]));
  const design = read('apps/web/src/components/studio/DesignCompositorWorkspace.tsx');
  const dStart = design.indexOf('BUILTIN_DESIGN_TEMPLATES: DesignTemplate[] = [');
  const designIds = [...design.slice(dStart, design.indexOf('type Asset')).matchAll(/id: '([^']+)'/g)].map((m) => m[1]);
  const imperial = read('apps/web/src/lib/imperialContentTemplates.ts');
  const iStart = imperial.indexOf('export const IMPERIAL_TEMPLATES');
  const imperialIds = [...imperial.slice(iStart, imperial.indexOf('export type GeneratedPost')).matchAll(/id: '([^']+)'/g)].map((m) => m[1]);
  assert.ok(designIds.length >= 5 && imperialIds.length >= 12, `found ${designIds.length} design and ${imperialIds.length} imperial ids`);
  for (const id of [...designIds, ...imperialIds]) {
    assert.ok(mapped[id], `format id ${id} has no preview mapping`);
    assert.ok(fs.existsSync(publicFile(mapped[id])), `missing preview file ${mapped[id]} for ${id}`);
  }
  const fallback = /FORMAT_PREVIEW_FALLBACK = '([^']+)'/.exec(lib)[1];
  assert.ok(fs.existsSync(publicFile(fallback)), 'fallback preview exists');
  for (const f of ['apps/desktop/design-studio.html', 'apps/desktop/content-hub.html']) {
    const html = read(f);
    for (const m of html.matchAll(/formats\/([\w-]+\.jpg)/g)) {
      assert.ok(fs.existsSync(path.join(root, 'apps/desktop/formats', m[1])), `${f} references missing ${m[1]}`);
    }
  }
});

test('format preview images lazy-load, reserve their aspect ratio, and fall back gracefully', () => {
  const comp = read('apps/web/src/components/FormatPreviewImage.tsx');
  assert.match(comp, /loading = 'lazy'/);
  assert.match(comp, /width=\{width\}/);
  assert.match(comp, /height=\{height\}/);
  assert.match(comp, /FORMAT_PREVIEW_FALLBACK/);
  assert.match(comp, /alt=\{formatPreviewAlt\(label\)\}/);
  const css = read('apps/web/src/components/dashboard/studio-home.css');
  assert.match(css, /\.si-sh-format-tile \{[\s\S]*?aspect-ratio: 9 \/ 13/);
  const gallery = read('apps/web/src/app/globals.css');
  assert.match(gallery, /\.si-format-preview \{[\s\S]*?aspect-ratio: 4 \/ 3/);
});
