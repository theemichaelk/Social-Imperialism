import { AUTHOR, authorPersonJsonLd } from '@/lib/authorProfile';
import { BLOG_CATEGORY_LIST } from '@/lib/blogCategories';
import { getPublishedPosts, type BlogPostMeta } from '@/lib/blogPosts';
import type { PublicFaq } from '@/lib/publicFaqs';
import { PUBLIC_VIDEOS, type PublicVideo } from '@/lib/publicVideos';
import { getSiteBaseUrl } from '@/lib/publicSiteFeed';
import { BLUEPRINT_METRICS, SITE_BRAND, getModuleCount } from '@/lib/siteBlueprint';

type JsonLd = Record<string, unknown>;

export function organizationNode(baseUrl: string): JsonLd {
  return {
    '@type': 'Organization',
    '@id': `${baseUrl}/#organization`,
    name: SITE_BRAND.name,
    url: baseUrl,
    logo: `${baseUrl}/logo.png`,
    email: AUTHOR.email,
    founder: { '@id': `${baseUrl}${AUTHOR.path}#person` },
    sameAs: [AUTHOR.github],
  };
}

export function websiteNode(baseUrl: string): JsonLd {
  return {
    '@type': 'WebSite',
    '@id': `${baseUrl}/#website`,
    name: SITE_BRAND.name,
    url: baseUrl,
    description: `${SITE_BRAND.name} — AI social media automation, publishing, and growth mission control.`,
    publisher: { '@id': `${baseUrl}/#organization` },
    potentialAction: {
      '@type': 'SearchAction',
      target: `${baseUrl}/blog?q={search_term_string}`,
      'query-input': 'required name=search_term_string',
    },
  };
}

export function softwareNode(baseUrl: string): JsonLd {
  return {
    '@type': 'SoftwareApplication',
    '@id': `${baseUrl}/#software`,
    name: SITE_BRAND.name,
    applicationCategory: 'BusinessApplication',
    operatingSystem: 'Web, Windows',
    url: baseUrl,
    description: `AI social media automation across ${BLUEPRINT_METRICS.platformLabel} networks with ${getModuleCount()} app modules.`,
    author: { '@id': `${baseUrl}${AUTHOR.path}#person` },
    publisher: { '@id': `${baseUrl}/#organization` },
    offers: {
      '@type': 'AggregateOffer',
      priceCurrency: 'USD',
      lowPrice: '49',
      highPrice: '149',
      offerCount: '3',
    },
  };
}

export function webPageNode(opts: {
  baseUrl: string;
  path: string;
  name: string;
  description: string;
  speakableSelectors?: string[];
}): JsonLd {
  const url = `${opts.baseUrl}${opts.path === '/' ? '' : opts.path}`;
  return {
    '@type': 'WebPage',
    '@id': `${url || opts.baseUrl}/#webpage`,
    url: url || opts.baseUrl,
    name: opts.name,
    description: opts.description,
    isPartOf: { '@id': `${opts.baseUrl}/#website` },
    about: { '@id': `${opts.baseUrl}/#software` },
    author: { '@id': `${opts.baseUrl}${AUTHOR.path}#person` },
    speakable: {
      '@type': 'SpeakableSpecification',
      cssSelector: opts.speakableSelectors || ['h1', '.aeo-speakable', '.si-aeo-answer'],
    },
  };
}

export function breadcrumbNode(baseUrl: string, items: Array<{ name: string; path: string }>): JsonLd {
  return {
    '@type': 'BreadcrumbList',
    itemListElement: items.map((item, i) => ({
      '@type': 'ListItem',
      position: i + 1,
      name: item.name,
      item: `${baseUrl}${item.path === '/' ? '' : item.path}` || baseUrl,
    })),
  };
}

export function faqNode(faqs: PublicFaq[]): JsonLd {
  return {
    '@type': 'FAQPage',
    mainEntity: faqs.map((f) => ({
      '@type': 'Question',
      name: f.question,
      acceptedAnswer: { '@type': 'Answer', text: f.answer },
    })),
  };
}

