'use client';

import React, { useEffect, useState } from 'react';
import { studioFetch } from '@/lib/studioApi';
import { describeVideoGenre, findVideoGenre, groupVideoGenres, type VideoGenreTabId } from '@/lib/videoGenres';

type Readiness = { genreId: string; status: 'ready' | 'fallback' | 'blocked'; message: string };

const readinessCache = new Map<string, Promise<Readiness[]>>();

function loadReadiness(tab: VideoGenreTabId): Promise<Readiness[]> {
  const hit = readinessCache.get(tab);
  if (hit) return hit;
  const p = studioFetch<{ tabs?: Array<{ genres?: Readiness[] }> }>('/video/genres/readiness?tab=' + encodeURIComponent(tab))
    .then((r) => r?.tabs?.[0]?.genres || [])
    .catch(() => {
      readinessCache.delete(tab);
      return [] as Readiness[];
    });
  readinessCache.set(tab, p);
  return p;
}

export function VideoGenreOptions({ tab, prefix = 'Genre', featured = [] }: { tab: VideoGenreTabId; prefix?: string; featured?: string[] }) {
  const groups = groupVideoGenres(tab);
  const top = featured.map((id) => findVideoGenre(tab, id)).filter(Boolean);
  const rest = groups
    .map((g) => ({ group: g.group, genres: g.genres.filter((x) => !featured.includes(x.id)) }))
    .filter((g) => g.genres.length);
  const all = top.length ? [{ group: 'Featured', genres: top }, ...rest] : rest;
  return (
    <>
      {all.map((g) => (
        <optgroup key={g.group} label={g.group}>
          {g.genres.map((x) => (
            <option key={x.id} value={x.id}>{prefix}: {x.label}</option>
          ))}
        </optgroup>
      ))}
    </>
  );
}

export function VideoGenreBrief({ tab, genreId }: { tab: VideoGenreTabId; genreId: string }) {
  const genre = findVideoGenre(tab, genreId);
  const [readiness, setReadiness] = useState<Readiness[]>([]);
  useEffect(() => {
    let live = true;
    void loadReadiness(tab).then((r) => { if (live) setReadiness(r); });
    return () => { live = false; };
  }, [tab]);
  if (!genre) return null;
  const r = readiness.find((x) => x.genreId === genre.id);
  return (
    <div
      data-video-genre-brief={tab}
      style={{ fontSize: '0.74rem', color: '#cbd5e1', background: 'rgba(148, 163, 184, 0.08)', border: '1px solid rgba(148, 163, 184, 0.22)', borderRadius: 9, padding: '6px 10px', textAlign: 'left', width: '100%', boxSizing: 'border-box' }}
    >
      <div><strong style={{ color: '#e2e8f0' }}>{genre.label}</strong> — {describeVideoGenre(genre)}</div>
      {r && r.status !== 'ready' && (
        <div style={{ marginTop: 3, color: r.status === 'blocked' ? '#fca5a5' : '#fcd34d' }}>{r.message}</div>
      )}
    </div>
  );
}

export default function VideoGenrePicker({ tab, value, onChange, label, prefix, featured, autoLabel, style }: {
  tab: VideoGenreTabId;
  value: string;
  onChange: (id: string) => void;
  label: string;
  prefix?: string;
  featured?: string[];
  autoLabel?: string;
  style?: React.CSSProperties;
}) {
  return (
    <select aria-label={label} data-video-genre-tab={tab} value={value} onChange={(e) => onChange(e.target.value)} className="si-sh-select" style={style}>
      {autoLabel && <option value="auto">{autoLabel}</option>}
      <VideoGenreOptions tab={tab} prefix={prefix} featured={featured} />
    </select>
  );
}
