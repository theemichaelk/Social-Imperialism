import './home-motion.css';
import Image from 'next/image';
import { NavAnchor } from '@/components/NavAnchor';
import { HomeFounderSection } from '@/components/HomeFounderSection';
import { HomeFooter } from '@/components/HomeFooter';
import { HomeMotionEffects } from '@/components/HomeMotionEffects';
import { HomeKineticCanvas } from '@/components/HomeKineticCanvas';
import { HomeTopInteractiveBand } from '@/components/HomeTopIsland';
import { HomeModuleFilterGrid } from '@/components/HomeModuleFilterGrid';
import { HomeVideoSpotlight } from '@/components/HomeVideoSpotlight';
import { FaqBlock } from '@/components/FaqBlock';
import { SiteJsonLd } from '@/components/SiteJsonLd';
import { HOME_FAQS } from '@/lib/publicFaqs';
import { buildSiteGraph } from '@/lib/seoGraph';
import { BLOG_CATEGORY_LIST, getCategoryPath } from '@/lib/blogCategories';
import {
  BILLING_PLANS,
  getAllModuleFeatures,
  getFeaturesSectionCopy,
  getIntelligenceHighlights,
  getMarketingPlatforms,
  getOnboardingSteps,
  getSiteCapabilities,
} from '@/lib/siteBlueprint';
import { getPublishedPosts } from '@/lib/blogPosts';

const DASH_STATS = [
  { label: 'Overview', pct: 92, color: '#38bdf8' },
  { label: 'Feed', pct: 78, color: '#a855f7' },
  { label: 'Growth', pct: 65, color: '#22c55e' },
  { label: 'Analytics', pct: 88, color: '#f59e0b' },
];

