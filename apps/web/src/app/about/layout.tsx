import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'About Social Imperialism | AI Social Media Automation Company',
  description:
    'Learn how Social Imperialism helps teams automate social discovery, AI replies, publishing, and growth — founded and authored by Michael K (Michael Kaswatuka).',
  alternates: { canonical: '/about' },
  openGraph: {
    title: 'About Social Imperialism',
    description: 'Company story, product mission, and founder credit for Social Imperialism.',
    url: '/about',
  },
};

export default function AboutLayout({ children }: { children: React.ReactNode }) {
  return children;
}
