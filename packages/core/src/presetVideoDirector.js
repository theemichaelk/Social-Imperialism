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

const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const TTS_CACHE_DIR = path.join(os.tmpdir(), 'si-tts-cache');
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
    defaultBadges: ['MULTI-VIEW · 01', 'MULTI-VIEW · 02', 'MULTI-VIEW · 03', 'FULL PICTURE'],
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
    defaultBadges: ['THE PAIN POINT', '3-SEC PROOF', 'REAL RESULT', 'NEXT STEP'],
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
    defaultBadges: ['HOOK · 0-3s', 'INSIGHT 01', 'INSIGHT 02', 'TAKEAWAY'],
    accentHex: '0xF5C04A',
  },
};

function resolveGenrePreset(genreId) {
  const key = String(genreId || '').trim().toLowerCase();
  if (key && GENRE_PRESET_RULES[key]) return GENRE_PRESET_RULES[key];
  return GENRE_PRESET_RULES.auto;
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
  const candidates = [process.env.EDGE_TTS_PATH, 'edge-tts'].filter(Boolean);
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

function runCommandAsync(bin, args, timeoutMs = 35000) {
  const { spawn } = require('child_process');
  return new Promise((resolve) => {
    const proc = spawn(bin, args, { windowsHide: true });
    let stderr = '';
    let settled = false;
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      try { proc.kill('SIGKILL'); } catch { /* ignore */ }
      resolve({ status: -1, stderr: `${stderr}\nTimed out after ${timeoutMs}ms` });
    }, timeoutMs);
    proc.stdout?.on('data', () => {});
    proc.stderr?.on('data', (chunk) => { stderr += chunk.toString(); });
    proc.on('error', (err) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve({ status: -1, stderr: err.message });
    });
    proc.on('close', (status) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve({ status, stderr });
    });
  });
}

