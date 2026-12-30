'use strict';

/**
 * Social Imperialism — Unified Preset Video Director & Sovereign Neural Voice Engine
 *
 * Connects all 6 "Edit Your Video" tabs + all 14 "Start from a format" cards + all 26 Genres
 * to the platform's real connected engines:
 *   - Google Gemini 3.5 Flash / OpenRouter (Topic-exact scripts, Character Sheets, Storyboards, Hook Titles)
 *   - Sovereign Neural Voice (Gemini 2.5 Flash TTS -> 24 kHz WAV, works identically on Linux EC2 & Windows)
 *   - 5-Agent Autonomous Media Director & 7-Platform Originality Gate (7/7 Pass, -14 LUFS, 9:16 Safe Zone)
 *   - Zero-Repeat Tier-1 Stock B-Roll Cascade (Pexels -> Pixabay -> Unsplash -> Flickr) + Fal/Gemini Image when available
 *   - Grok Imagine / Extend prompt packaging for multi-part cinematic handoff
 *   - Format-specific visual HUD overlays (Tier List, Do & Don't, 2/3 Column, Pop-out Card, Split Screen, Green Screen, Logo List, Long List, Step HUD)
 */

const fs = require('fs');
const path = require('path');
const {
  geminiGenerateText,
  parseJsonFromAi,
  getGeminiKey,
  getProviderStatus,
} = require('./imperialGeminiEngine');
const {
  findGenre,
  evaluateVideoOriginality,
  UNIVERSAL_SAFE_ZONE_9_16,
} = require('./videoOriginalityEngine');
const { generateViralVideoManifest } = require('./autonomousMediaDirector');
const { getGenreMasterPrompt } = require('./genrePromptLibrary');
const relevance = require('./videoSafety/topicRelevance');
const { sanitizeViewerBadge, viewerFormatBeat } = require('./videoPreRenderLinter');
const { isRelevanceEnabled, withFaceSafePrompt } = require('./videoSafety/videoSafetyConfig');

function anchoredVisualQuery(topic, scene, query, index) {
  if (!isRelevanceEnabled()) return query;
  const ctx = relevance.buildContext({ topic, scene });
  const filler = /campaign desk|modern studio|clean diagram on a desk|modern creator studio close up/i.test(query);
  const modifier = Object.values(GENRE_PRESET_RULES).flatMap((g) => g.stockModifiers || []).find((m) => query === `${topic} ${m}`);
  if (modifier && !relevance.scoreCandidate({ title: modifier }, { ...ctx, sceneTokens: [] }).relevant) {
    return relevance.buildTopicQueries({ topic, script: scene, count: 8 })[index % 8] || relevance.buildSceneQuery({ topic, scene, index }) || query;
  }
  if (!filler && relevance.scoreCandidate({ title: query }, { ...ctx, sceneTokens: [] }).relevant) return query;
  return relevance.buildSceneQuery({ topic, scene, index }) || query;
}

const GEMINI_BASE = 'https://generativelanguage.googleapis.com/v1beta';

