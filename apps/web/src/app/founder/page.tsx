'use client';

import '@/app/home-motion.css';
import { NavAnchor } from '@/components/NavAnchor';
import { FounderPortrait } from '@/components/FounderPortrait';
import { HomeFooter } from '@/components/HomeFooter';
import { HomePublicNav } from '@/components/HomePublicNav';
import { FOUNDER } from '@/lib/founder';
import { AUTHOR } from '@/lib/authorProfile';
import { SiteJsonLd } from '@/components/SiteJsonLd';
import { buildSiteGraph } from '@/lib/seoGraph';

export default function FounderPage() {
  return (
    <div className="home-page founder-page">
      <SiteJsonLd
        data={buildSiteGraph({
          path: '/founder',
          name: `${AUTHOR.displayName} — Founder`,
          description: FOUNDER.tagline,
          breadcrumbs: [
            { name: 'Home', path: '/' },
            { name: 'Founder', path: '/founder' },
          ],
          videos: [],
        })}
      />
      <div className="home-bg-grid" aria-hidden />
      <div className="home-floating-orb home-orb-1" aria-hidden />
      <div className="home-floating-orb home-orb-2" aria-hidden />

      <HomePublicNav variant="founder" />

      <section className="founder-hero">
        <div className="home-container founder-hero-inner">
          <div className="founder-hero-visual">
            <FounderPortrait className="founder-hero-portrait" showCorners />
          </div>
          <div className="founder-hero-copy">
            <span className="home-section-eyebrow">Author & Founder</span>
            <h1>{AUTHOR.displayName}</h1>
            <p className="founder-hero-role">{FOUNDER.title}</p>
            <p className="founder-hero-tagline">{FOUNDER.tagline}</p>
            <div className="founder-hero-stats">
              {FOUNDER.highlights.map((h) => (
                <div key={h.label} className="home-founder-stat">
                  <span className="home-founder-stat-val">{h.value}</span>
                  <span className="home-founder-stat-label">{h.label}</span>
                  <span className="home-founder-stat-sub">{h.sub}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      <section className="home-section">
        <div className="home-container home-split">
          <div className="home-glass-panel founder-bio-panel">
            <h2>About {AUTHOR.displayName}</h2>
            {FOUNDER.bio.split('\n\n').map((para) => (
              <p key={para.slice(0, 40)} className="founder-bio-para">{para}</p>
            ))}
            <div className="founder-contact">
              <a href={`mailto:${FOUNDER.email}`} className="btn home-btn-glass">{FOUNDER.email}</a>
              <a href={FOUNDER.github} target="_blank" rel="noopener noreferrer" className="btn home-btn-glass">GitHub →</a>
            </div>
          </div>
          <div className="founder-principles">
            <h2>Founding Principles</h2>
            {FOUNDER.principles.map((p) => (
              <div key={p.title} className="founder-principle-card home-glass-panel">
                <h3>{p.title}</h3>
                <p>{p.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="home-section home-section-alt">
        <div className="home-container">
          <span className="home-section-eyebrow">Timeline</span>
          <h2>The journey</h2>
          <div className="founder-timeline">
            {FOUNDER.timeline.map((t) => (
              <div key={t.year} className="founder-timeline-item home-glass-panel">
                <span className="founder-timeline-year">{t.year}</span>
                <p>{t.event}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="home-cta-band">
        <div className="home-container">
          <h2>Built by Michael K. Ready for your team.</h2>
          <p>Start automating social growth with the platform he designed from the ground up.</p>
          <div className="home-hero-cta center">
            <NavAnchor href="/subscribe" className="btn primary home-cta-lg home-btn-glow">Subscribe</NavAnchor>
            <NavAnchor href={AUTHOR.path} className="btn home-cta-lg home-btn-glass">Author page</NavAnchor>
            <NavAnchor href="/" className="btn home-cta-lg home-btn-glass">← Back to Home</NavAnchor>
          </div>
        </div>
      </section>

      <HomeFooter />
    </div>
  );
}