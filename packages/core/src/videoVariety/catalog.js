'use strict';

/**
 * Variety catalog: layout templates, palettes, font pairings, caption styles,
 * transition sets, camera rigs and finishing touches.
 */

const LAYOUTS = [
  { id: 'editorial_left', structure: 'editorial', title: 'left', titleStyle: 'rule', titleSize: 92, capY: 0.17, capAlign: 'left', frame: 'none', moods: ['calm', 'pro', 'warm'] },
  { id: 'center_stage', structure: 'minimal', title: 'center', titleStyle: 'poster', titleSize: 128, capY: 0.44, capAlign: 'center', frame: 'none', moods: ['hype', 'bold', 'playful'] },
  { id: 'framed_card', structure: 'card', title: 'center', titleStyle: 'plain', titleSize: 84, capY: 0.57, capAlign: 'center', frame: 'card', moods: ['pro', 'calm'] },
  { id: 'split_panel', structure: 'split', title: 'left', titleStyle: 'panel', titleSize: 66, capY: 0.555, capAlign: 'left', frame: 'panel', moods: ['pro', 'tech', 'warm'] },
  { id: 'newsroom', structure: 'news', title: 'left', titleStyle: 'ticker', titleSize: 54, capY: 0.43, capAlign: 'center', frame: 'none', moods: ['pro', 'bold', 'dark'] },
  { id: 'poster', structure: 'kinetic', title: 'center', titleStyle: 'pill', titleSize: 40, capY: 0.36, capAlign: 'center', frame: 'none', moods: ['hype', 'bold', 'dark'] },
  { id: 'corner_marks', structure: 'polaroid', title: 'center', titleStyle: 'plain', titleSize: 76, capY: 0.595, capAlign: 'center', frame: 'polaroid', moods: ['tech', 'dark', 'hype'] },
  { id: 'floating_window', structure: 'stack', title: 'left', titleStyle: 'stack', titleSize: 52, capY: 0.495, capAlign: 'left', frame: 'window', moods: ['playful', 'warm', 'calm'] },
  { id: 'magazine', structure: 'magazine', title: 'center', titleStyle: 'magazine', titleSize: 150, capY: 0.56, capAlign: 'right', frame: 'none', moods: ['warm', 'calm', 'bold'] },
  { id: 'side_rail', structure: 'sidebar', title: 'left', titleStyle: 'rail', titleSize: 72, capY: 0.555, capAlign: 'left', frame: 'rail', moods: ['tech', 'pro', 'hype'] },
];

