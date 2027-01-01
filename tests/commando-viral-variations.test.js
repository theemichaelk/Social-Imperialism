'use strict';
const H = require('./helpers/commando-test-helpers');
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const vd = require('../packages/core/src/commando/viralDeconstructor');
const L = vd.layerDecomposer;
const store = vd.deconstructorStore;
const ledger = require('../packages/core/src/commando/dedupLedger');

function pngBase64() {
  return L.encodePngRgb(60, 75, L.createCanvas(60, 75, '#123456').data).toString('base64');
}

test('default 35 variations: slots, hooks, part variety, uniqueness, size, captions, sheets, draft handoff', async () => {
  const scope = H.scope('var');
  const started = await vd.pipeline.startJob(scope, { kind: 'upload', mimeType: 'image/png', bytesBase64: pngBase64(), captionText: 'Fill in the blank: morning ____' });
  const kitId = started.kit.kitId;
  const gen = vd.pipeline.generateVariations(scope, kitId, {});
  assert.equal(gen.variations.length, 35);
  for (const item of gen.variations) {
    assert.match(item.file, /^(mon|tue|wed|thu|fri|sat|sun)-(0600|1000|1400|1900|2200)-[a-z0-9]+\.png$/);
  }
  for (let i = 1; i < gen.variations.length; i++) {
    assert.notEqual(gen.variations[i].hook, gen.variations[i - 1].hook);
    const a = gen.variations[i - 1].parts;
    const b = gen.variations[i].parts;
    let diff = 0;
    if (a.words !== b.words) diff++;
    if (a.background !== b.background) diff++;
    if (a.character !== b.character) diff++;
    assert.ok(diff >= 2, 'parts changed ' + diff);
  }
  const captions = gen.variations.map((x) => x.caption);
  assert.equal(new Set(captions).size, captions.length);
  const kit = store.getKit(scope, kitId);
  const sourceText = kit.source.caption || '';
  for (let i = 0; i < gen.variations.length; i++) {
    if (sourceText) assert.ok(ledger.similarity(gen.variations[i].text, sourceText) < 0.72);
    for (let j = i + 1; j < gen.variations.length; j++) {
      assert.ok(ledger.similarity(gen.variations[i].text, gen.variations[j].text) < 0.72);
    }
  }
  const dir = store.kitDir(scope, kitId);
  const first = gen.variations[0];
  const png = fs.readFileSync(path.join(dir, kit.batchFolderName, first.file));
  const info = L.readPngInfo(png);
  assert.equal(info.width, 1080);
  assert.equal(info.height, 1350);
  assert.equal(info.colorType, 2);
  assert.equal(gen.contactSheets.length, 7);
  const hand = vd.pipeline.handoff(scope, kitId, { to: ['library', 'scheduler'] });
  assert.equal(hand.draftOnly, true);
  assert.equal(hand.published, false);
  assert.equal(hand.scheduled, false);
  assert.ok(hand.drafts.every((d) => d.status === 'draft' && d.published === false));
});
