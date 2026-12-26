import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Michael K (Michael Kaswatuka) | Author & Founder of Social Imperialism',
  description:
    'Meet Michael K (Michael Kaswatuka), founder, author, and editor-in-chief of Social Imperialism. Read his bio, expertise, and published guides.',
  alternates: { canonical: '/author/michael-k' },
  openGraph: {
    title: 'Michael K (Michael Kaswatuka) — Author',
    description: 'Founder and named author of Social Imperialism editorial guides.',
    url: '/author/michael-k',
    type: 'profile',
    images: [{ url: '/thee-michael/profile.jpg' }],
  },
};

export default function AuthorLayout({ children }: { children: React.ReactNode }) {
  return children;
}
