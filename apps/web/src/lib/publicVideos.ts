export type PublicVideo = {
  id: string;
  title: string;
  description: string;
  src: string;
  poster: string;
  duration: string;
  uploadDate: string;
  category: string;
  credit: string;
};

/**
 * Verified public videos. Mixkit hotlinks currently return 403, so the hub
 * uses locally hosted MP4s: Pexels clips (Pexels License) plus the in-repo
 * Imperial Video Studio sample.
 */
export const PUBLIC_VIDEOS: PublicVideo[] = [
  {
    id: 'mission-control-hud',
    title: 'Mission Control Interface',
    description:
      'A heads-up operations display that mirrors how Social Imperialism surfaces live feeds, queues, and automation status in one command view.',
    src: '/videos/mission-control-hud.mp4',
    poster: '/videos/posters/mission-control-hud.jpg',
    duration: 'PT20S',
    uploadDate: '2026-12-26',
    category: 'Product atmosphere',
    credit: 'Pexels — royalty-free stock footage',
  },
  {
    id: 'network-intelligence',
    title: 'Connected Network Intelligence',
    description:
      'A living map of nodes and signals — the visual language for keyword discovery and multi-network monitoring.',
    src: '/videos/network-intelligence.mp4',
    poster: '/videos/posters/network-intelligence.jpg',
    duration: 'PT40S',
    uploadDate: '2026-12-26',
    category: 'Discovery',
    credit: 'Pexels — royalty-free stock footage',
  },
  {
    id: 'global-publishing',
    title: 'Global Publishing Reach',
    description:
      'A digital globe of worldwide signals, used here to illustrate multi-platform publishing across regions and networks.',
    src: '/videos/global-publishing.mp4',
    poster: '/videos/posters/global-publishing.jpg',
    duration: 'PT20S',
    uploadDate: '2026-12-26',
    category: 'Publishing',
    credit: 'Pexels — royalty-free stock footage',
  },
  {
    id: 'operator-workflow',
    title: 'Operator Workflow',
    description:
      'A focused desk session: the human side of reviewing AI drafts, approving posts, and steering campaigns.',
    src: '/videos/operator-workflow.mp4',
    poster: '/videos/posters/operator-workflow.jpg',
    duration: 'PT12S',
    uploadDate: '2026-12-26',
    category: 'Workflow',
    credit: 'Pexels — royalty-free stock footage',
  },
  {
    id: 'analytics-console',
    title: 'Analytics Console',
    description:
      'A close-up of live metrics and system output — the measurement layer behind growth, SEO, and campaign reporting.',
    src: '/videos/analytics-console.mp4',
    poster: '/videos/posters/analytics-console.jpg',
    duration: 'PT12S',
    uploadDate: '2026-12-26',
    category: 'Analytics',
    credit: 'Pexels — royalty-free stock footage',
  },
  {
    id: 'ai-automation',
    title: 'AI Automation in Motion',
    description:
      'A compact robotics study used as a visual metaphor for reliable, repeatable automation with a human operator still in the loop.',
    src: '/videos/ai-automation.mp4',
    poster: '/videos/posters/ai-automation.jpg',
    duration: 'PT13S',
    uploadDate: '2026-12-26',
    category: 'Automation',
    credit: 'Pexels — royalty-free stock footage',
  },
  {
    id: 'last-monkey-king',
    title: 'Imperial Video Studio Sample',
    description:
      'A locally generated sample from Imperial Video Studio, showing how the product can compose a finished MP4 for review and reuse.',
    src: '/videos/last-monkey-king.mp4',
    poster: '/videos/posters/last-monkey-king.jpg',
    duration: 'PT31S',
    uploadDate: '2026-07-01',
    category: 'Video Studio',
    credit: 'Social Imperialism — Imperial Video Studio sample',
  },
];

export function getFeaturedVideos(limit = 3): PublicVideo[] {
  return PUBLIC_VIDEOS.slice(0, limit);
}

export function getPublicVideo(id: string): PublicVideo | undefined {
  return PUBLIC_VIDEOS.find((v) => v.id === id);
}

/** Keep stored post video URLs intact, but play a verified local clip when Mixkit hotlinks fail. */
export function resolvePlayableVideoUrl(url: string): string {
  if (!url) return url;
  if (url.includes('mixkit-hud-map')) return '/videos/mission-control-hud.mp4';
  if (url.includes('mixkit-software-developer')) return '/videos/operator-workflow.mp4';
  if (url.includes('mixkit-close-up-of-a-digital-stock')) return '/videos/analytics-console.mp4';
  if (url.includes('mixkit-digital-animation')) return '/videos/network-intelligence.mp4';
  if (url.includes('mixkit.co')) return '/videos/mission-control-hud.mp4';
  return url;
}
