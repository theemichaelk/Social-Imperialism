'use client';

import { useState } from 'react';
import { NavAnchor } from '@/components/NavAnchor';
import { ModuleVectorIcon } from '@/components/ModuleVectorIcon';

type EngineSpec = {
  id: string;
  badge: string;
  title: string;
  summary: string;
  href: string;
  ctaLabel: string;
  accent: string;
  metrics: { label: string; value: string }[];
  bullets: string[];
};

const ENGINES: EngineSpec[] = [
  {
    id: 'ocr',
    badge: '4-Stage Hybrid OCR · 100+ Languages',
    title: 'Imperial Document & Vision OCR',
    summary:
      'Drop any PDF brochure, restaurant menu, pricing table, competitor ad screenshot, or video thumbnail to extract layout-aware Markdown, structured tables, Brand Brain RAG chunks, or counter-campaigns — with a Desktop Local Offline bridge.',
    href: '/brand',
    ctaLabel: 'Open Document OCR →',
    accent: '#38bdf8',
    metrics: [
      { label: 'Languages', value: '100+' },
      { label: 'Extraction Modes', value: '4' },
      { label: 'Cloud RAM Overhead', value: '~5 MB' },
    ],
    bullets: [
      'PDF, menu, flyer & pricing-table conversion to clean Markdown + JSON',
      'Competitor Ad & Social Screenshot Teardown with 3 counter-angles',
      'Video Thumbnail Safe-Zone & word-density CTR audit',
      '1-click push to Brand Command Center & Imperial Smart Memory',
    ],
  },
  {
    id: 'code-motion',
    badge: '$0 AI Video Cost · 24 Pure-Code Styles',
    title: 'Imperial Code-Motion Explainer Studio',
    summary:
      'Generate deterministic 60fps broadcast-grade motion graphics explainers in 16:9 or 9:16 straight from any topic or OCR scan — backed by automated Visual Readcheck QA, procedural Foley SFX, and offline Desktop 1080p FFmpeg rendering.',
    href: '/video-studio',
    ctaLabel: 'Launch Explainer Studio →',
    accent: '#a855f7',
    metrics: [
      { label: 'Pure-Code Styles', value: '24' },
      { label: 'Render Target', value: '60 fps' },
      { label: 'Audio Loudness', value: '-14 LUFS' },
    ],
    bullets: [
      'Zero external video-gen API fees on Tier-1.5 Code-Motion scenes',
      'Automated Visual Readcheck QA (Safe Zone + IoU overlap + WCAG contrast)',
      'Instant in-browser HD recording + Desktop 1080p MP4 batch exporter',
      'Synchronized with 10-Genre Viral Video Engineering & 7-Platform Gate',
    ],
  },
  {
    id: 'isolation',
    badge: '36-Account Bulk Audit · DeepSleep RAM',
    title: 'Multi-Account Isolation, Group Rooms & WebDAV',
    summary:
      'Eliminate mixed sessions forever. Run dozens of isolated profiles with dedicated storage partitions, per-account proxy & IP-leak guard, collaborative @mention Group Rooms, cross-room Account-Badged Approval Cards, and AES-256-GCM WebDAV sync.',
    href: '/account-hub',
    ctaLabel: 'Open Isolation Hub →',
    accent: '#34d399',
    metrics: [
      { label: 'Bulk Audit Batch', value: '36' },
      { label: 'Vault Cipher', value: 'AES-256' },
      { label: 'Proxy Protocols', value: '8' },
    ],
    bullets: [
      'Strict per-account partitions + isolated media directories on Desktop',
      'DeepSleep suspends idle accounts to reclaim RAM and wakes on @mention',
      'Cross-room Account-Badged Approval Cards pushed live over SSE',
      'Supports HTTP, SOCKS5, VLESS, VMess, Trojan, SS, Hysteria2 & TUIC',
    ],
  },
  {
    id: 'video-director',
    badge: '7-Platform Originality Gate · Free Stock First',
    title: 'Viral Video Director & Cost-Aware Media Router',
    summary:
      'Engineer high-retention videos across 10 genres while protecting A-Roll strictly as AI-managed and routing every B-Roll cutaway through Tier-1 Free Stock (Pexels → Pixabay → Unsplash → Flickr) before gated Tier-2 AI.',
    href: '/video-studio',
    ctaLabel: 'Open Video Director →',
    accent: '#f59e0b',
    metrics: [
      { label: 'Originality Gate', value: 'OS ≥ 80' },
      { label: 'Universal Score', value: '≥ 85' },
      { label: 'Retention Diagnostics', value: '5 Curves' },
    ],
    bullets: [
      'Strict A_ROLL_AI_MANAGED boundary + 16-Component Pass-Everywhere spec',
      '2026 channel-level originality audit across YouTube, TikTok, IG, FB, X & Snap',
      'Post-publish retention curve diagnostics with concrete edit fixes',
      'Mandatory platform-native AI Video Disclosure confirmation gate',
    ],
  },
  {
    id: 'maps',
    badge: 'Geo-Grid Sweeps · Safe Email Enrichment',
    title: 'Imperial Local Lead & Maps Intelligence',
    summary:
      'Discover real local B2B leads across any niche and city with multi-cell Geo-Grid sweeps, 0–100 Local SEO & Google Business Profile gap scoring, SSRF-protected website email enrichment, and AI review pain-point synthesis.',
    href: '/seo-tools',
    ctaLabel: 'Open Local Lead Engine →',
    accent: '#38bdf8',
    metrics: [
      { label: 'SEO Gap Score', value: '0–100' },
      { label: 'Sweep Modes', value: '3' },
      { label: 'SEO Specialists', value: '10' },
    ],
    bullets: [
      'Quick, Standard & multi-cell City Geo-Grid lead sweeps with CSV/JSON export',
      'Same-site SSRF-protected email extraction across /contact and /about',
      'AI Review & Pain-Point Miner turns buyer complaints into outreach hooks',
      '1-click handoff to Post Composer, Infographic Maker & Prompt Vault',
    ],
  },
  {
    id: 'cli',
    badge: 'Headless Primary Engine · 30 CLI Commands',
    title: 'Antigravity CLI, 30-Command CLI & Smart Memory',
    summary:
      'Automate every workflow from terminal or scripts using the 30-command Social Imperialism CLI (`si`), powered by headless Antigravity CLI text routing, semantic brand vector memory, and OpenAPI 3.1 + signed webhooks.',
    href: '/integrations',
    ctaLabel: 'Explore CLI & API →',
    accent: '#34d399',
    metrics: [
      { label: 'CLI Commands', value: '30' },
      { label: 'IPC Channels', value: '483' },
      { label: 'Embedded Skills', value: '20' },
    ],
    bullets: [
      'Official headless primary text engine with instant cloud multimodal failover',
      'Run `si ocr scan`, `si profiles audit`, `si video explainer` & `si leads sweep`',
      'Per-brand semantic RAG memory prevents duplicate posts & protects voice',
      'Full parity between Web SaaS, Windows Desktop App & Automation CLI',
    ],
  },
];

