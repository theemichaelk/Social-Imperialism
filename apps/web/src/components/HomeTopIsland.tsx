'use client';

import { useEffect, useState } from 'react';
import { HomePublicNav } from '@/components/HomePublicNav';
import { HomeHeroBanner } from '@/components/HomeHeroBanner';
import { HomeShowcaseSlider } from '@/components/HomeShowcaseSlider';
import { HomeFlagshipEngines } from '@/components/HomeFlagshipEngines';
import { HomeTicker } from '@/components/HomeTicker';
import { getApiBase, getToken } from '@/lib/api';

type Capability = { label: string; value: string; sub: string };

export function HomeTopInteractiveBand({ capabilities }: { capabilities: readonly Capability[] }) {
  const [loggedIn, setLoggedIn] = useState(false);
  const [apiOk, setApiOk] = useState<boolean | null>(null);

  useEffect(() => {
    setLoggedIn(!!getToken());
    fetch(`${getApiBase()}/health`)
      .then((r) => r.json())
      .then((d) => setApiOk(!!d?.ok))
      .catch(() => setApiOk(false));
  }, []);

  const apiLabel = apiOk ? 'API LIVE' : apiOk === false ? 'OFFLINE' : 'CONNECTING';

  return (
    <>
      <HomePublicNav loggedIn={loggedIn} variant="home" />
      <div id="home-top-band">
        <HomeHeroBanner loggedIn={loggedIn} apiLabel={apiLabel} />
        <HomeTicker />
        <section className="home-metrics-band">
          <div className="home-container home-cap-grid-wide">
            {capabilities.map((c, idx) => (
              <div
                key={c.label}
                className="home-cap-tile home-cap-glow home-spotlight-card"
                data-reveal="scale"
                style={{
                  ['--reveal-delay' as string]: `${idx * 85}ms`,
                  ['--beam-delay' as string]: `${(idx * 0.9).toFixed(1)}s`,
                }}
              >
                <div className="home-cap-val" data-count-to={c.value}>{c.value}</div>
                <div className="home-cap-label">{c.label}</div>
                <div className="home-cap-sub">{c.sub}</div>
              </div>
            ))}
          </div>
        </section>
        <HomeShowcaseSlider loggedIn={loggedIn} />
        <HomeFlagshipEngines loggedIn={loggedIn} />
      </div>
    </>
  );
}
