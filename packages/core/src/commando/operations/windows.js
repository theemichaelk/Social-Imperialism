'use strict';

/**
 * Per-platform activity windows (preferred weekdays, posting times, aspect ratios),
 * 10 scheduling templates usable as video brief presets, and timezone-aware slot planning
 * for staggered cross-account publishing queues.
 */

const DAY = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

// platform id (Commando canonical ids) -> [days, times, frames]
const WINDOWS = Object.freeze({
  twitter: ['Tue Wed Thu', '09:00 12:00 17:00', '16:9 1:1 9:16'],
  instagram: ['Tue Wed Fri', '11:00 13:00 19:00', '9:16 4:5 1:1'],
  facebook_pages: ['Wed Thu Fri', '09:00 13:00 15:00', '1:1 16:9 9:16'],
  facebook_business_page: ['Wed Thu Fri', '09:00 11:00 15:00', '1:1 16:9 9:16'],
  facebook_personal: ['Wed Thu Fri', '09:00 13:00 15:00', '1:1 16:9 9:16'],
  threads: ['Tue Wed Thu', '10:00 13:00 18:00', '9:16 1:1'],
  youtube: ['Thu Fri Sat', '14:00 16:00 20:00', '16:9 9:16'],
  tiktok: ['Tue Thu Fri', '12:00 15:00 19:00', '9:16'],
  linkedin: ['Tue Wed Thu', '08:00 10:00 12:00', '16:9 1:1 4:5'],
  linkedin_company: ['Tue Wed Thu', '08:30 10:30 12:00', '16:9 1:1'],
  reddit: ['Mon Tue Sat', '07:00 12:00 20:00', '16:9 1:1'],
  pinterest: ['Fri Sat Sun', '14:00 20:00 21:00', '2:3 9:16'],
  quora: ['Mon Wed Fri', '09:00 13:00 18:00', '16:9 1:1'],
  snapchat: ['Fri Sat Sun', '18:00 20:00 22:00', '9:16'],
  twitch: ['Wed Fri Sat', '16:00 18:00 21:00', '16:9'],
  flickr: ['Sat Sun', '11:00 15:00', '3:2 1:1'],
  medium: ['Sun Tue Thu', '08:00 11:00 17:00', '16:9'],
  bluesky: ['Tue Wed Thu', '10:00 13:00 18:00', '16:9 1:1'],
  telegram: ['Mon Wed Fri', '09:00 13:00 18:00', '16:9 1:1 9:16'],
  tumblr: ['Mon Thu Sun', '15:00 19:00 22:00', '1:1 9:16'],
  discord: ['Wed Fri Sat', '16:00 19:00 21:00', '16:9'],
  whatsapp: ['Mon Wed Fri', '09:00 13:00 18:00', '16:9 1:1 9:16'],
  google_business: ['Tue Thu', '09:00 14:00', '16:9 1:1'],
});
const DEFAULT_WINDOW = ['Mon Tue Wed Thu Fri', '10:00 14:00 18:00', '16:9 1:1 9:16'];

const SCHEDULING_TEMPLATES = Object.freeze([
  { id: 'wrong-channel', title: 'Wrong channel', topic: 'A tip was queued for the wrong account. The cut shows the mix-up and the three checks before anything is recorded.', aspect: '9:16', platforms: ['tiktok', 'instagram', 'snapchat', 'youtube'] },
  { id: 'still-in-review', title: 'Still in review', topic: 'A short video stays in review until a person approves it. Needs-auth and paused accounts never enter the run.', aspect: '9:16', platforms: ['tiktok', 'instagram', 'threads'] },
  { id: 'company-page-not-person', title: 'Company page, not the person', topic: 'A company update belongs on the company page. The personal profile is a different speaker and a different morning window.', aspect: '1:1', platforms: ['linkedin', 'linkedin_company'] },
  { id: 'one-clock-does-not-fit', title: 'One clock does not fit', topic: 'Different networks do not share a best hour. The cut puts a business page on Friday afternoon and a short post on Tuesday midday.', aspect: '1:1', platforms: ['facebook_business_page', 'facebook_pages', 'twitter'] },
  { id: 'lead-with-the-answer', title: 'Lead with the answer', topic: 'A community answer starts with the answer, then names the source a reader can check. It does not open with a brand slogan.', aspect: '1:1', platforms: ['reddit', 'quora'] },
  { id: 'pin-the-three-checks', title: 'Pin the three checks', topic: 'A pin lists the three checks a small team uses before a brand video is scheduled: account, draft, destination.', aspect: '2:3', platforms: ['pinterest'] },
  { id: 'first-15-seconds', title: 'First 15 seconds', topic: 'A video open states the problem, shows one step, and tells the viewer what to review before they publish.', aspect: '16:9', platforms: ['youtube', 'twitch'] },
  { id: 'one-claim-one-example', title: 'One claim, one example', topic: 'An article makes one claim, uses one concrete example, and ends with a check the reader can do.', aspect: '16:9', platforms: ['medium'] },
  { id: 'friday-story', title: 'Friday story', topic: 'A Friday evening story carries one action: open the draft and confirm it is still in review.', aspect: '9:16', platforms: ['snapchat'] },
  { id: 'channel-update', title: 'Channel update', topic: 'A short channel note says what changed, who it is for, and that the record stayed in the local outbox until approved.', aspect: '16:9', platforms: ['telegram', 'discord', 'bluesky'] },
].map((t) => Object.freeze({ ...t, platforms: Object.freeze(t.platforms) })));

