'use strict';

/** Read the readable text of a public web page so a format video can be built from it. */
const dns = require('dns').promises;
const net = require('net');

function privateIp(ip) {
  if (net.isIPv4(ip)) {
    const [a, b] = ip.split('.').map(Number);
    return a === 0 || a === 10 || a === 127 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || a >= 224;
  }
  const v = ip.toLowerCase();
  if (v.startsWith('::ffff:')) return privateIp(v.slice(7));
  return v === '::1' || v === '::' || /^f[cd]/.test(v) || /^fe[89ab]/.test(v);
}

async function assertPublic(u) {
  if (!/^https?:$/.test(u.protocol)) throw new Error('Enter a valid http:// or https:// URL.');
  const host = u.hostname.replace(/^\[|\]$/g, '');
  if (/^localhost$|\.local$|\.internal$/i.test(host)) throw new Error('That address cannot be used.');
  const addrs = net.isIP(host) ? [{ address: host }] : await dns.lookup(host, { all: true }).catch(() => []);
  if (!addrs.length) throw new Error('Could not find that website.');
  if (addrs.some((a) => privateIp(a.address))) throw new Error('That address cannot be used.');
}

function decode(s) {
  return String(s || '').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#0?39;|&apos;|&rsquo;|&#8217;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Math.min(0x10ffff, Number(n)))).replace(/&[a-z]+;/gi, ' ');
}
function text(html) { return decode(String(html || '').replace(/<[^>]+>/g, ' ')).replace(/\[\d+\]/g, '').replace(/\s+/g, ' ').trim(); }
function meta(html, name) {
  for (const tag of html.match(/<meta\b[^>]*>/gi) || []) {
    const k = (/(?:name|property)=["']([^"']+)["']/i.exec(tag) || [])[1];
    if (k && k.toLowerCase() === name) return text((/content=["']([^"']*)["']/i.exec(tag) || [])[1]);
  }
  return '';
}

function extract(html, url) {
  const body = String(html)
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/\sdata-[\w-]+=(?:"[^"]*"|'[^']*')/gi, '')
    .replace(/<(script|style|noscript|svg|nav|footer|header|aside|form|template|table|sup)\b[\s\S]*?<\/\1>/gi, ' ');
  const title = meta(html, 'og:title') || text((/<h1\b[^>]*>([\s\S]*?)<\/h1>/i.exec(body) || [])[1]) || text((/<title[^>]*>([\s\S]*?)<\/title>/i.exec(html) || [])[1]);
  const desc = meta(html, 'description') || meta(html, 'og:description');
  const articles = (body.match(/<article\b[\s\S]*?<\/article>/gi) || []).sort((a, b) => b.length - a.length);
  const mainTag = (/<main\b[\s\S]*?<\/main>/i.exec(body) || [])[0];
  const main = (articles[0] && text(articles[0]).length > 400 ? articles[0] : '') || (mainTag && text(mainTag).length > 300 ? mainTag : '') || body;
  const parts = [];
  const re = /<(h2|h3|p|li)\b[^>]*>([\s\S]*?)<\/\1>/gi;
  let m; let len = 0;
  while ((m = re.exec(main)) && len < 3500) {
    const t = text(m[2]);
    if (t.length < (m[1].toLowerCase().startsWith('h') ? 4 : 40) || parts.includes(t) || /\{\{|\}\}|"wt"/.test(t)) continue;
    parts.push(t); len += t.length;
  }
  const cleanTitle = title.replace(/\s+[-|–—]\s+[^-|–—]{2,40}$/, '').trim() || title;
  return { url, title: cleanTitle.slice(0, 120), description: desc.slice(0, 300), text: [desc, ...parts].filter(Boolean).join('\n').slice(0, 3800) };
}

async function readSource(raw) {
  let u;
  try { u = new URL(String(raw || '').trim()); } catch { throw new Error('Enter a valid http:// or https:// URL.'); }
  for (let hop = 0; hop < 5; hop += 1) {
    await assertPublic(u);
    const r = await fetch(u, { headers: { 'User-Agent': 'Mozilla/5.0 (compatible; SocialImperialismVideoBot/1.3)', Accept: 'text/html' }, redirect: 'manual', signal: AbortSignal.timeout(12000) })
      .catch(() => { throw new Error('Could not open that page.'); });
    if (r.status >= 300 && r.status < 400 && r.headers.get('location')) { u = new URL(r.headers.get('location'), u); continue; }
    if (!r.ok) throw new Error('That page returned an error (' + r.status + ').');
    const type = r.headers.get('content-type') || '';
    if (type && !/html|text/i.test(type)) throw new Error('That link is not a web page.');
    const html = (await r.text()).slice(0, 2_000_000);
    const src = extract(html, u.href);
    if (!src.title && src.text.length < 80) throw new Error('Could not read any content from that page.');
    return src;
  }
  throw new Error('That page redirected too many times.');
}

module.exports = { readSource, extract, privateIp, assertPublic };
