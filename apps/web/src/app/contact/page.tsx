'use client';

import { Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import { PublicStaticPage } from '@/components/PublicStaticPage';
import { getContactPageContent } from '@/lib/legalPages';
import { FOUNDER } from '@/lib/founder';

function ContactContent() {
  const params = useSearchParams();
  const isEnterprise = (params.get('plan') || '').toLowerCase() === 'enterprise';
  const baseContent = getContactPageContent();

  if (isEnterprise) {
    return (
      <PublicStaticPage
        eyebrow="Enterprise Sales"
        title="Enterprise & Agency Plans"
        subtitle="Custom-scoped Social Imperialism deployment with unlimited accounts, 24/7 crisis monitoring, dedicated manager, custom routing, and SLA priority support."
        sections={[
          {
            title: 'What Enterprise Includes',
            paragraphs: [
              'Designed for multi-brand agencies and high-velocity growth teams running continuous multi-platform campaigns across 15+ networks.',
              'Includes custom invoicing (Stripe, PayPal, or direct agency billing) with instant workspace provisioning by our Platform Admin team.',
            ],
            bullets: [
              'Unlimited connected social accounts & unlimited monthly AI generations',
              '24/7 Crisis Monitoring & real-time brand protection alerts',
              'Dedicated Account Manager & onboarding concierge',
              'Custom Routing, Webhook / Partner API integrations & white-glove rules',
              'Contractual SLA & Priority Support + Imperial Smart Memory & Specialist Engine',
            ],
          },
          ...baseContent.sections,
        ]}
        actions={[
          {
            href: `mailto:${FOUNDER.email}?subject=${encodeURIComponent('Social Imperialism — Enterprise Plan Inquiry')}`,
            label: 'Email Enterprise Sales',
            primary: true,
          },
          { href: '/subscribe?plan=growth', label: 'Start Growth ($149/mo) Now' },
          { href: '/login', label: 'Client Sign In' },
        ]}
      />
    );
  }

  return (
    <PublicStaticPage
      {...baseContent}
      actions={[
        { href: `mailto:${FOUNDER.email}`, label: 'Email Support', primary: true },
        { href: '/support', label: 'Imperialism Brain (subscribers)' },
        { href: '/subscribe', label: 'View Plans & Subscribe' },
      ]}
    />
  );
}

export default function ContactPage() {
  return (
    <Suspense fallback={<div style={{ padding: '4rem 1.5rem', textAlign: 'center', color: '#94a3b8' }}>Loading…</div>}>
      <ContactContent />
    </Suspense>
  );
}