// ---------------------------------------------------------------------------
// 1. Complete 26-Genre Preset Registry (matches every dropdown in StudioHomeSection)
// ---------------------------------------------------------------------------
const GENRE_PRESET_RULES = {
  auto: {
    id: 'auto',
    label: 'AI Smart Auto-Detect',
    directorGenreId: 'educational_explainer',
    visualStyle: 'high-retention cinematic editorial B-roll with crisp kinetic overlays',
    stockModifiers: ['cinematic', '4k', 'dynamic lighting'],
    colorGrade: 'eq=contrast=1.06:saturation=1.10:brightness=-0.03',
    useMusic: true,
    captionStyle: 'imperial_gold',
    voiceId: 'v_imperial_pro',
    allowAiImage: true,
    pacingAslSec: 3.0,
  },
  cgi_medical_3d: {
    id: 'cgi_medical_3d',
    label: 'Multi-Template Imperial 3D CGI Medical Explainer',
    directorGenreId: 'educational_explainer',
    visualStyle: 'clean 3D CGI medical anatomy & cellular visualization, neon cyan rim light',
    stockModifiers: ['medical science', 'microscope', '3d anatomy', 'laboratory'],
    colorGrade: 'eq=contrast=1.10:saturation=1.14:brightness=-0.04,colorbalance=bs=0.08:bm=0.06',
    useMusic: true,
    captionStyle: 'cyber_cyan',
    voiceId: 'v_consultant_clear',
    allowAiImage: true,
    pacingAslSec: 3.2,
  },
  cgi_physics_3d: {
    id: 'cgi_physics_3d',
    label: 'Multi-Template Imperial 3D CGI Physics Explainer',
    directorGenreId: 'educational_explainer',
    visualStyle: 'high-contrast 3D CGI physics simulation, glowing force vectors, dark lab lighting',
    stockModifiers: ['physics experiment', 'futuristic technology', 'space cosmos', 'mechanics'],
    colorGrade: 'eq=contrast=1.12:saturation=1.16:brightness=-0.05,colorbalance=bs=0.09',
    useMusic: true,
    captionStyle: 'cyber_cyan',
    voiceId: 'v_imperial_pro',
    allowAiImage: true,
    pacingAslSec: 3.0,
  },
  motion_director: {
    id: 'motion_director',
    label: 'Motion Director Editorial Kinetic Collage (S1–S8)',
    directorGenreId: 'marketing_branded',
    visualStyle: 'editorial kinetic magazine collage, paper-cut motion, punchy typography',
    stockModifiers: ['editorial design', 'urban architecture', 'creative studio'],
    colorGrade: 'eq=contrast=1.14:saturation=1.05:brightness=-0.04',
    useMusic: true,
    captionStyle: 'imperial_gold',
    voiceId: 'v_creator_bright',
    allowAiImage: true,
    pacingAslSec: 2.4,
  },
  bible_story_3d: {
    id: 'bible_story_3d',
    label: '3D Animated Bible Story',
    directorGenreId: 'cinema_narrative',
    visualStyle: 'epic stylized 3D ancient Near East cinematic lighting, golden dust rays',
    stockModifiers: ['ancient desert sunset', 'stone temple', 'dramatic clouds', 'lantern fire'],
    colorGrade: 'eq=contrast=1.08:saturation=1.14:brightness=-0.04,colorbalance=rs=0.08:gs=0.03:bs=-0.06',
    useMusic: true,
    captionStyle: 'imperial_gold',
    voiceId: 'v_imperial_pro',
    allowAiImage: true,
    pacingAslSec: 4.2,
  },
  car_edit_director: {
    id: 'car_edit_director',
    label: 'Car Edit Director (Speed-Ramp & VFX)',
    directorGenreId: 'advertising_paid_social',
    visualStyle: 'high-octane automotive speed-ramp montage, night headlights, rolling shots',
    stockModifiers: ['sports car night', 'supercar racing', 'car engine close up', 'highway speed'],
    colorGrade: 'eq=contrast=1.18:saturation=1.22:brightness=-0.05',
    useMusic: true,
    captionStyle: 'cyber_cyan',
    voiceId: 'v_imperial_pro',
    allowAiImage: false,
    pacingAslSec: 1.8,
  },
  dossier_documentary: {
    id: 'dossier_documentary',
    label: 'Dark Archival Dossier Documentary',
    directorGenreId: 'documentary_essay',
    visualStyle: 'dark investigative archival dossier, muted teal/amber grade, case-file mood',
    stockModifiers: ['archival mystery', 'dark office documents', 'detective night', 'city rain'],
    colorGrade: 'eq=contrast=1.15:saturation=0.72:brightness=-0.07,colorbalance=rs=-0.03:bs=0.05',
    useMusic: true,
    captionStyle: 'imperial_gold',
    voiceId: 'v_consultant_clear',
    allowAiImage: true,
    pacingAslSec: 3.5,
  },
  painterly_historical: {
    id: 'painterly_historical',
    label: 'European Painterly Historical Documentary',
    directorGenreId: 'documentary_essay',
    visualStyle: 'European oil-painting art-house historical cinema, warm chiaroscuro candlelight',
    stockModifiers: ['historic castle', 'classical museum art', 'ancient ruins', 'candlelight painting'],
    colorGrade: 'eq=contrast=1.08:saturation=0.92:brightness=-0.04,colorbalance=rs=0.09:gs=0.04:bs=-0.07',
    useMusic: true,
    captionStyle: 'imperial_gold',
    voiceId: 'v_consultant_clear',
    allowAiImage: true,
    pacingAslSec: 4.5,
  },
  stylized_3d_doc: {
    id: 'stylized_3d_doc',
    label: 'Stylized 3D Animated Documentary',
    directorGenreId: 'documentary_essay',
    visualStyle: 'Pixar/Unreal stylized 3D animated documentary with soft volumetric rim lighting',
    stockModifiers: ['3d neon animation', 'cinematic architecture', 'dramatic volumetric light'],
    colorGrade: 'eq=contrast=1.10:saturation=1.18:brightness=-0.03',
    useMusic: true,
    captionStyle: 'imperial_gold',
    voiceId: 'v_imperial_pro',
    allowAiImage: true,
    pacingAslSec: 3.8,
  },
  nature_biology_cartoon: {
    id: 'nature_biology_cartoon',
    label: 'Nature & Biology Cartoon Shorts',
    directorGenreId: 'educational_explainer',
    visualStyle: 'vibrant nature & wildlife macro biology with playful storytelling',
    stockModifiers: ['wildlife macro', 'tropical forest nature', 'colorful animals', 'botanical'],
    colorGrade: 'eq=contrast=1.08:saturation=1.24:brightness=-0.01',
    useMusic: true,
    captionStyle: 'imperial_gold',
    voiceId: 'v_creator_bright',
    allowAiImage: true,
    pacingAslSec: 2.8,
  },
  ocean_documentary: {
    id: 'ocean_documentary',
    label: 'Deep Ocean & Prehistoric Mystery Doc',
    directorGenreId: 'documentary_essay',
    visualStyle: 'bioluminescent deep-sea exploration, glowing jellyfish, abyssal blue shadows',
    stockModifiers: ['deep ocean underwater', 'jellyfish glowing', 'coral reef sharks', 'whale underwater'],
    colorGrade: 'eq=contrast=1.12:saturation=1.18:brightness=-0.05,colorbalance=bs=0.10:gs=0.03',
    useMusic: true,
    captionStyle: 'cyber_cyan',
    voiceId: 'v_imperial_pro',
    allowAiImage: true,
    pacingAslSec: 3.6,
  },
  cinematic_remix_v2v: {
    id: 'cinematic_remix_v2v',
    label: 'Cinematic Video-to-Video Style Remix',
    directorGenreId: 'cinema_narrative',
    visualStyle: 'high-contrast stylized cinematic remix, neon rim light, anamorphic feel',
    stockModifiers: ['neon night city', 'cyberpunk action', 'dramatic silhouette'],
    colorGrade: 'eq=contrast=1.16:saturation=1.24:brightness=-0.05',
    useMusic: true,
    captionStyle: 'cyber_cyan',
    voiceId: 'v_imperial_pro',
    allowAiImage: true,
    pacingAslSec: 2.8,
  },
  stickman_documentary: {
    id: 'stickman_documentary',
    label: 'Stickman Educational Documentary',
    directorGenreId: 'educational_explainer',
    visualStyle: 'crisp minimalist whiteboard diagram & clean explainer energy',
    stockModifiers: ['sketching notebook', 'whiteboard brainstorm', 'minimal desk'],
    colorGrade: 'eq=contrast=1.08:saturation=0.92:brightness=0.02',
    useMusic: true,
    captionStyle: 'clean_minimal',
    voiceId: 'v_creator_bright',
    allowAiImage: true,
    pacingAslSec: 2.8,
  },
  clay_sculpting_asmr: {
    id: 'clay_sculpting_asmr',
    label: 'Clay Sculpting A-to-Z ASMR (No Music)',
    directorGenreId: 'how_to_tutorial',
    visualStyle: 'tactile macro clay sculpting studio craft, warm natural light, zero background music',
    stockModifiers: ['pottery clay hands', 'sculpting ceramic art', 'artisan craft close up'],
    colorGrade: 'eq=contrast=1.04:saturation=1.08:brightness=0.0',
    useMusic: false, // Preset rule: No Music for ASMR!
    captionStyle: 'clean_minimal',
    voiceId: 'v_consultant_clear',
    allowAiImage: false,
    pacingAslSec: 3.5,
  },
  paper_cutout_fable: {
    id: 'paper_cutout_fable',
    label: '3D Paper-Cutout Moral Fable',
    directorGenreId: 'cinema_narrative',
    visualStyle: 'layered paper-cutout storybook diorama, warm theatrical shadows',
    stockModifiers: ['paper craft art', 'origami storybook', 'warm miniature scene'],
    colorGrade: 'eq=contrast=1.07:saturation=1.12:brightness=-0.02,colorbalance=rs=0.06:gs=0.03',
    useMusic: true,
    captionStyle: 'imperial_gold',
    voiceId: 'v_consultant_clear',
    allowAiImage: true,
    pacingAslSec: 4.0,
  },
  vehicle_stunt_physics: {
    id: 'vehicle_stunt_physics',
    label: '3D Vehicle Stunt Physics Sim',
    directorGenreId: 'advertising_paid_social',
    visualStyle: 'high-energy vehicle stunt physics & action tracking shots',
    stockModifiers: ['offroad truck stunt', 'motorsport jump', 'racing track action'],
    colorGrade: 'eq=contrast=1.16:saturation=1.20:brightness=-0.03',
    useMusic: true,
    captionStyle: 'imperial_gold',
    voiceId: 'v_creator_bright',
    allowAiImage: false,
    pacingAslSec: 2.0,
  },
  felt_tales_plush: {
    id: 'felt_tales_plush',
    label: 'Felt Tales Needle-Felted Plush Shorts',
    directorGenreId: 'cinema_narrative',
    visualStyle: 'cozy needle-felted wool plush diorama, soft pastel stop-motion warmth',
    stockModifiers: ['wool felt craft', 'cozy yarn handmade', 'warm miniature'],
    colorGrade: 'eq=contrast=1.03:saturation=1.12:brightness=0.02,colorbalance=rs=0.05:gs=0.03',
    useMusic: true,
    captionStyle: 'imperial_gold',
    voiceId: 'v_creator_bright',
    allowAiImage: true,
    pacingAslSec: 3.8,
  },
  reviews: {
    id: 'reviews',
    label: 'Product Reviews (Verdict-First)',
    directorGenreId: 'product_reviews',
    visualStyle: 'verdict-first studio bench review, crisp neutral 5600K product close-ups',
    stockModifiers: ['product desk unboxing', 'tech gadget hands', 'camera studio test'],
    colorGrade: 'eq=contrast=1.06:saturation=1.05:brightness=-0.02',
    useMusic: true,
    captionStyle: 'imperial_gold',
    voiceId: 'v_imperial_pro',
    allowAiImage: false,
    pacingAslSec: 2.7,
  },
  documentary: {
    id: 'documentary',
    label: 'Documentary / Essay (Dossier)',
    directorGenreId: 'documentary_essay',
    visualStyle: 'investigative documentary essay, moody atmospheric cutaways',
    stockModifiers: ['cinematic city night', 'archive library', 'aerial landscape'],
    colorGrade: 'eq=contrast=1.12:saturation=0.84:brightness=-0.05',
    useMusic: true,
    captionStyle: 'imperial_gold',
    voiceId: 'v_consultant_clear',
    allowAiImage: true,
    pacingAslSec: 3.5,
  },
  educational: {
    id: 'educational',
    label: 'Educational / Explainer',
    directorGenreId: 'educational_explainer',
    visualStyle: 'clean modern educational breakdown with real-world visual proof',
    stockModifiers: ['modern workspace', 'strategy whiteboard', 'data screen'],
    colorGrade: 'eq=contrast=1.06:saturation=1.08:brightness=-0.03',
    useMusic: true,
    captionStyle: 'cyber_cyan',
    voiceId: 'v_imperial_pro',
    allowAiImage: false,
    pacingAslSec: 3.0,
  },
  marketing: {
    id: 'marketing',
    label: 'Marketing / Branded',
    directorGenreId: 'marketing_branded',
    visualStyle: 'polished brand editorial storytelling aligned to Brand DNA palette',
    stockModifiers: ['creative team meeting', 'brand studio', 'founder desk'],
    colorGrade: 'eq=contrast=1.08:saturation=1.10:brightness=-0.03',
    useMusic: true,
    captionStyle: 'imperial_gold',
    voiceId: 'v_imperial_pro',
    allowAiImage: true,
    pacingAslSec: 2.75,
  },
  affiliate: {
    id: 'affiliate',
    label: 'Affiliate / Direct-Response',
    directorGenreId: 'affiliate_direct_response',
    visualStyle: 'authentic handheld UGC direct-response proof demo',
    stockModifiers: ['smartphone creator', 'product demo hands', 'happy customer'],
    colorGrade: 'eq=contrast=1.08:saturation=1.12:brightness=-0.02',
    useMusic: true,
    captionStyle: 'imperial_gold',
    voiceId: 'v_creator_bright',
    allowAiImage: false,
    pacingAslSec: 2.4,
  },
  howto: {
    id: 'howto',
    label: 'How-To / Tutorial',
    directorGenreId: 'how_to_tutorial',
    visualStyle: 'outcome-first step-by-step tutorial with crisp overhead action shots',
    stockModifiers: ['hands working tutorial', 'laptop workflow', 'step by step desk'],
    colorGrade: 'eq=contrast=1.05:saturation=1.06:brightness=-0.01',
    useMusic: true,
    captionStyle: 'cyber_cyan',
    voiceId: 'v_creator_bright',
    allowAiImage: false,
    pacingAslSec: 3.2,
  },
  news: {
    id: 'news',
    label: 'Breaking News (0% Paid AI)',
    directorGenreId: 'breaking_news',
    visualStyle: 'urgent factual broadcast cutaways, neutral Rec.709, strictly 0% AI fabrication',
    stockModifiers: ['breaking news studio', 'city downtown aerial', 'press conference'],
    colorGrade: 'eq=contrast=1.08:saturation=1.00:brightness=-0.02',
    useMusic: true,
    captionStyle: 'clean_minimal',
    voiceId: 'v_consultant_clear',
    allowAiImage: false, // 0% paid AI hard rule!
    pacingAslSec: 2.2,
  },
  cinema: {
    id: 'cinema',
    label: 'Cinema / Narrative',
    directorGenreId: 'cinema_narrative',
    visualStyle: 'high-contrast moody 35mm film look, dramatic visual tension',
    stockModifiers: ['cinematic moody light', 'dramatic silhouette', 'film noir street'],
    colorGrade: 'eq=contrast=1.15:saturation=0.96:brightness=-0.06',
    useMusic: true,
    captionStyle: 'imperial_gold',
    voiceId: 'v_imperial_pro',
    allowAiImage: true,
    pacingAslSec: 4.2,
  },
  vlog: {
    id: 'vlog',
    label: 'Vlog / Lifestyle',
    directorGenreId: 'vlog_lifestyle',
    visualStyle: 'natural authentic lifestyle B-roll, warm candid energy, 0% paid AI',
    stockModifiers: ['coffee shop morning', 'creator lifestyle', 'city walk candid'],
    colorGrade: 'eq=contrast=1.04:saturation=1.14:brightness=0.01',
    useMusic: true,
    captionStyle: 'imperial_gold',
    voiceId: 'v_creator_bright',
    allowAiImage: false,
    pacingAslSec: 2.5,
  },
  advertising: {
    id: 'advertising',
    label: 'Advertising / Paid Social',
    directorGenreId: 'advertising_paid_social',
    visualStyle: 'thumbstop paid-social creative with high contrast & extra bottom CTA safe zone',
    stockModifiers: ['scroll stopping product', 'energetic creator', 'modern studio launch'],
    colorGrade: 'eq=contrast=1.12:saturation=1.18:brightness=-0.03',
    useMusic: true,
    captionStyle: 'imperial_gold',
    voiceId: 'v_creator_bright',
    allowAiImage: true,
    pacingAslSec: 2.1,
  },
};

