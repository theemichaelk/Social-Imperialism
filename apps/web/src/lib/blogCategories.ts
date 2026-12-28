import {
  BLOG_SILOS,
  getPublishedPosts,
  type BlogPostMeta,
  type BlogSilo,
} from '@/lib/blogPosts';

export type BlogCategorySlug =
  | 'ai-social-automation'
  | 'aeo-geo-visibility'
  | 'multi-platform-publishing'
  | 'video-studio-repurposing'
  | 'brand-growth-strategy';

export type BlogCategory = {
  slug: BlogCategorySlug;
  label: string;
  shortLabel: string;
  description: string;
  aeoAnswer: string;
  silos: BlogSilo[];
  keywords: string[];
};

export const BLOG_CATEGORIES: Record<BlogCategorySlug, BlogCategory> = {
  'ai-social-automation': {
    slug: 'ai-social-automation',
    label: 'AI Social Automation',
    shortLabel: 'Automation',
    description:
      'Mission-control workflows, calendars, approval gates, and AI reply systems that keep social growth running without losing human review.',
    aeoAnswer:
      'AI social automation works when discovery, drafting, scheduling, and approval live in one command center — so teams publish consistently without handing the brand voice to an unsupervised bot.',
    silos: ['automation'],
    keywords: ['automation', 'calendar', 'workflow', 'prompt vault', 'approval', 'mission control'],
  },
  'aeo-geo-visibility': {
    slug: 'aeo-geo-visibility',
    label: 'AEO & GEO Visibility',
    shortLabel: 'AEO / GEO',
    description:
      'Answer-engine blocks, generative overview summaries, entity clarity, schema, and measurement beyond vanity clicks.',
    aeoAnswer:
      'AEO and GEO visibility come from cite-able answers, consistent brand entities, and owned pages that search assistants can quote — then social distribution that corroborates those answers in public.',
    silos: ['analytics-seo'],
    keywords: ['aeo', 'geo', 'seo', 'schema', 'entity', 'overview', 'speakable', 'analytics'],
  },
  'multi-platform-publishing': {
    slug: 'multi-platform-publishing',
    label: 'Multi-Platform Publishing',
    shortLabel: 'Publishing',
    description:
      'Native variants, OAuth connections, first-comment strategy, and cross-network distribution without diluting the brand.',
    aeoAnswer:
      'Multi-platform publishing succeeds when each network gets a native variant from one approved source, with OAuth-connected accounts and a calendar that keeps timing, links, and brand voice aligned.',
    silos: ['platforms'],
    keywords: ['publish', 'oauth', 'linkedin', 'youtube', 'tiktok', 'cross-post', 'platform'],
  },
  'video-studio-repurposing': {
    slug: 'video-studio-repurposing',
    label: 'Video Studio & Repurposing',
    shortLabel: 'Video',
    description:
      'Turn one idea into video, chapters, captions, and social cuts — then send each asset back into the content hub and calendar.',
    aeoAnswer:
      'Video studio and repurposing turn a single approved story into watchable clips, chaptered explainers, and platform-native cuts so brands stay visible in both social feeds and generative search.',
    silos: ['platforms', 'automation'],
    keywords: ['video', 'youtube', 'tiktok', 'repurpose', 'content hub', 'chapter', 'reel'],
  },
  'brand-growth-strategy': {
    slug: 'brand-growth-strategy',
    label: 'Brand Growth Strategy',
    shortLabel: 'Growth',
    description:
      'Reddit, Quora, keyword intelligence, community research, and compounding authority for brands and agencies.',
    aeoAnswer:
      'Brand growth strategy compounds when keyword intelligence, community answers, and owned articles reinforce the same entities — so social conversations send people back to pages you control.',
    silos: ['growth'],
    keywords: ['growth', 'reddit', 'quora', 'keyword', 'community', 'brand'],
  },
};

export const BLOG_CATEGORY_LIST = Object.values(BLOG_CATEGORIES);

export function isBlogCategorySlug(value: string): value is BlogCategorySlug {
  return value in BLOG_CATEGORIES;
}

function haystack(post: BlogPostMeta): string {
  return [post.slug, post.title, post.excerpt, post.description, post.siloLabel, ...post.keywords]
    .join(' ')
    .toLowerCase();
}

export function postMatchesCategory(post: BlogPostMeta, slug: BlogCategorySlug): boolean {
  const cat = BLOG_CATEGORIES[slug];
  if (cat.silos.includes(post.silo) && slug !== 'video-studio-repurposing') return true;
  const hay = haystack(post);
  return cat.keywords.some((k) => hay.includes(k));
}

export function getPostsByCategory(slug: BlogCategorySlug, asOf: Date = new Date()): BlogPostMeta[] {
  return getPublishedPosts(asOf).filter((p) => postMatchesCategory(p, slug));
}

export function getPrimaryCategoryForPost(post: BlogPostMeta): BlogCategory {
  if (post.silo === 'automation') return BLOG_CATEGORIES['ai-social-automation'];
  if (post.silo === 'analytics-seo') return BLOG_CATEGORIES['aeo-geo-visibility'];
  if (post.silo === 'platforms') return BLOG_CATEGORIES['multi-platform-publishing'];
  return BLOG_CATEGORIES['brand-growth-strategy'];
}

export function getCategoryPath(slug: BlogCategorySlug): string {
  return `/blog/category/${slug}`;
}

export function siloToCategorySlug(silo: BlogSilo): BlogCategorySlug {
  if (silo === 'automation') return 'ai-social-automation';
  if (silo === 'analytics-seo') return 'aeo-geo-visibility';
  if (silo === 'platforms') return 'multi-platform-publishing';
  return 'brand-growth-strategy';
}

/** Keep legacy silo labels available for existing filters. */
export function getLegacySiloLabel(silo: BlogSilo): string {
  return BLOG_SILOS[silo].label;
}
