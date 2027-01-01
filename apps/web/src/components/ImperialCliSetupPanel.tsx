'use client';

import { useEffect, useState } from 'react';

type CliDiscovery = {
  ok?: boolean;
  apiBase?: string;
  commandCount?: number;
  antigravityCli?: {
    installed?: boolean;
    enabled?: boolean;
    version?: string | null;
    model?: string;
    effort?: string;
    headlessCommand?: string;
  };
  commands?: Array<{ name: string; cli: string; category: string; description: string }>;
  quickStart?: { antigravityHeadless?: string; login?: string; status?: string; videoCrew?: string; leadsSweep?: string };
};

export function ImperialCliSetupPanel() {
  const [info, setInfo] = useState<CliDiscovery | null>(null);
  const [copied, setCopied] = useState('');

  useEffect(() => {
    fetch('/api/cli')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => { if (d) setInfo(d); })
      .catch(() => {});
  }, []);

  const apiBase = info?.apiBase || 'https://socialimperialism.com';
  const agy = info?.antigravityCli;
  const agyCmd = agy?.headlessCommand || info?.quickStart?.antigravityHeadless || 'agy --print --output-format json --model auto --effort low "Draft a 7-day social campaign"';
  const siLoginCmd = info?.quickStart?.login || `node packages/cli/bin/si.js login --api-url ${apiBase} --email <you@brand.com> --password <password>`;

  function copy(label: string, text: string) {
    navigator.clipboard?.writeText(text).catch(() => {});
    setCopied(label);
    setTimeout(() => setCopied(''), 2000);
  }

  return (
    <section
      aria-label="Antigravity CLI Primary Engine and Automation CLI"
      className="card"
      style={{ marginTop: 16, borderColor: 'rgba(56, 189, 248, 0.35)' }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12, flexWrap: 'wrap' }}>
        <div>
          <span className="badge" style={{ color: '#38bdf8', marginBottom: 6 }}>
            ANTIGRAVITY CLI (`agy`) · PRIMARY AI &amp; AUTOMATION ENGINE
          </span>
          <h3 style={{ margin: '4px 0' }}>Antigravity CLI (`agy`) &amp; Social Imperialism CLI (`si`)</h3>
          <p className="settings-panel-desc" style={{ margin: 0 }}>
            Social Imperialism runs directly on <strong>Antigravity CLI (`agy`)</strong> headless mode as its primary local AI text engine (with automatic Gemini API / OpenRouter / Fal AI failover for images, multi-speaker audio, vision, or cloud servers) paired with the <strong>{info?.commandCount ?? 21}-command `si` CLI</strong> against <code>{apiBase}</code>.
          </p>
        </div>
        <span className="badge" style={{ color: info?.ok ? '#34d399' : '#fbbf24' }}>
          {agy?.installed
            ? `Antigravity CLI v${agy.version || 'active'} · ${info?.commandCount ?? 21} CLI Commands`
            : info?.ok
              ? `CLI Live · ${info.commandCount} Commands`
              : 'Antigravity CLI Ready (/api/cli)'}
        </span>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: 12, marginTop: 12 }}>
        <div className="post-card" style={{ margin: 0 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
            <strong style={{ fontSize: '0.82rem' }}>1. Antigravity CLI (`agy`) Headless Mode</strong>
            <button type="button" className="btn" style={{ fontSize: '0.72rem', padding: '4px 8px' }} onClick={() => copy('agy', agyCmd)}>
              {copied === 'agy' ? 'Copied' : 'Copy'}
            </button>
          </div>
          <code style={{ display: 'block', fontSize: '0.75rem', wordBreak: 'break-all', color: '#7dd3fc' }}>
            {agyCmd}
          </code>
        </div>

        <div className="post-card" style={{ margin: 0 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
            <strong style={{ fontSize: '0.82rem' }}>2. Social Imperialism CLI (`si`) Login</strong>
            <button type="button" className="btn" style={{ fontSize: '0.72rem', padding: '4px 8px' }} onClick={() => copy('si', siLoginCmd)}>
              {copied === 'si' ? 'Copied' : 'Copy'}
            </button>
          </div>
          <code style={{ display: 'block', fontSize: '0.75rem', wordBreak: 'break-all', color: '#34d399' }}>
            {siLoginCmd}
          </code>
        </div>
      </div>

      {!!info?.commands?.length && (
        <div style={{ marginTop: 12 }}>
          <div style={{ fontSize: '0.76rem', color: '#94a3b8', marginBottom: 6 }}>
            Antigravity &amp; Workspace CLI Commands ({info.commands.length}) — run <code>si commands</code> to view flags
          </div>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            {info.commands.map((c) => (
              <span key={c.name} className="badge" title={`${c.cli} — ${c.description}`} style={{ fontSize: '0.72rem' }}>
                {c.cli.split(' ').slice(0, 3).join(' ')}
              </span>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