function parseWindow(value) {
  const [dayText, timeText, frameText] = value || DEFAULT_WINDOW;
  return {
    days: dayText.split(' ').map((n) => DAY.indexOf(n)).filter((i) => i >= 0),
    dayNames: dayText.split(' '),
    times: timeText.split(' '),
    frames: frameText.split(' '),
  };
}

function activityFor(platformId) {
  return parseWindow(WINDOWS[platformId] || DEFAULT_WINDOW);
}

function activityCatalog() {
  return Object.keys(WINDOWS).map((platform) => {
    const w = activityFor(platform);
    return { platform, days: w.dayNames, times: w.times, frames: w.frames, summary: w.dayNames.join(' ') + ' · ' + w.times.join(', ') };
  });
}

function isValidTimeZone(tz) {
  if (!tz || typeof tz !== 'string') return false;
  try { new Intl.DateTimeFormat('en-US', { timeZone: tz }); return true; } catch (_) { return false; }
}

/** Local wall-clock parts of an instant in a timezone. */
function zonedParts(ms, tz) {
  const fmt = new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', weekday: 'short', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' });
  const p = {};
  for (const part of fmt.formatToParts(new Date(ms))) p[part.type] = part.value;
  return { weekday: DAY.indexOf(p.weekday), year: Number(p.year), month: Number(p.month), day: Number(p.day), hour: Number(p.hour) % 24, minute: Number(p.minute) };
}

/** Convert a local wall-clock time in tz to a UTC instant (handles DST offsets). */
function zonedToUtc(year, month, day, hour, minute, tz) {
  const desired = Date.UTC(year, month - 1, day, hour, minute);
  let guess = desired;
  for (let i = 0; i < 3; i++) {
    const p = zonedParts(guess, tz);
    const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute);
    const diff = asUtc - desired;
    if (diff === 0) break;
    guess -= diff;
  }
  return guess;
}

function hhmm(parts) {
  return String(parts.hour).padStart(2, '0') + ':' + String(parts.minute).padStart(2, '0');
}

/** Active-hours check in tz; supports windows crossing midnight. */
function withinActiveHours(ms, tz, start = '00:00', end = '23:59') {
  const cur = hhmm(zonedParts(ms, tz));
  if (start <= end) return cur >= start && cur <= end;
  return cur >= start || cur <= end;
}

/**
 * Next slot at or after fromMs that falls on a preferred platform day and time in tz,
 * and inside the active-hours window. Searches up to 21 days, then falls back to fromMs.
 */
function nextWindowSlot(platformId, fromMs, tz, active = {}) {
  const w = activityFor(platformId);
  const zone = isValidTimeZone(tz) ? tz : 'UTC';
  const start = active.start || '00:00';
  const end = active.end || '23:59';
  const base = zonedParts(fromMs, zone);
  for (let d = 0; d < 21; d++) {
    const dayUtcNoon = Date.UTC(base.year, base.month - 1, base.day + d, 12);
    const dp = zonedParts(dayUtcNoon, zone);
    if (!w.days.includes(dp.weekday)) continue;
    for (const t of w.times) {
      const [h, m] = t.split(':').map(Number);
      const slot = zonedToUtc(dp.year, dp.month, dp.day, h, m, zone);
      if (slot < fromMs) continue;
      if (!withinActiveHours(slot, zone, start, end)) continue;
      return { at: slot, localTime: t, timeZone: zone, inWindow: true };
    }
  }
  return { at: fromMs, localTime: hhmm(zonedParts(fromMs, zone)), timeZone: zone, inWindow: false };
}

function nextRecurrence(whenMs, recurrence) {
  if (!recurrence || recurrence === 'once') return null;
  const d = new Date(whenMs);
  if (Number.isNaN(d.getTime())) return null;
  if (recurrence === 'hourly') d.setUTCHours(d.getUTCHours() + 1);
  else if (recurrence === 'daily') d.setUTCDate(d.getUTCDate() + 1);
  else if (recurrence === 'weekly') d.setUTCDate(d.getUTCDate() + 7);
  else return null;
  return d.getTime();
}

module.exports = { WINDOWS, SCHEDULING_TEMPLATES, activityFor, activityCatalog, isValidTimeZone, zonedParts, withinActiveHours, nextWindowSlot, nextRecurrence };
