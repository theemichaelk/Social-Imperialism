'use client';

/**
 * Documents the Research Library scoring formula in Settings.
 * Default weighted score: reactions x1 + comments x3 + shares x5.
 * A post is an outlier at or above 2.0x its profile median (library median when the profile has fewer than 3 posts).
 */
import { useEffect, useState } from 'react';
import { researchLibraryApi } from '@/lib/commandoApi';

export function ResearchScoringSettings() {
  const [formula, setFormula] = useState('reactions x1 + comments x3 + shares x5; outlier >= 2x profile median');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    researchLibraryApi.settings()
      .then((res) => { if (live && res.formula) setFormula(res.formula); })
      .catch((e: unknown) => { if (live) setError(e && typeof e === 'object' && 'message' in e ? String((e as { message?: unknown }).message || 'Could not load scoring weights') : 'Could not load scoring weights'); });
    return () => { live = false; };
  }, []);

  return (
    <section className="card" style={{ padding: 16 }} aria-labelledby="research-scoring-title" data-testid="research-scoring-settings">
      <h3 id="research-scoring-title" style={{ marginTop: 0, fontSize: 16 }}>Research Library scoring</h3>
      <p style={{ fontSize: 13, margin: '0 0 8px' }}>
        Captured posts are scored as <strong>reactions × 1 + comments × 3 + shares × 5</strong> by default.
        A post is an outlier when it reaches <strong>2.0×</strong> its profile median. Profiles with fewer than 3 captured posts use the library median instead.
      </p>
      <p style={{ fontSize: 12, opacity: 0.8, margin: 0 }}>Active formula: {formula}</p>
      {error ? <p role="alert" style={{ fontSize: 12, color: '#f87171' }}>{error} Showing the default formula.</p> : null}
    </section>
  );
}

export default ResearchScoringSettings;
