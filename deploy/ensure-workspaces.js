/**
 * Ensures npm workspace junctions exist in node_modules (OneDrive sync can strip junctions).
 * Safe, idempotent, zero-network.
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const WORKSPACES = [
  ['node_modules/@si/db', 'packages/db'],
  ['node_modules/@si/core', 'packages/core'],
  ['node_modules/@si/api', 'apps/api'],
  ['node_modules/@si/web', 'apps/web'],
  ['node_modules/@si/worker', 'apps/worker'],
  ['node_modules/desktop', 'apps/desktop'],
];

let repaired = 0;
for (const [linkRel, targetRel] of WORKSPACES) {
  const linkPath = path.join(ROOT, linkRel);
  const targetPath = path.join(ROOT, targetRel);
  if (!fs.existsSync(targetPath)) continue;
  if (fs.existsSync(path.join(linkPath, 'package.json'))) continue;

  fs.mkdirSync(path.dirname(linkPath), { recursive: true });
  try {
    if (fs.existsSync(linkPath)) fs.rmSync(linkPath, { recursive: true, force: true });
  } catch { /* ignore */ }
  fs.symlinkSync(targetPath, linkPath, 'junction');
  repaired += 1;
  console.log(`[workspaces] linked ${linkRel} -> ${targetRel}`);
}

if (!repaired) {
  console.log('[workspaces] all workspace links OK');
}
