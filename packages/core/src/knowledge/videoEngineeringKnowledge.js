'use strict';

/**
 * Social Imperialism — Unified Video Engineering Knowledge Layer.
 *
 * One internal knowledge source read by Imperialism Brain (planner), Live Support,
 * THEE_MICHAEL, the CLI, docs sync, and the module panels.
 *
 * Numbers are READ from the existing engines (videoOriginalityEngine, videoComplianceEngine)
 * rather than duplicated. Only genuinely new reference material is stored here:
 * the 24-row production technique taxonomy, per-genre shooting guidance, two shot sheets,
 * platform/vertical benchmarks, reconciled completion bands and strict platform thresholds.
 *
 * White-label: every string exported here is free of third-party product names.
 */

const originality = require('../videoOriginalityEngine');
const compliance = require('../videoComplianceEngine');

const KNOWLEDGE_VERSION = '2026.12.1';
const KNOWLEDGE_UPDATED_AT = '2026-12-25';

const PACK_META = Object.freeze({
  genres: { sourceRef: 'pacing-simulator-v2', sourceVersion: 'v2' },
  platforms: { sourceRef: 'platform-policy-matrix', sourceVersion: '2026' },
  components: { sourceRef: 'component-taxonomy', sourceVersion: 'v1' },
  formats: { sourceRef: 'format-blueprints', sourceVersion: '2026' },
  nle: { sourceRef: 'nle-track-standard', sourceVersion: 'v1' },
  triage: { sourceRef: 'retention-diagnostics', sourceVersion: 'v1' },
  benchmarks: { sourceRef: 'platform-benchmarks', sourceVersion: '2026' },
  shotSheets: { sourceRef: 'production-shot-sheets', sourceVersion: 'v1' },
  scoring: { sourceRef: 'originality-score-formula', sourceVersion: '2026' },
  operations: { sourceRef: 'campaign-operations-playbook', sourceVersion: '2026' },
});

// ---------------------------------------------------------------------------
// Reconciliation record (internal). Where sources disagree, the stricter value wins.
// ---------------------------------------------------------------------------

const COMPLETION_BANDS = Object.freeze([
  { id: 'meta_paid_ads', label: 'Meta Paid Ads', maxDurationSec: null, targetPct: 18 },
  { id: 'lte_15', label: '15s or shorter', maxDurationSec: 15, targetPct: 65 },
  { id: 'lte_30', label: '16-30s', maxDurationSec: 30, targetPct: 52 },
  { id: 'lte_60', label: '31-60s', maxDurationSec: 60, targetPct: 42 },
  { id: 'lte_180', label: '61-180s', maxDurationSec: 180, targetPct: 34 },
  { id: 'gt_180', label: 'Longer than 180s', maxDurationSec: null, targetPct: 26 },
]);
const COMPLETION_DECAY_PP_PER_DOUBLING = -4.71;

/** Compliance-engine genre ids -> canonical originality-engine genre ids. */
const COMPLIANCE_GENRE_MAP = Object.freeze({
  cinema: 'cinema_narrative',
  documentary: 'documentary_essay',
  news: 'breaking_news',
  reviews: 'product_reviews',
  educational: 'educational_explainer',
  vlog: 'vlog_lifestyle',
  howto: 'how_to_tutorial',
  affiliate: 'affiliate_direct_response',
  marketing: 'marketing_branded',
  advertising: 'advertising_paid_social',
});

const RECONCILIATION_ROWS = Object.freeze([
  { area: 'genre_table', topic: 'Genre pacing (ASL, A/B split, 3s hold)', conflict: 'Compliance genre table used legacy values (e.g. Cinema ASL 3.0-6.5s, A-roll 65%, 3s hold 58%); pacing simulator v1/v2 use Cinema ASL 3.5-6.0s, A-roll 80%, 3s hold 80%.', chosen: 'Canonical 10-genre telemetry (matches pacing simulator v1 and v2). Compliance genres now read pacing, split, hook window, 3s hold and primary signal from it.', rule: 'canonical sheet values; 3s hold targets are higher (stricter) than the legacy table' },
  { area: 'genre_table', topic: 'Genre count', conflict: 'v1 lists 8 genres; v2 lists 10 (adds Marketing / Branded and Advertising / Paid Social).', chosen: '10 genres.', rule: 'superset' },
  { area: 'completion', topic: 'Length-banded completion targets', conflict: 'Engine bands 65 / 52 / 42 / 34 / 26%; pacing simulator v2 bands 60 / 50 / 40 / 30 / 24%; Meta Paid Ads 18%.', chosen: 'Kept the higher engine bands (65 / 52 / 42 / 34 / 26%) as the stricter targets and added the Meta Paid Ads 18% band.', rule: 'stricter (higher target) wins' },
  { area: 'completion', topic: 'Length decay', conflict: 'Narrative doc: completion falls about 4.71 percentage points per doubling of length.', chosen: 'Stored as an explanatory constant for triage; bands remain authoritative.', rule: 'documented constant' },
  { area: 'platform', topic: 'YouTube Long-Form max uncut third-party clip', conflict: 'Configurator: <=6s; policy matrix: <=5s.', chosen: '5s.', rule: 'stricter (lower max) wins' },
  { area: 'platform', topic: 'YouTube Long-Form minimum voice-over', conflict: 'Configurator: >=60%; policy matrix: >=80%.', chosen: '80%.', rule: 'stricter (higher floor) wins' },
  { area: 'platform', topic: 'YouTube Long-Form minimum duration', conflict: 'Tech specs: none; policy matrix: 60s.', chosen: '60s.', rule: 'stricter (higher floor) wins' },
  { area: 'platform', topic: 'TikTok minimum voice-over', conflict: 'Configurator: >=60%; policy matrix: >=90%.', chosen: '90%.', rule: 'stricter (higher floor) wins' },
  { area: 'platform', topic: 'Instagram Reels max uncut clip / minimum face on remix', conflict: 'Configurator: uncut <=4s, face >=25%; policy matrix: uncut <=3s, face >=45%.', chosen: 'Uncut <=3s, face >=45%.', rule: 'stricter wins' },
  { area: 'platform', topic: 'Facebook Reels minimum duration', conflict: 'Configurator and tech specs: 10s; policy matrix: 15s. Engine previously used 10s.', chosen: '15s (engine and compliance gate tightened from 10s to 15s).', rule: 'stricter (higher floor) wins' },
  { area: 'platform', topic: 'X minimum voice-over', conflict: 'Configurator: >=50% (or face >=30%); policy matrix: >=85%.', chosen: '85%.', rule: 'stricter (higher floor) wins' },
  { area: 'platform', topic: 'Snapchat Spotlight minimum duration / face', conflict: 'Configurator: >=30s to earn, face >=40% on remix; policy matrix: >=15s, face >=60%.', chosen: 'Duration >=30s and face >=60%.', rule: 'stricter wins' },
  { area: 'platform', topic: 'Universal voice-over floor', conflict: 'Universal component floor >=60% vs per-platform 80-90%.', chosen: 'Universal score keeps the 60% floor; per-platform checks use the stricter platform floor.', rule: 'strictest overlapping rule per platform' },
  { area: 'formula', topic: 'Prompt formula defect', conflict: 'Configurator prompt formula referenced a non-existent cell.', chosen: 'Not ported; prompt builders read the duration input directly.', rule: 'do not port defects' },
]);

// ---------------------------------------------------------------------------
// 24 production techniques (component taxonomy)
// ---------------------------------------------------------------------------

