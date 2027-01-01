#!/usr/bin/env node
/**
 * CLI audit: map each sidebar HTML page → ipcRenderer.invoke channels → registered handlers.
 * Run: node scripts/audit-ipc.js
 */
const fs = require('fs');
const path = require('path');
const {
  NAV_SECTIONS,
  extractInvokeChannels,
} = require('../services/pageHealthCheck');

const ROOT = path.join(__dirname, '..');

function addMatches(src, set, re) {
  re.lastIndex = 0;
  let m;
  while ((m = re.exec(src)) !== null) set.add(m[1]);
}

function scanFile(file, set, patterns) {
  const src = fs.readFileSync(file, 'utf8');
  patterns.forEach((re) => addMatches(src, set, re));
}

function scanIndexHandlers() {
  const registered = new Set();
  const patterns = [
    /ipcMain\.handle\(\s*['"]([^'"]+)['"]/g,
    /handlers\[\s*['"]([^'"]+)['"]\s*\]\s*=/g,
    /\b(?:bind|wrap)\(\s*['"]([^'"]+)['"]/g,
  ];
  const files = [
    path.join(ROOT, 'index.js'),
    path.join(ROOT, 'registerParityHandlers.js'),
  ];
  const serviceDir = path.join(ROOT, 'services');
  fs.readdirSync(serviceDir).filter((f) => f.endsWith('.js')).forEach((file) => {
    files.push(path.join(serviceDir, file));
  });
  const coreDir = path.join(ROOT, '../../packages/core/src');
  fs.readdirSync(coreDir).filter((f) => f.endsWith('.js')).forEach((file) => {
    files.push(path.join(coreDir, file));
  });
  files.forEach((file) => {
    if (fs.existsSync(file)) scanFile(file, registered, patterns);
  });
  return registered;
}

function main() {
  const registered = scanIndexHandlers();
  let totalMissing = 0;

  console.log('Social Imperialism — Sidebar IPC Audit\n');

  NAV_SECTIONS.forEach((section) => {
    const htmlPath = path.join(ROOT, section.html);
    if (!fs.existsSync(htmlPath)) {
      console.log(`[BROKEN] ${section.label}: missing ${section.html}`);
      totalMissing += 1;
      return;
    }

    const channels = extractInvokeChannels(fs.readFileSync(htmlPath, 'utf8'));
    const missing = channels.filter((ch) => !registered.has(ch));

    const status = missing.length ? 'BROKEN' : 'OK';
    console.log(`[${status}] ${section.label} (${section.html}) — ${channels.length} invoke(s)`);
    if (missing.length) {
      missing.forEach((ch) => console.log(`    ✗ ${ch}`));
      totalMissing += missing.length;
    }
  });

  console.log(`\nRegistered handlers (static scan): ${registered.size}`);
  console.log(totalMissing === 0 ? '\nAll sidebar pages fully wired.' : `\n${totalMissing} missing handler(s) found.`);
  process.exit(totalMissing > 0 ? 1 : 0);
}

main();