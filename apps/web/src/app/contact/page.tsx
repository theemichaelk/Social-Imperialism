'use client';

import { Suspense, useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { NavAnchor } from '@/components/NavAnchor';
import { HomeFooter } from '@/components/HomeFooter';
import { HomePublicNav } from '@/components/HomePublicNav';
import { ContactForm } from '@/components/ContactForm';
import { FaqBlock } from '@/components/FaqBlock';
import { SiteJsonLd } from '@/components/SiteJsonLd';
import { getToken } from '@/lib/api';
import { AUTHOR } from '@/lib/authorProfile';
import { getContactPageContent } from '@/lib/legalPages';
import { CONTACT_FAQS } from '@/lib/publicFaqs';
import { buildSiteGraph } from '@/lib/seoGraph';

type Section = { title: string; paragraphs: string[]; bullets?: string[] };

function ContactContent() {
  const params = useSearchParams();
  const isEnterprise = (params.get('plan') || '').toLowerCase() === 'enterprise';
  const [loggedIn, setLoggedIn] = useState(false);
  const baseContent = getContactPageContent();
  useEffect(() => {
    setLoggedIn(!!getToken());
  }, []);

  const content = isEnterprise
    ? {
        ...baseContent,
        eyebrow: 'Enterprise Sales',
        title: 'Enterprise & Agency Plans',
        subtitle:
          'Custom-scoped Social Imperialism deployment with unlimited accounts, 24/7 crisis monitoring, dedicated manager, custom routing, and SLA priority support.',
        sections: [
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
          ...(baseContent.sections as Section[]),
        ],
      }
    : baseContent;

  const jsonLd = buildSiteGraph({
    path: '/contact',
    name: isEnterprise ? 'Enterprise & Agency Plans' : 'Contact Social Imperialism',
    description: content.subtitle || 'Contact Social Imperialism',
    faqs: CONTACT_FAQS,
    breadcrumbs: [
      { name: 'Home', path: '/' },
      { name: 'Contact', path: '/contact' },
    ],
    videos: [],
  });

  return (
    <div className="home-page public-static-page contact-page">
      <SiteJsonLd data={jsonLd} />
      <div className="home-bg-grid" aria-hidden />
      <div className="home-floating-orb home-orb-1" aria-hidden />
      <div className="home-floating-orb home-orb-2" aria-hidden />
      <HomePublicNav loggedIn={loggedIn} variant="founder" />

      <section className="home-section public-hero-band">
        <div className="home-container">
          <span className="home-section-eyebrow">{content.eyebrow}</span>
          <h1>{content.title}</h1>
          <p className="public-hero-lead aeo-speakable">{content.subtitle}</p>
        </div>
      </section>

      <section className="home-section">
        <div className="home-container contact-layout">
          <ContactForm />
          <div className="public-static-sections">
            {(content.sections as Section[]).map((section) => (
              <article key={section.title} className="home-glass-panel public-static-block">
                <h2>{section.title}</h2>
                {section.paragraphs.map((para) => (
                  <p key={para.slice(0, 48)} className="public-static-para">{para}</p>
                ))}
                {section.bullets && (
                  <ul className="public-static-list">
                    {section.bullets.map((item) => <li key={item}>{item}</li>)}
                  </ul>
                )}
              </article>
            ))}
          </div>
        </div>
      </section>

      <section className="home-section">
        <div className="home-container">
          <FaqBlock faqs={CONTACT_FAQS} />
          <div className="public-static-actions">
            {isEnterprise ? (
              <>
                <a href={`mailto:${AUTHOR.email}?subject=${encodeURIComponent('Social Imperialism — Enterprise Plan Inquiry')}`} className="btn primary home-btn-glow">Email Enterprise Sales</a>
                <NavAnchor href="/subscribe?plan=growth" className="btn home-btn-glass">Start Growth ($149/mo) Now</NavAnchor>
                <NavAnchor href="/login" className="btn home-btn-glass">Client Sign In</NavAnchor>
              </>
            ) : (
              <>
                <a href={`mailto:${AUTHOR.email}`} className="btn primary home-btn-glow">Email Support</a>
                <NavAnchor href="/support" className="btn home-btn-glass">Imperialism Brain (subscribers)</NavAnchor>
                <NavAnchor href="/subscribe" className="btn home-btn-glass">View Plans &amp; Subscribe</NavAnchor>
              </>
            )}
          </div>
        </div>
      </section>

      <HomeFooter loggedIn={loggedIn} />
    </div>
  );
}

export default function ContactPage() {
  return (
    <Suspense fallback={<div style={{ padding: '4rem 1.5rem', textAlign: 'center', color: '#94a3b8' }}>Loading…</div>}>
      <ContactContent />
    </Suspense>
  );
}