const COMPONENT_TAXONOMY = Object.freeze([
  ['T-01', 'Visual Footage', 'A-Roll (Anchor Stream)', 'Talking Head / Host Narrative', 'Shallow depth of field (f/1.4-f/2.8), handheld micro-jitter or locked tripod', 'Establishes parasocial trust and narrative authority', 'Cinema, Vlog, Reviews, News'],
  ['T-02', 'Visual Footage', 'A-Roll (Anchor Stream)', 'Digital Punch-In Clones', '100% to 115% scale keyframe jump on stressed nouns', 'Simulates a multi-cam switch to reset visual attention', 'Breaking News, Explainers, Reviews'],
  ['T-03', 'Visual Footage', 'B-Roll (Supplemental)', 'Action & Kinetic B-Roll', 'High shutter speed hands working, typing, walking, macro sweeps', 'Demonstrates momentum and reduces visual stagnation', 'How-To, Affiliate, Vlog, Reviews'],
  ['T-04', 'Visual Footage', 'B-Roll (Supplemental)', 'Literal Proof B-Roll', 'Direct visual match to the spoken claim (benchmark chart, product test)', 'Lowers cognitive load via immediate visual verification', 'Reviews, Affiliate, How-To, News'],
  ['T-05', 'Visual Footage', 'B-Roll (Supplemental)', 'Metaphorical / Associative B-Roll', 'Abstract or atmospheric cinema shots paired with conceptual voice-over', 'Builds emotional resonance and thematic subtext', 'Documentary, Cinema, Video Essays'],
  ['T-06', 'Visual Footage', 'B-Roll (Supplemental)', 'Archival & Evidence B-Roll', 'Primary source documents, raw news feeds, timestamps, receipts', 'Establishes factual credibility and investigative proof', 'Documentary, Breaking News, Research'],
  ['T-07', 'Visual Footage', 'Pattern Interrupts', 'Temporal Manipulation', 'Speed ramps (400%-800% into 24fps), freeze frames, reverse motion', 'Compresses slow steps and resets attention every 3-5s', 'How-To, Vlog, Action, Affiliate'],
  ['T-08', 'Visual Footage', 'Pattern Interrupts', 'Spatial & Geometric Cuts', 'Split screens, whip pans, match cuts, Z-axis push-ins', 'Creates visual continuity across disparate scenes', 'Cinema, Reviews, Documentary'],
  ['T-09', 'Visual Footage', 'Pattern Interrupts', 'Contextual / POV Flips', '0.5-1.5s meme cutaways or switch from 35mm rig to raw phone POV', 'Injects humor or raw unscripted authenticity', 'Vlog, Affiliate, Commentary'],
  ['T-10', 'Graphics & UI', 'Kinetic Typography', 'Pacing-Synced Subtitles', '1-3 words per cluster, highlighted power words inside the 4:5 / 9:16 safe zone', 'Retains silent scrollers and reinforces vocal cadence', 'All Short-Form, News, Affiliate'],
  ['T-11', 'Graphics & UI', 'Data Visualization', 'Progressive Disclosure Charts', 'Animate lines and bars sequentially rather than static full-screen graphs', 'Prevents cognitive overload and holds eyes during data', 'Research, Documentary, Reviews'],
  ['T-12', 'Graphics & UI', 'Evidence Overlays', 'Highlighter & Redaction Sweeps', 'Marker sweeps over text, blurred background with a sharp focal box', 'Directs eye movement to the exact proof within 0.5s', 'Research, News, Affiliate Receipts'],
  ['T-13', 'Graphics & UI', 'Structural Signposting', 'Persistent Step & Chapter Badges', "Top-corner progress pill (e.g. 'Step 2/5') and pitfall warning boxes", 'Boosts save rate and helps timeline scrubbers navigate', 'How-To, Tutorials, Long-Form Essays'],
  ['T-14', 'Graphics & UI', 'Diegetic vs Non-Diegetic', '3D-Tracked HUD & Callout Arrows', 'Text/UI tracked to physical objects or CTA arrows pointing to the link', 'Integrates information organically and drives link CTR', 'Affiliate, Cinema, Tech Reviews'],
  ['T-15', 'Psychoacoustic Audio', 'Dialogue / Vocal Chain', 'Breath & Silence Pruning', 'Cut pauses >150-250ms (fast genres); preserve >500ms beats (cinema)', 'Eliminates dead-air drop-offs while preserving drama', 'News, Reviews, How-To vs Cinema'],
  ['T-16', 'Psychoacoustic Audio', 'Dialogue / Vocal Chain', 'Broadcast Mastering Chain', 'High-pass at 80Hz, +2-5kHz presence EQ, 3:1-4:1 compression, -14 LUFS target', 'Ensures crisp intelligibility on small phone speakers', 'All Genres'],
  ['T-17', 'Psychoacoustic Audio', 'Sound Design (SFX)', 'Risers, Downlifters & Impact Hits', 'Sub-bass swells leading into a cut plus a low-end hit on the exact cut frame', 'Creates physical anticipation and locks viewers to transitions', 'Documentary, Cinema, Affiliate'],
  ['T-18', 'Psychoacoustic Audio', 'Sound Design (SFX)', 'Tactile & ASMR Product Foley', 'Boost physical clicks, snaps, paper rustles, room tone (+3 to +6 dB)', 'Builds subconscious trust in quality and prevents dead-air gaps', 'Affiliate, Reviews, Cinema, How-To'],
  ['T-19', 'Psychoacoustic Audio', 'Editing Transitions', 'Audio-Visual J-Cuts & L-Cuts', 'Bleed next scene audio 0.5-1.5s before the visual cut (J-cut)', 'Bridges cuts seamlessly so the brain anticipates the next shot', 'Documentary, Vlog, Cinema, Essays'],
  ['T-20', 'Psychoacoustic Audio', 'Score & Music', 'Stem Separation & Sidechain Ducking', 'Mute percussion during heavy dialogue; duck music -12 to -18 dB under voice-over', 'Maintains emotional energy without masking spoken words', 'Documentary, Reviews, Explainers'],
  ['T-21', 'Structural Beats', 'Phase 1: 0:00-0:03', 'Visual & Verbal Curiosity Hook', 'Movement in the first 6 frames (0.25s) plus a counter-intuitive claim (under 12 words)', 'Stops the scroll and opens a high-tension curiosity gap', 'All Genres'],
  ['T-22', 'Structural Beats', 'Phase 2: 0:03-0:15', 'Context, Stakes & Outcome Proof', 'Zero throat-clearing; show the finished result or high-stakes consequence', 'Prevents the 0:03-0:15 early-dip abandonment cliff', 'How-To, Affiliate, News, Documentary'],
  ['T-23', 'Structural Beats', 'Phase 3: Mid-Roll Body', "Nested 'But / Therefore' Micro-Loops", "15-30s mini-arcs connected by complications ('But') and consequences ('Therefore')", 'Sustains the mid-roll retention plateau without sawtooth bleed', 'Documentary, Research, Cinema'],
  ['T-24', 'Structural Beats', 'Phase 4: Final 2-5s', 'Payoff & Syntactic Loop Ending', "Deliver the climax at the end; no 'thanks for watching'; bridge the last word to 0:00", 'Eliminates the outro plunge and drives over 100% re-watch velocity', 'All Short-Form, Essays, Affiliate'],
].map(([id, domain, category, technique, specification, mechanism, bestFitGenres]) => Object.freeze({ id, domain, category, technique, specification, mechanism, bestFitGenres })));

// ---------------------------------------------------------------------------
// Per-genre shooting guidance (optical + completion targets, short / mid)
// ---------------------------------------------------------------------------

const GENRE_SHOOTING_GUIDANCE = Object.freeze({
  cinema_narrative: { optimizationMetric: 'Emotional Tension & Visual Subtext', targetCompletionShortPct: 70, targetCompletionMidPct: 50 },
  documentary_essay: { optimizationMetric: 'Curiosity Gaps & Narrative Escalation', targetCompletionShortPct: 65, targetCompletionMidPct: 48 },
  breaking_news: { optimizationMetric: 'Urgency & Information Density', targetCompletionShortPct: 75, targetCompletionMidPct: 45 },
  product_reviews: { optimizationMetric: 'Proof & Comparative Clarity', targetCompletionShortPct: 60, targetCompletionMidPct: 45 },
  educational_explainer: { optimizationMetric: 'Cognitive Simplification', targetCompletionShortPct: 65, targetCompletionMidPct: 50 },
  vlog_lifestyle: { optimizationMetric: 'Parasocial Connection & Pacing', targetCompletionShortPct: 70, targetCompletionMidPct: 42 },
  how_to_tutorial: { optimizationMetric: 'Save Rate & Re-watch Loops', targetCompletionShortPct: 60, targetCompletionMidPct: 40 },
  affiliate_direct_response: { optimizationMetric: 'Link CTR & Trust Velocity', targetCompletionShortPct: 55, targetCompletionMidPct: 35 },
  marketing_branded: { optimizationMetric: 'DM Sends per Reach & Brand Recall', targetCompletionShortPct: null, targetCompletionMidPct: null },
  advertising_paid_social: { optimizationMetric: '3s Hook Rate, Hold Rate & CPA/ROAS', targetCompletionShortPct: null, targetCompletionMidPct: null },
});

// ---------------------------------------------------------------------------
// Shot sheets
// ---------------------------------------------------------------------------

