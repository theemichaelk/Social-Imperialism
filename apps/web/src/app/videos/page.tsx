'use client';

import { useEffect, useState } from 'react';
import { HomeFooter } from '@/components/HomeFooter';
import { HomePublicNav } from '@/components/HomePublicNav';
import { FaqBlock } from '@/components/FaqBlock';
import { SiteJsonLd } from '@/components/SiteJsonLd';
import { getToken } from '@/lib/api';
import { VIDEO_FAQS } from '@/lib/publicFaqs';
import { PUBLIC_VIDEOS } from '@/lib/publicVideos';
import { buildSiteGraph } from '@/lib/seoGraph';

export default function VideosPage() {
  const [loggedIn, setLoggedIn] = useState(false);
  useEffect(() => {
    setLoggedIn(!!getToken());
  }, []);

  const jsonLd = buildSiteGraph({
    path: '/videos',
    name: 'Social Imperialism Videos',
    description: 'Verified showcase videos for AI social media automation.',
    faqs: VIDEO_FAQS,
    breadcrumbs: [
      { name: 'Home', path: '/' },
      { name: 'Videos', path: '/videos' },
    ],
    videos: PUBLIC_VIDEOS,
  });

  return (
    <div className="home-page videos-page">
      <SiteJsonLd data={jsonLd} />
      <div className="home-bg-grid" aria-hidden />
      <div className="home-floating-orb home-orb-1" aria-hidden />
      <div className="home-floating-orb home-orb-2" aria-hidden />
      <HomePublicNav loggedIn={loggedIn} variant="founder" />

      <section className="home-section public-hero-band">
        <div className="home-container">
          <span className="home-section-eyebrow">Showcase</span>
          <h1>Product and workflow videos</h1>
          <p className="public-hero-lead aeo-speakable">
            This hub collects verified, locally hosted clips for Social Imperialism: mission-control visuals,
            network intelligence, publishing reach, operator workflow, analytics, AI automation, and an
            Imperial Video Studio sample.
          </p>
        </div>
      </section>

      <section className="home-section">
        <div className="home-container videos-grid">
          {PUBLIC_VIDEOS.map((video) => (
            <article key={video.id} id={video.id} className="home-glass-panel video-card">
              <video
                src={video.src}
                poster={video.poster}
                controls
                playsInline
                preload="metadata"
                className="home-video-player"
              />
              <div className="video-card-body">
                <span className="blog-card-silo video-card-cat">{video.category}</span>
                <h2>{video.title}</h2>
                <p>{video.description}</p>
                <p className="video-card-credit">{video.credit}</p>
              </div>
            </article>
          ))}
        </div>
      </section>

      <section className="home-section">
        <div className="home-container">
          <FaqBlock faqs={VIDEO_FAQS} />
        </div>
      </section>

      <HomeFooter loggedIn={loggedIn} />
    </div>
  );
}
