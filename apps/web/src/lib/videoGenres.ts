/**
 * Web view of the single video genre registry shared with the API.
 */
import catalog from '../../../../packages/core/src/videoGenres/catalog.json';

export type VideoGenreTabId = 'script' | 'animated-doc' | 'auto-edit' | 'clip' | 'audio' | 'explainer';

export type VideoGenre = {
  id: string;
  label: string;
  group: string;
  summary: string;
  pipeline: string;
  style: { mood: string };
  pacing: { aslSec: number; wordsPerSec: number; clipSec?: number; silence?: string };
  captions: { preset: string };
  voice: { id: string; tone: string };
  music: { mood: string; volume: number };
  broll: { shots: string[]; aiCapPct: number };
};

type VideoGenreTab = { id: VideoGenreTabId; label: string; endpoint: string; mode: string; defaultGenre: string; genres: VideoGenre[] };

const TABS = (catalog as unknown as { tabs: VideoGenreTab[] }).tabs;

export function getVideoGenreTab(tab: VideoGenreTabId): VideoGenreTab | undefined {
  return TABS.find((t) => t.id === tab);
}

export function listVideoGenres(tab: VideoGenreTabId): VideoGenre[] {
  return getVideoGenreTab(tab)?.genres || [];
}

export function defaultVideoGenre(tab: VideoGenreTabId): string {
  return getVideoGenreTab(tab)?.defaultGenre || '';
}

export function findVideoGenre(tab: VideoGenreTabId, id: string): VideoGenre | undefined {
  return listVideoGenres(tab).find((g) => g.id === id);
}

export function groupVideoGenres(tab: VideoGenreTabId): Array<{ group: string; genres: VideoGenre[] }> {
  const groups: Array<{ group: string; genres: VideoGenre[] }> = [];
  for (const g of listVideoGenres(tab)) {
    let entry = groups.find((x) => x.group === g.group);
    if (!entry) {
      entry = { group: g.group, genres: [] };
      groups.push(entry);
    }
    entry.genres.push(g);
  }
  return groups;
}

export function describeVideoGenre(g: VideoGenre): string {
  const bits = [
    g.summary,
    'Mood: ' + g.style.mood,
    g.pacing.clipSec ? 'Clips up to ' + g.pacing.clipSec + 's' : 'Cuts ~' + g.pacing.aslSec + 's',
    g.music.mood === 'none' ? 'No music' : 'Music: ' + g.music.mood,
  ];
  return bits.join(' • ');
}