export function videoObjectNode(baseUrl: string, video: PublicVideo): JsonLd {
  return {
    '@type': 'VideoObject',
    '@id': `${baseUrl}/videos#${video.id}`,
    name: video.title,
    description: video.description,
    thumbnailUrl: `${baseUrl}${video.poster}`,
    contentUrl: `${baseUrl}${video.src}`,
    embedUrl: `${baseUrl}/videos#${video.id}`,
    uploadDate: video.uploadDate,
    duration: video.duration,
    publisher: { '@id': `${baseUrl}/#organization` },
    author: { '@id': `${baseUrl}${AUTHOR.path}#person` },
  };
}

export function blogPostingNode(baseUrl: string, post: BlogPostMeta): JsonLd {
  return {
    '@type': 'BlogPosting',
    '@id': `${baseUrl}/blog/${post.slug}#article`,
    headline: post.title,
    description: post.description,
    image: [`${baseUrl}${post.headerImage}`, `${baseUrl}${post.thumbnail}`],
    datePublished: post.publishedAt,
    dateModified: post.updatedAt,
    author: { '@id': `${baseUrl}${AUTHOR.path}#person` },
    publisher: { '@id': `${baseUrl}/#organization` },
    mainEntityOfPage: `${baseUrl}/blog/${post.slug}`,
    keywords: post.keywords.join(', '),
    articleSection: post.siloLabel,
    speakable: {
      '@type': 'SpeakableSpecification',
      cssSelector: ['.si-aeo-answer', '.si-geo-summary', '.si-key-takeaways'],
    },
  };
}

export function buildSiteGraph(opts: {
  path: string;
  name: string;
  description: string;
  faqs?: PublicFaq[];
  breadcrumbs?: Array<{ name: string; path: string }>;
  videos?: PublicVideo[];
  post?: BlogPostMeta;
  profilePage?: boolean;
  extra?: JsonLd[];
}): JsonLd {
  const baseUrl = getSiteBaseUrl();
  const graph: JsonLd[] = [
    organizationNode(baseUrl),
    websiteNode(baseUrl),
    softwareNode(baseUrl),
    authorPersonJsonLd(baseUrl),
    webPageNode({
      baseUrl,
      path: opts.path,
      name: opts.name,
      description: opts.description,
    }),
  ];

  if (opts.profilePage) {
    graph.push({
      '@type': 'ProfilePage',
      '@id': `${baseUrl}${AUTHOR.path}#profile`,
      url: `${baseUrl}${AUTHOR.path}`,
      name: `${AUTHOR.displayName} — Author`,
      mainEntity: { '@id': `${baseUrl}${AUTHOR.path}#person` },
    });
  }

  if (opts.breadcrumbs?.length) graph.push(breadcrumbNode(baseUrl, opts.breadcrumbs));
  if (opts.faqs?.length) graph.push(faqNode(opts.faqs));
  if (opts.post) graph.push(blogPostingNode(baseUrl, opts.post));
  const videos = opts.videos ?? (opts.path === '/videos' || opts.path === '/' ? PUBLIC_VIDEOS : []);
  videos.forEach((v) => graph.push(videoObjectNode(baseUrl, v)));
  if (opts.extra?.length) graph.push(...opts.extra);

  return { '@context': 'https://schema.org', '@graph': graph };
}

export function blogIndexGraph() {
  const posts = getPublishedPosts();
  return buildSiteGraph({
    path: '/blog',
    name: `${SITE_BRAND.name} Blog`,
    description: 'Authority guides on AI social automation, AEO, GEO, publishing, video, and brand growth.',
    breadcrumbs: [
      { name: 'Home', path: '/' },
      { name: 'Blog', path: '/blog' },
    ],
    extra: [
      {
        '@type': 'CollectionPage',
        name: `${SITE_BRAND.name} Blog`,
        hasPart: posts.slice(0, 20).map((p) => ({
          '@type': 'BlogPosting',
          headline: p.title,
          url: `${getSiteBaseUrl()}/blog/${p.slug}`,
        })),
      },
      {
        '@type': 'ItemList',
        name: 'Blog categories',
        itemListElement: BLOG_CATEGORY_LIST.map((c, i) => ({
          '@type': 'ListItem',
          position: i + 1,
          name: c.label,
          url: `${getSiteBaseUrl()}/blog/category/${c.slug}`,
        })),
      },
    ],
  });
}