// ---------------------------------------------------------------------------
// 2. Complete Format & Layout Preset Registry (8 dropdowns + 14 Format Cards)
// ---------------------------------------------------------------------------
function normalizeFormatKey(raw) {
  const s = String(raw || '').toLowerCase().trim();
  if (!s || s === 'auto') return 'broll_grid';
  if (typeof FORMAT_LAYOUT_PRESETS !== 'undefined' && FORMAT_LAYOUT_PRESETS[s]) return s;
  const spaced = s.replace(/[_-]+/g, ' ');
  if (/tier\s*list/.test(spaced)) return 'tier_list';
  if (/grid\s*&?\s*cut/.test(s) || s === 'remake') return 'grid_cutout';
  if (/b-?roll\s*grid/.test(s)) return 'broll_grid';
  if (/green\s*screen/.test(s)) return 'green_screen';
  if (/do\s*&?\s*don|do_dont/.test(s)) return 'do_dont';
  if (/2\s*col/.test(s)) return 'two_column';
  if (/3\s*col/.test(s)) return 'three_column';
  if (/logo\s*list/.test(s)) return 'logo_list';
  if (/this\s*or\s*that|buy_pass/.test(s)) return 'this_or_that';
  if (/pop-?out|review/.test(s)) return 'pop_out_card';
  if (/split\s*screen|reaction/.test(s)) return 'split_screen';
  if (/long\s*list/.test(s)) return 'long_list';
  if (/how-?to|howto/.test(s)) return 'howto';
  if (/affiliate/.test(s)) return 'affiliate';
  if (/educational/.test(s)) return 'educational';
  if (/paid/.test(s)) return 'paid_ad';
  if (/brand/.test(s)) return 'brand_organic';
  if (/painterly/.test(s)) return 'painterly_doc';
  if (/animated\s*doc/.test(s)) return 'animated_doc';
  return 'broll_grid';
}

const FORMAT_LAYOUT_PRESETS = {
  tier_list: {
    key: 'tier_list',
    label: 'Tier List (S → D Ranking)',
    hudKind: 'tier_list',
    splitScreen: false,
    promptDirective: 'Structure the script as a crisp S / A / B / C / D Tier List ranking items with clear verdicts per beat.',
    defaultBadges: ['S TIER · TOP PICK', 'A TIER · STRONG', 'B TIER · SOLID', 'D TIER · SKIP'],
    accentHex: '0xA855F7',
  },
  do_dont: {
    key: 'do_dont',
    label: "Do & Don't Contrast",
    hudKind: 'do_dont',
    splitScreen: false,
    promptDirective: 'Structure each beat as a sharp DON\'T (common mistake) vs DO (winning move) contrast.',
    defaultBadges: ["DON'T · COSTLY MISTAKE", 'DO · WINNING MOVE', "DON'T · COMMON TRAP", 'DO · PRO STANDARD'],
    accentHex: '0xEF4444',
  },
  two_column: {
    key: 'two_column',
    label: '2 Column Head-to-Head',
    hudKind: 'versus',
    splitScreen: false,
    promptDirective: 'Compare two clear options or strategies head-to-head with an objective scorecard verdict.',
    defaultBadges: ['OPTION A vs OPTION B', 'SPEED & COST', 'QUALITY SCORE', 'FINAL VERDICT'],
    accentHex: '0x6366F1',
  },
  this_or_that: {
    key: 'this_or_that',
    label: 'This or That Debate',
    hudKind: 'versus',
    splitScreen: false,
    promptDirective: 'Deliver rapid-fire binary THIS vs THAT choices designed to trigger comments and debate.',
    defaultBadges: ['ROUND 1 · THIS vs THAT', 'ROUND 2 · THIS vs THAT', 'ROUND 3 · THIS vs THAT', 'PICK YOUR SIDE'],
    accentHex: '0xD946EF',
  },
  three_column: {
    key: 'three_column',
    label: '3 Column Breakdown',
    hudKind: 'steps',
    splitScreen: false,
    promptDirective: 'Break the topic into 3 clean structured pillars (Pillar 1, Pillar 2, Pillar 3) plus a sharp payoff.',
    defaultBadges: ['PILLAR 1 / 3', 'PILLAR 2 / 3', 'PILLAR 3 / 3', 'THE TAKEAWAY'],
    accentHex: '0x06B6D4',
  },
  howto: {
    key: 'howto',
    label: 'How-To Tutorial (Step HUD)',
    hudKind: 'steps',
    splitScreen: false,
    promptDirective: 'Open with the finished outcome first, then walk through Step 1, Step 2, and Step 3 clearly.',
    defaultBadges: ['FINISHED RESULT', 'STEP 1 / 3', 'STEP 2 / 3', 'STEP 3 / 3'],
    accentHex: '0x38BDF8',
  },
  long_list: {
    key: 'long_list',
    label: 'Long List Listicle',
    hudKind: 'steps',
    splitScreen: false,
    promptDirective: 'Deliver a rapid numbered listicle (#1, #2, #3, #4) with escalating value.',
    defaultBadges: ['#1 · FAST WIN', '#2 · HIDDEN LEVER', '#3 · FORCE MULTIPLIER', '#4 · GAME CHANGER'],
    accentHex: '0x3B82F6',
  },
  pop_out_card: {
    key: 'pop_out_card',
    label: 'Pop-out Card / Review Verdict',
    hudKind: 'callout',
    splitScreen: false,
    promptDirective: 'Lead with the clear verdict/proof stat in the opening 3 seconds, then back it up with concrete callout points.',
    defaultBadges: ['VERDICT FIRST', 'PROOF CHECK', 'KEY STAT', 'FINAL CALL'],
    accentHex: '0xF97316',
  },
  split_screen: {
    key: 'split_screen',
    label: '50/50 Split Screen Reaction',
    hudKind: 'split',
    splitScreen: true,
    promptDirective: 'Write punchy commentary reacting directly to the visual proof shown on the upper screen.',
    defaultBadges: ['LIVE BREAKDOWN', 'LOOK CLOSELY', 'THE REAL REASON', 'BOTTOM LINE'],
    accentHex: '0x14B8A6',
  },
  grid_cutout: {
    key: 'grid_cutout',
    label: 'Grid & Cut Out Multi-Shot',
    hudKind: 'split',
    splitScreen: true,
    promptDirective: 'Fast visual-driven breakdown pairing rapid multi-shot visual comparisons with tight voiceover.',
    defaultBadges: ['A CLOSER LOOK', 'ANOTHER ANGLE', 'THE DETAIL', 'FULL PICTURE'],
    accentHex: '0x0284C7',
  },
  green_screen: {
    key: 'green_screen',
    label: 'Green Screen Explainer',
    hudKind: 'pip_frame',
    splitScreen: false,
    promptDirective: 'Walk the viewer through the proof on screen as an authority explainer pointing directly to evidence.',
    defaultBadges: ['ON SCREEN PROOF', 'KEY EVIDENCE', 'WHAT IT MEANS', 'ACTION STEP'],
    accentHex: '0x10B981',
  },
  logo_list: {
    key: 'logo_list',
    label: 'Logo List / Tool Stack',
    hudKind: 'callout',
    splitScreen: false,
    promptDirective: 'Spotlight the top tools, brands, or resources one by one with a crisp 1-line reason each wins.',
    defaultBadges: ['TOOL #1', 'TOOL #2', 'TOOL #3', 'BEST STACK'],
    accentHex: '0xF59E0B',
  },
  affiliate: {
    key: 'affiliate',
    label: 'Affiliate / 3s Proof Cycle',
    hudKind: 'callout',
    splitScreen: false,
    promptDirective: 'Agitate the pain in 3 seconds, show tangible proof immediately, and close with a single clear CTA.',
    defaultBadges: ['THE PAIN POINT', 'SEE THE PROOF', 'REAL RESULT', 'NEXT STEP'],
    accentHex: '0xF5C04A',
  },
  educational: {
    key: 'educational',
    label: 'Educational / Faceless (15/85)',
    hudKind: 'steps',
    splitScreen: false,
    promptDirective: 'Deliver an ultra-clear educational lesson using simple analogies and save-worthy takeaways.',
    defaultBadges: ['THE PARADOX', 'HOW IT WORKS', 'REAL EXAMPLE', 'SAVE THIS'],
    accentHex: '0x38BDF8',
  },
  paid_ad: {
    key: 'paid_ad',
    label: 'Paid Video Ad / UGC (+7% Safe)',
    hudKind: 'callout',
    splitScreen: false,
    promptDirective: 'Hit a scroll-stopping hook in frame 1, show product/offer proof by second 5, and keep the bottom clear for ad CTA.',
    defaultBadges: ['STOP SCROLLING', 'THE PROOF', 'WHY IT WINS', 'TRY IT TODAY'],
    accentHex: '0xF59E0B',
  },
  brand_organic: {
    key: 'brand_organic',
    label: 'Brand Marketing / Organic',
    hudKind: 'broll_grid',
    splitScreen: false,
    promptDirective: 'Tell a story-led brand insight that builds authority, saves, and DM shares.',
    defaultBadges: ['BRAND INSIGHT', 'THE SHIFT', 'PROOF POINT', 'FOLLOW FOR MORE'],
    accentHex: '0xF5C04A',
  },
  broll_grid: {
    key: 'broll_grid',
    label: 'B-Roll Grid (7/7 ★ Standard)',
    hudKind: 'broll_grid',
    splitScreen: false,
    promptDirective: 'Write a punchy, high-retention script with an irresistible 0-3s hook, 3 sharp insights, and a seamless loop CTA.',
    defaultBadges: ['WATCH THIS', 'THE INSIGHT', 'GO DEEPER', 'TAKEAWAY'],
    accentHex: '0xF5C04A',
  },
};

