import type { CaptionCue, CaptionWord } from '../types/project';

function parseTimestamp(ts: string): number {
  const clean = ts.trim().replace(',', '.');
  const parts = clean.split(':').map(Number);
  if (parts.length === 3) {
    return parts[0] * 3600 + parts[1] * 60 + parts[2];
  }
  if (parts.length === 2) {
    return parts[0] * 60 + parts[1];
  }
  return Number(clean) || 0;
}

function formatTimestamp(seconds: number, separator: ',' | '.' = ','): string {
  const s = Math.max(0, seconds);
  const hrs = Math.floor(s / 3600);
  const mins = Math.floor((s % 3600) / 60);
  const secs = Math.floor(s % 60);
  const ms = Math.round((s - Math.floor(s)) * 1000);
  return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}${separator}${String(ms).padStart(3, '0')}`;
}

export function splitTextIntoTimedWords(text: string, start: number, end: number): CaptionWord[] {
  const rawWords = text
    .replace(/\r?\n/g, ' ')
    .split(/\s+/)
    .filter(Boolean);
  if (rawWords.length === 0) return [];
  const totalChars = rawWords.reduce((acc, w) => acc + Math.max(1, w.length), 0);
  const span = Math.max(0.05, end - start);
  let cursor = start;
  return rawWords.map((word) => {
    const frac = Math.max(1, word.length) / totalChars;
    const wEnd = cursor + span * frac;
    const entry: CaptionWord = { word, start: cursor, end: wEnd };
    cursor = wEnd;
    return entry;
  });
}

export function parseCaptions(content: string): CaptionCue[] {
  const normalized = content.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').trim();
  const blocks = normalized.split(/\n{2,}/);
  const cues: CaptionCue[] = [];

  for (const block of blocks) {
    const lines = block
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean);
    if (lines.length === 0) continue;
    if (lines[0].startsWith('WEBVTT') || lines[0].startsWith('NOTE')) continue;

    let timeLineIdx = lines.findIndex((l) => l.includes('-->'));
    if (timeLineIdx < 0) continue;

    const [startStr, endStrRaw] = lines[timeLineIdx].split('-->');
    const endStr = endStrRaw.trim().split(/\s+/)[0];
    const start = parseTimestamp(startStr);
    const end = Math.max(start + 0.1, parseTimestamp(endStr));
    const text = lines.slice(timeLineIdx + 1).join('\n').replace(/<[^>]+>/g, '');
    if (!text) continue;

    cues.push({
      id: `cap_${cues.length + 1}_${Math.round(start * 100)}`,
      start,
      end,
      text,
      words: splitTextIntoTimedWords(text, start, end),
    });
  }

  return cues.sort((a, b) => a.start - b.start);
}

export function serializeToSRT(cues: CaptionCue[]): string {
  return cues
    .map(
      (cue, idx) =>
        `${idx + 1}\n${formatTimestamp(cue.start, ',')} --> ${formatTimestamp(cue.end, ',')}\n${cue.text}\n`
    )
    .join('\n');
}

export function serializeToVTT(cues: CaptionCue[]): string {
  const body = cues
    .map(
      (cue) =>
        `${formatTimestamp(cue.start, '.')} --> ${formatTimestamp(cue.end, '.')}\n${cue.text}\n`
    )
    .join('\n');
  return `WEBVTT\n\n${body}`;
}
