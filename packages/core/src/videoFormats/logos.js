'use strict';

/** Fetch the public site icon of a brand for Logo List cards. */
const fs = require('fs');
const path = require('path');
const { ffmpeg } = require('../videoMedia/clips');
const { readPng } = require('../videoVariety/raster');

async function get(url, ms = 6000) {
  const { assertPublic } = require('./source');
  let u = new URL(url);
  for (let hop = 0; hop < 4; hop += 1) {
    await assertPublic(u);
    const r = await fetch(u, { headers: { 'User-Agent': 'Mozilla/5.0 (compatible; SocialImperialism/1.0)' }, signal: AbortSignal.timeout(ms), redirect: 'manual' });
    if (r.status >= 300 && r.status < 400 && r.headers.get('location')) { u = new URL(r.headers.get('location'), u); continue; }
    if (!r.ok) throw new Error('HTTP ' + r.status);
    return r;
  }
  throw new Error('too many redirects');
}

async function candidates(domain) {
  const list = [];
  try {
    const html = (await (await get('https://' + domain + '/', 5000)).text()).slice(0, 400000);
    const links = html.match(/<link\b[^>]*>/gi) || [];
    const icons = [];
    for (const l of links) {
      const rel = (/rel=["']([^"']+)["']/i.exec(l) || [])[1] || '';
      const href = (/href=["']([^"']+)["']/i.exec(l) || [])[1];
      if (!href || !/icon/i.test(rel) || /mask-icon/i.test(rel)) continue;
      const size = Number((/sizes=["'](\d+)/i.exec(l) || [])[1] || (/apple/i.test(rel) ? 180 : 32));
      try { icons.push({ url: new URL(href.replace(/&amp;/g, '&'), 'https://' + domain + '/').href, size }); } catch { /* skip */ }
    }
    icons.sort((a, b) => b.size - a.size);
    for (const i of icons) if (i.size >= 96 && !/\.svg(\?|$)/i.test(i.url)) list.push(i.url);
  } catch { /* fall through */ }
  list.push('https://www.google.com/s2/favicons?sz=256&domain=' + encodeURIComponent(domain));
  list.push('https://' + domain + '/apple-touch-icon.png');
  list.push('https://icons.duckduckgo.com/ip3/' + encodeURIComponent(domain) + '.ico');
  return list;
}

function logoDomains(domain) {
  const d = String(domain || '').trim().toLowerCase();
  if (!d) return [];
  const parts = d.split('.');
  const cc = parts.length > 2 && /^(co|com|org|net|gov|ac)$/.test(parts[parts.length - 2]);
  const keep = cc ? 3 : 2;
  return parts.length > keep ? [d, parts.slice(-keep).join('.')] : [d];
}

async function fetchLogo(bin, domain, dir, i) {
  for (const d of logoDomains(domain)) {
    const logo = await fetchOne(bin, d, dir, i);
    if (logo) return logo;
  }
  return null;
}

async function fetchOne(bin, domain, dir, i) {
  for (const url of await candidates(domain)) {
    const raw = path.join(dir, 'logo-' + i + '.bin');
    const png = path.join(dir, 'logo-' + i + '.png');
    try {
      const b = Buffer.from(await (await get(url)).arrayBuffer());
      if (b.length < 300 || b.length > 3e6) continue;
      fs.writeFileSync(raw, b);
      const r = await ffmpeg(bin, ['-y', '-v', 'error', '-i', raw, '-frames:v', '1', '-pix_fmt', 'rgba', png], 10000);
      if (r.code !== 0 || !fs.existsSync(png)) continue;
      const cv = readPng(png);
      if (cv.w < 48 || cv.h < 48) continue;
      return cv;
    } catch { /* next */ }
  }
  return null;
}

module.exports = { fetchLogo, logoDomains };
