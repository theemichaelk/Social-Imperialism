'use strict';

/**
 * Living .md & Docs Indexer.
 * Scans brain/, docs/, .agents/skills/, memory/, and root .md files,
 * computes SHA-256 content hashes, chunks by H2/H3 headings, and serves
 * instant local BM25/keyword search (zero external dependency fallback).
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const DEFAULT_REPO_ROOT = path.resolve(__dirname, '../../../..');

const ROOT_DOCS = [
  'AGENTS.md',
  'CLAUDE.md',
  'MEMORY.md',
  'PRD.md',
  'SKILLS.md',
  'API_REFERENCE.md',
  'OAUTH_INTEGRATION_GUIDE.md',
  'SAAS_README.md',
];

const SCAN_DIRS = ['brain', 'docs', '.agents/skills', 'memory'];

function walkMarkdownFiles(dirPath, rootDir, out = []) {
  if (!fs.existsSync(dirPath)) return out;
  let entries;
  try {
    entries = fs.readdirSync(dirPath, { withFileTypes: true });
  } catch (_) {
    return out;
  }
  for (const entry of entries) {
    if (entry.name.startsWith('.git') || entry.name === 'node_modules') continue;
    const full = path.join(dirPath, entry.name);
    if (entry.isDirectory()) {
      walkMarkdownFiles(full, rootDir, out);
    } else if (entry.isFile() && entry.name.toLowerCase().endsWith('.md')) {
      out.push(path.relative(rootDir, full).replace(/\\/g, '/'));
    }
  }
  return out;
}

function tokenize(text) {
  return String(text || '')
    .toLowerCase()
    .replace(/[^a-z0-9_\s-]+/g, ' ')
    .split(/\s+/)
    .filter((t) => t.length >= 2);
}

function chunkMarkdown(relFile, content, sha256) {
  const lines = String(content || '').split(/\r?\n/);
  const chunks = [];
  let heading = path.basename(relFile, '.md');
  let buf = [];

  const flush = () => {
    const body = buf.join('\n').trim();
    if (!body) return;
    const tokens = tokenize(heading + ' ' + body);
    const tf = Object.create(null);
    for (const t of tokens) tf[t] = (tf[t] || 0) + 1;
    chunks.push({
      id: `${relFile}#${chunks.length}`,
      file: relFile,
      heading,
      sha256,
      excerpt: body.slice(0, 360),
      length: tokens.length,
      tf,
    });
  };

  for (const line of lines) {
    const m = /^(#{1,3})\s+(.+)$/.exec(line);
    if (m) {
      flush();
      heading = m[2].trim();
      buf = [];
    } else {
      buf.push(line);
    }
  }
  flush();
  return chunks;
}

class KnowledgeIndex {
  constructor(options = {}) {
    this.repoRoot = path.resolve(options.repoRoot || DEFAULT_REPO_ROOT);
    this.fileHashes = new Map();
    this.chunks = [];
    this.df = Object.create(null);
    this.avgDocLen = 1;
    this.lastIndexedAt = null;
  }

  refresh() {
    const files = new Set();
    for (const rootFile of ROOT_DOCS) {
      const full = path.join(this.repoRoot, rootFile);
      if (fs.existsSync(full)) files.add(rootFile);
    }
    for (const sub of SCAN_DIRS) {
      const found = walkMarkdownFiles(path.join(this.repoRoot, sub), this.repoRoot, []);
      for (const rel of found) files.add(rel);
    }

    const sortedFiles = [...files].sort();
    const changedFiles = [];
    const nextHashes = new Map();
    const allChunks = [];

    for (const rel of sortedFiles) {
      const full = path.join(this.repoRoot, rel);
      let raw = '';
      try {
        raw = fs.readFileSync(full, 'utf8');
      } catch (_) {
        continue;
      }
      const sha256 = crypto.createHash('sha256').update(raw).digest('hex');
      nextHashes.set(rel, sha256);
      if (this.fileHashes.get(rel) !== sha256) {
        changedFiles.push(rel);
      }
      const fileChunks = chunkMarkdown(rel, raw, sha256);
      for (const c of fileChunks) allChunks.push(c);
    }

    // Build BM25 document frequency stats
    const df = Object.create(null);
    let totalLen = 0;
    for (const c of allChunks) {
      totalLen += c.length;
      for (const term of Object.keys(c.tf)) {
        df[term] = (df[term] || 0) + 1;
      }
    }

    this.fileHashes = nextHashes;
    this.chunks = allChunks;
    this.df = df;
    this.avgDocLen = allChunks.length > 0 ? totalLen / allChunks.length : 1;
    this.lastIndexedAt = new Date().toISOString();

    return {
      fileCount: nextHashes.size,
      chunkCount: allChunks.length,
      changedCount: changedFiles.length,
      changedFiles: changedFiles.slice(0, 30),
      lastIndexedAt: this.lastIndexedAt,
    };
  }

  getStatus() {
    if (!this.lastIndexedAt) this.refresh();
    return {
      fileCount: this.fileHashes.size,
      chunkCount: this.chunks.length,
      lastIndexedAt: this.lastIndexedAt,
    };
  }

  search(query, options = {}) {
    if (!this.lastIndexedAt) this.refresh();
    const qTokens = tokenize(query);
    if (qTokens.length === 0) return [];
    const limit = Math.min(Math.max(Number(options.limit) || 8, 1), 30);
    const N = Math.max(this.chunks.length, 1);
    const k1 = 1.5;
    const b = 0.75;

    const scored = [];
    for (const chunk of this.chunks) {
      let score = 0;
      for (const term of qTokens) {
        const tf = chunk.tf[term] || 0;
        if (!tf) continue;
        const df = this.df[term] || 1;
        const idf = Math.log(1 + (N - df + 0.5) / (df + 0.5));
        score += idf * ((tf * (k1 + 1)) / (tf + k1 * (1 - b + b * (chunk.length / this.avgDocLen))));
      }
      if (score > 0) {
        scored.push({
          id: chunk.id,
          file: chunk.file,
          heading: chunk.heading,
          sha256: chunk.sha256.slice(0, 12),
          excerpt: chunk.excerpt,
          score: Number(score.toFixed(4)),
        });
      }
    }

    scored.sort((a, b) => b.score - a.score);
    return scored.slice(0, limit);
  }
}

const defaultKnowledgeIndex = new KnowledgeIndex();

module.exports = {
  KnowledgeIndex,
  defaultKnowledgeIndex,
};