export default function HomePage() {
  const allFeatures = getAllModuleFeatures();
  const featuresCopy = getFeaturesSectionCopy();
  const capabilities = getSiteCapabilities();
  const platforms = getMarketingPlatforms();
  const steps = getOnboardingSteps();
  const intelligenceBullets = getIntelligenceHighlights();
  const publishedPosts = getPublishedPosts().slice(0, 4);

  return (
    <div className="home-page">
      <SiteJsonLd
        data={buildSiteGraph({
          path: '/',
          name: 'Social Imperialism — AI Social Media Automation',
          description: 'Discover, engage, publish, and automate social growth from one mission control dashboard.',
          faqs: HOME_FAQS,
        })}
      />
      <a href="#main-content" className="si-skip-link">
        Skip to main content
      </a>
      <HomeMotionEffects />
      <HomeKineticCanvas />
      <div className="home-bg-grid" aria-hidden />
      <div className="hex-mesh" aria-hidden />
      <div className="home-floating-orb home-orb-1" aria-hidden />
      <div className="home-floating-orb home-orb-2" aria-hidden />
      <div className="home-floating-orb home-orb-3" aria-hidden />
      <div className="dash-scanlines" aria-hidden />

      <main id="main-content">
        <HomeTopInteractiveBand capabilities={capabilities} />

        <HomeVideoSpotlight />

        <section className="home-section">
          <div className="home-container">
            <span className="home-section-eyebrow" data-reveal="up">Editorial pillars</span>
            <h2 data-reveal="up">Guides organized the way operators work</h2>
            <p className="home-section-sub">Five public categories covering automation, visibility, publishing, video, and growth.</p>
            <div className="blog-category-pills home-category-pills">
              {BLOG_CATEGORY_LIST.map((c) => (
                <NavAnchor key={c.slug} href={getCategoryPath(c.slug)} className="blog-category-pill">
                  {c.label}
                </NavAnchor>
              ))}
            </div>
          </div>
        </section>

        <section id="platforms" className="home-section home-section-media">
          <div className="home-section-bg-img" style={{ backgroundImage: 'url(/hero/slide-02.jpg)' }} aria-hidden />
          <div className="home-section-bg-overlay" aria-hidden />
          <div className="home-container">
            <span className="home-section-eyebrow" data-reveal="up">Integrations</span>
            <h2 data-reveal="up" style={{ ['--reveal-delay' as string]: '70ms' }}>Connected to the networks that matter</h2>
            <p className="home-section-sub" data-reveal="up" style={{ ['--reveal-delay' as string]: '130ms' }}>Real OAuth, API keys, and live feeds — not mocks.</p>
            <div className="home-platform-strip">
              {platforms.map((p, idx) => (
                <span
                  key={p}
                  className="home-platform-chip home-platform-glow"
                  data-reveal="pop"
                  style={{
                    ['--reveal-delay' as string]: `${Math.min(idx * 35, 560)}ms`,
                    ['--float-delay' as string]: `${((idx % 6) * 0.45).toFixed(2)}s`,
                  }}
                >
                  {p}
                </span>
              ))}
            </div>
          </div>
        </section>

        <section id="features" className="home-section">
          <div className="home-container">
            <span className="home-section-eyebrow" data-reveal="up">{featuresCopy.eyebrow}</span>
            <h2 data-reveal="up" style={{ ['--reveal-delay' as string]: '70ms' }}>{featuresCopy.title}</h2>
            <p className="home-section-sub" data-reveal="up" style={{ ['--reveal-delay' as string]: '130ms' }}>{featuresCopy.subtitle}</p>
            <HomeModuleFilterGrid features={allFeatures} />
          </div>
        </section>

        <section className="home-section home-section-alt home-section-media">
          <div className="home-section-bg-img" style={{ backgroundImage: 'url(/hero/slide-08.jpg)' }} aria-hidden />
          <div className="home-section-bg-overlay" aria-hidden />
          <div className="home-container home-split">
            <div className="home-split-copy home-glass-panel home-spotlight-card" data-reveal="left">
              <span className="home-section-eyebrow">Intelligence</span>
              <h2>Real-time intelligence</h2>
              <p className="home-section-sub left">
                Live feeds, trending topics, domain authority, engagement queues, and worker status —
                actionable charts on every dashboard tab.
              </p>
              <ul className="home-checklist">
                {intelligenceBullets.map((t, idx) => (
                  <li key={t} data-reveal="up" style={{ ['--reveal-delay' as string]: `${120 + idx * 65}ms` }}>{t}</li>
                ))}
              </ul>
              <NavAnchor href="/subscribe" className="btn primary home-cta-lg home-btn-glow">
                Get Started
              </NavAnchor>
            </div>
            <div className="home-stats-panel home-glass-panel home-spotlight-card" data-reveal="right" style={{ ['--reveal-delay' as string]: '120ms' }}>
              {DASH_STATS.map((s, idx) => (
                <div key={s.label} className="home-stat-row">
                  <span className="home-stat-label">{s.label}</span>
                  <div className="home-stat-bar-track">
                    <div
                      className="home-stat-bar-fill"
                      style={{
                        width: `${s.pct}%`,
                        background: s.color,
                        ['--bar-delay' as string]: `${180 + idx * 140}ms`,
                      }}
                    />
                  </div>
                  <span className="home-stat-pct" style={{ color: s.color }} data-count-to={`${s.pct}%`}>
                    {s.pct}%
                  </span>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section id="how-it-works" className="home-section">
          <div className="home-container">
            <span className="home-section-eyebrow" data-reveal="up">Onboarding</span>
            <h2 data-reveal="up" style={{ ['--reveal-delay' as string]: '70ms' }}>Go live in four steps</h2>
            <p className="home-section-sub" data-reveal="up" style={{ ['--reveal-delay' as string]: '130ms' }}>Setup Wizard walks you from zero to automated engagement.</p>
            <div className="home-steps-wrap">
              <div className="home-steps-conduit" aria-hidden="true" />
              <div className="home-steps">
                {steps.map((s, idx) => (
                  <div
                    key={s.n}
                    className="home-step-card home-glass-panel home-spotlight-card"
                    data-reveal="scale"
                    style={{ ['--reveal-delay' as string]: `${idx * 100}ms`, ['--step-delay' as string]: `${idx * 0.55}s` }}
                  >
                    <div className="home-step-num" style={{ ['--step-delay' as string]: `${idx * 0.55}s` }}>{s.n}</div>
                    <h3>{s.title}</h3>
                    <p>{s.desc}</p>
                  </div>
                ))}
              </div>
            </div>
            <div className="home-center-cta" data-reveal="up" style={{ ['--reveal-delay' as string]: '220ms' }}>
              <NavAnchor href="/subscribe" className="btn primary home-cta-lg home-btn-glow">
                Get Started →
              </NavAnchor>
            </div>
          </div>
        </section>

        <section id="pricing" className="home-section home-section-media">
          <div className="home-section-bg-img" style={{ backgroundImage: 'url(/hero/slide-07.jpg)' }} aria-hidden />
          <div className="home-section-bg-overlay dark" aria-hidden />
          <div className="home-container">
            <span className="home-section-eyebrow" data-reveal="up">Pricing</span>
            <h2 data-reveal="up" style={{ ['--reveal-delay' as string]: '70ms' }}>Simple, scalable pricing</h2>
            <p className="home-section-sub" data-reveal="up" style={{ ['--reveal-delay' as string]: '130ms' }}>Start small, grow into agency-scale automation.</p>
            <div className="home-pricing-grid">
              {BILLING_PLANS.map((plan, idx) => (
                <div
                  key={plan.id}
                  className={`home-plan-card home-glass-panel home-spotlight-card ${plan.highlight ? 'highlight' : ''}`}
                  data-reveal="scale"
                  style={{ ['--reveal-delay' as string]: `${idx * 110}ms` }}
                >
                  {plan.highlight && <span className="home-plan-badge">Most Popular</span>}
                  <h3>{plan.name}</h3>
                  {plan.tagline && <p style={{ fontSize: '0.82rem', color: '#94a3b8', margin: '0 0 0.75rem' }}>{plan.tagline}</p>}
                  <div className="home-plan-price">
                    {plan.price}<span>{plan.period}</span>
                  </div>
                  <ul>
                    {plan.features.map((f) => <li key={f}>{f}</li>)}
                  </ul>
                  <NavAnchor href={plan.id === 'enterprise' ? '/contact?plan=enterprise' : `/subscribe?plan=${plan.id}`} className={`btn home-btn-block ${plan.highlight ? 'primary home-btn-glow' : 'home-btn-glass'}`}>
                    {plan.id === 'enterprise' ? 'Contact Sales' : 'Choose Plan'}
                  </NavAnchor>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section id="blog" className="home-section">
          <div className="home-container">
            <span className="home-section-eyebrow" data-reveal="up">Blog · AEO / GEO</span>
            <h2 data-reveal="up" style={{ ['--reveal-delay' as string]: '70ms' }}>Authority guides for social + search operators</h2>
            <p className="home-section-sub" data-reveal="up" style={{ ['--reveal-delay' as string]: '130ms' }}>
              Long-form playbooks engineered for answer engines and generative overviews — updated weekly via drip schedule.
            </p>
            <div className="blog-grid home-blog-grid">
              {publishedPosts.map((post, idx) => (
                <article
                  key={post.slug}
                  className="home-glass-panel blog-card home-spotlight-card"
                  data-reveal="up"
                  style={{ ['--reveal-delay' as string]: `${idx * 90}ms` }}
                >
                  <NavAnchor href={`/blog/${post.slug}`} className="blog-card-link">
                    <div className="blog-card-thumb">
                      <Image src={post.thumbnail} alt={post.title} width={400} height={220} unoptimized className="blog-card-img" />
                      <span className="blog-card-silo">{post.siloLabel}</span>
                    </div>
                    <div className="blog-card-body">
                      <time dateTime={post.publishedAt}>
                        {new Date(post.publishedAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}
                      </time>
                      <h3 style={{ fontSize: '1.05rem', margin: '0.4rem 0 0.5rem' }}>{post.title}</h3>
                      <p>{post.excerpt}</p>
                      <span className="blog-card-cta">Read article →</span>
                    </div>
                  </NavAnchor>
                </article>
              ))}
            </div>
            <div className="home-center-cta" data-reveal="up" style={{ marginTop: '1.5rem', ['--reveal-delay' as string]: '180ms' }}>
              <NavAnchor href="/blog" className="btn primary home-cta-lg home-btn-glow">View all blog posts</NavAnchor>
              <NavAnchor href="/sitemap.html" className="btn home-cta-lg home-btn-glass">HTML sitemap</NavAnchor>
              <NavAnchor href="/feed.xml" className="btn home-cta-lg home-btn-glass">RSS feed</NavAnchor>
            </div>
          </div>
        </section>

        <HomeFounderSection />

        <section className="home-section">
          <div className="home-container">
            <FaqBlock faqs={HOME_FAQS} title="Straight answers about Social Imperialism" />
          </div>
        </section>

        <section className="home-cta-band home-cta-video">
          <div
            className="home-section-bg-img"
            style={{ backgroundImage: 'url(/hero/slide-15.jpg)' }}
            aria-hidden="true"
          />
          <div className="home-cta-video-overlay" aria-hidden />
          <div className="home-cta-ring home-cta-ring-1" aria-hidden="true" />
          <div className="home-cta-ring home-cta-ring-2" aria-hidden="true" />
          <div className="home-container" data-reveal="scale">
            <h2>Ready to dominate your niche?</h2>
            <p>Join teams using AI-powered social automation with full API connectivity.</p>
            <div className="home-hero-cta center">
              <NavAnchor href="/subscribe" className="btn primary home-cta-lg home-btn-glow">Subscribe</NavAnchor>
              <NavAnchor href="/integrations" className="btn home-cta-lg home-btn-glass">Explore Integrations</NavAnchor>
            </div>
          </div>
        </section>
      </main>

      <HomeFooter />
    </div>
  );
}
