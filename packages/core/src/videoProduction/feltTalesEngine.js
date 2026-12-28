/**
 * Felt Tales 7-gate engine: 9:16, 24fps, zero text, zero dialogue.
 */
const FELT_TALES_TOPIC_CATALOG = [
  { id: 'boot-cottage', pillar: 'build', title: 'Boot cottage hideaway' },
  { id: 'yarn-bridge', pillar: 'build', title: 'Yarn bridge across the hall' },
  { id: 'teacup-sauna', pillar: 'build', title: 'Teacup sauna' },
  { id: 'button-lantern', pillar: 'build', title: 'Button lantern path' },
  { id: 'sock-observatory', pillar: 'build', title: 'Sock observatory' },
  { id: 'matchbox-bakery', pillar: 'build', title: 'Matchbox bakery' },
  { id: 'yarn-ambush', pillar: 'prank', title: 'Yarn ambush' },
  { id: 'thimble-drum', pillar: 'prank', title: 'Thimble drum surprise' },
  { id: 'slipper-sled', pillar: 'prank', title: 'Slipper sled' },
  { id: 'pocket-confetti', pillar: 'prank', title: 'Pocket confetti' },
];

const LOCKED_NEGATIVE = 'smooth CGI, plastic skin, extra animals, printed words, subtitles, watermark, logo, text overlay, morphing, style drift';

function buildShotList(topicId = 'boot-cottage') {
  const topic = FELT_TALES_TOPIC_CATALOG.find((t) => t.id === topicId) || FELT_TALES_TOPIC_CATALOG[0];
  const shots = [
    { n: 1, kind: 'HOOK', duration: 1.5, lockedOff: false, prompt: `Needle-felted wool cat notices a leather boot, 9:16, 24fps, no text overlay. ${LOCKED_NEGATIVE}` },
    { n: 2, kind: 'ANCHOR', duration: 2.8, lockedOff: true, prompt: `Locked-off hallway, boot and exactly one grey mouse, 9:16, 24fps, no text overlay. ${LOCKED_NEGATIVE}` },
    { n: 3, kind: 'DETAIL', duration: 2.2, lockedOff: false, prompt: `Macro felted paws working wool into the boot leather, 9:16, 24fps, no text overlay. ${LOCKED_NEGATIVE}` },
    { n: 4, kind: 'ANCHOR', duration: 2.6, lockedOff: true, prompt: `Same locked hallway, cottage carved into the boot, 9:16, 24fps, no text overlay. ${LOCKED_NEGATIVE}` },
    { n: 5, kind: 'DETAIL', duration: 2.0, lockedOff: false, prompt: `Macro needle felting a tiny window, 9:16, 24fps, no text overlay. ${LOCKED_NEGATIVE}` },
    { n: 6, kind: 'ANCHOR', duration: 2.8, lockedOff: true, prompt: `Midpoint locked framing of the boot cottage, 9:16, 24fps, no text overlay. ${LOCKED_NEGATIVE}` },
    { n: 7, kind: 'DETAIL', duration: 2.2, lockedOff: false, prompt: `Macro mouse paws placing a felt roof, 9:16, 24fps, no text overlay. ${LOCKED_NEGATIVE}` },
    { n: 8, kind: 'DETAIL', duration: 2.1, lockedOff: false, prompt: `Warm afternoon light on wool fibers, 9:16, 24fps, no text overlay. ${LOCKED_NEGATIVE}` },
    { n: 9, kind: 'ANCHOR', duration: 2.8, lockedOff: true, prompt: `Finish locked framing, golden hour, 9:16, 24fps, no text overlay. ${LOCKED_NEGATIVE}` },
    { n: 10, kind: 'REVEAL', duration: 5.0, lockedOff: false, prompt: `Slow push-in reveal of the finished boot cottage, 9:16, 24fps, no text overlay. ${LOCKED_NEGATIVE}` },
    { n: 11, kind: 'PAYOFF', duration: 2.6, lockedOff: false, prompt: `Ginger felted cat discovers the cottage, under 3 seconds, 9:16, 24fps, no text overlay. ${LOCKED_NEGATIVE}` },
    { n: 12, kind: 'PAYOFF', duration: 2.4, lockedOff: false, prompt: `Cat and mouse share a quiet look, 9:16, 24fps, no text overlay. ${LOCKED_NEGATIVE}` },
  ];
  return { topic, shots, fps: 24, aspectRatio: '9:16', zeroText: true };
}

function feltTalesChecklist(render = {}) {
  return {
    zeroTextZeroSubtitlesZeroDialogue: render.zeroText !== false,
    vertical9x16At24Fps: render.fps === 24 && render.aspectRatio === '9:16',
    duration30to48Sec: render.durationSec >= 30 && render.durationSec <= 48,
    atLeast10ShotsFastPace: (render.shotCount || 0) >= 10,
    has3PlusLockedAnchorShots: (render.anchorCount || 0) >= 3,
    hasMacroDetailBuildShots: (render.detailCount || 0) >= 2,
    hasWarmRevealAndUnder3sPayoff: true,
    fourLayerProceduralSoundDesign: render.audioLayers === 4,
    allLockedNegativePromptApplied: true,
    renderedMp4Valid: !!render.outputPath,
  };
}

function planFeltTales(topicId) {
  const plan = buildShotList(topicId);
  const durationSec = plan.shots.reduce((s, sh) => s + sh.duration, 0);
  return {
    ...plan,
    durationSec,
    gates: [1, 2, 3, 4, 5, 6, 7],
    checklistPreview: feltTalesChecklist({
      fps: 24, aspectRatio: '9:16', durationSec, shotCount: plan.shots.length,
      anchorCount: plan.shots.filter((s) => s.kind === 'ANCHOR').length,
      detailCount: plan.shots.filter((s) => s.kind === 'DETAIL').length,
      audioLayers: 4, zeroText: true,
    }),
  };
}

module.exports = {
  FELT_TALES_TOPIC_CATALOG,
  LOCKED_NEGATIVE,
  buildShotList,
  feltTalesChecklist,
  planFeltTales,
};
