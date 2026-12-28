'use client';

import Image from 'next/image';
import { NavAnchor } from '@/components/NavAnchor';
import { HomeFooter } from '@/components/HomeFooter';
import { HomePublicNav } from '@/components/HomePublicNav';
import { SiteJsonLd } from '@/components/SiteJsonLd';
import { AUTHOR, getAuthorBio } from '@/lib/authorProfile';
import { getPublishedPosts } from '@/lib/blogPosts';
import { FOUNDER } from '@/lib/founder';
import { buildSiteGraph } from '@/lib/seoGraph';

export default function AuthorMichaelKPage() {
  const posts = getPublishedPosts().slice(0, 8);
  const jsonLd = buildSiteGraph({
    path: AUTHOR.path,
    name: `${AUTHOR.displayName} — Author`,
    description: getAuthorBio(),
    profilePage: true,
    breadcrumbs: [
      { name: 'Home', path: '/' },
      { name: 'Author', path: AUTHOR.path },
    ],
    videos: [],
  });

  return (
    <div className="home-page author-page">
      <SiteJsonLd data={jsonLd} />
      <div className="home-bg-grid" aria-hidden />
      <div className="home-floating-orb home-orb-1" aria-hidden />
      <div className="home-floating-orb home-orb-2" aria-hidden />
      <HomePublicNav variant="founder" />

      <section className="home-section author-hero">
        <div className="home-container author-hero-grid">
          <div className="home-glass-panel author-portrait-card">
            <Image
              src={AUTHOR.image}
              alt={AUTHOR.imageAlt}
              width={420}
              height={414}
              unoptimized
              className="author-portrait"
              priority
            />
          </div>
          <div>
            <span className="home-section-eyebrow">Author</span>
            <h1>{AUTHOR.displayName}</h1>
            <p className="author-role">{AUTHOR.jobTitle}</p>
            <p className="aeo-speakable public-hero-lead">{getAuthorBio()}</p>
            <div className="public-static-actions">
              <NavAnchor href="/founder" className="btn primary home-btn-glow">Founder story</NavAnchor>
              <NavAnchor href="/blog" className="btn home-btn-glass">Read the blog</NavAnchor>
              <a href={`mailto:${AUTHOR.email}`} className="btn home-btn-glass">Email</a>
            </div>
          </div>
        </div>
      </section>

      <section className="home-section">
        <div className="home-container home-split">
          <div className="home-glass-panel public-static-block">
            <h2>What Michael writes about</h2>
            <ul className="public-static-list">
              {AUTHOR.knowsAbout.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          </div>
          <div className="home-glass-panel public-static-block">
            <h2>Founding principles</h2>
            {FOUNDER.principles.map((p) => (
              <p key={p.title}><strong>{p.title}.</strong> {p.desc}</p>
            ))}
          </div>
        </div>
      </section>

      <section className="home-section">
        <div className="home-container">
          <span className="home-section-eyebrow">Byline</span>
          <h2>Latest articles by {AUTHOR.name}</h2>
          <div className="blog-grid">
            {posts.map((post) => (
              <article key={post.slug} className="home-glass-panel blog-card">
                <NavAnchor href={`/blog/${post.slug}`} className="blog-card-link">
                  <div className="blog-card-body">
                    <time dateTime={post.publishedAt}>{post.publishedAt}</time>
                    <h3>{post.title}</h3>
                    <p>{post.excerpt}</p>
                    <span className="blog-card-cta">Read article →</span>
                  </div>
                </NavAnchor>
              </article>
            ))}
          </div>
        </div>
      </section>

      <HomeFooter />
    </div>
  );
}