function resolveGenrePreset(genreId) {
  const key = String(genreId || '').trim().toLowerCase();
  if (key && Object.prototype.hasOwnProperty.call(GENRE_PRESET_RULES, key)) return GENRE_PRESET_RULES[key];
  const alias = key && require('./videoGenres').getGenre('script', key);
  if (alias && GENRE_PRESET_RULES[alias.base]) return GENRE_PRESET_RULES[alias.base];
  return GENRE_PRESET_RULES.auto;
}

/** Attach registry direction (visual bible, pacing, music, voice tone) to a preset copy. */
function enrichGenrePreset(preset, genre) {
  if (!preset || !genre) return preset;
  const master = getGenreMasterPrompt(preset.id);
  return {
    ...preset,
    genreRef: { tab: genre.tab, id: genre.id },
    visualBible: master ? master.visualBible : preset.visualStyle,
    voiceTone: genre.voice.tone,
    musicMood: genre.music.mood,
    mood: genre.style.mood,
  };
}

function genreText(opts) {
  return require('./videoGenres/director').generateGenreText(opts);
}

function resolveFormatPreset(formatId) {
  const key = normalizeFormatKey(formatId);
  return FORMAT_LAYOUT_PRESETS[key] || FORMAT_LAYOUT_PRESETS.broll_grid;
}

// ---------------------------------------------------------------------------
// 3. Sovereign Neural Voice Synthesizer (Gemini 2.5 Flash TTS -> 24 kHz WAV)
// ---------------------------------------------------------------------------
const GEMINI_VOICE_MAP = {
  v_imperial_pro: 'Orus',
  v_creator_bright: 'Kore',
  v_consultant_clear: 'Charon',
  v_narrator_doc: 'Enceladus',
  v_spanish_host: 'Aoede',
  v_french_host: 'Fenrir',
};

const EDGE_TTS_VOICE_MAP = {
  v_imperial_pro: 'en-US-AndrewNeural',
  v_creator_bright: 'en-US-AriaNeural',
  v_consultant_clear: 'en-US-GuyNeural',
  v_narrator_doc: 'en-US-ChristopherNeural',
  v_spanish_host: 'es-ES-AlvaroNeural',
  v_french_host: 'fr-FR-HenriNeural',
};

let edgeTtsProbeCache = null;
function resolveEdgeTtsBin() {
  if (edgeTtsProbeCache !== null) return edgeTtsProbeCache;
  const { spawnSync } = require('child_process');
  const home = require('os').homedir();
  const candidates = [process.env.EDGE_TTS_PATH, 'edge-tts', path.join(home, '.local', 'bin', 'edge-tts'), '/usr/local/bin/edge-tts'].filter(Boolean);
  for (const bin of candidates) {
    try {
      const r = spawnSync(bin, ['--version'], { encoding: 'utf8', windowsHide: true, timeout: 5000 });
      if (r.status === 0 || (r.stdout && /edge-tts/i.test(r.stdout)) || (r.stderr && /edge-tts/i.test(r.stderr))) {
        edgeTtsProbeCache = bin;
        return bin;
      }
    } catch { /* ignore */ }
  }
  edgeTtsProbeCache = '';
  return '';
}

function synthesizeEdgeTtsWav({ text, outPath, voiceId = 'v_imperial_pro' }) {
  const edgeBin = resolveEdgeTtsBin();
  if (!edgeBin) return { ok: false, provider: 'none', error: 'edge-tts CLI not found' };
  const { spawnSync } = require('child_process');
  const { resolveLabFfmpeg, mediaDurationSec } = require('./imperialVideoLabEngine');
  const ff = resolveLabFfmpeg();
  if (!ff.ok) return { ok: false, provider: 'none', error: 'FFmpeg required for WAV conversion' };
  const edgeVoice = EDGE_TTS_VOICE_MAP[voiceId] || 'en-US-AndrewNeural';
  const tmpMp3 = outPath + '.edge.mp3';
  try {
    const tts = spawnSync(edgeBin, ['--voice', edgeVoice, '--text', text, '--write-media', tmpMp3], {
      encoding: 'utf8',
      windowsHide: true,
      timeout: 35000,
    });
    if (tts.status !== 0 || !fs.existsSync(tmpMp3) || fs.statSync(tmpMp3).size < 256) {
      return { ok: false, provider: 'none', error: (tts.stderr || 'edge-tts failed').slice(0, 160) };
    }
    const conv = spawnSync(ff.path, ['-y', '-i', tmpMp3, '-ar', '24000', '-ac', '1', '-c:a', 'pcm_s16le', outPath], {
      encoding: 'utf8',
      windowsHide: true,
      timeout: 25000,
    });
    if (conv.status !== 0 || !fs.existsSync(outPath) || fs.statSync(outPath).size < 512) {
      return { ok: false, provider: 'none', error: 'WAV conversion failed' };
    }
    const durationSec = Math.max(1, Number((mediaDurationSec(ff.path, outPath) || 3).toFixed(2)));
    return {
      ok: true,
      path: outPath,
      provider: 'imperial-neural-voice-cli',
      voiceName: edgeVoice,
      durationSec,
      sizeBytes: fs.statSync(outPath).size,
    };
  } catch (e) {
    return { ok: false, provider: 'none', error: e.message };
  } finally {
    try { if (fs.existsSync(tmpMp3)) fs.unlinkSync(tmpMp3); } catch { /* ignore */ }
  }
}

