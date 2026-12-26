'use client';

import { useEffect, useState } from 'react';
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

export default function ContactPage() {
  const [loggedIn, setLoggedIn] = useState(false);
  const content = getContactPageContent();
  useEffect(() => {
    setLoggedIn(!!getToken());
  }, []);

  const jsonLd = buildSiteGraph({
    path: '/contact',
    name: 'Contact Social Imperialism',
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
            {content.sections.map((section) => (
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
            <a href={`mailto:${AUTHOR.email}`} className="btn primary home-btn-glow">Email Support</a>
            <NavAnchor href="/support" className="btn home-btn-glass">Imperialism Brain (subscribers)</NavAnchor>
            <NavAnchor href="/subscribe" className="btn home-btn-glass">Subscribe</NavAnchor>
          </div>
        </div>
      </section>

      <HomeFooter loggedIn={loggedIn} />
    </div>
  );
}
