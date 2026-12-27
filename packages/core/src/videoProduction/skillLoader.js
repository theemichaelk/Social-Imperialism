/**
 * Runtime loader for Social Imperialism production skill rulebooks.
 */
const fs = require('fs');
const path = require('path');

const SKILL_FILES = [
  'SKILL.md',
  'universal-platform-compliance.md',
  'video-component-architecture.md',
  'format-blueprints-and-genres.md',
  'retention-diagnostics-and-cue-sheets.md',
  'media-routing-and-cost-optimization.md',
  'primary-aroll-strict-rule.md',
  'programmatic-explainer-engine.md',
  'motion-frames-engine.md',
  'stylized-3d-documentary-skill.md',
  'painterly-historical-documentary-skill.md',
  'dossier-documentary-studio-skill.md',
  'car-edit-director-skill.md',
  'template-animation-vfx-catalog.md',
  'motion-director-editorial-skill.md',
  'bible-story-3d-animation-skill.md',
  'cgi-physics-explainer-3d-skill.md',
  'nature-biology-cartoon-skill.md',
  'ocean-documentary-skill.md',
  'cinematic-v2v-remix-skill.md',
  'stickman-documentary-skill.md',
  'clay-sculpting-asmr-skill.md',
  'paper-cutout-fable-skill.md',
  'vehicle-stunt-physics-skill.md',
  'felt-tales-plush-skill.md',
];

function skillsDir() {
  const candidates = [
    path.join(__dirname, '../../../../docs/skills'),
    path.join(process.cwd(), 'docs/skills'),
  ];
  return candidates.find((d) => fs.existsSync(d)) || candidates[0];
}

function stemOf(id) {
  return String(id || '')
    .replace(/\.md$/i, '')
    .replace(/\\/g, '/')
    .split('/')
    .pop();
}

function listSkills() {
  const dir = skillsDir();
  return SKILL_FILES.map((file) => {
    const full = path.join(dir, file);
    const exists = fs.existsSync(full);
    const body = exists ? fs.readFileSync(full, 'utf8') : '';
    const title = (body.match(/^#\s+(.+)$/m) || [])[1] || file;
    return {
      id: file.replace(/\.md$/i, ''),
      file,
      title,
      exists,
      bytes: body.length,
    };
  });
}

function loadSkill(id) {
  const stem = stemOf(id);
  const file = SKILL_FILES.find((f) => f.replace(/\.md$/i, '').toLowerCase() === stem.toLowerCase() || f.toLowerCase() === `${stem.toLowerCase()}.md`);
  if (!file) return { success: false, error: `Unknown skill: ${id}` };
  const full = path.join(skillsDir(), file);
  if (!fs.existsSync(full)) return { success: false, error: `Missing skill file: ${file}` };
  const body = fs.readFileSync(full, 'utf8');
  return { success: true, id: file.replace(/\.md$/i, ''), file, body, title: (body.match(/^#\s+(.+)$/m) || [])[1] || file };
}

function loadAllSkills() {
  return SKILL_FILES.map((file) => loadSkill(file));
}

function buildSkillPromptContext(ids) {
  const wanted = Array.isArray(ids) && ids.length ? ids : ['SKILL', 'universal-platform-compliance', 'template-animation-vfx-catalog'];
  return wanted.map((id) => {
    const skill = loadSkill(id);
    return skill.success ? `## ${skill.title}\n${skill.body}` : '';
  }).filter(Boolean).join('\n\n');
}

function assertAllSkillsPresent() {
  const listed = listSkills();
  const missing = listed.filter((s) => !s.exists || s.bytes < 40);
  return {
    success: missing.length === 0 && listed.length === 25,
    count: listed.length,
    missing: missing.map((s) => s.file),
    skills: listed,
  };
}

module.exports = {
  SKILL_FILES,
  skillsDir,
  listSkills,
  loadSkill,
  loadAllSkills,
  buildSkillPromptContext,
  assertAllSkillsPresent,
};
