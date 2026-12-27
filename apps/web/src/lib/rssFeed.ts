import fs from 'fs';
import path from 'path';
import { BLOG_ARTICLES } from '@/content/blog/articles';
import { getPublishedPosts, type BlogPostMeta } from '@/lib/blogPosts';
import { SITE_BRAND } from '@/lib/siteBlueprint';

/** Canonical public origin for automation-ready RSS (apex domain, no www). */
export const RSS_SITE_ORIGIN = 'https://socialimperialism.com';

export const RSS_FEED_HEADERS = {
  'Content-Type': 'application/rss+xml; charset=utf-8',
  'Access-Control-Allow-Origin': '*',
  'Cache-Control': 'public, s-maxage=1800, stale-while-revalidate=3600',
} as const;

export type RssSelfPath = '/rss.xml' | '/feed.xml';

function xmlEscape(s: string): string {
  return String(s || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function htmlEscape(s: string): string {
  return String(s || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function cdata(s: string): string {
  return `<![CDATA[${String(s || '').replace(/]]>/g, ']]]]><![CDATA[>')}]]>`;
}

/** Resolve site-relative or absolute media to https://socialimperialism.com/... */
export function toRssAbsoluteUrl(pathOrUrl: string): string {
  const raw = String(pathOrUrl || '').trim();
  if (!raw) return '';
  if (/^https?:\/\//i.test(raw)) {
    try {
      const u = new URL(raw);
      if (/(^|\.)socialimperialism\.com$/i.test(u.hostname)) {
        return `${RSS_SITE_ORIGIN}${u.pathname}${u.search}${u.hash}`;
      }
      return raw;
    } catch {
      return raw;
    }
  }
  return `${RSS_SITE_ORIGIN}${raw.startsWith('/') ? raw : `/${raw}`}`;
}

function mimeForUrl(url: string): string {
  const lower = url.split('?')[0].toLowerCase();
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.webp')) return 'image/webp';
  if (lower.endsWith('.gif')) return 'image/gif';
  if (lower.endsWith('.svg')) return 'image/svg+xml';
  return 'image/jpeg';
}

function publicFileByteLength(pathOrUrl: string): number {
  try {
    const absUrl = toRssAbsoluteUrl(pathOrUrl);
    const pathname = new URL(absUrl).pathname.replace(/^\//, '');
    const candidates = [
      path.join(process.cwd(), 'public', pathname),
      path.join(process.cwd(), 'apps/web/public', pathname),
    ];
    for (const filePath of candidates) {
      if (fs.existsSync(filePath)) return fs.statSync(filePath).size;
    }
    return 0;
  } catch {
    return 0;
  }
}

function rfc2822Utc(isoDate: string): string {
  const d = new Date(isoDate);
  if (Number.isNaN(d.getTime())) return new Date().toUTCString();
  return d.toUTCString();
}

function articleHtml(post: BlogPostMeta): string {
  const link = `${RSS_SITE_ORIGIN}/blog/${post.slug}`;
  const body = BLOG_ARTICLES[post.slug];
  const parts: string[] = [];
  const image = post.headerImage || post.thumbnail;
  if (image) {
    parts.push(
      `<p><img src="${htmlEscape(toRssAbsoluteUrl(image))}" alt="${htmlEscape(post.title)}" /></p>`,
    );
  }
  if (post.aeoAnswer) {
    parts.push(`<p><strong>Quick Answer:</strong> ${htmlEscape(post.aeoAnswer)}</p>`);
  } else if (post.excerpt) {
    parts.push(`<p>${htmlEscape(post.excerpt)}</p>`);
  }
  if (body?.sections?.length) {
    for (const section of body.sections) {
      if (section.heading) parts.push(`<h2>${htmlEscape(section.heading)}</h2>`);
      for (const para of section.paragraphs || []) {
        parts.push(`<p>${htmlEscape(para)}</p>`);
      }
    }
  }
  parts.push(`<p><a href="${htmlEscape(link)}">Read the full article on ${htmlEscape(SITE_BRAND.name)}</a></p>`);
  return parts.join('\n');
}

function mediaXml(imagePath: string | undefined): string {
  if (!imagePath) return '';
  const url = toRssAbsoluteUrl(imagePath);
  if (!url) return '';
  const type = mimeForUrl(url);
  const length = publicFileByteLength(imagePath);
  return `
      <media:content url="${xmlEscape(url)}" type="${xmlEscape(type)}" medium="image" />
      <enclosure url="${xmlEscape(url)}" length="${length}" type="${xmlEscape(type)}" />`;
}

/**
 * RSS 2.0 for published blog posts only.
 * Weekly drip posts stay out until publishedAt, matching the public blog index.
 */
export function renderFeedXml(selfPath: RssSelfPath = '/rss.xml'): string {
  const posts = getPublishedPosts();
  const selfUrl = `${RSS_SITE_ORIGIN}${selfPath}`;
  const newest = posts[0];
  const lastBuild = newest ? rfc2822Utc(newest.updatedAt || newest.publishedAt) : new Date().toUTCString();
  const logoUrl = `${RSS_SITE_ORIGIN}/logo.png`;

  const itemXml = posts
    .map((post) => {
      const link = `${RSS_SITE_ORIGIN}/blog/${post.slug}`;
      const description = post.excerpt || post.description || post.title;
      const image = post.headerImage || post.thumbnail;
      return `    <item>
      <title>${xmlEscape(post.title)}</title>
      <link>${xmlEscape(link)}</link>
      <guid isPermaLink="true">${xmlEscape(link)}</guid>
      <pubDate>${xmlEscape(rfc2822Utc(post.publishedAt))}</pubDate>
      <dc:creator>${xmlEscape('Michael K')}</dc:creator>
      <category>${xmlEscape(post.siloLabel || post.silo)}</category>
      <description>${cdata(description)}</description>
      <content:encoded>${cdata(articleHtml(post))}</content:encoded>${mediaXml(image)}
    </item>`;
    })
    .join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom" xmlns:content="http://purl.org/rss/1.0/modules/content/" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:media="http://search.yahoo.com/mrss/">
  <channel>
    <title>${xmlEscape(SITE_BRAND.name)}</title>
    <link>${RSS_SITE_ORIGIN}</link>
    <description>${xmlEscape(`${SITE_BRAND.tagline}. Public guides by Michael K on AI social automation, publishing, and growth.`)}</description>
    <language>en-us</language>
    <lastBuildDate>${xmlEscape(lastBuild)}</lastBuildDate>
    <ttl>60</ttl>
    <atom:link href="${xmlEscape(selfUrl)}" rel="self" type="application/rss+xml" />
    <image>
      <url>${xmlEscape(logoUrl)}</url>
      <title>${xmlEscape(SITE_BRAND.name)}</title>
      <link>${RSS_SITE_ORIGIN}</link>
    </image>
${itemXml}
  </channel>
</rss>
`;
}
