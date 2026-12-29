'use strict';

/**
 * Topic-keyword emoji pop-outs. Graphics are Twemoji (CC BY 4.0); see emoji/ATTRIBUTION.txt.
 */

const fs = require('fs');
const path = require('path');
const { Canvas, readPng } = require('./raster');

const EMOJI = [
  ['rocket', 'rocket launch space astronaut nasa orbit startup'],
  ['satellite', 'satellite'],
  ['moon', 'moon night sleep lunar'],
  ['star', 'star stars best top'],
  ['sparkles', 'sparkle magic glow beauty'],
  ['sun', 'sun solar sunny summer sunshine'],
  ['bolt', 'energy power electric electricity lightning fast speed'],
  ['fire', 'fire hot flame hype viral trend trending'],
  ['wave', 'ocean sea wave waves surf beach water marine'],
  ['fish', 'fish reef coral aquarium'],
  ['whale', 'whale dolphin'],
  ['tree', 'tree forest nature woods park'],
  ['leaf', 'leaf plant garden gardening eco green organic herb'],
  ['flower', 'flower flowers bloom spring'],
  ['mountain', 'mountain mountains hiking hike climb climbing trail peak summit'],
  ['snow', 'snow winter ice cold'],
  ['rain', 'rain weather'],
  ['storm', 'storm hurricane thunder'],
  ['earth', 'earth world global planet climate international'],
  ['bread', 'bread sourdough bake baking bakery toast'],
  ['coffee', 'coffee espresso latte barista cafe caffeine'],
  ['pizza', 'pizza'],
  ['burger', 'burger hamburger'],
  ['cake', 'cake birthday dessert'],
  ['apple', 'apple fruit'],
  ['salad', 'salad healthy diet nutrition vegetable'],
  ['cooking', 'cook cooking recipe kitchen chef meal food'],
  ['wine', 'wine'],
  ['taco', 'taco tacos mexican'],
  ['boxing', 'boxing boxer punch fight fighting mma'],
  ['basketball', 'basketball nba'],
  ['soccer', 'soccer football'],
  ['football', 'nfl'],
  ['muscle', 'fitness workout gym strength muscle training exercise strong'],
  ['run', 'run running marathon runner'],
  ['trophy', 'trophy champion championship winner win award victory'],
  ['medal', 'medal gold'],
  ['money', 'money finance cash wealth income salary budget savings invest investing'],
  ['chart', 'growth grow sales marketing revenue profit stock stocks business'],
  ['briefcase', 'career job work office company professional'],
  ['house', 'home house housing estate property mortgage roof'],
  ['bulb', 'idea ideas tip tips learn insight innovation'],
  ['brain', 'brain mind memory psychology mental think'],
  ['robot', 'robot ai automation chatbot bot'],
  ['laptop', 'laptop computer coding code software developer programming website web'],
  ['phone', 'phone smartphone mobile app apps iphone android'],
  ['lock', 'security secure privacy password lock cyber'],
  ['wrench', 'repair fix tool tools repair'],
  ['camera', 'camera photo photography'],
  ['film', 'film movie video cinema movies'],
  ['music', 'music song songs audio beat podcast'],
  ['mic', 'microphone singer interview voice'],
  ['book', 'book books read reading study education school learning'],
  ['grad', 'college university graduation student students'],
  ['pray', 'prayer pray faith god blessing gratitude'],
  ['church', 'church ministry worship'],
  ['heart', 'love heart care relationship kindness'],
  ['health', 'health doctor medical healthcare wellness'],
  ['pill', 'medicine vitamin'],
  ['car', 'car cars driving auto vehicle'],
  ['plane', 'travel flight airplane plane airport vacation trip'],
  ['train', 'train railway subway'],
  ['ship', 'ship cruise boat'],
  ['bike', 'bike bicycle cycling'],
  ['map', 'map city guide local route'],
  ['dog', 'dog dogs puppy pet pets'],
  ['cat', 'cat cats kitten'],
  ['baby', 'baby babies daycare kids children child parenting'],
  ['laugh', 'funny joke jokes humor humour comedy laugh'],
  ['party', 'party celebration celebrate holiday festival'],
  ['gift', 'gift gifts present'],
  ['dress', 'fashion dress style clothing outfit'],
  ['lipstick', 'makeup lipstick cosmetics'],
  ['shopping', 'shopping shop store sale deals'],
  ['game', 'game games gaming gamer'],
  ['art', 'art design painting creative artist'],
  ['news', 'news breaking headline headlines report'],
  ['warning', 'warning mistake mistakes danger avoid stop'],
  ['check', 'success done proven verified'],
  ['search', 'search seo research mystery detective investigate'],
  ['clock', 'time clock morning routine schedule'],
  ['target', 'goal goals target focus strategy'],
  ['megaphone', 'announce announcement advertising ads promotion'],
  ['key', 'key secret unlock'],
  ['crown', 'king queen royal crown premium luxury'],
  ['gem', 'diamond gem jewelry'],
  ['construction', 'construction building builder renovation'],
  ['hammer', 'hammer diy'],
  ['science', 'science scientist lab biology'],
  ['telescope', 'telescope astronomy galaxy'],
  ['eyes', 'watch look see'],
  ['thumbs', 'good great like'],
  ['hundred', 'perfect 100'],
  ['sleep', 'sleeping rest'],
  ['yoga', 'yoga meditation mindfulness calm peace'],
  ['recycle', 'recycle recycling sustainability'],
  ['factory', 'factory industry manufacturing'],
  ['bank', 'bank banking loan'],
  ['scales', 'law legal justice court'],
  ['vote', 'election vote voting politics president'],
  ['mail', 'email newsletter'],
  ['calendar', 'calendar event events'],
  ['link', 'link network connection'],
  ['cloud', 'cloud'],
  ['bee', 'bee bees'],
  ['horse', 'horse horses'],
  ['bird', 'bird birds'],
  ['lion', 'lion wildlife safari'],
  ['dinosaur', 'dinosaur dinosaurs'],
  ['castle', 'castle medieval history ancient'],
  ['cookie', 'cookie cookies'],
  ['icecream', 'icecream'],
  ['egg', 'egg eggs'],
  ['cheese', 'cheese'],
  ['shoe', 'shoe shoes sneakers'],
  ['bag', 'bag bags handbag'],
  ['scissors', 'hair salon barber'],
  ['spa', 'spa skincare skin'],
  ['tooth', 'tooth dental dentist'],
  ['battery', 'battery charging'],
  ['wifi', 'internet wifi signal'],
  ['rocket2', 'explosion boom impact'],
];

