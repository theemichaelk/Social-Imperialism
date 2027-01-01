'use client';

import React, { useState } from 'react';
import './lab-motion.css';

export const LAB_TOPICS = {
  cta: 'Open Video Studio for the next cut',
  stock: 'campaign desk at night',
  audiogramTitle: 'Weekly growth story',
  leftName: 'Alex',
  leftRole: 'Campaign desk',
  leftLine: 'The brief names the offer and the proof and the ask.',
  rightName: 'Maya',
  rightRole: 'Video lab',
  rightLine: 'The lab speaks only the lines you kept.',
  slides: 'One brief. Every network.|Video Studio and the library read the same words.\nThe export keeps your words.|Deleted lines stay out of the voice and the burned captions.\nRender the cut.|Open Video Studio and keep the lines you mean.',
  portrait: 'Campaign host for the brief you wrote',
  product: 'Northstar offer',
  freeform: 'One sentence from the campaign brief. Placed where the eye lands.',
  talking: 'The campaign brief is the source. This picture stays a still.',
};

export function parseLabSlides(raw: string) {
  return raw.split(/\n/).map((line) => line.trim()).filter(Boolean).slice(0, 8).map((line) => {
    const [title, rest] = line.split('|');
    const head = (title || '').trim();
    return { title: head, line: (rest || head).trim(), kicker: 'Campaign cut' };
  });
}

const TABS = [
  { id: 'slides', label: 'Campaign slides' },
  { id: 'hosts', label: 'Two desks' },
  { id: 'wave', label: 'Growth story' },
  { id: 'end', label: 'End card' },
  { id: 'host', label: 'Campaign host' },
] as const;

type TabId = (typeof TABS)[number]['id'];

export default function LabMotionStage({
  slides,
  leftName,
  leftRole,
  leftLine,
  rightName,
  rightRole,
  rightLine,
  cta,
  audiogramTitle,
  portrait,
}: {
  slides: Array<{ title: string; line: string }>;
  leftName: string;
  leftRole: string;
  leftLine: string;
  rightName: string;
  rightRole: string;
  rightLine: string;
  cta: string;
  audiogramTitle: string;
  portrait: string;
}) {
  const [tab, setTab] = useState<TabId>('slides');
  const cards = slides.length ? slides : parseLabSlides(LAB_TOPICS.slides);

  return (
    <div className="lab-motion">
      <div className="lab-motion-tabs" role="group" aria-label="Motion templates">
        {TABS.map((item) => (
          <button key={item.id} type="button" aria-pressed={tab === item.id} onClick={() => setTab(item.id)}>
            {item.label}
          </button>
        ))}
      </div>
      <div className="lab-stage" aria-live="polite">
        {tab === 'slides' && cards.map((card) => (
          <div className="lab-slide" key={card.title}>
            <span className="lab-rule" />
            <p className="lab-stage-kicker">Campaign cut</p>
            <p className="lab-stage-title">{card.title}</p>
            <p className="lab-stage-line">{card.line}</p>
          </div>
        ))}
        {tab === 'hosts' && (
          <div className="lab-hosts">
            <div className="lab-host">
              <p className="lab-host-name">{leftName}</p>
              <p className="lab-host-role">{leftRole}</p>
              <p className="lab-host-line">{leftLine}</p>
            </div>
            <div className="lab-host">
              <p className="lab-host-name">{rightName}</p>
              <p className="lab-host-role">{rightRole}</p>
              <p className="lab-host-line">{rightLine}</p>
            </div>
            <span className="lab-split" />
          </div>
        )}
        {tab === 'wave' && (
          <>
            <p className="lab-stage-kicker">Growth story</p>
            <p className="lab-stage-title">{audiogramTitle}</p>
            <div className="lab-bars" aria-hidden="true">
              {Array.from({ length: 12 }, (_, i) => <span key={i} className="lab-bar" style={{ ['--i' as string]: i }} />)}
            </div>
            <p className="lab-stage-line">The bars follow the upload. Words appear when a script is open.</p>
          </>
        )}
        {tab === 'end' && (
          <>
            <span className="lab-rule" />
            <p className="lab-end-mark">Social Imperialism</p>
            <p className="lab-end-cta">{cta}</p>
          </>
        )}
        {tab === 'host' && (
          <>
            <span className="lab-rule" />
            <p className="lab-stage-kicker">Campaign host</p>
            <p className="lab-stage-title">{portrait}</p>
            <p className="lab-stage-line">Still portrait. The mouth is not moving.</p>
          </>
        )}
      </div>
      <p className="text-xs text-slate-400">Starter campaign copy. Edit it before you export. The picture moves. A still portrait does not move its mouth.</p>
    </div>
  );
}
