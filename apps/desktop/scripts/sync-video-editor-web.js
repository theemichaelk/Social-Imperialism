#!/usr/bin/env node
'use strict';
/**
 * Keeps the Imperial Video Editor bundle in sync for both surfaces:
 *   Desktop: apps/desktop/video-editor/        (loaded via file:// by video-studio.html)
 *   Web:     apps/web/public/video-editor/     (served at /video-editor/index.html and embedded by /video-studio?tab=editor)
 *
 * The Vite build (base: './') writes relative asset paths, so one bundle works in both places.
 * Usage: npm run build:video-editor -w @si/desktop   (builds, then syncs)
 *        node apps/desktop/scripts/sync-video-editor-web.js   (sync only)
 */
const fs = require('node:fs');
const path = require('node:path');

const desktopDir = path.resolve(__dirname, '..');
const src = path.join(desktopDir, 'video-editor');
const dest = path.resolve(desktopDir, '..', 'web', 'public', 'video-editor');

function fail(msg) {
  console.error('[sync-video-editor-web] ' + msg);
  process.exit(1);
}

if (!fs.existsSync(path.join(src, 'index.html'))) fail('Desktop bundle missing: ' + src + ' (run the Vite build first)');

const html = fs.readFileSync(path.join(src, 'index.html'), 'utf8');
if (/(src|href)="\/assets\//.test(html)) fail('Bundle uses absolute /assets paths; vite base must be "./"');

fs.rmSync(dest, { recursive: true, force: true });
fs.mkdirSync(dest, { recursive: true });
fs.cpSync(src, dest, { recursive: true });

// Verify every asset referenced by index.html was copied and the trees match byte-for-byte.
const refs = [...html.matchAll(/(?:src|href)="\.\/([^"]+)"/g)].map((m) => m[1]);
for (const rel of refs) {
  if (!fs.existsSync(path.join(dest, rel))) fail('Missing synced asset: ' + rel);
}
function listFiles(dir, base = dir) {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...listFiles(full, base));
    else out.push(path.relative(base, full));
  }
  return out.sort();
}
const a = listFiles(src);
const b = listFiles(dest);
if (a.join('|') !== b.join('|')) fail('Synced file list differs from the desktop bundle');
for (const rel of a) {
  if (!fs.readFileSync(path.join(src, rel)).equals(fs.readFileSync(path.join(dest, rel)))) fail('Synced file differs: ' + rel);
}
console.log('[sync-video-editor-web] Synced ' + a.length + ' file(s) to apps/web/public/video-editor');