const SHOT_SHEETS = Object.freeze([
  Object.freeze({
    id: 'affiliate-45',
    title: 'Blueprint A: 45-Second High-Converting Affiliate Video',
    genreId: 'affiliate_direct_response',
    aspectRatio: '9:16',
    fps: '30fps',
    durationSec: 45,
    columns: ['startSec', 'endSec', 'tracks', 'visual', 'dialogue', 'audio'],
    beats: [
      { startSec: 0, endSec: 3, phase: 'Pain-State Hook', tracks: 'V1, V3', visual: "Flat-lit medium shot of host frustrated with the inferior setup; text: 'STOP BUYING THESE'", dialogue: "If you're still wasting 20 minutes every morning dealing with this...", audio: 'Record scratch + dull thud hit (A4); no music yet' },
      { startSec: 3, endSec: 7, phase: 'Pattern Interrupt Reveal', tracks: 'V2, V5', visual: "Hard cut to warm lighting; macro slider snap of the product; text: 'THE FIX'", dialogue: '...you need to see why everyone is switching to this.', audio: 'Magnetic snap +4dB (A3) + melody stem enters (A5)' },
      { startSec: 7, endSec: 15, phase: 'Tactile Proof Cycle', tracks: 'V2, V4', visual: 'Extreme close-up of material texture + split-screen speed comparison', dialogue: 'Unlike the bulky ones that overheat in ten minutes, this one cuts setup time in half.', audio: 'Subtle whoosh on split-screen wipe (A4)' },
      { startSec: 15, endSec: 26, phase: 'Real-World Stress Test', tracks: 'V1, V2', visual: 'Host uses the product one-handed in a real setting; picture-in-picture timer overlay', dialogue: "I've been testing it daily for three weeks and it hasn't let me down once.", audio: 'Percussion stem drops in (A6) to drive mid-roll energy' },
      { startSec: 26, endSec: 36, phase: 'Receipt & Social Proof', tracks: 'V2, V4', visual: 'Screen recording of the order receipt + top review with a highlight sweep', dialogue: 'The best part is it costs less than half of the name-brand version and includes the adapter.', audio: 'Paper highlight sweep + register ding (A3/A4)' },
      { startSec: 36, endSec: 45, phase: 'Soft-Pivot CTA & Loop', tracks: 'V1, V4', visual: 'Medium close-up, animated arrow pointing to the link; posture matches 0:00', dialogue: "I linked the exact bundle I bought right below so you don't grab the older model, because... [loops to 0:00]", audio: 'Music ducks -15dB; subtle riser into seamless loop' },
    ],
  }),
  Object.freeze({
    id: 'howto-90',
    title: 'Blueprint B: 90-Second Dual-Angle How-To Tutorial',
    genreId: 'how_to_tutorial',
    aspectRatio: '9:16',
    fps: '30fps A-roll / 60fps overhead',
    durationSec: 90,
    columns: ['startSec', 'endSec', 'phase', 'visual', 'ui', 'audio'],
    beats: [
      { startSec: 0, endSec: 5, phase: 'Outcome Hook', tracks: 'V1, V2, V4', visual: 'V1: host displays the finished working result; V2: 0.5s flash-cuts of 3 milestones', ui: "Badge: 'FINAL RESULT IN 90 SEC'", dialogue: 'Voice-over states the exact outcome.', audio: 'Shutter clicks on flash-cuts' },
      { startSec: 5, endSec: 25, phase: 'Step 1: Prep & Setup', tracks: 'V1, V2, V4', visual: 'V1 minimized to 25% corner picture-in-picture at 0:08; V2 overhead macro (f/5.6) shows the tool layout', ui: "Top-left: 'STEP 1/3: ALIGNMENT'", dialogue: 'Speak 10% slower on tool names.', audio: 'Prune breaths longer than 150ms' },
      { startSec: 25, endSec: 55, phase: 'Step 2: Execution & Speed-Ramp', tracks: 'V2, V4, A4', visual: 'V2 full-screen: real-time critical technique, 600% speed ramp, snap back to real time', ui: "Top-left: 'STEP 2/3: EXECUTION' + 150% zoom", dialogue: 'Narrate the critical technique.', audio: 'Pitch-shifted riser during the ramp; mechanical click on snap' },
      { startSec: 55, endSec: 75, phase: 'The Pitfall Warning', tracks: 'V1, V2, V4', visual: 'V1 punch-in (115%) + V2 split screen Wrong Way vs Right Way', ui: "Amber box: 'COMMON MISTAKE'", dialogue: 'Explain the common mistake and the fix.', audio: 'Mute music completely for 3s; low error buzz on Wrong Way' },
      { startSec: 75, endSec: 90, phase: 'Step 3: Verification & Save', tracks: 'V1, V2, V4', visual: 'V1 medium shot testing the build live; V2 close-up meter confirming calibration', ui: "End overlay: 'SAVE FOR LATER'", dialogue: 'Prompt the viewer to save the checklist before starting the build.', audio: 'Loop-friendly ending back to the outcome hook' },
    ],
  }),
]);

// ---------------------------------------------------------------------------
// Benchmarks
// ---------------------------------------------------------------------------

const PLATFORM_BENCHMARKS = Object.freeze([
  { platform: 'Meta (Reels / Feed)', medianHookRatePct: 28, top10HookRatePct: 45, medianAdCtrPct: 1.62, medianCompletionPct: 18, optimalLength: '15-30s (ad) / 7-15s (organic)' },
  { platform: 'TikTok', medianHookRatePct: 33, top10HookRatePct: 55, medianAdCtrPct: 0.84, medianCompletionPct: 24, optimalLength: '9-15s (ad) / 15-30s (engagement)' },
  { platform: 'YouTube (In-Stream / Shorts)', medianHookRatePct: 22, top10HookRatePct: 38, medianAdCtrPct: 0.42, medianCompletionPct: 40, optimalLength: '6-15s (ad) / 3-5 min (long-form, under 100K subs)' },
]);

const VERTICAL_BENCHMARKS = Object.freeze([
  { vertical: 'How-To / Tutorials', youtube: '55-70%+ average percentage viewed (top tier); 3-5 min optimal under 100K subs', instagram: '5.2% save rate / 3.8% share rate', tiktok: 'Faceless / screen-first formats earn about 3x the median views of on-camera', lever: 'Outcome-first 0-4s hook; text-overlaid steps; 400-800% speed ramps', diagnostic: 'Early exit after the answer is normal; track step completion' },
  { vertical: 'Affiliate / UGC', youtube: 'Shorts-to-long related video funnel (about +50% lift)', instagram: 'Skip rate under 30-40%; DM sends drive cold reach', tiktok: 'Native shopping commissions; boosted native posts lift completion', lever: 'Native phone aesthetic; 3-second proof cycle; product foley (+3-6 dB)', diagnostic: 'Polished studio ads lose CTR year over year; native UGC cuts CPA 37-47%' },
  { vertical: 'Educational / Explainer', youtube: 'High message retention for video vs text', instagram: 'Carousels lift engagement per impression; Reels lift reach', tiktok: '15-30s earns strong engagement; 120-180s earns far more views', lever: '170-200 WPM baseline with a slow-down on the core thesis', diagnostic: 'Length decay: -4.71 percentage points completion per doubling of duration' },
  { vertical: 'Marketing / Branded', youtube: 'Most businesses use video; about +86% landing page conversion lift', instagram: 'About 0.45% engagement per follower; about 5.5% engagement per reach', tiktok: 'About 2.60% engagement per follower', lever: 'Short-form is the highest-ROI format for most marketers; 15-35s optimal for Shorts/Reels', diagnostic: 'Watermarked reposts are demoted on Reels' },
  { vertical: 'Advertising / Paid Social', youtube: '22% median hook (38% top 10%); 0.42% CTR', instagram: '28% Meta median hook (45% top 10%); 1.62% CTR', tiktok: '33% median hook (55% top 10%); 0.84% CTR', lever: 'Open without words: about +18% CTR / -8% CPM', diagnostic: 'Kill a Meta creative under 15% hook rate instead of recutting' },
]);

// ---------------------------------------------------------------------------
// Platform tech specs (from platform rules sheet) merged with strict thresholds
// ---------------------------------------------------------------------------

