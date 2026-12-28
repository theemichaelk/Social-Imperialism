import { FOUNDER } from '@/lib/founder';
import { THEE_MICHAEL_PROFILE } from '@/lib/theeMichaelProfile';
import { SITE_BRAND } from '@/lib/siteBlueprint';

/** Public author identity used on blog, About, and /author/michael-k */
export const AUTHOR = {
  slug: 'michael-k',
  path: '/author/michael-k',
  name: 'Michael K',
  legalName: 'Michael Kaswatuka',
  displayName: 'Michael K (Michael Kaswatuka)',
  jobTitle: 'Founder, Author & Editor-in-Chief',
  image: THEE_MICHAEL_PROFILE.image,
  imageAlt: 'Michael K (Michael Kaswatuka) — founder and author of Social Imperialism',
  email: FOUNDER.email,
  github: FOUNDER.github,
  knowsAbout: [
    'AI social media automation',
    'Answer Engine Optimization',
    'Generative Engine Optimization',
    'Multi-platform publishing',
    'Brand growth strategy',
    'Video studio and content repurposing',
  ],
  sameAs: [FOUNDER.github, 'https://www.socialimperialism.com/founder', 'https://www.socialimperialism.com/author/michael-k'],
} as const;

export function getAuthorBio(): string {
  return `${AUTHOR.displayName} is the founder and named author behind ${SITE_BRAND.name}. He writes the public playbooks on AI social automation, AEO and GEO visibility, multi-platform publishing, video repurposing, and brand growth — then builds the mission-control product those playbooks describe.`;
}

export function authorPersonJsonLd(baseUrl: string) {
  return {
    '@type': 'Person',
    '@id': `${baseUrl}${AUTHOR.path}#person`,
    name: AUTHOR.legalName,
    alternateName: [AUTHOR.name, 'THEE_MICHAEL'],
    jobTitle: AUTHOR.jobTitle,
    url: `${baseUrl}${AUTHOR.path}`,
    image: `${baseUrl}${AUTHOR.image}`,
    email: AUTHOR.email,
    description: getAuthorBio(),
    knowsAbout: [...AUTHOR.knowsAbout],
    sameAs: AUTHOR.sameAs.map((u) => (u.startsWith('http') ? u : `${baseUrl}${u}`)),
    worksFor: { '@id': `${baseUrl}/#organization` },
  };
}
