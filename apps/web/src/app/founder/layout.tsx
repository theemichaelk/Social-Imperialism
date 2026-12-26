import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Michael K | Founder of Social Imperialism',
  description:
    'Founder biography for Michael K (Michael Kaswatuka), creator of Social Imperialism — AI social media automation, AEO, and GEO systems.',
  alternates: { canonical: '/founder' },
};

export default function FounderLayout({ children }: { children: React.ReactNode }) {
  return children;
}