const PLATFORM_TECH_SPECS = Object.freeze({
  youtube_long: { resolutionFps: '3840x2160 (4K) or 1920x1080, 24-60fps', safeZone: '16:9; keep the lower-third 10% clear for the scrub bar', bitrateAudio: '35-68 Mbps (4K) / 15 Mbps (1080p), AAC -14 LUFS', disqualification: 'Channel-wide monetization suspension for templated or unedited clip compilations' },
  youtube_shorts: { resolutionFps: '1080x1920, 30-60fps', safeZone: 'Top 288px, bottom 672px, left 48px, right 192px', bitrateAudio: '15-20 Mbps H.264, AAC -14 LUFS', disqualification: 'Swiped-away above 40%, unedited horizontal-to-vertical reuploads, repetitive templates' },
  tiktok: { resolutionFps: '1080x1920, 30-60fps', safeZone: 'Top 240px, bottom 660px, left 120px, right 120px (+300px lower-right)', bitrateAudio: '15-20 Mbps H.264, AAC -14 LUFS', disqualification: 'Ineligible for recommendations and rewards; views under 5s are not qualified' },
  instagram_reels: { resolutionFps: '1080x1920, 30-60fps', safeZone: 'Top 269px (14%), bottom 672px (35%), sides 65px (6%)', bitrateAudio: '15-25 Mbps H.264, AAC -14 LUFS', disqualification: 'Identical copy replaced by the original; 10+ unoriginal posts in 30 days drops recommendations' },
  facebook_reels: { resolutionFps: '1080x1920, 30-60fps', safeZone: 'Top 14%, bottom 35%, sides 6%', bitrateAudio: '15-20 Mbps H.264, AAC -14 LUFS', disqualification: 'Graduated penalty: reach cut, monetization removal, non-recommendable' },
  x: { resolutionFps: '1920x1080 or 1080x1920, 60fps', safeZone: 'Keep the outer 10% clear for player controls', bitrateAudio: '15 Mbps H.264, AAC -14 LUFS', disqualification: 'Post-level disqualification from original content reward payouts' },
  snapchat_spotlight: { resolutionFps: '1080x1920 (min 720x1280), 30-60fps', safeZone: 'Top 150px, bottom 330px, right 120px', bitrateAudio: '15 Mbps H.264, AAC 128+ kbps', disqualification: 'Horizontal clips, automated curation, stock reactions and reposts are disqualified' },
});

// ---------------------------------------------------------------------------
// Operations playbook (safe subset) and module map
// ---------------------------------------------------------------------------

const OPERATIONS_PLAYBOOK = Object.freeze({
  stages: ['Brief', 'Plan', 'Topic x channel matrix', 'Drafts', 'Human approval', 'Official scheduling', 'Results', 'Improve'],
  rules: [
    'Every generated asset lands in the Approval Queue first.',
    'Publishing uses official platform connections only.',
    'Reply drafts are prepared only for inbound comments and are approved before sending.',
    'Agency clients stay separated by tenant and workspace.',
  ],
  excluded: ['Proxy services or rotation', 'Account warm-up or farming', 'Bulk likes, follows or unsolicited messages', 'Lead scraping', 'Unofficial phone or remote-machine automation'],
});

const MODULE_KNOWLEDGE_MAP = Object.freeze([
  ['dashboard', 'Dashboard', '/dashboard', 'Videos passing all 7 platforms, average originality score and retention anomalies needing triage.'],
  ['onboarding', 'Setup Wizard', '/onboarding', 'Pick default genres, formats and target platforms; originality basics.'],
  ['content-hub', 'Create', '/content-hub', 'Hook archetypes and loop endings for captions; send-to-video carries genre and format.'],
  ['browse-posts', 'Browse Posts', '/browse-posts', 'Label winners by hook archetype and genre; remix briefs inherit the pacing plan.'],
  ['content-library', 'Library', '/content-library', 'Keep cue sheets, shot sheets and provenance logs next to rendered videos.'],
  ['design-studio', 'Design Studio', '/design-studio', 'Safe-zone guides for 9:16 cards; progressive charts and step badges.'],
  ['video-studio', 'Video Studio', '/video-studio', 'Pacing simulator, originality score, technique picker, shot sheets and retention triage.'],
  ['brand', 'Brand', '/brand', 'Disclosure defaults (#ad), AI disclosure preference, captions inside the safe zone.'],
  ['calendar', 'Calendar', '/calendar', 'Compliance badge and AI-disclosure flag on scheduled videos.'],
  ['scheduler', 'Scheduler', '/scheduler', 'Warn before scheduling a video that fails the hard gate; approval stays the default.'],
  ['prompt-vault', 'Prompt Vault', '/prompt-vault', 'Master production prompt, format directives, 3-hook test prompt and triage prompt.'],
  ['engagement', 'Engagement', '/engagement', 'Comment themes feed question-led video briefs; replies remain drafts.'],
  ['history', 'AI Replies', '/history', 'Reply drafts can link to a relevant how-to video; no automated outbound engagement.'],
  ['keywords', 'Keywords', '/keywords', 'Keyword to genre/format suggestion for explainer or news videos.'],
  ['seo-tools', 'SEO Tools', '/seo-tools', 'Video SEO kit uses thesis, hook and chapter badges; transcript chapters from the cue sheet.'],
  ['reddit-ai', 'Growth Lab', '/reddit-ai', 'Research topics become educational or explainer briefs.'],
  ['quora-traffic', 'Quora Ops', '/quora-traffic', 'Answer-first structure mirrors the outcome-first hook; drafts only.'],
  ['automations', 'Automations', '/automations', 'Recipes can request a genre-paced video and attach its score before approval.'],
  ['sheet-automation', 'Sheet Automation', '/sheet-automation', 'Knowledge Pack Import for .xlsx/.docx/.csv with dry-run diff and admin approval.'],
  ['podcast-studio', 'AI Podcast Studio', '/podcast-studio', 'Clip extraction uses rewind spikes and genre pacing; audio master -14 LUFS.'],
  ['brand-brain', 'Brand Brain', '/brand-brain', 'Brand voice plus genre defaults and learned retention lessons per brand.'],
  ['rules', 'Auto-Rules', '/rules', 'If triage flags Critical, create a recut task; if originality score < 80, hold in review.'],
  ['account-hub', 'Accounts', '/account-hub', 'Per-account target platforms decide which pass rules apply; owned accounts only.'],
  ['account-creator', 'Acct Creator', '/account-creator', 'Platform policy notes only; no farming or warm-up.'],
  ['dashboard-users', 'My Account', '/dashboard/users', 'Usage counters for scoring and triage calls.'],
  ['dashboard-admin', 'Admin', '/dashboard/admin', 'Approve knowledge pack updates and review pack versions.'],
  ['dashboard-issues', 'Issue Control', '/dashboard/issues', 'Log failed renders, compliance errors and knowledge import conflicts.'],
  ['campaign-manager', 'Campaign Manager', '/campaign-manager', 'Brief to topic x channel coverage matrix; campaign health uses benchmark targets.'],
  ['support', 'Imperialism Brain', '/support', 'Planner and Live Support rule lookup, retention diagnosis and guided onboarding.'],
  ['dns', 'DNS', '/dns', 'No video knowledge changes.'],
  ['integrations', 'Integrations', '/integrations', 'CLI command list and knowledge pack status.'],
  ['settings', 'Settings', '/settings', 'Canonical thresholds display, default platforms and AI disclosure default.'],
].map(([id, label, route, hint]) => Object.freeze({ id, label, route, hint })));

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function pct(v) { return Math.round(Number(v) * 100); }

function isMetaPaid(platform) {
  const p = String(platform || '').toLowerCase();
  return /meta/.test(p) && /(paid|ads?)/.test(p);
}

function completionTargetPct(durationSec, platform) {
  if (isMetaPaid(platform)) return COMPLETION_BANDS[0].targetPct;
  const d = Math.max(0, Number(durationSec) || 0);
  for (const band of COMPLETION_BANDS.slice(1)) {
    if (band.maxDurationSec != null && d <= band.maxDurationSec) return band.targetPct;
  }
  return COMPLETION_BANDS[COMPLETION_BANDS.length - 1].targetPct;
}

function canonicalGenre(genreIdOrName) {
  const q = String(genreIdOrName || '').toLowerCase().trim();
  if (COMPLIANCE_GENRE_MAP[q]) return originality.GENRE_TELEMETRY.find((g) => g.id === COMPLIANCE_GENRE_MAP[q]);
  const slug = q.replace(/[^a-z0-9]+/g, '_');
  return originality.GENRE_TELEMETRY.find((g) => g.id === q || g.id === slug || g.name.toLowerCase() === q)
    || originality.GENRE_TELEMETRY.find((g) => q && (g.name.toLowerCase().includes(q) || g.id.includes(slug)))
    || null;
}

function genrePack() {
  return originality.GENRE_TELEMETRY.map((g) => {
    const guide = GENRE_SHOOTING_GUIDANCE[g.id] || {};
    return {
      id: g.id,
      name: g.name,
      minAsl: g.minAsl,
      maxAsl: g.maxAsl,
      midAsl: g.midAsl,
      aRollPct: pct(g.aRollRatio),
      bRollPct: pct(g.bRollRatio),
      hookWindowSec: g.hookWindowSec,
      target3sHoldPct: pct(g.target3sHoldPct),
      primarySignal: g.primarySignal,
      shootingGuidance: {
        sensorFps: g.sensorFps,
        focalLength: g.focalLength,
        lightingRatio: g.lightingRatio,
        colorProfile: g.colorProfile,
        hookArchetype: g.hookArchetype,
        optimizationMetric: guide.optimizationMetric || null,
        targetCompletionShortPct: guide.targetCompletionShortPct ?? null,
        targetCompletionMidPct: guide.targetCompletionMidPct ?? null,
      },
    };
  });
}

