'use client';

import Image from 'next/image';
import { NavAnchor } from '@/components/NavAnchor';
import { HomeFooter } from '@/components/HomeFooter';
import { HomePublicNav } from '@/components/HomePublicNav';
import { SiteJsonLd } from '@/components/SiteJsonLd';
import { AuthorByline } from '@/components/AuthorByline';
import { BLOG_CATEGORY_LIST, getCategoryPath, type BlogCategory } from '@/lib/blogCategories';
import type { BlogPostMeta } from '@/lib/blogPosts';
import { buildSiteGraph } from '@/lib/seoGraph';

export function BlogCategoryView({ category, posts }: { category: BlogCategory; posts: BlogPostMeta[] }) {
  const jsonLd = buildSiteGraph({
    path: getCategoryPath(category.slug),
    name: `${category.label} | Social Imperialism Blog`,
    description: category.description,
    breadcrumbs: [
      { name: 'Home', path: '/' },
      { name: 'Blog', path: '/blog' },
      { name: category.label, path: getCategoryPath(category.slug) },
    ],
    videos: [],
  });

  return (
    <div className="home-page blog-index-page">
      <SiteJsonLd data={jsonLd} />
      <div className="home-bg-grid" aria-hidden />
      <div className="home-floating-orb home-orb-1" aria-hidden />
      <div className="home-floating-orb home-orb-2" aria-hidden />
      <HomePublicNav variant="founder" />

      <section className="home-section blog-index-hero">
        <div className="home-container">
          <span className="home-section-eyebrow">Blog category</span>
          <h1>{category.label}</h1>
          <p className="blog-index-lead aeo-speakable">{category.aeoAnswer}</p>
          <AuthorByline />
          <div className="blog-silo-tabs" style={{ marginTop: '1.25rem' }}>
            <NavAnchor href="/blog" className="tab">All guides</NavAnchor>
            {BLOG_CATEGORY_LIST.map((c) => (
              <NavAnchor
                key={c.slug}
                href={getCategoryPath(c.slug)}
                className={`tab ${c.slug === category.slug ? 'active' : ''}`}
              >
                {c.shortLabel}
              </NavAnchor>
            ))}
          </div>
        </div>
      </section>

      <section className="home-section">
        <div className="home-container blog-grid">
          {posts.map((post) => (
            <article key={post.slug} className="home-glass-panel blog-card">
              <NavAnchor href={`/blog/${post.slug}`} className="blog-card-link">
                <div className="blog-card-thumb">
                  <Image src={post.thumbnail} alt={post.title} width={400} height={220} unoptimized className="blog-card-img" />
                  <span className="blog-card-silo">{post.siloLabel}</span>
                </div>
                <div className="blog-card-body">
                  <time dateTime={post.publishedAt}>
                    {new Date(post.publishedAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}
                  </time>
                  <h2>{post.title}</h2>
                  <p>{post.excerpt}</p>
                  <span className="blog-card-cta">Read article →</span>
                </div>
              </NavAnchor>
            </article>
          ))}
          {posts.length === 0 && <p className="blog-index-empty">No published guides in this category yet.</p>}
        </div>
      </section>

      <HomeFooter />
    </div>
  );
}
