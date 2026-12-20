'use client';

import { useEffect, useState } from 'react';
import { NavAnchor } from '@/components/NavAnchor';
import { SHOWCASE_SLIDES } from '@/lib/homeMedia';

type Props = { loggedIn: boolean };

export function HomeShowcaseSlider({ loggedIn }: Props) {
  const [active, setActive] = useState(0);
  const slide = SHOWCASE_SLIDES[active];

  useEffect(() => {
    const t = setInterval(() => setActive((i) => (i + 1) % SHOWCASE_SLIDES.length), 5000);
    return () => clearInterval(t);
  }, []);

  return (
    <section id="showcase" className="home-showcase">
      <div className="home-showcase-bg" style={{ backgroundImage: `url(${slide.image})` }} aria-hidden />
      <div className="home-showcase-overlay" aria-hidden />
      <div className="home-container">
        <div className="home-showcase-head" data-reveal="up">
          <span className="home-section-eyebrow">Product Tour</span>
          <h2>See the platform in motion</h2>
          <p className="home-section-sub">Swipe through live modules — each wired to real APIs.</p>
        </div>

        <div className="home-showcase-stage" data-reveal="scale" style={{ ['--reveal-delay' as string]: '100ms' }}>
          <button
            type="button"
            className="home-showcase-nav prev"
            onClick={() => setActive((i) => (i - 1 + SHOWCASE_SLIDES.length) % SHOWCASE_SLIDES.length)}
            aria-label="Previous"
          >
            ‹
          </button>

          <div className="home-showcase-main">
            <div className="home-showcase-img-wrap">
              {SHOWCASE_SLIDES.map((s, i) => (
                <img
                  key={s.id}
                  src={s.image}
                  alt={s.title}
                  className={`home-showcase-img ${i === active ? 'visible' : ''}`}
                />
              ))}
              <div className="home-showcase-img-shine" />
              <div className="home-showcase-scan" aria-hidden="true" />
              <div className="home-showcase-hud" aria-hidden="true">
                <span className="home-showcase-hud-pill">
                  <span className="home-showcase-hud-dot" />
                  LIVE ENGINE · {String(active + 1).padStart(2, '0')} / {String(SHOWCASE_SLIDES.length).padStart(2, '0')}
                </span>
                <span className="home-showcase-hud-pill">AUTO-SYNC ACTIVE</span>
              </div>
              <div className="home-holo-corner tl" />
              <div className="home-holo-corner tr" />
              <div className="home-holo-corner bl" />
              <div className="home-holo-corner br" />
            </div>
            <div className="home-showcase-card-body">
              <h3 key={slide.id}>{slide.title}</h3>
              <p key={`cap-${slide.id}`}>{slide.caption}</p>
              <NavAnchor href={loggedIn ? (slide.href || '/dashboard') : '/subscribe'} className="btn primary home-cta-sm home-btn-glow">
                {loggedIn ? 'Open Module →' : 'Get Started →'}
              </NavAnchor>
            </div>
          </div>

          <button
            type="button"
            className="home-showcase-nav next"
            onClick={() => setActive((i) => (i + 1) % SHOWCASE_SLIDES.length)}
            aria-label="Next"
          >
            ›
          </button>
        </div>

        <div className="home-showcase-thumbs" data-reveal="up" style={{ ['--reveal-delay' as string]: '180ms' }}>
          {SHOWCASE_SLIDES.map((s, i) => (
            <button
              key={s.id}
              type="button"
              className={`home-showcase-thumb ${i === active ? 'active' : ''}`}
              onClick={() => setActive(i)}
            >
              <img src={s.image} alt="" />
              <span>{s.title}</span>
              <span key={i === active ? `bar-${active}` : `bar-idle-${i}`} className="home-showcase-thumb-bar" aria-hidden="true" />
            </button>
          ))}
        </div>
      </div>
    </section>
  );
}