function platformPack() {
  return originality.PLATFORM_POLICIES.map((p) => ({
    id: p.id,
    name: p.name,
    optimalRatio: p.optimalRatio,
    minDurationSec: p.minDurationSec,
    maxDurationSec: p.maxDurationSec,
    maxRawClipPct: pct(p.maxRawClipPct),
    minHumanFacePct: pct(p.minHumanFacePct),
    minVoiceoverPct: pct(p.minVoiceoverPct),
    maxUncutClipSec: p.maxUncutClipSec,
    targetHookHoldPct: pct(p.targetHookHoldPct),
    requiresAiDisclosure: p.requiresAiDisclosure,
    primarySignal: p.primarySignal,
    blockingRule: p.blockingRule,
    penalty: p.penalty,
    ...(PLATFORM_TECH_SPECS[p.id] || {}),
    thresholdBasis: 'strictest overlapping source rule',
  }));
}

function componentPack() {
  return {
    sixteen: originality.SIXTEEN_COMPONENTS.map((c) => ({ ...c })),
    taxonomy: COMPONENT_TAXONOMY.map((t) => ({ ...t })),
  };
}

function formatPack() {
  return compliance.FORMAT_BLUEPRINTS.map((f) => ({ ...f, canonicalGenreId: COMPLIANCE_GENRE_MAP[f.defaultGenreId] || null }));
}

function nlePack() {
  return { video: originality.NLE_TRACK_STANDARD.video.map((t) => ({ ...t })), audio: originality.NLE_TRACK_STANDARD.audio.map((t) => ({ ...t })) };
}

const TRIAGE_REFERENCE = Object.freeze([
  { anomaly: 'The Cliff Drop', window: '0:00-0:03', severity: 'Critical', trigger: '3s hold under 65%' },
  { anomaly: 'The Context Slump', window: '0:03-0:15', severity: 'High', trigger: 'Drop across 0-15s over 28%' },
  { anomaly: 'The Sawtooth Bleed', window: 'Mid-roll 15%-75%', severity: 'Moderate', trigger: 'Sawtooth mid-roll reported' },
  { anomaly: 'The Valley Dip + Spike', window: 'Any mid-roll point', severity: 'Positive Signal', trigger: 'Rewind spike timestamp supplied' },
  { anomaly: 'The Terminal Plunge', window: 'Final 10%', severity: 'High', trigger: 'Final 10s drop over 20%' },
]);

function triagePack() {
  return {
    anomalies: TRIAGE_REFERENCE.map((a) => ({ ...a })),
    protocols: compliance.RETENTION_PROTOCOLS.map((r) => ({ ...r })),
    paidSocialKillRule: 'Meta paid creative under 15% 3-second hook rate: replace with 3 fresh thumbstop hooks instead of recutting.',
    completionBands: COMPLETION_BANDS.map((b) => ({ ...b })),
    completionDecayPpPerDoubling: COMPLETION_DECAY_PP_PER_DOUBLING,
  };
}

function listPacks() {
  return Object.keys(PACK_META).map((name) => ({ name, version: KNOWLEDGE_VERSION, updatedAt: KNOWLEDGE_UPDATED_AT, ...PACK_META[name] }));
}

function getPack(name) {
  const key = String(name || '').toLowerCase().replace(/[^a-z]/g, '');
  const alias = { genre: 'genres', platform: 'platforms', component: 'components', format: 'formats', shotsheet: 'shotSheets', shotsheets: 'shotSheets', benchmark: 'benchmarks', score: 'scoring', operation: 'operations' }[key] || null;
  const resolved = alias || Object.keys(PACK_META).find((k) => k.toLowerCase() === key);
  if (!resolved) return null;
  const meta = { name: resolved, version: KNOWLEDGE_VERSION, updatedAt: KNOWLEDGE_UPDATED_AT, ...PACK_META[resolved] };
  switch (resolved) {
    case 'genres': return { ...meta, items: genrePack() };
    case 'platforms': return { ...meta, items: platformPack(), universalSafeZone: { ...originality.UNIVERSAL_SAFE_ZONE_9_16 } };
    case 'components': return { ...meta, ...componentPack() };
    case 'formats': return { ...meta, items: formatPack() };
    case 'nle': return { ...meta, ...nlePack() };
    case 'triage': return { ...meta, ...triagePack() };
    case 'benchmarks': return { ...meta, platforms: PLATFORM_BENCHMARKS.map((b) => ({ ...b })), verticals: VERTICAL_BENCHMARKS.map((b) => ({ ...b })) };
    case 'shotSheets': return { ...meta, items: SHOT_SHEETS.map((s) => ({ ...s, beats: s.beats.map((b) => ({ ...b })) })) };
    case 'scoring': return { ...meta, originalityScore: 'Gate x (Human presence 25 + Voice-over 25 + Visual transformation 25 + Visual entropy 15 + Commentary density 10); target >= 80', universalScore: 'Gate x (Face 20 + Voice-over 25 + Transformed visuals 25 + Interrupts 15 + AI label 10 + Tech spec 5); target >= 85', verdicts: ['FAIL_HARD_COMPLIANCE_GATE', 'NEEDS_REVISION', 'ORIGINAL_TRANSFORMATIVE_MONETIZABLE', 'ORIGINAL_TRANSFORMATIVE_PASS_EVERYWHERE'], hardGates: ['Foreign watermark', 'Generic template', 'Unmodified AI-only video', 'Duration below the platform minimum', 'Undisclosed realistic AI'] };
    case 'operations': return { ...meta, ...OPERATIONS_PLAYBOOK };
    default: return null;
  }
}

function knowledgeSummary() {
  return {
    version: KNOWLEDGE_VERSION,
    updatedAt: KNOWLEDGE_UPDATED_AT,
    packs: listPacks(),
    counts: {
      packs: Object.keys(PACK_META).length,
      genres: originality.GENRE_TELEMETRY.length,
      platforms: originality.PLATFORM_POLICIES.length,
      components: originality.SIXTEEN_COMPONENTS.length,
      techniques: COMPONENT_TAXONOMY.length,
      shotSheets: SHOT_SHEETS.length,
      formats: compliance.FORMAT_BLUEPRINTS.length,
      modules: MODULE_KNOWLEDGE_MAP.length,
    },
  };
}

// ---------------------------------------------------------------------------
// Planning helpers
// ---------------------------------------------------------------------------

function planPacing(input = {}) {
  const genre = canonicalGenre(input.genre) || originality.GENRE_TELEMETRY[4];
  const durationSec = Math.max(5, Math.min(43200, Number(input.durationSec ?? input.duration ?? 60) || 60));
  const platform = input.platform ? String(input.platform) : null;
  const aRollSec = Number((durationSec * genre.aRollRatio).toFixed(1));
  return {
    genreId: genre.id,
    genre: genre.name,
    platform,
    durationSec,
    estTotalCuts: Math.max(4, Math.round(durationSec / genre.midAsl)),
    targetAslSec: genre.midAsl,
    aslRangeSec: [genre.minAsl, genre.maxAsl],
    aRollSec,
    bRollSec: Number((durationSec - aRollSec).toFixed(1)),
    genreHookWindowSec: genre.hookWindowSec,
    durationHookWindowSec: durationSec <= 60 ? 3 : 10,
    target3sHoldPct: pct(genre.target3sHoldPct),
    expectedCompletionPct: completionTargetPct(durationSec, platform),
    completionBasis: isMetaPaid(platform) ? 'Meta Paid Ads band' : 'length band (strictest retained targets)',
    hookArchetype: genre.hookArchetype,
    pacingRule: 'Cut on new proof, a perspective shift or an interrupt, not on a fixed timer.',
    approvalDefault: 'approval_queue',
  };
}

function scoreOriginality(input = {}) {
  const result = originality.evaluateVideoOriginality(input);
  if (result && result.pacingPlan) {
    result.pacingPlan.kieAiMaxNonARollPct = undefined;
    delete result.pacingPlan.kieAiMaxNonARollPct;
    result.pacingPlan.paidAiMaxNonARollPct = Math.round((canonicalGenre(result.pacingPlan.genreId) || {}).kieAiCapPct * 100) || 0;
  }
  return result;
}