// bg: canvas/scrim, surface: cards, text: on surface, accent: highlight, onAccent: text on accent, accent2: secondary
const PALETTES = [
  { id: 'ember', bg: '#1A0E0A', surface: '#2A1710', text: '#FFF4EC', accent: '#FF8A3D', accent2: '#FFD166', onAccent: '#1A0E0A', moods: ['warm', 'bold', 'hype'] },
  { id: 'lagoon', bg: '#06202A', surface: '#0C2F3B', text: '#F0FBFF', accent: '#3DDBD9', accent2: '#FFB86B', onAccent: '#06202A', moods: ['calm', 'tech', 'playful'] },
  { id: 'royal', bg: '#140C2B', surface: '#21163F', text: '#F6F2FF', accent: '#C4A1FF', accent2: '#5EEAD4', onAccent: '#140C2B', moods: ['tech', 'dark', 'pro'] },
  { id: 'citrus', bg: '#14180A', surface: '#222812', text: '#FBFFE8', accent: '#D4F53C', accent2: '#FF7A59', onAccent: '#14180A', moods: ['hype', 'playful', 'bold'] },
  { id: 'crimson', bg: '#1C0A10', surface: '#2E111B', text: '#FFF1F3', accent: '#FF6B81', accent2: '#FFD6A5', onAccent: '#1C0A10', moods: ['bold', 'dark', 'hype'] },
  { id: 'forest', bg: '#0B1A12', surface: '#13281C', text: '#F1FFF5', accent: '#7EE08A', accent2: '#F2C14E', onAccent: '#0B1A12', moods: ['calm', 'warm', 'pro'] },
  { id: 'cobalt', bg: '#0A1330', surface: '#13204A', text: '#F2F6FF', accent: '#7FB2FF', accent2: '#FFC857', onAccent: '#0A1330', moods: ['pro', 'tech', 'calm'] },
  { id: 'gold_noir', bg: '#111111', surface: '#1E1E1E', text: '#FFFFFF', accent: '#F2C14E', accent2: '#E8E8E8', onAccent: '#111111', moods: ['pro', 'bold', 'dark'] },
  { id: 'coral_dusk', bg: '#1F1424', surface: '#2D1D34', text: '#FFF5F7', accent: '#FF9E80', accent2: '#9AD1FF', onAccent: '#1F1424', moods: ['warm', 'playful', 'calm'] },
  { id: 'mint_slate', bg: '#101A1F', surface: '#1B2A31', text: '#F4FFFB', accent: '#8EF0C8', accent2: '#FFA8D5', onAccent: '#101A1F', moods: ['calm', 'tech', 'playful'] },
  { id: 'sandstone', bg: '#211A12', surface: '#30261B', text: '#FFF8EC', accent: '#F0B67F', accent2: '#A8D5BA', onAccent: '#211A12', moods: ['warm', 'calm', 'pro'] },
  { id: 'neon_night', bg: '#0D0B1F', surface: '#18153A', text: '#FFFFFF', accent: '#FF7AE0', accent2: '#4DE8FF', onAccent: '#0D0B1F', moods: ['hype', 'tech', 'dark'] },
  { id: 'ocean_deep', bg: '#04142B', surface: '#0A2342', text: '#EEF8FF', accent: '#4FC3F7', accent2: '#FFE082', onAccent: '#04142B', moods: ['calm', 'pro', 'dark'] },
  { id: 'paper_ink', bg: '#F4EFE6', surface: '#FFFBF4', text: '#1B1A17', accent: '#B23A1E', accent2: '#1F5F8B', onAccent: '#FFFFFF', moods: ['warm', 'calm', 'pro'], light: true },
  { id: 'sky_pop', bg: '#EAF4FF', surface: '#FFFFFF', text: '#0F1E33', accent: '#1D4ED8', accent2: '#C2410C', onAccent: '#FFFFFF', moods: ['playful', 'tech', 'pro'], light: true },
  { id: 'blush', bg: '#FFF0F3', surface: '#FFFFFF', text: '#2A1220', accent: '#BE185D', accent2: '#6D28D9', onAccent: '#FFFFFF', moods: ['playful', 'warm'], light: true },
];

const FONT_PAIRS = [
  { id: 'anton_barlow', display: 'anton', body: 'barlow', moods: ['hype', 'bold', 'pro'] },
  { id: 'bebas_lato', display: 'bebas', body: 'lato', moods: ['bold', 'dark', 'pro'] },
  { id: 'archivo_poppins', display: 'archivo', body: 'poppins', moods: ['bold', 'hype', 'pro'] },
  { id: 'dmserif_lato', display: 'dmserif', body: 'lato', moods: ['calm', 'warm', 'pro'] },
  { id: 'lilita_poppins', display: 'lilita', body: 'poppins', moods: ['playful', 'warm'] },
  { id: 'russo_chakra', display: 'russo', body: 'chakra', moods: ['tech', 'hype', 'dark'] },
  { id: 'abril_barlow', display: 'abril', body: 'barlow', moods: ['warm', 'calm', 'bold'] },
  { id: 'poppins_barlow', display: 'poppins', body: 'barlow', moods: ['pro', 'tech', 'playful'] },
  { id: 'barlowc_barlow', display: 'barlowc', body: 'barlow', moods: ['pro', 'hype', 'dark'] },
  { id: 'righteous_lato', display: 'righteous', body: 'lato', moods: ['playful', 'tech', 'hype'] },
  { id: 'alfa_lato', display: 'alfa', body: 'lato', moods: ['bold', 'warm', 'dark'] },
  { id: 'chakra_barlow', display: 'chakra', body: 'barlow', moods: ['tech', 'dark', 'pro'] },
];

const CAPTION_STYLES = [
  { id: 'word_pop', words: 2, upper: true },
  { id: 'karaoke', words: 3, upper: true },
  { id: 'boxed', words: 3, upper: false },
  { id: 'outline', words: 3, upper: true },
  { id: 'highlight_bar', words: 2, upper: true },
  { id: 'underline', words: 3, upper: false },
  { id: 'shadow_lift', words: 3, upper: true },
  { id: 'single_word', words: 1, upper: true },
];