const INDEX = new Map();
for (const [name, words] of EMOJI) for (const w of words.split(' ')) if (!INDEX.has(w)) INDEX.set(w, name);

const cache = new Map();
function emojiImage(name) {
  if (cache.has(name)) return cache.get(name);
  let img = null;
  try { img = readPng(path.join(__dirname, 'emoji', name + '.png')); } catch { img = null; }
  cache.set(name, img);
  return img;
}

function stem(w) {
  if (INDEX.has(w)) return w;
  for (const s of [w.replace(/ies$/, 'y'), w.replace(/es$/, ''), w.replace(/s$/, ''), w.replace(/ing$/, ''), w.replace(/ed$/, '')]) if (INDEX.has(s)) return s;
  return null;
}

/** Emoji that match words in the text, in order of appearance. */
function emojiFor(text, limit = 6) {
  const out = [];
  const seen = new Set();
  for (const raw of String(text || '').toLowerCase().split(/[^a-z0-9]+/)) {
    if (!raw) continue;
    const k = stem(raw);
    if (!k) continue;
    const name = INDEX.get(k);
    if (seen.has(name)) continue;
    seen.add(name);
    out.push({ name, word: raw });
    if (out.length >= limit) break;
  }
  return out;
}

const MOOD_EMOJI = { hype: 'fire', tech: 'bolt', dark: 'eyes', warm: 'heart', calm: 'leaf', playful: 'sparkles', pro: 'target', bold: 'hundred' };

function pickEmoji(topic, script = '', mood = '', limit = 5) {
  const list = [...emojiFor(topic, limit), ...emojiFor(script, limit)];
  const seen = new Set();
  const out = list.filter((e) => !seen.has(e.name) && seen.add(e.name)).slice(0, limit);
  if (!out.length) out.push({ name: MOOD_EMOJI[mood] || 'sparkles', word: '' });
  return out.filter((e) => emojiImage(e.name));
}

/** Scale-bounce frames: grow past full size, settle, then hold. */
function bounceFrames(base, { frames = 12, tilt = 0.12 } = {}) {
  const out = [];
  const W = base.w; const H = base.h;
  for (let i = 0; i < frames; i += 1) {
    const t = (i + 1) / frames;
    // Damped spring that overshoots to about 1.0 of the canvas and rests at 0.86.
    const s = 0.86 * (1 - Math.exp(-6 * t) * Math.cos(9 * t));
    const sc = Math.max(0.05, Math.min(1, i === frames - 1 ? 0.86 : s));
    const cv = new Canvas(W, H);
    const w = W * sc; const h = H * sc;
    cv.image(base, (W - w) / 2, (H - h) / 2, w, h, { angle: tilt * Math.exp(-5 * t) * Math.sin(12 * t), alpha: Math.min(1, t * 3) });
    out.push(cv);
  }
  return out;
}

function emojiAvailable() { return fs.existsSync(path.join(__dirname, 'emoji', 'sparkles.png')); }

module.exports = { EMOJI, emojiFor, pickEmoji, emojiImage, bounceFrames, emojiAvailable };
