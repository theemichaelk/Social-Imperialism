/**
 * Syncs Social Imperialism .md guidebook files into the dedicated Pinecone Assistant
 * ("social-imperialism-brain") with hash-based incremental updates.
 *
 * Usage:
 *   node deploy/sync-pinecone-brain.js
 *   node deploy/sync-pinecone-brain.js --dry-run
 *   node deploy/sync-pinecone-brain.js --force
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const ROOT = path.resolve(__dirname, '..');
require('dotenv').config({ path: path.join(ROOT, 'apps/api/.env') });

const API_KEY = process.env.PINECONE_API_KEY || '';
const ASSISTANT_NAME = process.env.PINECONE_ASSISTANT_NAME || 'social-imperialism-brain';
const CONTROL_BASE = 'https://api.pinecone.io/assistant';
const DRY_RUN = process.argv.includes('--dry-run');
const FORCE = process.argv.includes('--force');

const ROOT_DOCS = [
  'PRD.md',
  'CLAUDE.md',
  'MEMORY.md',
  'SKILLS.md',
  'SAAS_README.md',
  'API_REFERENCE.md',
  'OAUTH_INTEGRATION_GUIDE.md',
];

const SCAN_DIRS = ['brain', 'docs', 'memory', '.agents/skills'];

function collectMarkdownFiles() {
  const files = [];
  for (const name of ROOT_DOCS) {
    const full = path.join(ROOT, name);
    if (fs.existsSync(full)) files.push(full);
  }
  function walk(dir) {
    if (!fs.existsSync(dir)) return;
    for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
      if (ent.name === 'node_modules' || ent.name === '.git') continue;
      const full = path.join(dir, ent.name);
      if (ent.isDirectory()) walk(full);
      else if (ent.name.endsWith('.md')) files.push(full);
    }
  }
  for (const d of SCAN_DIRS) walk(path.join(ROOT, d));
  return files;
}

function sha256(buf) {
  return crypto.createHash('sha256').update(buf).digest('hex');
}

function remoteNameFor(fullPath) {
  const rel = path.relative(ROOT, fullPath).replace(/\\/g, '/');
  return rel.replace(/\//g, '__');
}

async function apiJson(url, opts = {}) {
  const res = await fetch(url, {
    ...opts,
    headers: {
      'Api-Key': API_KEY,
      'X-Pinecone-API-Version': '2025-04',
      ...(opts.headers || {}),
    },
  });
  const text = await res.text();
  let json = null;
  try { json = JSON.parse(text); } catch { /* ignore */ }
  if (!res.ok) {
    throw new Error(`${res.status} ${res.statusText}: ${text.slice(0, 300)}`);
  }
  return json;
}

async function waitForAssistantReady() {
  for (let i = 0; i < 30; i++) {
    const info = await apiJson(`${CONTROL_BASE}/assistants/${encodeURIComponent(ASSISTANT_NAME)}`);
    if (info?.status === 'Ready') return info;
    console.log(`[pinecone-sync] waiting for assistant "${ASSISTANT_NAME}" (status=${info?.status})...`);
    await new Promise((r) => setTimeout(r, 2000));
  }
  throw new Error(`Assistant "${ASSISTANT_NAME}" did not become Ready in time`);
}

async function listRemoteFiles(dataHost) {
  const res = await apiJson(`${dataHost}/assistant/files/${encodeURIComponent(ASSISTANT_NAME)}`);
  return Array.isArray(res?.files) ? res.files : [];
}

async function deleteRemoteFile(dataHost, fileId) {
  await apiJson(`${dataHost}/assistant/files/${encodeURIComponent(ASSISTANT_NAME)}/${encodeURIComponent(fileId)}`, {
    method: 'DELETE',
  });
}

async function uploadRemoteFile(dataHost, remoteName, contentBuf, relPath, hash, attempt = 0) {
  const form = new FormData();
  const blob = new Blob([contentBuf], { type: 'text/markdown' });
  form.append('file', blob, remoteName);
  const metadata = encodeURIComponent(JSON.stringify({ source_path: relPath, sha256: hash, project: 'social-imperialism' }));
  const url = `${dataHost}/assistant/files/${encodeURIComponent(ASSISTANT_NAME)}?metadata=${metadata}`;
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      'Api-Key': API_KEY,
      'X-Pinecone-API-Version': '2025-04',
    },
    body: form,
  });
  const text = await res.text();
  if (res.status === 429 && attempt < 4) {
    await new Promise((r) => setTimeout(r, 1500 * (attempt + 1)));
    return uploadRemoteFile(dataHost, remoteName, contentBuf, relPath, hash, attempt + 1);
  }
  if (!res.ok) {
    throw new Error(`Upload ${remoteName} failed (${res.status}): ${text.slice(0, 300)}`);
  }
  await new Promise((r) => setTimeout(r, 250));
  return JSON.parse(text);
}

async function main() {
  if (!API_KEY) {
    console.error('[pinecone-sync] PINECONE_API_KEY is missing in apps/api/.env');
    process.exit(1);
  }

  const info = await waitForAssistantReady();
  const dataHost = (info.host || 'https://prod-1-data.ke.pinecone.io').replace(/\/$/, '');
  const localFiles = collectMarkdownFiles();
  const remoteFiles = await listRemoteFiles(dataHost);
  const remoteByName = new Map(remoteFiles.map((f) => [f.name, f]));

  console.log(`[pinecone-sync] Assistant: ${ASSISTANT_NAME} (${dataHost})`);
  console.log(`[pinecone-sync] Local .md files: ${localFiles.length} | Remote files: ${remoteFiles.length}`);

  let uploaded = 0;
  let skipped = 0;
  let failed = 0;

  for (const full of localFiles) {
    const rel = path.relative(ROOT, full).replace(/\\/g, '/');
    const remoteName = remoteNameFor(full);
    const buf = fs.readFileSync(full);
    if (!buf.length) { skipped += 1; continue; }
    const hash = sha256(buf);
    const existing = remoteByName.get(remoteName);

    if (existing && !FORCE && existing.metadata?.sha256 === hash) {
      skipped += 1;
      continue;
    }

    if (DRY_RUN) {
      console.log(`  [dry-run] ${existing ? 'UPDATE' : 'UPLOAD'} ${rel} -> ${remoteName}`);
      uploaded += 1;
      continue;
    }

    try {
      if (existing?.id) {
        await deleteRemoteFile(dataHost, existing.id);
      }
      await uploadRemoteFile(dataHost, remoteName, buf, rel, hash);
      uploaded += 1;
      console.log(`  ✓ ${existing ? 'updated' : 'uploaded'} ${rel}`);
    } catch (e) {
      failed += 1;
      console.error(`  ✗ ${rel}: ${e.message}`);
    }
  }

  console.log(`[pinecone-sync] Done — uploaded=${uploaded}, unchanged=${skipped}, failed=${failed}`);
  if (failed > 0) process.exit(1);
}

main().catch((e) => {
  console.error('[pinecone-sync]', e.message);
  process.exit(1);
});
