/**
 * Video production regression: skills, compliance, formats, templates, FFmpeg laws, brand/secret scans.
 */
const fs = require('fs');
const path = require('path');
const assert = require('assert');

const ROOT = path.join(__dirname, '../..');
const {
  SKILL_FILES, listSkills, loadSkill, assertAllSkillsPresent,
} = require('../../packages/core/src/videoProduction/skillLoader');
const {
  evaluateCompliance, triageRetention, lockVoice, sanitizeChapterHeadline, FORMATS,
} = require('../../packages/core/src/videoProduction/videoRules');
const {
  normalizeFormatId, buildFormatPlan, buildFormatFilters,
} = require('../../packages/core/src/videoProduction/formatContentEngine');
const {
  CATALOG, CATEGORIES, VFX_PIPELINES, CAR_PRESETS, selectUniqueTemplateFormulaForVideo, vfxFilter,
} = require('../../packages/core/src/videoProduction/templateStudio');
const { pickUniqueMixedMediaRecipe, assertDistinctSecondary } = require('../../packages/core/src/videoProduction/mixedMediaComposer');
const { splitScreenFilter, zoompanFromStillArgs, lockedOffStillArgs, assertSafeFilterGraph } = require('../../packages/core/src/videoProduction/ffmpegSafety');
const { listGenreStudios, getGenreProfile } = require('../../packages/core/src/videoProduction/genreStudios');
const { planFeltTales, FELT_TALES_TOPIC_CATALOG } = require('../../packages/core/src/videoProduction/feltTalesEngine');
const { tagARollSegment, literalQuery } = require('../../packages/core/src/videoProduction/mediaRouter');
const { renderProduction } = require('../../packages/core/src/videoProduction/videoRenderer');
const { hasFfmpeg } = require('../../packages/core/src/videoProduction/ffmpegSafety');

let passed = 0;
function check(name, fn) {
  try {
    fn();
    passed += 1;
    console.log('OK ', name);
  } catch (e) {
    console.error('FAIL', name, e.message);
    process.exitCode = 1;
  }
}

async function checkAsync(name, fn) {
  try {
    await fn();
    passed += 1;
    console.log('OK ', name);
  } catch (e) {
    console.error('FAIL', name, e.message);
    process.exitCode = 1;
  }
}

function walk(dir, acc = []) {
  if (!fs.existsSync(dir)) return acc;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, acc);
    else acc.push(full);
  }
  return acc;
}

const memory = {
  data: {},
  getItem(k) { return this.data[k] || null; },
  setItem(k, v) { this.data[k] = String(v); },
};