async function synthesizeEdgeTtsWavAsync({ text, outPath, voiceId = 'v_imperial_pro' }) {
  const edgeBin = resolveEdgeTtsBin();
  if (!edgeBin) return { ok: false, provider: 'none', error: 'edge-tts CLI not found' };
  const { resolveLabFfmpeg, mediaDurationSec } = require('./imperialVideoLabEngine');
  const ff = resolveLabFfmpeg();
  if (!ff.ok) return { ok: false, provider: 'none', error: 'FFmpeg required for WAV conversion' };
  const edgeVoice = EDGE_TTS_VOICE_MAP[voiceId] || 'en-US-AndrewNeural';
  const tmpMp3 = outPath + '.edge.mp3';
  try {
    const tts = await runCommandAsync(edgeBin, ['--voice', edgeVoice, '--text', text, '--write-media', tmpMp3], 35000);
    if (tts.status !== 0 || !fs.existsSync(tmpMp3) || fs.statSync(tmpMp3).size < 256) {
      return { ok: false, provider: 'none', error: (tts.stderr || 'edge-tts failed').slice(0, 160) };
    }
    const conv = await runCommandAsync(ff.path, ['-y', '-i', tmpMp3, '-ar', '24000', '-ac', '1', '-c:a', 'pcm_s16le', outPath], 25000);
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

function ttsCacheKey(text, voiceId, styleHint) {
  return crypto
    .createHash('sha1')
    .update(`${voiceId}|${styleHint || ''}|${text}`)
    .digest('hex')
    .slice(0, 20);
}

async function synthesizeSovereignVoiceWav({
  text,
  outPath,
  voiceId = 'v_imperial_pro',
  styleHint = '',
}) {
  const cleanText = String(text || '').replace(/\s+/g, ' ').trim().slice(0, 3200);
  if (!cleanText || !outPath) return { ok: false, provider: 'none', error: 'No text to speak' };

  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  const cachePath = path.join(TTS_CACHE_DIR, `tts_${ttsCacheKey(cleanText, voiceId, styleHint)}.wav`);
  try {
    if (fs.existsSync(cachePath) && fs.statSync(cachePath).size > 1024) {
      fs.copyFileSync(cachePath, outPath);
      const sizeBytes = fs.statSync(outPath).size;
      const durationSec = Math.max(1, Number(((sizeBytes - 44) / (24000 * 2)).toFixed(2)));
      return {
        ok: true,
        path: outPath,
        provider: 'imperial-neural-tts-cached',
        voiceName: GEMINI_VOICE_MAP[voiceId] || voiceId,
        durationSec,
        sizeBytes,
        cached: true,
      };
    }
  } catch { /* proceed to live TTS */ }

  const saveCache = () => {
    try {
      if (fs.existsSync(outPath) && fs.statSync(outPath).size > 1024) {
        fs.mkdirSync(TTS_CACHE_DIR, { recursive: true });
        fs.copyFileSync(outPath, cachePath);
        const { pruneCacheDir } = require('./realFootageResolver');
        pruneCacheDir(TTS_CACHE_DIR, { maxFiles: 200, maxAgeMs: 14 * 24 * 60 * 60 * 1000 });
      }
    } catch { /* ignore cache write errors */ }
  };

  const geminiKey = getGeminiKey();
  const voiceName = GEMINI_VOICE_MAP[voiceId] || 'Orus';

  if (geminiKey) {
    const promptText = styleHint
      ? `Read the following narration aloud in a ${styleHint} tone. Speak ONLY the narration text verbatim with zero preamble:\n\n${cleanText}`
      : cleanText;
    const models = ['gemini-2.5-flash-preview-tts', 'gemini-2.5-pro-preview-tts'];
    for (const model of models) {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 45000);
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
        clearTimeout(timer);
        if (!res.ok) continue;
        const json = await res.json();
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
        saveCache();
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

  // Tier 2: Non-blocking Local Neural Voice CLI (edge-tts -> 24 kHz WAV)
  try {
    const edgeRes = await synthesizeEdgeTtsWavAsync({ text: cleanText, outPath, voiceId });
    if (edgeRes.ok) {
      saveCache();
      return edgeRes;
    }
  } catch { /* ignore */ }

  // Tier 3: Local OS voice fallback when neural TTS is offline
  try {
    const { speakWithSystemVoice } = require('./imperialVideoLabEngine');
    if (speakWithSystemVoice(cleanText, outPath, voiceId) && fs.existsSync(outPath)) {
      saveCache();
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
  return [
    `Imperial Cinema Video Prompt (${genrePreset.label} · ${formatPreset.label} · ${brandName}):`,
    ...parts,
  ].join('\n');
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
}) {
  const cleanTopic = String(topic || 'Creator growth strategy').trim();
  const dur = Math.max(15, Math.min(180, Number(durationSec) || 85));
  const brandName = String(brandDna?.brandName || 'Social Imperialism').trim();
  const audience = String(brandDna?.audience || 'creators, founders, and marketers').trim();
  const voiceTone = String(brandDna?.voiceTone || 'authoritative, clear, punchy').trim();

  let genrePreset = resolveGenrePreset(genreId);
  let formatPreset = resolveFormatPreset(formatId);
  const masterPrompt = getGenreMasterPrompt(genrePreset.id);
  const autoGenre = !genreId || genreId === 'auto';
  const autoFormat = !formatId || formatId === 'auto';

  const wordTarget = Math.max(45, Math.min(260, Math.round(dur * 2.1)));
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

  const prompt = `You are the Social Imperialism 5-Agent Viral Video Director (7/7 Platform Originality Standard).
Produce a complete, topic-exact video production blueprint in STRICT JSON (no markdown fences).

BRIEF:
- Topic: ${cleanTopic}
- Brand: ${brandName} (Audience: ${audience}; Tone: ${voiceTone})
- Target Duration: ${dur} seconds (target spoken script: ~${wordTarget} words across ${beatCount} beats)
- Aspect Ratio: ${aspectRatio}
- Requested Genre: ${autoGenre ? 'AUTO-DETECT best genre from: ' + Object.keys(GENRE_PRESET_RULES).filter((k) => k !== 'auto').join(', ') : genrePreset.id + ' (' + genrePreset.label + ') — Visual style: ' + genrePreset.visualStyle}
- Requested Layout Format: ${autoFormat ? 'AUTO-DETECT best format from: ' + Object.keys(FORMAT_LAYOUT_PRESETS).join(', ') : formatPreset.key + ' (' + formatPreset.label + ') — Rule: ' + formatPreset.promptDirective}${masterPromptBlock}

MANDATORY RULES:
1. ZERO generic filler ("Hey guys", "In this video", "Stop scrolling. Here is the truth"). Write sharp, specific, factual/vivid lines strictly about "${cleanTopic}".
2. Every beat MUST include a concrete, literal 3-6 word stock-footage visual search query (e.g., "bioluminescent jellyfish deep ocean", "boxer hitting heavy bag gym") that is DIFFERENT for every single beat (Zero-Repeat B-Roll!).
3. Every beat MUST include a short uppercase HUD badge/callout (<=26 chars) that matches the chosen layout format (e.g., "S TIER · ...", "DON'T · ..." / "DO · ...", "STEP 1/3 · ...", "VERDICT · ...").
4. Close with a crisp takeaway or loop bridge mentioning ${brandName}.

Return STRICT JSON ONLY:
{
  "detectedGenreId": "${genrePreset.id === 'auto' ? 'educational' : genrePreset.id}",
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
  try {
    const ai = await geminiGenerateText({
      prompt,
      systemInstruction: 'You are an elite viral video director and scriptwriter. Return ONLY valid JSON.',
      temperature: 0.72,
      preferCli: false,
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

  if (autoGenre && aiObj?.detectedGenreId && GENRE_PRESET_RULES[aiObj.detectedGenreId]) {
    genrePreset = GENRE_PRESET_RULES[aiObj.detectedGenreId];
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
      const isGenericSample = segs.some((seg) => /door is already open|offer is still in the bag/i.test(String(seg.script_line || '')));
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
    beats = formatPreset.defaultBadges.slice(0, beatCount).map((badge, i) => ({
      badge,
      callout: `${cleanTopic} — Part ${i + 1}`.slice(0, 42),
      spoken: i === 0
        ? `${cleanTopic}: here is what actually matters and how it changes everything.`
        : i === beatCount - 1
          ? `Put ${cleanTopic} into action today and follow ${brandName} for the next breakdown.`
          : `Key insight ${i} on ${cleanTopic}: focus on real proof, clear pacing, and crisp visual execution.`,
      visualQuery: `${cleanTopic} ${genrePreset.stockModifiers[i % genrePreset.stockModifiers.length]}`,
      aiVisualPrompt: `${cleanTopic}, ${genrePreset.visualStyle}`,
    }));
  }

  // Normalize beats cleanly & enforce zero-repeat visual queries across beats
  const seenBeatQueries = new Set();
  beats = beats.slice(0, 6).map((b, i) => {
    const modifier = genrePreset.stockModifiers[i % genrePreset.stockModifiers.length];
    let vq = String(b.visualQuery || `${cleanTopic} ${modifier}`).trim();
    if (seenBeatQueries.has(vq.toLowerCase())) {
      vq = `${vq} ${modifier}`.trim();
    }
    seenBeatQueries.add(vq.toLowerCase());
    return {
      index: i + 1,
      badge: String(b.badge || formatPreset.defaultBadges[i % formatPreset.defaultBadges.length]).toUpperCase().slice(0, 28),
      callout: String(b.callout || '').trim().slice(0, 46),
      spoken: String(b.spoken || b.line || '').replace(/\s+/g, ' ').trim(),
      visualQuery: vq,
      aiVisualPrompt: String(b.aiVisualPrompt || `${cleanTopic}, ${genrePreset.visualStyle}`).trim(),
    };
  }).filter((b) => b.spoken);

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
    usesRealisticAi: true,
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
  aspectRatio = '9:16',
  durationSec = 90,
  brandDna = {},
}) {
  const cleanTopic = String(topic || 'How Ancient Engineers Built Subterranean Aqueducts').trim();
  const isPainterly = styleMode === 'painterly';
  const styleLabel = isPainterly ? 'European Painterly Art-House 3D' : 'Stylized 3D Animated Documentary';
  const genrePreset = isPainterly ? GENRE_PRESET_RULES.painterly_historical : GENRE_PRESET_RULES.stylized_3d_doc;
  const dur = Math.max(30, Math.min(180, Number(durationSec) || 90));
  const sceneCount = dur <= 65 ? 4 : dur <= 125 ? 5 : 6;
  const brandName = String(brandDna?.brandName || 'Social Imperialism').trim();

  const prompt = `You are an award-winning ${styleLabel} Director for Social Imperialism.
Build a topic-exact Character Sheet + ${sceneCount}-scene documentary storyboard for "${cleanTopic}" (${dur}s, ${aspectRatio}).

STYLE DIRECTION:
${isPainterly
    ? 'European painterly art-house 3D animation (Arcane / Loving Vincent feel): expressive brushstrokes, warm chiaroscuro shadows, dramatic historical composition.'
    : 'Stylized 3D animated documentary (Pixar / Unreal Engine cinematic feel): volumetric rim lighting, expressive stylized characters, dynamic camera dollies.'}

MANDATORY RULES:
1. Write vivid, historically/factually grounded documentary narration strictly about "${cleanTopic}" — ZERO generic placeholders!
2. Each scene MUST have a unique literal visualQuery (3-6 concrete visual words) AND a detailed artPrompt in ${styleLabel} style.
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
    const ai = await geminiGenerateText({
      prompt,
      systemInstruction: 'You are a master documentary writer & 3D art director. Return ONLY valid JSON.',
      temperature: 0.75,
      preferCli: false,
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
    : [
        {
          kicker: `${styleLabel} · Act I`,
          title: cleanTopic.slice(0, 44),
          line: `Long before modern tools existed, the world witnessed something extraordinary: ${cleanTopic}. Every detail of its story still defies expectations.`,
          visualQuery: `${cleanTopic} cinematic establishing shot`,
          artPrompt: `${styleLabel} establishing shot of ${cleanTopic}, volumetric lighting`,
        },
        {
          kicker: `${styleLabel} · Act II`,
          title: 'Inside the Turning Point',
          line: `At the heart of ${cleanTopic} was a bold creative leap that forced everyone watching to rethink what was possible.`,
          visualQuery: `${cleanTopic} dramatic action close up`,
          artPrompt: `${styleLabel} dramatic close up scene of ${cleanTopic}`,
        },
        {
          kicker: `${styleLabel} · Act III`,
          title: 'Against Every Odd',
          line: `Pressure mounted frame by frame, turning raw ambition into an unforgettable clash of craft, grit, and timing.`,
          visualQuery: `${cleanTopic} moody dramatic shadows`,
          artPrompt: `${styleLabel} tense climax scene of ${cleanTopic}`,
        },
        {
          kicker: `${styleLabel} · Finale`,
          title: 'The Lasting Legacy',
          line: `Today the legacy of ${cleanTopic} still inspires creators worldwide. Follow ${brandName} for the next documentary episode.`,
          visualQuery: `${cleanTopic} sunrise golden horizon`,
          artPrompt: `${styleLabel} iconic finale frame of ${cleanTopic}`,
        },
      ];

  const slides = rawScenes.map((sc, idx) => ({
    kicker: String(sc.kicker || `${styleLabel} · Scene ${idx + 1}/${rawScenes.length}`).slice(0, 48),
    title: String(sc.title || `${cleanTopic} (${idx + 1})`).slice(0, 52),
    line: String(sc.line || sc.narration || '').replace(/\s+/g, ' ').trim(),
    visualQuery: String(sc.visualQuery || `${cleanTopic} scene ${idx + 1}`).trim(),
    artPrompt: String(sc.artPrompt || `${styleLabel} of ${cleanTopic}`).trim(),
    voiceId: 'v_narrator_doc',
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
    styleMode,
    styleLabel,
    genrePreset,
    aspectRatio,
    durationSec: dur,
    characterSheet: aiObj?.characterSheet || {
      leadSubject: cleanTopic,
      palette: isPainterly ? ['#d97706', '#292524', '#fef3c7'] : ['#38bdf8', '#0f172a', '#f5c04a'],
      cameraStyle: isPainterly ? 'Slow painterly parallax pans & warm chiaroscuro' : 'Volumetric 3D dolly moves & crisp rim light',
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
async function planMotionExplainerScenes({ topic, styleId, aspectRatio = '9:16', durationSec = 14, brandDna = {} }) {
  const cleanTopic = String(topic || 'How to double video retention').trim();
  const brandName = String(brandDna?.brandName || 'Social Imperialism').trim();
  const styleDirectives = {
    'percussion-type-stomp': 'Fast kinetic stomp typography — short 3-6 word slam headlines, urgent callouts, rapid rhythm.',
    'spatial-glass-tour': 'Clean SaaS / product glass-card walkthrough — clear UI step badges, crisp value proof.',
    'quote-highlighter-reel': 'Editorial highlighted pull-quotes — sharp contrarian quotes and memorable insights.',
    'stat-chart-race': 'Data & metric story — concrete percentages, before/after benchmarks, and proof callouts.',
  };
  const prompt = `Write a 4-scene Motion Explainer storyboard for "${cleanTopic}" (Brand: ${brandName}, Style: ${styleId} — ${styleDirectives[styleId] || styleDirectives['percussion-type-stomp']}, ${durationSec}s, ${aspectRatio}).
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
    const ai = await geminiGenerateText({
      prompt,
      systemInstruction: 'Return ONLY valid JSON with exactly 4 topic-specific scenes.',
      temperature: 0.7,
      preferCli: false,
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
          kicker: String(sc.kicker || `0${i + 1} · INSIGHT`).toUpperCase().slice(0, 26),
          headline: String(sc.headline || cleanTopic).replace(/\b(why|how|what)\s+\1\b/gi, '$1').trim().slice(0, 56),
          callout: String(sc.callout || '').trim().slice(0, 38),
          narration: String(sc.narration || '').replace(/\s+/g, ' ').trim(),
          visualQuery: String(sc.visualQuery || cleanTopic).trim(),
          startSec: Number((i * step).toFixed(2)),
          endSec: Number(((i + 1) * step).toFixed(2)),
        })),
      };
    }
  } catch { /* fallback cleanly to built-in storyboard */ }
  return { ok: false };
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
  layout = null,
}) {
  if (!fontFile || !formatPreset) return [];
  const { escapeDrawtext, escapeFontPath } = require('./imperialVideoLabEngine');
  const fp = escapeFontPath(fontFile);
  const filters = [];
  const isPortrait = height > width;
  const isWide = width > height;
  const list = Array.isArray(beats) && beats.length
    ? beats
    : formatPreset.defaultBadges.map((badge, i) => ({ index: i + 1, badge, callout: '' }));
  const segDur = Math.max(1.5, durationSec / list.length);
  // Face-safe HUD placement: keep central portrait/landscape face band clear (never default to 28.5% eye-line!)
  const fallbackPillY = isWide ? Math.round(height * 0.62) : (height <= 750 ? Math.round(height * 0.60) : Math.round(height * 0.61));
  const pillY = Number.isFinite(Number(layout?.hudY)) ? Math.round(layout.hudY) : fallbackPillY;
  const pillX = Number.isFinite(Number(layout?.hudX)) ? Math.round(layout.hudX) : (isWide ? 56 : 44);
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
    const badgeText = escapeDrawtext(String(b.badge || formatPreset.label).slice(0, 30)).replace(/\\%/g, '%');
    const calloutText = escapeDrawtext(String(b.callout || '').slice(0, 44)).replace(/\\%/g, '%');

    // Dynamic color per beat for Tier List, Do/Don't, and Versus formats
    let beatColor = accent;
    if (kind === 'do_dont') {
      beatColor = /DON/i.test(b.badge || '') ? '0xEF4444' : '0x10B981';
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
    aiDirector: !!(ai.providers?.gemini?.configured || ai.providers?.openrouter?.configured),
    neuralVoiceTts: !!(ai.providers?.gemini?.configured || resolveEdgeTtsBin()),
    edgeTtsCli: !!resolveEdgeTtsBin(),
    multiProviderFailover: !!ai.providers?.openrouter?.configured,
    aiVisualEngine: !!(ai.providers?.gemini?.configured || ai.providers?.fal?.configured || process.env.KIE_API_KEY),
    pexels: !!process.env.PEXELS_API_KEY,
    pixabay: !!process.env.PIXABAY_API_KEY,
    unsplash: !!(process.env.UNSPLASH_ACCESS_KEY || process.env.UNSPLASH_API_KEY),
    flickr: !!(process.env.FLICKR_API_KEY || process.env.FLICKR_BACKUP_API_KEY),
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