function pcmToWavBuffer(pcmBuffer, sampleRate = 24000, numChannels = 1, bitsPerSample = 16) {
  const byteRate = (sampleRate * numChannels * bitsPerSample) / 8;
  const blockAlign = (numChannels * bitsPerSample) / 8;
  const dataSize = pcmBuffer.length;
  const header = Buffer.alloc(44);
  header.write('RIFF', 0);
  header.writeUInt32LE(36 + dataSize, 4);
  header.write('WAVE', 8);
  header.write('fmt ', 12);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(numChannels, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(byteRate, 28);
  header.writeUInt16LE(blockAlign, 32);
  header.writeUInt16LE(bitsPerSample, 34);
  header.write('data', 36);
  header.writeUInt32LE(dataSize, 40);
  return Buffer.concat([header, pcmBuffer]);
}

const ttsCooldown = new Map();

async function synthesizeSovereignVoiceWav({
  text,
  outPath,
  voiceId = 'v_imperial_pro',
  styleHint = '',
}) {
  const cleanText = String(text || '').replace(/\s+/g, ' ').trim().slice(0, 3200);
  if (!cleanText || !outPath) return { ok: false, provider: 'none', error: 'No text to speak' };

  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  const vc = require('./videoMedia/config');
  const ttsKeys = [...new Set([getGeminiKey(), vc.readEnv(['GEMINI_BROLL_API_KEY']), vc.readEnv(['GOOGLE_API_KEY'])].filter((k) => k && vc.isRealValue(k)))];
  const voiceName = GEMINI_VOICE_MAP[voiceId] || 'Orus';

  if (ttsKeys.length) {
    const promptText = styleHint
      ? `Read the following narration aloud in a ${styleHint} tone. Speak ONLY the narration text verbatim with zero preamble:\n\n${cleanText}`
      : cleanText;
    const models = [...new Set([process.env.SI_TTS_MODEL, 'gemini-2.5-flash-preview-tts', 'gemini-3.1-flash-tts-preview', 'gemini-2.5-pro-preview-tts'].filter(Boolean))];
    const attempts = [];
    for (const model of models) for (const key of ttsKeys) attempts.push({ model, key });
    const live = attempts.filter((a) => (ttsCooldown.get(a.model + '|' + a.key) || 0) < Date.now());
    for (const { model, key: geminiKey } of (live.length ? live : attempts)) {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 90000);
      try {
        const res = await fetch(`${GEMINI_BASE}/models/${model}:generateContent?key=${encodeURIComponent(geminiKey)}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [{ role: 'user', parts: [{ text: promptText }] }],
            generationConfig: {
              responseModalities: ['AUDIO'],
              speechConfig: {
                voiceConfig: {
                  prebuiltVoiceConfig: { voiceName },
                },
              },
            },
          }),
          signal: ctrl.signal,
        });
        if (!res.ok) {
          clearTimeout(timer);
          if ([401, 403, 404, 429].includes(res.status)) ttsCooldown.set(model + '|' + geminiKey, Date.now() + 10 * 60000);
          continue;
        }
        const json = await res.json();
        clearTimeout(timer);
        const parts = json?.candidates?.[0]?.content?.parts || [];
        const aud = parts.find((p) => p.inlineData?.data);
        if (!aud) continue;
        const rawBuf = Buffer.from(aud.inlineData.data, 'base64');
        const mime = String(aud.inlineData.mimeType || '');
        let wavBuf = rawBuf;
        let sampleRate = 24000;
        if (mime.includes('L16') || mime.includes('pcm')) {
          const rm = mime.match(/rate=(\d+)/);
          if (rm) sampleRate = Number(rm[1]) || 24000;
          wavBuf = pcmToWavBuffer(rawBuf, sampleRate, 1, 16);
        }
        fs.writeFileSync(outPath, wavBuf);
        const durationSec = Math.max(1, Number(((wavBuf.length - 44) / (sampleRate * 2)).toFixed(2)));
        return {
          ok: true,
          path: outPath,
          provider: 'imperial-neural-tts',
          model,
          voiceName,
          durationSec,
          sizeBytes: wavBuf.length,
        };
      } catch {
        clearTimeout(timer);
      }
    }
  }

  // Tier 2: Local Neural Voice CLI (edge-tts -> 24 kHz WAV)
  try {
    const edgeRes = synthesizeEdgeTtsWav({ text: cleanText, outPath, voiceId });
    if (edgeRes.ok) return edgeRes;
  } catch { /* ignore */ }

  // Tier 3: Local OS voice fallback when neural TTS is offline
  try {
    const { speakWithSystemVoice } = require('./imperialVideoLabEngine');
    if (speakWithSystemVoice(cleanText, outPath, voiceId) && fs.existsSync(outPath)) {
      return {
        ok: true,
        path: outPath,
        provider: 'imperial-local-voice',
        voiceName: voiceId,
        sizeBytes: fs.statSync(outPath).size,
      };
    }
  } catch { /* ignore */ }

  return { ok: false, provider: 'none', error: 'No TTS voice engine succeeded' };
}

// ---------------------------------------------------------------------------
// 4. Grok Imagine / Extend Prompt Builder (keeps Grok spec synced on every project)
// ---------------------------------------------------------------------------
function buildGrokVideoSpec({ topic, genrePreset, formatPreset, scenes = [], brandName = 'Social Imperialism' }) {
  const parts = scenes.slice(0, 4).map((sc, i) => (
    `Part ${i + 1}: ${sc.visualQuery || sc.visualPrompt || topic}. Style: ${genrePreset.visualStyle}. Camera motion: smooth cinematic move.`
  ));
  return withFaceSafePrompt([
    `Imperial Cinema Video Prompt (${genrePreset.label} · ${formatPreset.label} · ${brandName}):`,
    ...parts,
  ].join('\n'));
}

// ---------------------------------------------------------------------------
// 5. Tab 1 — Imperial Video Studio ★ Preset Planner (Gemini + 5-Agent Director + 7/7 Pass)
// ---------------------------------------------------------------------------
async function planTab1StudioProduction({
  topic,
  durationSec = 85,
  genreId = '',
  formatId = '',
  aspectRatio = '9:16',
  brandDna = {},
  sourceText = '',
  formatCard = false,
}) {
  const cleanTopic = String(topic || 'Creator growth strategy').trim();
  const dur = Math.max(15, Math.min(180, Number(durationSec) || 85));
  const brandName = String(brandDna?.brandName || 'Social Imperialism').trim();
  const audience = String(brandDna?.audience || 'creators, founders, and marketers').trim();
  const voiceTone = String(brandDna?.voiceTone || 'authoritative, clear, punchy').trim();

  const registry = require('./videoGenres');
  const gdir = require('./videoGenres/director');
  const resolved = registry.resolveGenre('script', genreId, cleanTopic);
  let genreDef = resolved.genre;
  let genrePreset = resolveGenrePreset(genreDef.base);
  const autoGenre = resolved.source === 'auto' || resolved.source === 'fallback';
  const autoFormat = !formatId || formatId === 'auto';
  let formatPreset = resolveFormatPreset(autoFormat ? genreDef.defaultFormat : formatId);
  const masterPrompt = getGenreMasterPrompt(genrePreset.id);

  const wordTarget = Math.max(45, Math.min(260, Math.round(dur * genreDef.pacing.wordsPerSec)));
  const beatCount = dur <= 35 ? 4 : dur <= 70 ? 5 : 6;
  const masterPromptBlock = masterPrompt
    ? [
        `\nSPECIALIST MASTER PROMPT (${masterPrompt.title}):`,
        `- Directive: ${masterPrompt.directive}`,
        `- Visual Bible: ${masterPrompt.visualBible}`,
        `- Shot Grammar: ${masterPrompt.shotGrammar}`,
        `- Audio Rule: ${masterPrompt.audioRule}`,
        `- Continuity Locks: ${masterPrompt.continuityChecklist.join(' | ')}`,
      ].join('\n')
    : '';
  const genreBlock = gdir.genrePromptBlock(genreDef);

  const prompt = `You are the Social Imperialism 5-Agent Viral Video Director (7/7 Platform Originality Standard).
Produce a complete, topic-exact video production blueprint in STRICT JSON (no markdown fences).

BRIEF:
- Topic: ${cleanTopic}
- Brand: ${brandName} (Audience: ${audience}; Tone: ${voiceTone})
- Target Duration: ${dur} seconds (target spoken script: ~${wordTarget} words across ${beatCount} beats)
- Aspect Ratio: ${aspectRatio}
- Requested Genre: ${autoGenre ? 'AUTO-DETECT best genre from: ' + Object.keys(GENRE_PRESET_RULES).filter((k) => k !== 'auto').join(', ') : genrePreset.id + ' (' + genrePreset.label + ') — Visual style: ' + genrePreset.visualStyle}
- Requested Layout Format: ${autoFormat ? 'AUTO-DETECT best format from: ' + Object.keys(FORMAT_LAYOUT_PRESETS).join(', ') : formatPreset.key + ' (' + formatPreset.label + ') — Rule: ' + formatPreset.promptDirective}${genreBlock}${masterPromptBlock}

MANDATORY RULES:
1. ZERO generic filler ("Hey guys", "In this video", "Stop scrolling. Here is the truth"). Write sharp, specific, factual/vivid lines strictly about "${cleanTopic}".
2. Every beat MUST include a concrete, literal 3-6 word stock-footage visual search query (e.g., "bioluminescent jellyfish deep ocean", "boxer hitting heavy bag gym") that is DIFFERENT for every single beat (Zero-Repeat B-Roll!) and shows "${cleanTopic}" or that beat's spoken line, never generic filler.
3. Every beat MUST include a short uppercase HUD badge/callout (<=26 chars) that matches the chosen layout format (e.g., "S TIER · ...", "DON'T · ..." / "DO · ...", "STEP 1/3 · ...", "VERDICT · ...").
4. Close with a crisp takeaway or loop bridge mentioning ${brandName}.

Return STRICT JSON ONLY:
{
  "detectedGenreId": "${genrePreset.id}",
  "detectedFormatKey": "${formatPreset.key}",
  "title": "Punchy title <= 64 chars",
  "hook": "Opening 0-3s hook line",
  "beats": [
    {
      "badge": "UPPERCASE FORMAT HUD <= 26 CHARS",
      "callout": "Short on-screen proof line <= 42 chars",
      "spoken": "Natural spoken voiceover sentence(s) for this beat",
      "visualQuery": "literal 3-6 word HD video search query",
      "aiVisualPrompt": "detailed cinematic visual prompt matching genre style"
    }
  ]
}`;

  let aiObj = null;
  let aiProvider = 'system-director';
  let aiModel = 'director-fallback';
  const formatPlan = require('./videoFormats/plan');
  let card = null;
  if (formatCard && !autoFormat && formatPlan.isFormatCard(formatPreset.key)) {
    card = await formatPlan.planFormat({ key: formatPreset.key, topic: cleanTopic, durationSec: dur, source: sourceText, tone: genreId ? genreDef.voice.tone : '', generate: require('./videoFormats/text').formatText, parse: parseJsonFromAi });
    if (card) {
      aiObj = { title: card.title, hook: card.beats[0].spoken, beats: card.beats };
      aiProvider = card.provider;
      aiModel = card.model || 'format-director';
      formatPreset = { ...formatPreset, card: true, subject: card.subject };
    } else {
      formatPreset = { ...formatPreset, card: true, subject: cleanTopic };
    }
  }
  if (!card) try {
    const ai = await genreText({
      prompt: sourceText ? prompt + '\n\nSOURCE MATERIAL (stay faithful to it):\n' + sourceText : prompt,
      systemInstruction: 'You are an elite viral video director and scriptwriter. Return ONLY valid JSON.',
      temperature: 0.72,
      jsonMode: true,
    });
    if (ai?.text) {
      aiObj = parseJsonFromAi(ai.text, null);
      if (aiObj && Array.isArray(aiObj.beats) && aiObj.beats.length >= 3) {
        aiProvider = ai.provider || 'gemini';
        aiModel = ai.model || 'gemini-3.5-flash';
      }
    }
  } catch { /* fallback below */ }

  const detected = autoGenre && aiObj?.detectedGenreId ? registry.getGenre('script', aiObj.detectedGenreId) : null;
  if (detected) {
    genreDef = detected;
    genrePreset = resolveGenrePreset(detected.base);
  }
  if (autoFormat && aiObj?.detectedFormatKey && FORMAT_LAYOUT_PRESETS[aiObj.detectedFormatKey]) {
    formatPreset = FORMAT_LAYOUT_PRESETS[aiObj.detectedFormatKey];
  }

  // Fallback to 5-Agent Autonomous Media Director if Gemini didn't return structured beats
  let beats = Array.isArray(aiObj?.beats) && aiObj.beats.length >= 3 ? aiObj.beats : null;
  let directorManifest = null;
  if (!beats) {
    try {
      const dir = await generateViralVideoManifest({
        topic: cleanTopic,
        genre: genrePreset.directorGenreId,
        aspectRatio,
        durationSec: dur,
        brandContext: { brandName, tone: voiceTone },
        resolveLiveMedia: false,
      });
      directorManifest = dir?.manifest || null;
      const segs = Array.isArray(dir?.manifest?.segments) ? dir.manifest.segments : [];
      // Reject generic hardcoded genre sample stories (e.g. "The door is already open.")
      const topicTokens = new Set(relevance.tokens(cleanTopic));
      const onTopic = segs.filter((seg) => relevance.tokens(String(seg.script_line || '')).some((t) => topicTokens.has(t))).length;
      const isGenericSample = onTopic < Math.min(2, segs.length) || segs.some((seg) => /door is already open|offer is still in the bag/i.test(String(seg.script_line || '')));
      if (segs.length >= 3 && !isGenericSample) {
        beats = segs.slice(0, beatCount).map((seg, i) => ({
          badge: formatPreset.defaultBadges[i % formatPreset.defaultBadges.length],
          callout: String(seg.script_line || cleanTopic).slice(0, 42),
          spoken: String(seg.script_line || cleanTopic),
          visualQuery: String(seg.media_routing?.query_or_prompt || `${cleanTopic} ${genrePreset.stockModifiers[i % genrePreset.stockModifiers.length]}`),
          aiVisualPrompt: `${cleanTopic}, ${genrePreset.visualStyle}`,
        }));
      }
    } catch { /* fallback below */ }
  }

  if (!beats) {
    const facts = await gdir.fetchReferenceFacts(cleanTopic);
    beats = gdir.offlineBeats(genreDef, cleanTopic, beatCount, { facts, brandName, maxFact: Math.max(80, Math.min(170, Math.round((dur / beatCount) * 14))) });
  }
  // Normalize beats cleanly
  beats = card ? card.beats : beats.slice(0, 6).map((b, i) => ({
    index: i + 1,
    badge: (sanitizeViewerBadge(b.badge, { internalLabels: [formatPreset.label, formatPreset.key, genrePreset?.label, genrePreset?.id], max: 28 }) || formatPreset.defaultBadges[i % formatPreset.defaultBadges.length]).toUpperCase().slice(0, 28),
    callout: String(b.callout || '').trim().slice(0, 46),
    spoken: String(b.spoken || b.line || '').replace(/\s+/g, ' ').trim(),
    visualQuery: anchoredVisualQuery(cleanTopic, b.spoken || b.line || '', String(b.visualQuery || `${cleanTopic} ${genrePreset.stockModifiers[i % genrePreset.stockModifiers.length]}`).trim(), i),
    aiVisualPrompt: String(b.aiVisualPrompt || `${cleanTopic}. ${b.spoken || b.line || ''}, ${genrePreset.visualStyle}`).trim(),
  })).filter((b) => b.spoken);
  if (formatPreset.card && !card) beats = formatPlan.fromBeats(formatPreset.key, beats, cleanTopic);
  genrePreset = enrichGenrePreset(genrePreset, genreDef);

  const scriptText = beats.map((b) => b.spoken).join(' ');
  const directorGenre = findGenre(genrePreset.directorGenreId);
  const originality = evaluateVideoOriginality({
    genre: directorGenre.id,
    durationSec: dur,
    aspectRatio,
    rawClipPct: 0.12,
    humanFacePct: 0.45,
    voiceoverPct: 0.92,
    maxUncutClipSec: 3,
    cutsPerMin: Math.round(60 / genrePreset.pacingAslSec),
    wordsPerMin: Math.round((scriptText.split(/\s+/).length / Math.max(15, dur)) * 60),
    usesRealisticAi: !!genrePreset.allowAiImage,
    aiDisclosed: true,
    safeZoneCompliant: true,
    audioLufs: -14,
  });

  const grokVideoPrompt = buildGrokVideoSpec({
    topic: cleanTopic,
    genrePreset,
    formatPreset,
    scenes: beats,
    brandName,
  });

  return {
    title: String(aiObj?.title || cleanTopic).slice(0, 120),
    hook: String(aiObj?.hook || beats[0]?.spoken || cleanTopic),
    scriptText,
    beats,
    visualQueries: beats.map((b) => b.visualQuery),
    genrePreset,
    genreSource: detected ? 'auto' : resolved.source,
    requestedGenre: resolved.requested,
    formatPreset,
    targetDurationSec: dur,
    aspectRatio,
    aiProvider,
    aiModel,
    originality,
    directorManifest,
    grokVideoPrompt,
    safeZone: UNIVERSAL_SAFE_ZONE_9_16,
  };
}

// ---------------------------------------------------------------------------
// 6. Tab 2 — Animated Doc Preset Planner (Character Sheet + 3D / Painterly Storyboard)
// ---------------------------------------------------------------------------
async function planAnimatedDocProduction({
  topic,
  styleMode = 'stylized_3d',
  genreId = '',
  aspectRatio = '9:16',
  durationSec = 90,
  brandDna = {},
  sourceText = '',
  formatCard = false,
}) {
  const cleanTopic = String(topic || 'How Ancient Engineers Built Subterranean Aqueducts').trim();
  const registry = require('./videoGenres');
  const gdir = require('./videoGenres/director');
  const genreDef = registry.getGenre('animated-doc', genreId) || registry.resolveGenre('animated-doc', styleMode, cleanTopic).genre;
  const isPainterly = genreDef.id === 'painterly';
  const styleLabel = genreDef.label;
  const genrePreset = enrichGenrePreset(GENRE_PRESET_RULES[genreDef.base], genreDef);
  const docMaster = getGenreMasterPrompt(genrePreset.id);
  const styleDirection = isPainterly
    ? 'European painterly art-house 3D animation (Arcane / Loving Vincent feel): expressive brushstrokes, warm chiaroscuro shadows, dramatic historical composition.'
    : genreDef.id === 'stylized_3d'
      ? 'Stylized 3D animated documentary (Pixar / Unreal Engine cinematic feel): volumetric rim lighting, expressive stylized characters, dynamic camera dollies.'
      : (docMaster ? docMaster.directive + ' ' + docMaster.visualBible + ' ' + docMaster.shotGrammar : genrePreset.visualStyle);
  const dur = Math.max(30, Math.min(180, Number(durationSec) || 90));
  const sceneCount = dur <= 40 ? 4 : dur <= 65 ? 5 : dur <= 125 ? 6 : 7;
  const brandName = String(brandDna?.brandName || 'Social Imperialism').trim();

  const prompt = `You are an award-winning ${styleLabel} Director for Social Imperialism.
Build a topic-exact Character Sheet + ${sceneCount}-scene documentary storyboard for "${cleanTopic}" (${dur}s, ${aspectRatio}).

STYLE DIRECTION:
${styleDirection}${gdir.genrePromptBlock(genreDef)}${sourceText ? '\n\nSOURCE MATERIAL (stay faithful to it):\n' + sourceText : ''}

MANDATORY RULES:
1. Write vivid, historically/factually grounded documentary narration strictly about "${cleanTopic}" — ZERO generic placeholders!
2. Each scene MUST have a unique literal visualQuery (3-6 concrete visual words) AND a detailed artPrompt in ${styleLabel} style, both strictly about "${cleanTopic}".
3. Keep each scene's spoken narration ~22-35 words so narration feels rich, cinematic, and well-paced.

Return STRICT JSON ONLY:
{
  "title": "Documentary title <= 64 chars",
  "characterSheet": {
    "leadSubject": "Primary visual subject or historical figure look description",
    "palette": ["#hex1", "#hex2", "#hex3"],
    "cameraStyle": "Camera movement & lighting signature"
  },
  "scenes": [
    {
      "kicker": "ACT I · SCENE TITLE",
      "title": "Punchy scene heading <= 44 chars",
      "line": "Cinematic documentary narrator line (22-35 words)",
      "visualQuery": "unique 3-6 word literal HD video search query",
      "artPrompt": "detailed ${styleLabel} scene artwork prompt"
    }
  ]
}`;

  let aiObj = null;
  let aiProvider = 'system-director';
  let aiModel = 'doc-fallback';
  try {
    const ai = await (formatCard ? require('./videoFormats/text').formatText : genreText)({
      prompt: formatCard && require('./videoFormats/doc').lookFor(genreDef.id) ? require('./videoFormats/doc').docPrompt({ topic: cleanTopic, look: require('./videoFormats/doc').lookFor(genreDef.id), sceneCount, durationSec: dur, sourceText }) : formatCard ? prompt.replace(/~22-35 words/, 'about ' + Math.max(12, Math.round((dur * 1.9) / sceneCount)) + ' words').replace('(22-35 words)', '(about ' + Math.max(12, Math.round((dur * 1.9) / sceneCount)) + ' words)') + '\n\nKeep every scene strictly about "' + cleanTopic + '". Do not mention brands, marketing or AI tools. Each artPrompt describes one single, different concrete scene. Keep people dressed for the period of that scene.' : prompt,
      systemInstruction: 'You are a master documentary writer & 3D art director. Return ONLY valid JSON.',
      temperature: 0.75,
      jsonMode: true,
    });
    if (ai?.text) {
      aiObj = parseJsonFromAi(ai.text, null);
      if (aiObj && Array.isArray(aiObj.scenes) && aiObj.scenes.length >= 3) {
        aiProvider = ai.provider || 'gemini';
        aiModel = ai.model || 'gemini-3.5-flash';
      }
    }
  } catch { /* fallback below */ }

  const rawScenes = Array.isArray(aiObj?.scenes) && aiObj.scenes.length >= 3
    ? aiObj.scenes.slice(0, sceneCount)
    : gdir.offlineDocScenes(genreDef, cleanTopic, sceneCount, { facts: await gdir.fetchReferenceFacts(cleanTopic), brandName });

  const slides = rawScenes.map((sc, idx) => ({
    kicker: sanitizeViewerBadge(String(sc.kicker || '').split(styleLabel).join('').replace(/^[\s·:-]+/, ''), { internalLabels: [genrePreset.label, genrePreset.id], max: 48, fallback: idx === rawScenes.length - 1 ? 'Finale' : `Chapter ${idx + 1}` }),
    title: require('./videoFormats/plan').tidy(sc.title || `${cleanTopic} (${idx + 1})`, 52),
    line: formatCard ? require('./videoFormats/doc').fitLine(sc.line || sc.narration || '', Math.max(12, Math.round((dur * 2.1) / sceneCount))) : String(sc.line || sc.narration || '').replace(/\s+/g, ' ').trim(),
    visualQuery: formatCard && sc.visualQuery ? String(sc.visualQuery).trim().slice(0, 80) : anchoredVisualQuery(cleanTopic, sc.line || sc.narration || '', String(sc.visualQuery || `${cleanTopic} scene ${idx + 1}`).trim(), idx),
    artPrompt: withFaceSafePrompt(String(sc.artPrompt || `${styleLabel} of ${cleanTopic}`).trim()),
    voiceId: genreDef.voice.id,
  }));

  const grokVideoPrompt = buildGrokVideoSpec({
    topic: cleanTopic,
    genrePreset,
    formatPreset: { label: styleLabel },
    scenes: slides,
    brandName,
  });

  return {
    title: String(aiObj?.title || cleanTopic).slice(0, 120),
    styleMode: genreDef.id,
    styleLabel,
    genrePreset,
    genreDef,
    aspectRatio,
    durationSec: dur,
    characterSheet: aiObj?.characterSheet || {
      leadSubject: cleanTopic,
      palette: isPainterly ? ['#d97706', '#292524', '#fef3c7'] : genreDef.id === 'stylized_3d' ? ['#38bdf8', '#0f172a', '#f5c04a'] : docPalette(genreDef),
      cameraStyle: isPainterly ? 'Slow painterly parallax pans & warm chiaroscuro' : genreDef.id === 'stylized_3d' ? 'Volumetric 3D dolly moves & crisp rim light' : (docMaster ? docMaster.shotGrammar : genreDef.broll.shots.join(', ')),
    },
    slides,
    aiProvider,
    aiModel,
    grokVideoPrompt,
  };
}

// ---------------------------------------------------------------------------
// 7. Tab 6 — Motion Explainer AI Storyboard Enhancer (Gemini + Style-Specific Rules)
// ---------------------------------------------------------------------------
function docPalette(genre) {
  const { PALETTES } = require('./videoVariety/catalog');
  const p = PALETTES.find((x) => x.id === genre.style.palettes[0]) || PALETTES[0];
  return [p.accent, p.bg, p.accent2];
}

async function planMotionExplainerScenes({ topic, styleId, aspectRatio = '9:16', durationSec = 14, brandDna = {} }) {
  const registry = require('./videoGenres');
  const gdir = require('./videoGenres/director');
  const genreDef = registry.resolveGenre('explainer', styleId, topic).genre;
  const cleanTopic = String(topic || 'How to double video retention').trim();
  const brandName = String(brandDna?.brandName || 'Social Imperialism').trim();
  const styleDirectives = {
    'percussion-type-stomp': 'Fast kinetic stomp typography — short 3-6 word slam headlines, urgent callouts, rapid rhythm.',
    'spatial-glass-tour': 'Clean SaaS / product glass-card walkthrough — clear UI step badges, crisp value proof.',
    'quote-highlighter-reel': 'Editorial highlighted pull-quotes — sharp contrarian quotes and memorable insights.',
    'stat-chart-race': 'Data & metric story — concrete percentages, before/after benchmarks, and proof callouts.',
  };
  const prompt = `Write a 4-scene Motion Explainer storyboard for "${cleanTopic}" (Brand: ${brandName}, Style: ${styleId} — ${styleDirectives[styleId] || genreDef.narrative.directive}, ${durationSec}s, ${aspectRatio}).${gdir.genrePromptBlock(genreDef)}
Return STRICT JSON ONLY:
{
  "title": "Sharp explainer title <= 60 chars",
  "scenes": [
    {
      "kicker": "01 · SHORT TAG <= 22 CHARS",
      "headline": "Punchy headline <= 46 chars (no repeated words)",
      "callout": "Short stat or proof badge <= 34 chars",
      "narration": "Crisp 1-sentence spoken voiceover line (10-18 words)",
      "visualQuery": "unique 3-5 word literal HD video search query"
    }
  ]
}`;
  try {
    const ai = await genreText({
      prompt,
      systemInstruction: 'Return ONLY valid JSON with exactly 4 topic-specific scenes.',
      temperature: 0.7,
      jsonMode: true,
    });
    const parsed = parseJsonFromAi(ai?.text, null);
    if (parsed && Array.isArray(parsed.scenes) && parsed.scenes.length >= 3) {
      const step = durationSec / parsed.scenes.length;
      return {
        ok: true,
        provider: ai.provider || 'gemini',
        model: ai.model || 'gemini-3.5-flash',
        title: String(parsed.title || cleanTopic).slice(0, 80),
        scenes: parsed.scenes.slice(0, 4).map((sc, i) => ({
          kicker: sanitizeViewerBadge(sc.kicker, { internalLabels: [styleId], max: 26, fallback: `0${i + 1} · INSIGHT` }).toUpperCase(),
          headline: String(sc.headline || cleanTopic).replace(/\b(why|how|what)\s+\1\b/gi, '$1').trim().slice(0, 56),
          callout: sanitizeViewerBadge(sc.callout, { internalLabels: [styleId, genreDef.label], max: 38, loose: true }),
          narration: String(sc.narration || '').replace(/\s+/g, ' ').trim(),
          visualQuery: anchoredVisualQuery(cleanTopic, sc.narration || '', String(sc.visualQuery || cleanTopic).trim(), i),
          startSec: Number((i * step).toFixed(2)),
          endSec: Number(((i + 1) * step).toFixed(2)),
        })),
      };
    }
  } catch { /* fallback cleanly to built-in storyboard */ }
  const facts = await gdir.fetchReferenceFacts(cleanTopic);
  return { ok: false, fallbackScenes: gdir.offlineExplainerScenes(genreDef, cleanTopic, durationSec, { facts, brandName }) };
}

// ---------------------------------------------------------------------------
// 8. Format-Specific Visual HUD Filter Builder for FFmpeg (Safe-Zone Compliant)
// ---------------------------------------------------------------------------
function buildFormatOverlayFilters({
  formatPreset,
  beats = [],
  width = 720,
  height = 1280,
  durationSec = 20,
  fontFile = null,
}) {
  if (!fontFile || !formatPreset) return [];
  const { escapeDrawtext, escapeFontPath } = require('./imperialVideoLabEngine');
  const fp = escapeFontPath(fontFile);
  const filters = [];
  const isPortrait = height > width;
  const isWide = width > height;
  const list = Array.isArray(beats) && beats.length
    ? beats
    : (formatPreset.defaultBadges || []).map((badge, i) => ({ index: i + 1, badge, callout: '' }));
  if (!list.length) return [];
  const segDur = Math.max(1.5, durationSec / list.length);
  const pillY = isWide ? 196 : (height <= 750 ? 228 : Math.max(350, Math.round(height * 0.285)));
  const pillX = isWide ? 56 : 44;
  const pillW = Math.min(width - pillX * 2, isWide ? 560 : 540);
  const accent = formatPreset.accentHex || '0xF5C04A';
  const kind = formatPreset.hudKind || 'broll_grid';

  // Split-screen center divider: vertical bar on 16:9 hstack, horizontal bar on portrait/square vstack
  if (formatPreset.splitScreen) {
    if (isWide) {
      const midX = Math.round(width / 2) - 3;
      filters.push(`drawbox=x=${midX}:y=0:w=6:h=${height}:color=${accent}@0.95:t=fill`);
    } else {
      const midY = Math.round(height / 2) - 3;
      filters.push(`drawbox=x=0:y=${midY}:w=${width}:h=6:color=${accent}@0.95:t=fill`);
    }
  }

  // Versus (2 Column / This or That) side-by-side center divider + A/B header pills
  if (kind === 'versus') {
    const midX = Math.round(width / 2) - 2;
    const divY = pillY + 108;
    const divH = Math.max(140, Math.round(height * 0.42));
    filters.push(`drawbox=x=${midX}:y=${divY}:w=4:h=${divH}:color=${accent}@0.82:t=fill`);
    filters.push(`drawbox=x=${midX - 28}:y=${divY + Math.round(divH / 2) - 22}:w=56:h=44:color=0x071124@0.92:t=fill`);
    filters.push(`drawtext=fontfile=${fp}:expansion=none:text='VS':fontsize=22:fontcolor=${accent}:x=${midX - 15}:y=${divY + Math.round(divH / 2) - 10}`);
  }

  // Green screen PiP proof frame accent + presenter corner inset
  if (kind === 'pip_frame') {
    const fx = isWide ? 48 : 34;
    const fy = pillY + 56;
    const fw = width - fx * 2;
    const fh = Math.round(height * (isWide ? 0.50 : 0.46));
    filters.push(`drawbox=x=${fx}:y=${fy}:w=${fw}:h=${fh}:color=${accent}@0.75:t=4`);
    const pipW = isWide ? 210 : 156;
    const pipH = isWide ? 124 : 156;
    filters.push(`drawbox=x=${fx + fw - pipW - 14}:y=${fy + fh - pipH - 14}:w=${pipW}:h=${pipH}:color=0x071124@0.58:t=fill`);
    filters.push(`drawbox=x=${fx + fw - pipW - 14}:y=${fy + fh - pipH - 14}:w=${pipW}:h=${pipH}:color=${accent}@0.90:t=3`);
  }

  // Tier List right-side S/A/B/C rank ladder
  if (kind === 'tier_list') {
    const ladderX = width - 76;
    const ladderColors = ['0xA855F7', '0x38BDF8', '0xF5C04A', '0xEF4444'];
    const tiers = ['S', 'A', 'B', 'C'];
    tiers.forEach((tr, ti) => {
      const ly = pillY + ti * 46;
      filters.push(`drawbox=x=${ladderX}:y=${ly}:w=44:h=38:color=${ladderColors[ti]}@0.88:t=fill`);
      filters.push(`drawtext=fontfile=${fp}:expansion=none:text='${tr}':fontsize=22:fontcolor=0x071124:x=${ladderX + 14}:y=${ly + 8}`);
    });
  }

  list.forEach((b, idx) => {
    const t0 = (idx * segDur).toFixed(2);
    const t1 = Math.min(durationSec, (idx + 1) * segDur).toFixed(2);
    const en = `between(t\\,${t0}\\,${t1})`;
    const shown = viewerFormatBeat(b, idx, formatPreset);
    if (!shown.badge) return;
    const badgeText = escapeDrawtext(shown.badge).replace(/\\%/g, '%');
    const calloutText = escapeDrawtext(shown.callout).replace(/\\%/g, '%');

    // Dynamic color per beat for Tier List, Do/Don't, and Versus formats
    let beatColor = accent;
    if (kind === 'do_dont') {
      beatColor = /DON/i.test(shown.badge) ? '0xEF4444' : '0x10B981';
    } else if (kind === 'tier_list') {
      const tierColors = ['0xA855F7', '0x38BDF8', '0xF5C04A', '0xEF4444'];
      beatColor = tierColors[idx % tierColors.length];
    } else if (kind === 'versus') {
      beatColor = idx % 2 === 0 ? '0x38BDF8' : '0xD946EF';
    }

    // Format badge pill (left-aligned, or alternating left/right for versus)
    const activePillX = kind === 'versus' && idx % 2 === 1 ? Math.max(pillX, width - pillW - pillX) : pillX;
    filters.push(`drawbox=x=${activePillX}:y=${pillY}:w=${pillW}:h=46:color=0x071124@0.84:t=fill:enable='${en}'`);
    filters.push(`drawbox=x=${activePillX}:y=${pillY}:w=10:h=46:color=${beatColor}@1:t=fill:enable='${en}'`);
    filters.push(
      `drawtext=fontfile=${fp}:expansion=none:text='${badgeText}':fontsize=${isPortrait ? 22 : 20}:fontcolor=${beatColor}:x=${activePillX + 22}:y=${pillY + 12}:enable='${en}'`
    );

    // Step progress dots for Steps / How-To / 3-Column / Long List
    if (kind === 'steps') {
      const dotY = pillY + 52;
      const totalSteps = Math.min(5, list.length);
      for (let s = 0; s < totalSteps; s += 1) {
        const active = s <= idx;
        filters.push(`drawbox=x=${activePillX + s * 46}:y=${dotY}:w=36:h=6:color=${active ? beatColor : '0x334155'}@0.95:t=fill:enable='${en}'`);
      }
    }

    // Pop-out callout card (for all formats when calloutText is present)
    if (calloutText) {
      const cardY = kind === 'steps' ? pillY + 66 : pillY + 54;
      filters.push(`drawbox=x=${activePillX}:y=${cardY}:w=${pillW}:h=44:color=0x0f172a@0.80:t=fill:enable='${en}'`);
      filters.push(
        `drawtext=fontfile=${fp}:expansion=none:text='${calloutText}':fontsize=${isPortrait ? 20 : 19}:fontcolor=white:x=${activePillX + 18}:y=${cardY + 12}:enable='${en}'`
      );
    }
  });

  return filters;
}

// ---------------------------------------------------------------------------
// 9. Connected Engines Summary Helper (for UI transparency)
// ---------------------------------------------------------------------------
function formatWhiteLabelVoiceEngine(raw) {
  const v = String(raw || '').toLowerCase();
  if (!v || v === 'none') return 'Studio Audio';
  if (v.includes('foley') && (v.includes('neural') || v.includes('tts') || v.includes('voice'))) {
    return 'Imperial Neural Voice + 48kHz Foley';
  }
  if (v.includes('foley')) return '48kHz Procedural Foley';
  if (v.includes('cli')) return 'Imperial Neural Voice CLI';
  if (v.includes('local') || v.includes('system')) return 'Imperial Local Voice';
  return 'Imperial Neural Voice';
}

function formatWhiteLabelAiEngine(provider) {
  const p = String(provider || '').toLowerCase();
  if (!p || p.includes('fallback') || p.includes('code-motion')) return 'Imperial Code-Motion Engine';
  return 'Imperial AI Director';
}

function getConnectedVideoEnginesSummary() {
  const ai = getProviderStatus();
  const { resolveLabFfmpeg } = require('./imperialVideoLabEngine');
  return {
    aiDirector: !!(ai.providers?.gemini?.configured || ai.providers?.openrouter?.configured || require('./videoGenres/providers').providerKey('text_secondary') || require('./videoGenres/providers').defaultProbe().has('director_cli')),
    neuralVoiceTts: !!(ai.providers?.gemini?.configured || resolveEdgeTtsBin()),
    edgeTtsCli: !!resolveEdgeTtsBin(),
    multiProviderFailover: !!ai.providers?.openrouter?.configured,
    aiVisualEngine: !!(ai.providers?.gemini?.configured || ai.providers?.fal?.configured || require('./videoGenres/providers').providerKey('image_secondary')),
    pexels: !!process.env.PEXELS_API_KEY,
    pixabay: !!process.env.PIXABAY_API_KEY,
    unsplash: !!(process.env.UNSPLASH_ACCESS_KEY || process.env.UNSPLASH_API_KEY),
    flickr: !!require('./videoGenres/providers').providerKey('stock_flickr'),
    aiVideoEngine: !!require('./videoMedia/config').providerKey('image_broll') || !!require('./videoMedia/config').providerKey('image_secondary'),
    cinemaPromptSpec: true,
    ffmpegReady: !!resolveLabFfmpeg().ok,
    loudnessTarget: '-14 LUFS',
  };
}

module.exports = {
  GENRE_PRESET_RULES,
  FORMAT_LAYOUT_PRESETS,
  normalizeFormatKey,
  resolveGenrePreset,
  enrichGenrePreset,
  resolveFormatPreset,
  synthesizeSovereignVoiceWav,
  planTab1StudioProduction,
  planAnimatedDocProduction,
  planMotionExplainerScenes,
  buildFormatOverlayFilters,
  buildGrokVideoSpec,
  getConnectedVideoEnginesSummary,
  formatWhiteLabelVoiceEngine,
  formatWhiteLabelAiEngine,
  resolveEdgeTtsBin,
  synthesizeEdgeTtsWav,
};