(async () => {
  check('25 skill files listed', () => {
    assert.strictEqual(SKILL_FILES.length, 25);
    const ready = assertAllSkillsPresent();
    assert.strictEqual(ready.success, true, JSON.stringify(ready.missing));
    assert.strictEqual(listSkills().length, 25);
  });

  check('skills load by id or stem', () => {
    const a = loadSkill('SKILL');
    const b = loadSkill('felt-tales-plush-skill.md');
    assert.strictEqual(a.success, true);
    assert.strictEqual(b.success, true);
    assert.ok(a.body.includes('Twelve strict laws'));
  });

  check('watermark fails compliance', () => {
    const bad = evaluateCompliance({ watermark: true, durationSec: 30, aspectRatio: '9:16' });
    assert.strictEqual(bad.gatePassed, false);
    assert.strictEqual(bad.watermarkRejected, true);
  });

  check('clean project passes 7/7', () => {
    const good = evaluateCompliance({ durationSec: 30, aspectRatio: '9:16', lufs: -14, hookHoldSec: 3 });
    assert.strictEqual(good.passedCount, 7);
    assert.strictEqual(good.gatePassed, true);
  });

  check('retention triage strips cliff drop and terminal plunge', () => {
    const r = triageRetention('Hey guys, welcome back. Show the offer. Thanks for watching, like and subscribe.');
    assert.ok(!/hey guys/i.test(r.script));
    assert.ok(!/thanks for watching/i.test(r.script));
    assert.ok(r.script.toLowerCase().includes('show the offer'));
    assert.ok(!/^\./.test(r.script));
    assert.ok(!/\.\s*\./.test(r.script));
  });

  check('gender lock stays on matching voice pool', () => {
    const f = lockVoice({ presenterGender: 'female', store: memory });
    const m = lockVoice({ presenterGender: 'male', store: memory });
    assert.strictEqual(f.gender, 'female');
    assert.strictEqual(m.gender, 'male');
  });

  check('all 12 formats normalize and fill content', () => {
    const labels = ['Tier List', 'grid_cutout', 'B-roll Grid', 'green screen', "Do & Don't", '2 column', '3 column', 'logo list', 'this or that', 'popout card', 'split screen', 'long list'];
    assert.strictEqual(FORMATS.length, 12);
    for (const label of labels) {
      const id = normalizeFormatId(label);
      assert.ok(FORMATS.includes(id), label);
      const plan = buildFormatPlan({ format: id, topic: 'Bakery weekend orders', script: 'Preheat at dawn. Post the menu. Offer pickup slots. Thank regulars by name.' });
      assert.ok(plan.passages.length > 0);
      assert.ok(!plan.empty);
      const filters = buildFormatFilters(plan, { durationSec: 8 }).join(' ');
      assert.ok(filters.includes('Bakery') || filters.includes('Preheat') || filters.includes('menu') || filters.includes('pickup') || filters.includes('regulars') || filters.length > 20);
      assert.ok(!/BEAT 01|Visual Payoff|MASTER 9:16/i.test(filters));
    }
  });

  check('360+ templates, 21 categories, 12 VFX, 10 car presets', () => {
    assert.ok(CATALOG.length >= 360, String(CATALOG.length));
    assert.strictEqual(CATEGORIES.length, 21);
    assert.strictEqual(Object.keys(VFX_PIPELINES).length, 12);
    assert.strictEqual(CAR_PRESETS.length, 10);
    for (const id of Object.keys(VFX_PIPELINES)) assert.ok(vfxFilter(id).length > 8);
    const formula = selectUniqueTemplateFormulaForVideo({ topic: 'ocean', genre: 'documentary', count: 4 });
    assert.ok(formula.length >= 3 && formula.length <= 5);
    assert.strictEqual(new Set(formula.map((t) => t.id)).size, formula.length);
  });

  check('sanitizeChapterHeadline strips junk labels', () => {
    assert.ok(!/BEAT 01/i.test(sanitizeChapterHeadline('BEAT 01 — Bakery rush')));
    assert.ok(!/Visual Payoff/i.test(sanitizeChapterHeadline('Visual Payoff Pop-Out Card')));
  });

  check('FFmpeg laws: zoompan args, split yuv420p, no aevalsrc', () => {
    const zoom = zoompanFromStillArgs('/tmp/a.jpg', '/tmp/a.mp4', { durationSec: 2, aspectRatio: '9:16' });
    assert.ok(!zoom.includes('-loop'));
    const locked = lockedOffStillArgs('/tmp/a.jpg', '/tmp/b.mp4', { durationSec: 2 });
    assert.ok(locked.includes('-loop'));
    const split = splitScreenFilter('9:16');
    assert.ok(split.includes('format=yuv420p'));
    assert.ok(split.includes('vstack'));
    assertSafeFilterGraph(split);
    const wide = splitScreenFilter('16:9');
    assert.ok(wide.includes('hstack'));
  });

  check('mixed media 4-in-4 and distinct secondary', () => {
    const recipe = pickUniqueMixedMediaRecipe(4, 1);
    assert.strictEqual(new Set(recipe.slice(0, 4)).size, 4);
    assert.strictEqual(assertDistinctSecondary({ localPath: 'a' }, { localPath: 'b' }), true);
    assert.strictEqual(assertDistinctSecondary({ localPath: 'a' }, { localPath: 'a' }), false);
  });

  check('A-roll exclusion tags', () => {
    const tagged = tagARollSegment({ id: 's1' });
    assert.strictEqual(tagged.api, 'NONE_A_ROLL');
    assert.strictEqual(tagged.track_role, 'A_ROLL_AI_MANAGED');
    assert.ok(literalQuery('How a bakery doubled weekend orders').split(' ').length <= 4);
  });

  check('genre studios and clay noMusic', () => {
    const genres = listGenreStudios();
    assert.ok(genres.length >= 8);
    assert.strictEqual(getGenreProfile('clay_sculpting_asmr').noMusic, true);
    const ids = new Set(genres.map((g) => g.id));
    assert.strictEqual(ids.size, genres.length);
  });

  check('felt tales 10 topics and 12 shots', () => {
    assert.strictEqual(FELT_TALES_TOPIC_CATALOG.length, 10);
    assert.strictEqual(FELT_TALES_TOPIC_CATALOG.filter((t) => t.pillar === 'build').length, 6);
    const plan = planFeltTales('boot-cottage');
    assert.strictEqual(plan.shots.length, 12);
    assert.strictEqual(plan.fps, 24);
    assert.ok(plan.shots.every((s) => /24fps, no text overlay/.test(s.prompt)));
    assert.ok(plan.durationSec >= 30 && plan.durationSec <= 48);
  });

  check('brand leak scan on new production surfaces', () => {
    const banned = [/jupitrr/i, /levio/i, /heygen/i, /topview/i, /higgsfield/i, /animistry/i, /beamng/i];
    const files = [
      ...walk(path.join(ROOT, 'docs/skills')),
      ...walk(path.join(ROOT, 'packages/core/src/videoProduction')),
      path.join(ROOT, 'apps/web/src/components/VideoProductionHub.tsx'),
      path.join(ROOT, 'apps/web/src/components/VideoCreatorPanel.tsx'),
      path.join(ROOT, 'apps/web/src/components/VideoEditorPanel.tsx'),
      path.join(ROOT, 'docs/VIDEO_PRODUCTION_INTEGRATION_PLAN.md'),
    ];
    for (const file of files) {
      const text = fs.readFileSync(file, 'utf8');
      for (const re of banned) {
        assert.ok(!re.test(text), `${path.relative(ROOT, file)} leaked ${re}`);
      }
    }
  });

  check('secret leak scan on new production surfaces', () => {
    const secret = /(api[_-]?key|secret|token|password)\s*[:=]\s*['\"][A-Za-z0-9_\-]{12,}/i;
    const files = [
      ...walk(path.join(ROOT, 'docs/skills')),
      ...walk(path.join(ROOT, 'packages/core/src/videoProduction')),
    ];
    for (const file of files) {
      const text = fs.readFileSync(file, 'utf8');
      assert.ok(!secret.test(text), `${file} looks like it contains a secret`);
      assert.ok(!/sk-[A-Za-z0-9]{10,}/.test(text));
      assert.ok(!/xai-[A-Za-z0-9]{10,}/.test(text));
    }
  });

  if (hasFfmpeg()) {
    await checkAsync('end-to-end preview render produces mp4', async () => {
      const job = await renderProduction({
        topic: 'Neighborhood bakery weekend orders',
        script: 'Preheat at dawn. Post the menu. Offer pickup slots.',
        format: 'do_dont',
        genreId: 'explainer',
        preview: true,
        presenterGender: 'female',
      }, memory);
      assert.strictEqual(job.success, true, job.error);
      assert.ok(fs.existsSync(job.outputPath));
      assert.ok(fs.statSync(job.outputPath).size > 1000);
    });
  } else {
    console.log('SKIP end-to-end render (FFmpeg missing)');
  }

  console.log(`\n${passed} checks passed`);
  if (process.exitCode) process.exit(process.exitCode);
})();