/** Strictest-overlap verdict across the 7 surfaces. */
function passEverywhere(input = {}) {
  const result = scoreOriginality(input);
  const checks = result.platformChecks || [];
  const failing = checks.filter((c) => !c.pass);
  const strictest = originality.PLATFORM_POLICIES.reduce((acc, p) => ({
    minDurationSec: Math.max(acc.minDurationSec, p.minDurationSec),
    maxRawClipPct: Math.min(acc.maxRawClipPct, pct(p.maxRawClipPct)),
    minVoiceoverPct: Math.max(acc.minVoiceoverPct, pct(p.minVoiceoverPct)),
    maxUncutClipSec: Math.min(acc.maxUncutClipSec, p.maxUncutClipSec),
  }), { minDurationSec: 0, maxRawClipPct: 100, minVoiceoverPct: 0, maxUncutClipSec: 99 });
  return {
    verdict: failing.length === 0 && result.hardGatePass ? 'PASS_EVERYWHERE' : 'NOT_YET_PASSING',
    platformsPassed: result.platformsPassed,
    totalPlatforms: result.totalPlatforms,
    originalityScore: result.originalityScore,
    universalScore: result.universalScore,
    engineVerdict: result.verdict,
    hardGatePass: result.hardGatePass,
    strictestOverlap: { ...strictest, rule: 'When publishing to several platforms, apply the strictest threshold across them.' },
    failingPlatforms: failing.map((c) => ({ platformId: c.platformId, platform: c.platform, requiredFixes: c.requiredFixes })),
    platformChecks: checks,
    approvalDefault: 'approval_queue',
  };
}

function triageRetention(metrics = {}) {
  const result = originality.diagnoseRetentionCurve(metrics);
  const durationSec = Number(metrics.durationSec);
  const out = { ...result };
  if (Number.isFinite(durationSec) && durationSec > 0) {
    out.completionTargetPct = completionTargetPct(durationSec, (metrics.paid || metrics.isPaidAd) ? 'meta paid ads' : metrics.platform);
    if (metrics.completionPct != null && Number.isFinite(Number(metrics.completionPct))) {
      out.completionGapPct = Number((Number(metrics.completionPct) - out.completionTargetPct).toFixed(1));
    }
    out.completionDecayNote = 'Completion typically falls about ' + Math.abs(COMPLETION_DECAY_PP_PER_DOUBLING) + ' percentage points each time length doubles.';
  }
  if (out.completionGapPct != null && out.completionGapPct < 0) {
    out.diagnostics = [...(result.diagnostics || []), { anomaly: 'Completion Below Target', window: 'full length', severity: out.completionGapPct <= -10 ? 'High' : 'Medium', cause: 'Completion ' + Number(metrics.completionPct) + '% is ' + Math.abs(out.completionGapPct) + ' points under the ' + out.completionTargetPct + '% target for this length.', fix: 'Tighten pacing toward the genre ASL, remove slow sections, and move the payoff earlier.', code: 'completion_below_target' }];
    out.healthy = false;
  }
  const critical = (out.diagnostics || []).some((d) => d.severity === 'Critical');
  out.recommendedAction = critical ? 'Create a recut task (or replace the paid creative) and hold in review.' : (out.healthy ? 'No action needed.' : 'Apply the listed fixes in a recut draft.');
  out.approvalDefault = 'approval_queue';
  return out;
}

function buildShotSheet(templateId, opts = {}) {
  const id = String(templateId || 'affiliate-45').toLowerCase().trim();
  const sheet = SHOT_SHEETS.find((s) => s.id === id || s.id.replace('-', '') === id.replace(/[^a-z0-9]/g, ''));
  if (!sheet) {
    const err = new Error('Unknown shot sheet template. Use affiliate-45 or howto-90.');
    err.status = 400;
    err.code = 'UNKNOWN_SHOT_SHEET';
    throw err;
  }
  const topic = String(opts.topic || '').trim().slice(0, 160);
  const scale = opts.durationSec && Number(opts.durationSec) > 0 ? Number(opts.durationSec) / sheet.durationSec : 1;
  const fmt = (s) => Math.round(s * scale * 10) / 10;
  return {
    id: sheet.id,
    title: sheet.title,
    topic: topic || null,
    genreId: sheet.genreId,
    aspectRatio: sheet.aspectRatio,
    fps: sheet.fps,
    durationSec: Math.round(sheet.durationSec * scale * 10) / 10,
    beats: sheet.beats.map((b, i) => ({ index: i + 1, ...b, startSec: fmt(b.startSec), endSec: fmt(b.endSec), topic: topic || undefined })),
    nleTracks: nlePack(),
    status: 'draft',
    approvalDefault: 'approval_queue',
  };
}

const DEFAULT_CHANNELS = ['instagram', 'facebook', 'tiktok', 'youtube', 'linkedin', 'x', 'pinterest'];

function campaignMatrix(input = {}) {
  const brief = String(input.brief || '').trim().slice(0, 2000);
  if (!brief) {
    const err = new Error('brief is required');
    err.status = 400;
    err.code = 'BRIEF_REQUIRED';
    throw err;
  }
  let channels = Array.isArray(input.channels) ? input.channels : String(input.channels || '').split(',');
  channels = [...new Set(channels.map((c) => String(c).trim().toLowerCase()).filter(Boolean))].slice(0, 12);
  if (!channels.length) channels = DEFAULT_CHANNELS.slice();
  let pillars = Array.isArray(input.pillars) ? input.pillars : String(input.pillars || '').split('|');
  pillars = pillars.map((p) => String(p).trim()).filter(Boolean).slice(0, 8);
  if (!pillars.length) pillars = ['Problem & stakes', 'How it works', 'Proof & results', 'Behind the scenes', 'Offer & next step'];
  const cells = [];
  pillars.forEach((pillar, pi) => {
    channels.forEach((channel, ci) => {
      cells.push({
        id: 'cell_' + (pi + 1) + '_' + (ci + 1),
        pillar,
        channel,
        angle: pillar + ' for ' + brief.slice(0, 80) + ' on ' + channel,
        status: 'draft',
      });
    });
  });
  return {
    brief,
    pillars,
    channels,
    plannedAssets: cells.length,
    cells,
    status: 'pending_approval',
    approvalDefault: 'approval_queue',
    note: 'Planning matrix only. Drafts go to the Approval Queue; nothing is published.',
  };
}

function moduleKnowledge(moduleIdOrRoute) {
  const q = String(moduleIdOrRoute || '').toLowerCase().trim();
  if (!q) return MODULE_KNOWLEDGE_MAP.map((m) => ({ ...m }));
  const path = q.split('?')[0].replace(/\/+$/, '') || '/';
  const byRoute = MODULE_KNOWLEDGE_MAP
    .filter((m) => path === m.route || path.startsWith(m.route + '/'))
    .sort((a, b) => b.route.length - a.route.length)[0];
  const hit = MODULE_KNOWLEDGE_MAP.find((m) => m.id === q) || byRoute;
  return hit ? { ...hit } : null;
}

// ---------------------------------------------------------------------------
// Brain / Live Support grounding
// ---------------------------------------------------------------------------

const PLANNER_RULES = Object.freeze([
  'Strictest-overlap rule: when publishing to several platforms, apply the strictest threshold across them.',
  'Information-driven pacing: cut on new proof, a perspective shift or an interrupt, not on fixed timers.',
  'Score before render: compute the originality score and universal score at planning time; if originality < 80 or universal < 85, revise the plan and explain what changed.',
  'Hard gate first: foreign watermark, generic template, unmodified AI-only video, duration below the platform minimum, undisclosed realistic AI.',
  'Approval first: every generated asset lands in the Approval Queue.',
]);

