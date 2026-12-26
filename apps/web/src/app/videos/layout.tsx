import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Videos | Social Imperialism — Product & Workflow Showcase',
  description:
    'Watch verified Social Imperialism showcase videos: mission control, publishing reach, analytics, operator workflow, and an Imperial Video Studio sample.',
  alternates: { canonical: '/videos' },
  openGraph: {
    title: 'Social Imperialism Video Hub',
    description: 'Verified product and workflow videos for AI social media automation.',
    url: '/videos',
    type: 'website',
  },
};

export default function VideosLayout({ children }: { children: React.ReactNode }) {
  return children;
}
