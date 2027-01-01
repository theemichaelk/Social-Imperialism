'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {
  GENRE_MASTER_PROMPTS,
  getGenreMasterPrompt,
  listGenreMasterPrompts,
} = require('../packages/core/src/genrePromptLibrary');
const { resolveGenrePreset } = require('../packages/core/src/presetVideoDirector');

test('all 14 distilled Drive master prompts load cleanly and map to preset rules', () => {
  const list = listGenreMasterPrompts();
  assert.equal(list.length, 14);
  for (const entry of list) {
    assert.ok(entry.id && entry.sourceDocId && entry.directive && entry.visualBible);
    assert.ok(Array.isArray(entry.continuityChecklist) && entry.continuityChecklist.length > 0);
    assert.ok(!entry.visualBible.includes('data:image'), `No base64 bloat allowed in ${entry.id}`);
    const preset = resolveGenrePreset(entry.id);
    assert.equal(preset.id, entry.id, `Preset missing for ${entry.id}`);
  }
});

test('specialist rules preserve critical constraints', () => {
  const clay = getGenreMasterPrompt('clay_sculpting_asmr');
  assert.match(clay.audioRule, /NO BACKGROUND MUSIC/i);
  assert.equal(resolveGenrePreset('clay_sculpting_asmr').useMusic, false);

  const bible = getGenreMasterPrompt('bible_story_3d');
  assert.match(bible.visualBible, /3D animated/i);
  assert.equal(resolveGenrePreset('bible_story_3d').allowAiImage, true);

  assert.equal(getGenreMasterPrompt('nonexistent_genre'), null);
});

test('all 5 dossier skill rulebooks are committed under docs/skills/dossier', () => {
  const base = path.join(__dirname, '..', 'docs', 'skills', 'dossier');
  const expected = [
    'dossier-creative-toolkit',
    'dossier-pipeline',
    'dossier-script',
    'dossier-style',
    'dossier-voice-sync',
  ];
  for (const name of expected) {
    assert.ok(fs.existsSync(path.join(base, name, 'SKILL.md')), `Missing ${name}/SKILL.md`);
  }
});
