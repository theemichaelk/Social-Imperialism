'use client';

import { NavAnchor } from '@/components/NavAnchor';
import { getFeaturedVideos } from '@/lib/publicVideos';

export function HomeVideoSpotlight() {
  const videos = getFeaturedVideos(3);
  const hero = videos[0];

  return (
    <section id="videos" className="home-section home-video-spotlight">
      <div className="home-container">
        <span className="home-section-eyebrow">Video hub</span>
        <h2>See the system in motion</h2>
        <p className="home-section-sub">
          Verified clips for mission control, publishing, and operator workflow — hosted on this site so they actually play.
        </p>
        <div className="home-video-spotlight-grid">
          <figure className="home-glass-panel home-video-feature">
            <video
              src={hero.src}
              poster={hero.poster}
              controls
              playsInline
              preload="metadata"
              className="home-video-player"
            />
            <figcaption>
              <strong>{hero.title}</strong>
              <span>{hero.description}</span>
            </figcaption>
          </figure>
          <div className="home-video-side">
            {videos.slice(1).map((video) => (
              <figure key={video.id} className="home-glass-panel home-video-card">
                <video
                  src={video.src}
                  poster={video.poster}
                  controls
                  playsInline
                  preload="metadata"
                  className="home-video-player"
                />
                <figcaption>
                  <strong>{video.title}</strong>
                </figcaption>
              </figure>
            ))}
          </div>
        </div>
        <div className="home-center-cta">
          <NavAnchor href="/videos" className="btn primary home-cta-lg home-btn-glow">
            Open the video hub
          </NavAnchor>
        </div>
      </div>
    </section>
  );
}