export function HomeFlagshipEngines({ loggedIn }: { loggedIn: boolean }) {
  const [selectedId, setSelectedId] = useState(ENGINES[0].id);
  const current = ENGINES.find((e) => e.id === selectedId) || ENGINES[0];

  return (
    <section id="engines" className="home-section home-engines-section">
      <div className="home-container">
        <span className="home-section-eyebrow" data-reveal="up">20 Embedded Intelligence Skills</span>
        <h2 data-reveal="up" style={{ ['--reveal-delay' as string]: '70ms' }}>
          Six flagship autonomous engines under one roof
        </h2>
        <p className="home-section-sub" data-reveal="up" style={{ ['--reveal-delay' as string]: '130ms' }}>
          Every capability is wired end-to-end across Web SaaS, Desktop App, CLI, and Smart Memory — click any engine to inspect live specs.
        </p>

        <div
          className="home-engine-tabs"
          role="tablist"
          aria-label="Flagship autonomous engines"
          data-reveal="up"
          style={{ ['--reveal-delay' as string]: '170ms' }}
        >
          {ENGINES.map((eng) => {
            const active = eng.id === current.id;
            return (
              <button
                key={eng.id}
                type="button"
                role="tab"
                aria-selected={active}
                className={`home-engine-tab ${active ? 'active' : ''}`}
                onClick={() => setSelectedId(eng.id)}
              >
                <span className="home-engine-tab-icon" style={{ color: active ? eng.accent : undefined }}>
                  <ModuleVectorIcon id={eng.id} size={16} />
                </span>
                <span>{eng.title.replace(/^Imperial\s+/, '')}</span>
              </button>
            );
          })}
        </div>

        <div data-reveal="scale" style={{ ['--reveal-delay' as string]: '200ms' }}>
        <div
          key={current.id}
          className="home-engine-stage home-glass-panel home-spotlight-card"
          role="tabpanel"
          style={{ ['--engine-accent' as string]: current.accent }}
        >
          <div className="home-engine-stage-left">
            <div className="home-engine-stage-badge" style={{ color: current.accent }}>
              <ModuleVectorIcon id={current.id} size={15} />
              <span>{current.badge}</span>
            </div>
            <h3>{current.title}</h3>
            <p className="home-engine-stage-summary">{current.summary}</p>
            <ul className="home-engine-bullets">
              {current.bullets.map((b) => (
                <li key={b}>{b}</li>
              ))}
            </ul>
            <div className="home-engine-stage-actions">
              <NavAnchor href={loggedIn ? current.href : '/subscribe'} className="btn primary home-cta-lg home-btn-glow">
                {loggedIn ? current.ctaLabel : 'Start Using This Engine →'}
              </NavAnchor>
              <NavAnchor href="/download" className="btn home-cta-lg home-btn-glass">
                Get Windows Desktop App
              </NavAnchor>
            </div>
          </div>

          <div className="home-engine-stage-right">
            <div className="home-engine-metrics-grid">
              {current.metrics.map((m) => (
                <div key={m.label} className="home-engine-metric-box">
                  <div className="home-engine-metric-val" style={{ color: current.accent }}>{m.value}</div>
                  <div className="home-engine-metric-lbl">{m.label}</div>
                </div>
              ))}
            </div>
            <div className="home-engine-parity-card">
              <div className="home-engine-parity-title">Live Platform Parity</div>
              <div className="home-engine-parity-pills">
                <span>Web SaaS</span>
                <span>Windows Desktop</span>
                <span>30-Command CLI</span>
                <span>Smart Memory RAG</span>
              </div>
            </div>
          </div>
        </div>
        </div>
      </div>
    </section>
  );
}
