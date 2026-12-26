'use client';

import { useEffect, useState } from 'react';
import Image from 'next/image';
import { NavAnchor } from '@/components/NavAnchor';
import { HomeFooter } from '@/components/HomeFooter';
import { HomePublicNav } from '@/components/HomePublicNav';
import { FaqBlock } from '@/components/FaqBlock';
import { SiteJsonLd } from '@/components/SiteJsonLd';
import { AuthorByline } from '@/components/AuthorByline';
import { getToken } from '@/lib/api';
import { AUTHOR, getAuthorBio } from '@/lib/authorProfile';
import { getAboutPageContent } from '@/lib/legalPages';
import { ABOUT_FAQS } from '@/lib/publicFaqs';
import { buildSiteGraph } from '@/lib/seoGraph';
import { SITE_BRAND, getModuleCount } from '@/lib/siteBlueprint';

export default function AboutPage() {
  const [loggedIn, setLoggedIn] = useState(false);
  const content = getAboutPageContent();
  useEffect(() => {
    setLoggedIn(!!getToken());
  }, []);

  const jsonLd = buildSiteGraph({
    path: '/about',
    name: `About ${SITE_BRAND.name}`,
    description: content.subtitle || content.title,
    faqs: ABOUT_FAQS,
    breadcrumbs: [
      { name: 'Home', path: '/' },
      { name: 'About', path: '/about' },
    ],
    videos: [],
  });

  return (
    <div className="home-page public-static-page about-page">
      <SiteJsonLd data={jsonLd} />
      <div className="home-bg-grid" aria-hidden />
      <div className="home-floating-orb home-orb-1" aria-hidden />
      <div className="home-floating-orb home-orb-2" aria-hidden />
      <HomePublicNav loggedIn={loggedIn} variant="founder" />

      <section className="home-section public-hero-band">
        <div className="home-container about-hero-grid">
          <div>
            <span className="home-section-eyebrow">{content.eyebrow}</span>
            <h1>{content.title}</h1>
            <p className="public-hero-lead aeo-speakable">{content.subtitle}</p>
            <AuthorByline />
          </div>
          <div className="home-glass-panel about-portrait-wrap">
            <Image
              src={AUTHOR.image}
              alt={AUTHOR.imageAlt}
              width={360}
              height={354}
              unoptimized
              className="author-portrait"
            />
          </div>
        </div>
      </section>

      <section className="home-section">
        <div className="home-container public-static-container">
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
            <article className="home-glass-panel public-static-block">
              <h2>Editorial voice</h2>
              <p className="public-static-para">{getAuthorBio()}</p>
              <p className="public-static-para">
                {SITE_BRAND.name} currently ships {getModuleCount()} signed-in modules. The public site stays
                focused on the story, the guides, and the videos that explain the work.
              </p>
            </article>
          </div>
          <FaqBlock faqs={ABOUT_FAQS} />
          <div className="public-static-actions">
            <NavAnchor href="/subscribe" className="btn primary home-btn-glow">Get Started</NavAnchor>
            <NavAnchor href={AUTHOR.path} className="btn home-btn-glass">Author page</NavAnchor>
            <NavAnchor href="/founder" className="btn home-btn-glass">Meet the Founder</NavAnchor>
            <NavAnchor href="/contact" className="btn home-btn-glass">Contact</NavAnchor>
          </div>
        </div>
      </section>

      <HomeFooter loggedIn={loggedIn} />
    </div>
  );
}