// xfade names available since FFmpeg 4.3; fx is a per-cut effect applied on the incoming shot.
const TRANSITION_SETS = [
  { id: 'punch', xfades: ['zoomin', 'fadewhite', 'circleopen'], fx: 'zoom_punch', moods: ['hype', 'bold'] },
  { id: 'whip', xfades: ['slideleft', 'slideright', 'smoothleft'], fx: 'whip_pan', moods: ['hype', 'pro', 'tech'] },
  { id: 'glitch', xfades: ['pixelize', 'hlslice', 'dissolve'], fx: 'glitch', moods: ['tech', 'dark', 'hype'] },
  { id: 'slide_stack', xfades: ['slideup', 'slidedown', 'wipeup'], fx: 'slide_in', moods: ['pro', 'calm', 'tech'] },
  { id: 'bounce', xfades: ['circleopen', 'circleclose', 'rectcrop'], fx: 'scale_bounce', moods: ['playful', 'hype'] },
  { id: 'light_leak', xfades: ['fade', 'fadewhite', 'dissolve'], fx: 'light_leak', moods: ['warm', 'calm'] },
  { id: 'shape_wipe', xfades: ['radial', 'diagtl', 'diagbr', 'circlecrop'], fx: 'flash', moods: ['playful', 'bold', 'tech'] },
  { id: 'cinematic', xfades: ['fadeblack', 'smoothright', 'fade'], fx: 'soft_push', moods: ['calm', 'dark', 'warm'] },
  { id: 'slice', xfades: ['vuslice', 'vdslice', 'wiperight', 'wipeleft'], fx: 'zoom_punch', moods: ['bold', 'tech', 'pro'] },
  { id: 'reveal', xfades: ['horzopen', 'vertopen', 'horzclose', 'vertclose'], fx: 'whip_pan', moods: ['pro', 'bold', 'calm'] },
];

const CAMERA_RIGS = [
  { id: 'documentary', moves: ['push_in', 'pan_right', 'pull_out', 'tilt_up'], amount: 0.08 },
  { id: 'kinetic', moves: ['push_in', 'drift_left', 'pan_left', 'pull_out', 'tilt_down'], amount: 0.14 },
  { id: 'drift', moves: ['pan_right', 'drift_right', 'pan_left', 'drift_left'], amount: 0.10 },
  { id: 'reveal', moves: ['tilt_up', 'pull_out', 'tilt_down', 'push_in'], amount: 0.11 },
  { id: 'handheld', moves: ['drift_right', 'push_in', 'drift_left', 'tilt_up', 'pan_left'], amount: 0.07 },
  { id: 'hero', moves: ['push_in', 'pull_out', 'drift_right', 'pan_left'], amount: 0.12 },
];

const LOWER_THIRDS = ['bar', 'split_tag', 'underline', 'chip', 'none'];
const STICKERS = ['keyword_pop', 'number_badge', 'arrow_callout', 'spark', 'quote_mark', 'none'];
const PROGRESS_BARS = ['top', 'bottom', 'segmented', 'side', 'dots', 'inset'];
const INTROS = ['fade_up', 'flash', 'iris', 'slide_title', 'zoom_in'];
const OUTROS = ['monogram', 'big_type', 'split_band', 'framed'];
const GRADES = [
  { id: 'clean', filter: 'eq=contrast=1.05:saturation=1.08' },
  { id: 'warm', filter: 'eq=contrast=1.06:saturation=1.10,colorbalance=rs=0.04:bs=-0.04' },
  { id: 'cool', filter: 'eq=contrast=1.06:saturation=1.02,colorbalance=rs=-0.03:bs=0.05' },
  { id: 'punchy', filter: 'eq=contrast=1.12:saturation=1.18' },
  { id: 'filmic', filter: 'eq=contrast=1.04:saturation=0.92:gamma=1.02,vignette=PI/5' },
  { id: 'moody', filter: 'eq=contrast=1.12:saturation=0.95:brightness=-0.03,vignette=PI/4.5' },
];
const BACKDROPS = ['diagonal', 'grid', 'bands', 'orb', 'stripes', 'dots'];
const SHOT_TYPES = ['wide shot', 'close up', 'aerial view', 'detail', 'medium shot', 'overhead'];

module.exports = {
  LAYOUTS, PALETTES, FONT_PAIRS, CAPTION_STYLES, TRANSITION_SETS, CAMERA_RIGS,
  LOWER_THIRDS, STICKERS, PROGRESS_BARS, INTROS, OUTROS, GRADES, BACKDROPS, SHOT_TYPES,
};
