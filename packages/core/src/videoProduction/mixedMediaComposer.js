/**
 * Anti-slideshow mixed-media recipes. 4-in-4 diversity, distinct split/PiP assets.
 */
const TREATMENTS = ['video_broll', 'popout_card', 'pip_overlay', 'split_screen'];

function pickUniqueMixedMediaRecipe(sceneCount = 4, seed = Date.now()) {
  const n = Math.max(4, sceneCount);
  const recipe = [];
  for (let i = 0; i < n; i += 1) {
    recipe.push(TREATMENTS[(i + seed) % TREATMENTS.length]);
  }
  const unique = new Set(recipe.slice(0, 4));
  if (unique.size < 4) {
    return TREATMENTS.slice();
  }
  return recipe;
}

function assertDistinctSecondary(primary, secondary) {
  if (!primary || !secondary) return false;
  const a = primary.localPath || primary.id || primary.url;
  const b = secondary.localPath || secondary.id || secondary.url;
  return !!a && !!b && a !== b;
}

function compositionNotes(aspectRatio) {
  if (aspectRatio === '16:9') {
    return {
      split: 'hstack',
      captionY: 'h-138',
      title: 'compact lower-left ribbon',
      faceSafe: true,
    };
  }
  return {
    split: 'vstack',
    captionY: 'h-220',
    title: 'upper card, lower-third captions',
    faceSafe: true,
  };
}

module.exports = {
  TREATMENTS,
  pickUniqueMixedMediaRecipe,
  assertDistinctSecondary,
  compositionNotes,
};
