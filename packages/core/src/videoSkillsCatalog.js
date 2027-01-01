'use strict';

/**
 * White-labeled Video Skills Catalog loader.
 * Serves the 22 numbered production skill docs + SKILL.md index from docs/video-skills/.
 */
const fs = require('fs');
const path = require('path');

const SKILLS_DIR = path.resolve(__dirname, '..', '..', '..', 'docs', 'video-skills');
const SLUG_RE = /^[a-z0-9][a-z0-9-]{0,80}$/;
const BANNED_RE = /mymarky|\bmarky\b|jupitrr|postsnagg|jarvee|\bnexus\b|animistry|antigravity|\bagy\b|gemini|\bveo\b|\bgrok\b|\bfal\b|kie\.ai|kieai|openrouter/gi;

function sanitizeSkillText(text) {
  return String(text || '').replace(BANNED_RE, 'Imperial Studio');
}

function classifySkillCategory(num, slug) {
  if (num <= 6) return 'foundation';
  if (/documentary|doc|bible|ocean/.test(slug)) return 'documentary';
  if (/cartoon|fable|felt|clay|paper|stickman/.test(slug)) return 'animation';
  if (/car|vehicle|stunt|physics/.test(slug)) return 'action-physics';
  return 'editorial-motion';
}

function extractTitle(markdown, fallbackSlug) {
  const m = String(markdown || '').match(/^#\s+(.+)$/m);
  if (m && m[1]) return sanitizeSkillText(m[1].trim()).slice(0, 140);
  return fallbackSlug.replace(/^\d+-/, '').replace(/-/g, ' ');
}

function extractSummary(markdown) {
  const fence = String.fromCharCode(96).repeat(3);
  const lines = String(markdown || '').split(/\r?\n/);
  for (const raw of lines) {
    const line = raw.trim();
    if (!line || line.startsWith('#') || line.startsWith('---') || line.startsWith('|') || line.startsWith(fence)) continue;
    return sanitizeSkillText(line.replace(/^[-*>]+\s*/, '')).slice(0, 240);
  }
  return 'White-labeled Imperial Video Studio production skill.';
}

let cachedIndex = null;

function loadSkillsIndex(forceReload = false) {
  if (cachedIndex && !forceReload) return cachedIndex;
  if (!fs.existsSync(SKILLS_DIR)) return [];
  const files = fs.readdirSync(SKILLS_DIR)
    .filter((f) => /^\d{2}-[a-z0-9-]+\.md$/i.test(f))
    .sort();

  cachedIndex = files.map((file) => {
    const slug = file.replace(/\.md$/i, '').toLowerCase();
    const num = parseInt(slug.slice(0, 2), 10) || 0;
    const fullPath = path.join(SKILLS_DIR, file);
    const content = sanitizeSkillText(fs.readFileSync(fullPath, 'utf8'));
    return {
      number: num,
      slug,
      file,
      title: extractTitle(content, slug),
      summary: extractSummary(content),
      category: classifySkillCategory(num, slug),
      bytes: Buffer.byteLength(content, 'utf8'),
    };
  });
  return cachedIndex;
}

function listVideoSkills({ category, search } = {}) {
  let items = loadSkillsIndex();
  if (category && String(category).trim() && category !== 'all') {
    const cat = String(category).trim().toLowerCase();
    items = items.filter((s) => s.category === cat);
  }
  if (search && String(search).trim()) {
    const q = String(search).trim().toLowerCase();
    items = items.filter((s) =>
      s.slug.includes(q) ||
      s.title.toLowerCase().includes(q) ||
      s.summary.toLowerCase().includes(q)
    );
  }
  const categories = ['foundation', 'documentary', 'animation', 'action-physics', 'editorial-motion'];
  return { skills: items, total: items.length, categories };
}

function getVideoSkill(slug) {
  const clean = String(slug || '').trim().toLowerCase().replace(/\.md$/i, '');
  if (!SLUG_RE.test(clean)) return null;
  const entry = loadSkillsIndex().find((s) => s.slug === clean);
  if (!entry) return null;
  const fullPath = path.join(SKILLS_DIR, entry.file);
  if (!fullPath.startsWith(SKILLS_DIR + path.sep)) return null;
  const content = sanitizeSkillText(fs.readFileSync(fullPath, 'utf8'));
  return { ...entry, content };
}

function getVideoSkillPromptPreset(slug) {
  const skill = getVideoSkill(slug);
  if (!skill) return null;
  return {
    slug: skill.slug,
    title: skill.title,
    category: skill.category,
    promptPreset: [
      'Apply Imperial Video Studio skill "' + skill.title + '" (' + skill.slug + ').',
      'Summary: ' + skill.summary,
      'Follow platform compliance, brand palette/font continuity, hook-first pacing, and 100% original scene composition.',
    ].join('\n'),
  };
}

module.exports = {
  SKILLS_DIR,
  listVideoSkills,
  getVideoSkill,
  getVideoSkillPromptPreset,
  sanitizeSkillText,
};