function plannerGrounding(request = '') {
  const text = String(request || '').toLowerCase();
  const genre = originality.GENRE_TELEMETRY.find((g) => text.includes(g.name.toLowerCase()) || text.includes(g.id.replace(/_/g, ' ')) || text.includes(g.name.split(' / ')[0].toLowerCase()));
  const platform = originality.PLATFORM_POLICIES.find((p) => text.includes(p.id.replace(/_/g, ' ')) || text.includes(p.name.split(' (')[0].toLowerCase()));
  const lines = ['VIDEO ENGINEERING KNOWLEDGE (version ' + KNOWLEDGE_VERSION + '):'];
  PLANNER_RULES.forEach((r, i) => lines.push((i + 1) + '. ' + r));
  if (genre) {
    const g = genrePack().find((x) => x.id === genre.id);
    lines.push('Genre ' + g.name + ': ASL ' + g.minAsl + '-' + g.maxAsl + 's (mid ' + g.midAsl + 's), A/B ' + g.aRollPct + '/' + g.bRollPct + ', hook window ' + g.hookWindowSec + 's, 3s hold target ' + g.target3sHoldPct + '%, hook archetype ' + g.shootingGuidance.hookArchetype + '.');
  } else {
    lines.push('Genres: ' + genrePack().map((g) => g.name + ' (mid ASL ' + g.midAsl + 's)').join('; ') + '.');
  }
  if (platform) {
    const p = platformPack().find((x) => x.id === platform.id);
    lines.push('Platform ' + p.name + ': ' + p.optimalRatio + ', duration ' + p.minDurationSec + '-' + p.maxDurationSec + 's, raw clips <= ' + p.maxRawClipPct + '%, uncut <= ' + p.maxUncutClipSec + 's, voice-over >= ' + p.minVoiceoverPct + '%.');
  }
  lines.push('Completion targets: ' + COMPLETION_BANDS.map((b) => b.label + ' ' + b.targetPct + '%').join(', ') + '.');
  try {
    const playbooks = require('./platformFeaturePlaybooks');
    const matched = playbooks.findBestPlaybook(request);
    if (matched) {
      lines.push('Matched Feature Playbook — ' + matched.title + ' (' + matched.route + '): ' + matched.stepByStepHowTo.slice(0, 3).join(' -> '));
    }
  } catch (_) {}
  return lines.join('\n').slice(0, 2400);
}

const GUARDRAIL_RE = /\b(prox(y|ies)|warm[- ]?up|account farming|farm accounts?|bulk (likes?|follows?|dms?)|mass (likes?|follows?|dms?)|auto[- ]?(like|follow)|unsolicited (dms?|messages?)|cold dms?|scrap(e|ing) (leads|profiles|followers)|lead scrap\w*|phone farm|vps automation)\b/i;

function parseMetricsFromText(text) {
  const t = String(text || '');
  const num = (re) => { const m = re.exec(t); return m ? Number(m[1]) : undefined; };
  const metrics = {};
  const hold = num(/(?:3[- ]?s(?:ec(?:ond)?)?\s*(?:hold|hook)(?:\s*rate)?|hold(?:\s*rate)?)\D{0,12}?(\d{1,3}(?:\.\d+)?)\s*%/i);
  const drop = num(/(?:drop(?:ped)?|lost|loss)\D{0,20}?(\d{1,3}(?:\.\d+)?)\s*%/i) ?? num(/(\d{1,3}(?:\.\d+)?)\s*%\s*(?:drop|loss)/i);
  const finalDrop = num(/(?:final|end|outro)\D{0,20}?(\d{1,3}(?:\.\d+)?)\s*%/i);
  const rewind = num(/rewind\D{0,20}?(\d{1,4}(?:\.\d+)?)\s*s/i);
  const duration = num(/(\d{1,4})\s*(?:s|sec|seconds)\b(?!\s*(?:hold|hook))/i);
  const completion = num(/completion\D{0,12}?(\d{1,3}(?:\.\d+)?)\s*%/i);
  if (hold != null) metrics.hold3sPct = hold;
  if (drop != null) metrics.drop0to15sPct = drop;
  if (finalDrop != null) metrics.final10sDropPct = finalDrop;
  if (rewind != null) metrics.rewindSpikeSec = rewind;
  if (duration != null) metrics.durationSec = duration;
  if (completion != null) metrics.completionPct = completion;
  if (/sawtooth/i.test(t)) metrics.sawtoothMidRoll = true;
  if (/\b(paid|ad|ads|advert)\b/i.test(t)) metrics.isPaidAd = true;
  if (/meta|facebook|instagram/i.test(t)) metrics.platform = 'meta';
  return metrics;
}

function findGenreInText(text) {
  const t = String(text || '').toLowerCase();
  return originality.GENRE_TELEMETRY.find((g) => t.includes(g.name.toLowerCase()))
    || originality.GENRE_TELEMETRY.find((g) => g.name.toLowerCase().split(' / ').some((part) => part.length > 3 && new RegExp('\\b' + part.replace(/[-/\\^$*+?.()|[\]{}]/g, '\\$&') + '\\b').test(t)))
    || null;
}

function findPlatformInText(text) {
  const t = String(text || '').toLowerCase();
  if (/youtube\s*shorts?|\bshorts\b/.test(t)) return originality.PLATFORM_POLICIES.find((p) => p.id === 'youtube_shorts');
  if (/youtube/.test(t)) return originality.PLATFORM_POLICIES.find((p) => p.id === 'youtube_long');
  if (/tiktok/.test(t)) return originality.PLATFORM_POLICIES.find((p) => p.id === 'tiktok');
  if (/instagram|\big\b|reels/.test(t) && !/facebook/.test(t)) return originality.PLATFORM_POLICIES.find((p) => p.id === 'instagram_reels');
  if (/facebook|\bfb\b/.test(t)) return originality.PLATFORM_POLICIES.find((p) => p.id === 'facebook_reels');
  if (/snapchat|spotlight/.test(t)) return originality.PLATFORM_POLICIES.find((p) => p.id === 'snapchat_spotlight');
  if (/\bx\b|twitter/.test(t)) return originality.PLATFORM_POLICIES.find((p) => p.id === 'x');
  return null;
}

/**
 * Deterministic Live Support answers grounded in the knowledge packs.
 * Returns null when the question is not about video engineering knowledge.
 */
