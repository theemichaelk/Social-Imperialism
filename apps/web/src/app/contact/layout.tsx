import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Contact Social Imperialism | Support, Sales & Partnerships',
  description:
    'Contact Social Imperialism for product support, billing, agency sales, or partnerships. Send a message or email the founder team.',
  alternates: { canonical: '/contact' },
  openGraph: {
    title: 'Contact Social Imperialism',
    description: 'Reach the Social Imperialism team for support, sales, and partnerships.',
    url: '/contact',
  },
};

export default function ContactLayout({ children }: { children: React.ReactNode }) {
  return children;
}
