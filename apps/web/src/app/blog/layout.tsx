import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Blog | Social Imperialism — AI Social Automation Guides',
  description: 'Long-form Social Imperialism guides on AI social automation, AEO and GEO visibility, multi-platform publishing, video repurposing, and brand growth — authored by Michael K.',
  alternates: {
    types: {
      'application/rss+xml': [{ url: '/rss.xml', title: 'Social Imperialism RSS Feed' }],
    },
  },
};

export default function BlogLayout({ children }: { children: React.ReactNode }) {
  return children;
}