function answerSupportQuestion(question) {
  const q = String(question || '').trim().slice(0, 1000);
  if (!q) return null;
  const lower = q.toLowerCase();
  const base = { grounded: true, knowledgeVersion: KNOWLEDGE_VERSION, openIn: null };

  if (GUARDRAIL_RE.test(lower)) {
    return {
      ...base,
      topic: 'guardrail',
      answer: 'Social Imperialism only uses official platform connections and actions you approve. It does not offer proxies, account warm-up or farming, bulk likes, follows or unsolicited messages, lead scraping, or unofficial phone or remote-machine automation.\n\nCompliant alternative: prepare reply drafts for inbound comments and schedule approved posts through official connections. Everything waits in the Approval Queue until you approve it.',
      openIn: { label: 'Engagement', href: '/engagement' },
    };
  }

  if (/\b(first|my first)\b.*\b(video|reel|short)\b.*\b(pass|platform|compliant)|\bmake my first\b|\bguided\b.*\bvideo\b|\bonboard\w*\b.*\bvideo\b|\b(get|getting) started\b.*\b(video|reel|short|making)/i.test(lower)) {
    return {
      ...base,
      topic: 'guided_onboarding',
      answer: [
        'Make your first platform-passing video:',
        '1. Pick a genre (for example How-To / Tutorial) so pacing, hook window and 3s hold target are set.',
        '2. Choose the duration. TikTok rewards need at least 60s; Spotlight at least 30s; Facebook Reels at least 15s.',
        '3. Choose target platforms. The strictest overlapping rule across them applies.',
        '4. Score the plan: originality score >= 80 and universal score >= 85 before rendering.',
        '5. Build the cue sheet (V1-V5 video, A1-A6 audio) or start from a shot sheet (affiliate-45 or howto-90).',
        '6. Render, run the compliance check and visual readcheck, then review the draft in the Approval Queue.',
      ].join('\n'),
      openIn: { label: 'Video Studio', href: '/video-studio?tab=director' },
    };
  }

  const completionQuestion = /\bcompletion\b/i.test(lower) && !/\b(retention|drop(ped)?|hold|sawtooth|rewind|curve)\b/i.test(lower);
  const retentionWords = !completionQuestion && /\b(retention|cliff|drop(ped)?|slump|sawtooth|rewind|plunge|lost reach|lose reach|losing reach|hold rate|3[- ]?s(?:ec(?:ond)?)? hold|viewers? (?:leave|leaving|left)|swipe away)\b/i.test(lower);
  if (retentionWords) {
    const metrics = parseMetricsFromText(q);
    if (metrics.hold3sPct == null && metrics.drop0to15sPct == null && !metrics.sawtoothMidRoll && metrics.rewindSpikeSec == null && metrics.final10sDropPct == null && metrics.completionPct == null) {
      return {
        ...base,
        topic: 'retention_help',
        answer: 'Paste the numbers from your retention graph, for example "3s hold 58%, dropped 35% by 15s, final 25%". I will identify the anomaly (Cliff Drop, Context Slump, Sawtooth Bleed, Valley Dip + Spike, Terminal Plunge) and the fix.',
        openIn: { label: 'Video Studio', href: '/video-studio?tab=director' },
      };
    }
    const tri = triageRetention(metrics);
    const belowCompletionTarget = metrics.completionPct != null && tri.completionTargetPct != null && metrics.completionPct < tri.completionTargetPct;
    const lines = tri.diagnostics.length
      ? tri.diagnostics.map((d) => '- ' + d.anomaly + ' (' + d.severity + '): ' + d.cause + ' Fix: ' + d.fix)
      : [belowCompletionTarget ? '- Completion gap detected (see below).' : '- No retention anomaly detected against the standard thresholds.'];
    if (tri.completionTargetPct != null) lines.push('- Completion target for this length: ' + tri.completionTargetPct + '%' + (metrics.completionPct != null ? ' (reported ' + metrics.completionPct + '%)' : '') + '.');
    lines.push(tri.recommendedAction);
    return { ...base, topic: 'retention_diagnosis', answer: 'Retention diagnosis:\n' + lines.join('\n'), triage: tri, openIn: { label: 'Video Studio', href: '/video-studio?tab=director' } };
  }

  const osMatch = /\b(?:os|originality score)\s*(?:of|=|is)?\s*(\d{1,3})\b/i.exec(q) || /\bwhat does\s+(?:an?\s+)?(?:os|originality score)\b/i.exec(q);
  if (osMatch || /universal score/i.test(lower)) {
    const n = osMatch && osMatch[1] != null ? Number(osMatch[1]) : null;
    const verdict = n == null ? '' : n >= 80 ? ' That meets the originality target (>= 80).' : ' That is below the originality target (>= 80), so revise before rendering.';
    return {
      ...base,
      topic: 'scoring',
      answer: 'The originality score = hard gate x (human presence 25 + voice-over 25 + visual transformation 25 + visual entropy 15 + commentary density 10). Target >= 80. The universal pass-everywhere score targets >= 85 and adds AI-label and tech-spec points.' + verdict,
      openIn: { label: 'Video Studio', href: '/video-studio?tab=director' },
    };
  }

  if (/safe[- ]?zone/i.test(lower)) {
    const sz = originality.UNIVERSAL_SAFE_ZONE_9_16;
    return {
      ...base,
      topic: 'safe_zone',
      answer: 'Universal 9:16 safe zone on a ' + sz.width + 'x' + sz.height + ' canvas: x ' + sz.xMin + '-' + sz.xMax + ', y ' + sz.yMin + '-' + sz.yMax + ' (top ' + sz.margins.topPct + '%, bottom ' + sz.margins.bottomPct + '%, sides ' + sz.margins.leftPct + '%). Keep captions, badges and CTAs inside it; paid ads add extra margin.',
      openIn: { label: 'Video Studio', href: '/video-studio' },
    };
  }

  if (/\bshot[- ]?sheets?\b|\bblueprint [ab]\b/i.test(lower)) {
    const id = /how[- ]?to|tutorial|90|blueprint b/i.test(lower) ? 'howto-90' : 'affiliate-45';
    const sheet = buildShotSheet(id);
    return {
      ...base,
      topic: 'shot_sheet',
      answer: sheet.title + ' (' + sheet.durationSec + 's, ' + sheet.aspectRatio + ', ' + sheet.fps + '):\n' + sheet.beats.map((b) => '- ' + b.startSec + '-' + b.endSec + 's ' + b.phase + ': ' + b.visual).join('\n'),
      shotSheet: sheet,
      openIn: { label: 'Video Studio', href: '/video-studio?tab=director' },
    };
  }

  if (/\btechniques?\b|\btaxonomy\b|\bb[- ]roll types?\b|\bpunch[- ]?in/i.test(lower)) {
    return {
      ...base,
      topic: 'techniques',
      answer: 'Production technique taxonomy (' + COMPONENT_TAXONOMY.length + ' techniques):\n' + COMPONENT_TAXONOMY.map((t) => '- ' + t.id + ' ' + t.technique + ' [' + t.domain + ']: ' + t.specification).join('\n'),
    };
  }

  const genre = findGenreInText(q);
  if (genre && /\b(pacing|asl|cuts?|hook|genre|a[- ]roll|b[- ]roll|shoot|lens|lighting|how long)\b/i.test(lower)) {
    const durMatch = /(\d{1,4})\s*(?:s|sec|seconds)\b/i.exec(q);
    const plan = planPacing({ genre: genre.id, durationSec: durMatch ? Number(durMatch[1]) : 60 });
    const g = genrePack().find((x) => x.id === genre.id);
    return {
      ...base,
      topic: 'genre_pacing',
      answer: g.name + ': ASL ' + g.minAsl + '-' + g.maxAsl + 's (target ' + g.midAsl + 's), A-roll ' + g.aRollPct + '% / B-roll ' + g.bRollPct + '%, hook window ' + g.hookWindowSec + 's, 3s hold target ' + g.target3sHoldPct + '%. For ' + plan.durationSec + 's: about ' + plan.estTotalCuts + ' cuts, ' + plan.aRollSec + 's A-roll and ' + plan.bRollSec + 's B-roll, completion target ' + plan.expectedCompletionPct + '%. Shooting: ' + g.shootingGuidance.sensorFps + '; ' + g.shootingGuidance.focalLength + '; lighting ' + g.shootingGuidance.lightingRatio + '. Hook archetype: ' + g.shootingGuidance.hookArchetype + '.',
      pacing: plan,
      openIn: { label: 'Video Studio', href: '/video-studio?tab=director' },
    };
  }

  const platform = findPlatformInText(q);
  if (platform && /\b(how long|length|duration|seconds|requirements?|rules?|pass|monetiz\w*|rewards?|earn|original\w*|voice[- ]?over|watermark)\b/i.test(lower)) {
    const p = platformPack().find((x) => x.id === platform.id);
    return {
      ...base,
      topic: 'platform_rule',
      answer: p.name + ': ' + p.optimalRatio + ', duration ' + p.minDurationSec + '-' + p.maxDurationSec + 's, raw third-party clips <= ' + p.maxRawClipPct + '%, uncut <= ' + p.maxUncutClipSec + 's, original voice-over >= ' + p.minVoiceoverPct + '%, on-screen presence >= ' + p.minHumanFacePct + '% when remixing. Rule: ' + p.blockingRule + '. Thresholds use the strictest overlapping source rule.',
      openIn: { label: 'Video Studio', href: '/video-studio?tab=director' },
    };
  }

  if (/\bcompletion\b/i.test(lower)) {
    return { ...base, topic: 'completion', answer: 'Completion targets by length: ' + COMPLETION_BANDS.map((b) => b.label + ' ' + b.targetPct + '%').join(', ') + '. Completion typically falls about ' + Math.abs(COMPLETION_DECAY_PP_PER_DOUBLING) + ' percentage points each time length doubles.' };
  }

  if (/\bknowledge (pack|packs|import)\b|\bimport\b.*\b(xlsx|docx|spreadsheet|sheet)\b/i.test(lower)) {
    const s = knowledgeSummary();
    return { ...base, topic: 'knowledge', answer: 'Video engineering knowledge version ' + s.version + ' has ' + s.counts.packs + ' packs: ' + s.packs.map((p) => p.name).join(', ') + '. Import .xlsx, .docx or .csv files from Sheet Automation as a dry-run diff; changes apply only after admin approval.', openIn: { label: 'Sheet Automation', href: '/sheet-automation' } };
  }

  try {
    const playbooks = require('./platformFeaturePlaybooks');
    const howTo = playbooks.answerFeatureHowTo(q);
    if (howTo) return { ...base, ...howTo };
  } catch (_) {}

  return null;
}

module.exports = {
  KNOWLEDGE_VERSION,
  KNOWLEDGE_UPDATED_AT,
  PACK_META,
  COMPLETION_BANDS,
  COMPLETION_DECAY_PP_PER_DOUBLING,
  COMPLIANCE_GENRE_MAP,
  RECONCILIATION: RECONCILIATION_ROWS,
  COMPONENT_TAXONOMY,
  GENRE_SHOOTING_GUIDANCE,
  SHOT_SHEETS,
  PLATFORM_BENCHMARKS,
  VERTICAL_BENCHMARKS,
  PLATFORM_TECH_SPECS,
  OPERATIONS_PLAYBOOK,
  MODULE_KNOWLEDGE_MAP,
  PLANNER_RULES,
  completionTargetPct,
  canonicalGenre,
  genrePack,
  platformPack,
  listPacks,
  getPack,
  knowledgeSummary,
  planPacing,
  scoreOriginality,
  passEverywhere,
  triageRetention,
  buildShotSheet,
  campaignMatrix,
  moduleKnowledge,
  plannerGrounding,
  answerSupportQuestion,
};
