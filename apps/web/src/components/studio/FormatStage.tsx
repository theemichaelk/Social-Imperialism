'use client';

import React from 'react';
import './format-stage.css';

type TranscriptWord = { word?: string; deleted?: boolean };
type BrollChip = { id?: string; keyword?: string };

type FormatStageProps = {
  formatId: string;
  title: string;
  funnel: string;
  aspectRatio: string;
  captionStyle: string;
  transcript?: TranscriptWord[];
  broll?: BrollChip[];
};

function keptWords(transcript?: TranscriptWord[]) {
  return (transcript || [])
    .filter((w) => w && !w.deleted && String(w.word || '').trim())
    .map((w) => String(w.word).trim());
}

function phrase(words: string[], start: number, count: number, fallback: string) {
  const text = words.slice(start, start + count).join(' ').trim();
  return text || fallback;
}

function CaptionBar({ captionStyle, words }: { captionStyle: string; words: string[] }) {
  const look = captionStyle === 'imperial_gold'
    ? 'bg-black/80 text-amber-300'
    : captionStyle === 'cyber_cyan'
      ? 'bg-black/80 text-sky-300'
      : 'bg-white/95 text-slate-950';
  const shown = words.slice(0, 10);
  return (
    <div className={`rounded-lg px-2.5 py-1.5 text-center text-xs font-extrabold leading-snug ${look}`}>
      {shown.length ? shown.map((word, i) => (
        <React.Fragment key={`${word}-${i}`}>
          <span className="fmt-word" style={{ ['--i' as string]: i }}>{word}</span>
          {i < shown.length - 1 ? ' ' : ''}
        </React.Fragment>
      )) : 'Add a script or render to preview live captions.'}
    </div>
  );
}

export function FormatStage({
  formatId,
  title,
  funnel,
  aspectRatio,
  captionStyle,
  transcript,
  broll,
}: FormatStageProps) {
  const words = keptWords(transcript);
  const hook = phrase(words, 0, 6, title || 'The brief names the offer');
  const proof = phrase(words, 6, 6, 'Show the proof you kept');
  const ask = phrase(words, 12, 6, 'Open Video Studio for the next cut');
  const chips = Array.from(new Set((broll || []).map((b) => String(b.keyword || '').trim()).filter(Boolean)));
  const stripBase = chips.length ? chips : Array.from(new Set(words.slice(0, 6)));
  const strip = stripBase.length > 1 ? stripBase : [title || 'Studio Preview'];
  const aspect = aspectRatio === '16:9'
    ? 'aspect-video'
    : aspectRatio === '1:1'
      ? 'aspect-square max-w-[320px]'
      : 'aspect-[9/16] max-w-[240px]';
  const label = (formatId || 'standard').replace(/_/g, ' ');

  return (
    <div
      className={`format-stage w-full ${aspect} rounded-2xl border-2 border-sky-500/40 bg-gradient-to-b from-[#0b1b3a] to-[#050a14] p-4 flex flex-col justify-between relative`}
      role="img"
      aria-label={`${label} preview for ${title || 'this cut'}`}
    >
      <div className="flex items-center justify-between text-[10px] gap-2">
        <span className="px-2 py-0.5 rounded bg-amber-400/20 text-amber-300 font-bold uppercase">{label}</span>
        <span className="px-2 py-0.5 rounded bg-sky-500/20 text-sky-200 font-bold">{funnel}</span>
      </div>

      {formatId === 'tier_list' ? (
        <div className="space-y-1 my-auto">
          {[
            ['S', title || hook, 'bg-amber-400 text-slate-950'],
            ['A', hook, 'bg-emerald-500 text-slate-950'],
            ['B', proof, 'bg-sky-500 text-slate-950'],
            ['D', ask, 'bg-rose-500 text-white'],
          ].map(([tier, line, tone], i) => (
            <div key={tier} className="fmt-row flex items-center gap-1.5 text-[11px]" style={{ ['--i' as string]: i }}>
              <span className={`w-6 text-center font-black py-0.5 rounded ${tone}`}>{tier}</span>
              <span className="flex-1 bg-slate-900/80 border border-slate-700 rounded px-2 py-0.5 text-slate-200 truncate">{line}</span>
            </div>
          ))}
        </div>
      ) : formatId === 'do_dont' ? (
        <div className="grid grid-cols-2 gap-2 my-auto text-[11px]">
          <div className="fmt-left rounded-lg bg-rose-500/20 border border-rose-500/40 p-2 text-rose-100 font-bold">
            <div className="text-[10px] uppercase tracking-wide text-rose-300">Do not</div>
            <div className="mt-1">{words.length > 6 ? proof : 'Open on the history'}</div>
          </div>
          <div className="fmt-right rounded-lg bg-emerald-500/20 border border-emerald-500/40 p-2 text-emerald-100 font-bold">
            <div className="text-[10px] uppercase tracking-wide text-emerald-300">Do</div>
            <div className="mt-1">{hook}</div>
          </div>
        </div>
      ) : formatId === 'buy_pass' ? (
        <div className="grid grid-cols-2 gap-2 my-auto text-[11px]">
          <div className="fmt-stamp rounded-lg bg-emerald-500/15 border border-emerald-400/40 p-2 text-emerald-100" style={{ ['--i' as string]: 0 }}>
            <div className="text-[10px] font-black uppercase text-emerald-300">Buy</div>
            <div className="mt-1 font-bold">{hook}</div>
          </div>
          <div className="fmt-stamp rounded-lg bg-rose-500/15 border border-rose-400/40 p-2 text-rose-100" style={{ ['--i' as string]: 1 }}>
            <div className="text-[10px] font-black uppercase text-rose-300">Pass</div>
            <div className="mt-1 font-bold">{words.length > 12 ? ask : 'A claim you cannot point to'}</div>
          </div>
        </div>
      ) : formatId === 'green_screen' ? (
        <div className="my-auto relative min-h-[92px]">
          <div className="absolute inset-x-0 top-0 overflow-hidden rounded-lg border border-slate-700/80 h-10">
            <div className="fmt-pan-track py-2">
              {(strip.length ? strip : [title || 'Campaign desk']).map((chip, i) => (
                <span key={`${chip}-${i}`} className="px-2 py-0.5 rounded bg-sky-500/20 text-sky-100 text-[10px] whitespace-nowrap">{chip}</span>
              ))}
            </div>
          </div>
          <div className="fmt-fg relative mt-12 rounded-xl border border-amber-300/40 bg-slate-950/80 px-3 py-2 text-[11px] font-bold text-amber-100">
            {hook}
          </div>
        </div>
      ) : (
        <div className="my-auto space-y-2">
          <div className="fmt-host mx-auto max-w-full rounded-full border border-sky-400/50 bg-sky-500/15 px-3 py-1 text-center text-[11px] font-black text-sky-100 truncate">
            {title || 'Campaign host'}
          </div>
          <div className="overflow-hidden">
            <div className="fmt-pan-track">
              {(strip.length ? strip : ['campaign desk']).map((chip, i) => (
                <span key={`${chip}-${i}`} className="px-2 py-0.5 rounded bg-slate-900 border border-slate-700 text-[10px] text-slate-200 whitespace-nowrap">{chip}</span>
              ))}
            </div>
          </div>
        </div>
      )}

      <CaptionBar captionStyle={captionStyle} words={words.length ? words : [hook]} />
    </div>
  );
}
