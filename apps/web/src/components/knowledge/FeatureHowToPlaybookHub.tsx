'use client';

import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { apiFetch } from '@/lib/api';

export interface PlatformFeaturePlaybook {
  id: string;
  title: string;
  category: string;
  badge: string;
  route: string;
  secondaryRoute?: string;
  summary: string;
  whenToUse: string;
  stepByStepHowTo: string[];
  proTips: string[];
  presetSettings: string[];
  quickPrompts: string[];
  cliCommands: string[];
  keywords?: string[];
}

export function FeatureHowToPlaybookHub({
  onSelectPrompt,
}: {
  onSelectPrompt?: (prompt: string) => void;
}) {
  const [playbooks, setPlaybooks] = useState<PlatformFeaturePlaybook[]>([]);
  const [categories, setCategories] = useState<string[]>([]);
  const [version, setVersion] = useState<string>('');
  const [activeCategory, setActiveCategory] = useState<string>('All');
  const [query, setQuery] = useState<string>('');
  const [selectedId, setSelectedId] = useState<string>('');
  const [loading, setLoading] = useState<boolean>(true);
  const [copiedCmd, setCopiedCmd] = useState<string>('');
  const [error, setError] = useState<string>('');

  useEffect(() => {
    let active = true;
    setLoading(true);
    (apiFetch('/api/knowledge/playbooks') as Promise<{
      ok?: boolean;
      version?: string;
      categories?: string[];
      playbooks?: PlatformFeaturePlaybook[];
    }>)
      .then((res) => {
        if (!active) return;
        const list = Array.isArray(res?.playbooks) ? res.playbooks : [];
        setPlaybooks(list);
        setCategories(Array.isArray(res?.categories) ? res.categories : []);
        setVersion(res?.version || '');
        if (list.length) setSelectedId((prev) => prev || list[0].id);
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'Could not load feature playbooks.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return playbooks.filter((p) => {
      if (activeCategory !== 'All' && p.category !== activeCategory) return false;
      if (!q) return true;
      const hay = [
        p.title,
        p.category,
        p.summary,
        p.whenToUse,
        ...(p.keywords || []),
        ...p.stepByStepHowTo,
      ]
        .join(' ')
        .toLowerCase();
      return q.split(/\s+/).filter(Boolean).every((tok) => hay.includes(tok));
    });
  }, [playbooks, activeCategory, query]);

  const activePlaybook = useMemo(() => {
    return filtered.find((p) => p.id === selectedId) || filtered[0] || null;
  }, [filtered, selectedId]);

  const handleCopy = (cmd: string) => {
    navigator.clipboard?.writeText(cmd).catch(() => {});
    setCopiedCmd(cmd);
    setTimeout(() => setCopiedCmd((cur) => (cur === cmd ? '' : cur)), 1800);
  };

  const handleAskBrain = (promptText: string) => {
    if (onSelectPrompt) {
      onSelectPrompt(promptText);
      return;
    }
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('si-live-support-ask', { detail: { prompt: promptText } }));
      const panelEl = document.querySelector('.live-support-panel');
      if (panelEl && typeof panelEl.scrollIntoView === 'function') {
        panelEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    }
  };

  return (
    <section
      aria-label="Platform Feature Docs and Step-by-Step How-To Playbooks"
      className="card"
      style={{
        marginTop: 18,
        padding: 20,
        borderColor: 'rgba(56, 189, 248, 0.35)',
        background: 'rgba(7, 17, 36, 0.94)',
        display: 'grid',
        gap: 16,
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12, flexWrap: 'wrap' }}>
        <div>
          <span
            style={{
              display: 'inline-block',
              fontSize: 11,
              fontWeight: 700,
              letterSpacing: '0.08em',
              textTransform: 'uppercase',
              color: '#38bdf8',
              marginBottom: 4,
            }}
          >
            SYNCED ACROSS LIVE SUPPORT · IMPERIALISM BRAIN · THEE_MICHAEL · COMMAND PROMPT (CTRL+K)
          </span>
          <h3 style={{ margin: 0, fontSize: 19, color: '#f8fafc' }}>
            Feature Docs &amp; Intelligent How-To Playbooks ({playbooks.length})
          </h3>
          <p style={{ margin: '4px 0 0', fontSize: 13, color: '#94a3b8' }}>
            Thorough step-by-step walkthroughs, built-in presets, pro tips, and CLI shortcuts for every new and core capability.
            {version ? ` · Knowledge v${version}` : ''}
          </p>
        </div>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
          <input
            type="search"
            aria-label="Search feature playbooks"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search how-to guides (e.g. 6 tabs, credits, deconstructor, Ctrl+K)…"
            style={{
              minWidth: 260,
              padding: '8px 12px',
              borderRadius: 10,
              border: '1px solid rgba(148, 163, 184, 0.3)',
              background: 'rgba(15, 23, 42, 0.9)',
              color: '#f8fafc',
              fontSize: 13,
            }}
          />
        </div>
      </div>

      {/* Category filter pills */}
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }} role="tablist" aria-label="Playbook categories">
        {['All', ...categories].map((cat) => {
          const active = activeCategory === cat;
          return (
            <button
              key={cat}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setActiveCategory(cat)}
              style={{
                padding: '6px 12px',
                borderRadius: 999,
                fontSize: 12,
                fontWeight: 600,
                cursor: 'pointer',
                border: active ? '1px solid rgba(56, 189, 248, 0.7)' : '1px solid rgba(148, 163, 184, 0.25)',
                background: active ? 'rgba(56, 189, 248, 0.18)' : 'rgba(15, 23, 42, 0.7)',
                color: active ? '#e0f2fe' : '#cbd5e1',
              }}
            >
              {cat}
            </button>
          );
        })}
      </div>

      {loading && <div style={{ fontSize: 13, color: '#94a3b8' }}>Loading live feature playbooks…</div>}
      {error && <div style={{ fontSize: 13, color: '#fca5a5' }}>{error}</div>}

      {!loading && !error && (
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(min(280px, 100%), 1fr))',
            gap: 16,
            alignItems: 'start',
          }}
        >
          {/* Left list of playbooks */}
          <div style={{ display: 'grid', gap: 8, maxHeight: 560, overflowY: 'auto', paddingRight: 4 }}>
            {filtered.map((p) => {
              const selected = activePlaybook?.id === p.id;
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setSelectedId(p.id)}
                  style={{
                    textAlign: 'left',
                    padding: '11px 12px',
                    borderRadius: 12,
                    cursor: 'pointer',
                    border: selected ? '1px solid rgba(56, 189, 248, 0.75)' : '1px solid rgba(148, 163, 184, 0.2)',
                    background: selected ? 'rgba(56, 189, 248, 0.14)' : 'rgba(15, 23, 42, 0.72)',
                    color: '#f8fafc',
                    display: 'grid',
                    gap: 4,
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                    <span style={{ fontSize: 11, color: '#94a3b8', fontWeight: 600 }}>{p.category}</span>
                    <span
                      style={{
                        fontSize: 10,
                        fontWeight: 800,
                        padding: '2px 7px',
                        borderRadius: 999,
                        background: p.badge === 'NEW' ? 'rgba(245, 192, 74, 0.2)' : 'rgba(56, 189, 248, 0.16)',
                        color: p.badge === 'NEW' ? '#fbbf24' : '#7dd3fc',
                      }}
                    >
                      {p.badge}
                    </span>
                  </div>
                  <strong style={{ fontSize: 13, lineHeight: 1.35 }}>{p.title}</strong>
                  <span style={{ fontSize: 11, color: '#94a3b8' }}>{p.route}</span>
                </button>
              );
            })}
            {!filtered.length && (
              <div style={{ fontSize: 13, color: '#94a3b8', padding: 12 }}>
                No playbooks matched &ldquo;{query}&rdquo;. Clear the filter to browse all {playbooks.length} guides.
              </div>
            )}
          </div>

          {/* Right detail pane */}
          {activePlaybook && (
            <div
              style={{
                padding: 18,
                borderRadius: 14,
                border: '1px solid rgba(148, 163, 184, 0.24)',
                background: 'rgba(15, 23, 42, 0.84)',
                display: 'grid',
                gap: 14,
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12, flexWrap: 'wrap' }}>
                <div>
                  <span style={{ fontSize: 11, fontWeight: 700, color: '#fbbf24', textTransform: 'uppercase' }}>
                    {activePlaybook.category} · {activePlaybook.badge}
                  </span>
                  <h4 style={{ margin: '4px 0 6px', fontSize: 18, color: '#ffffff' }}>{activePlaybook.title}</h4>
                  <p style={{ margin: 0, fontSize: 13, color: '#cbd5e1', lineHeight: 1.5 }}>{activePlaybook.summary}</p>
                </div>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  <Link
                    href={activePlaybook.route}
                    style={{
                      padding: '8px 14px',
                      borderRadius: 10,
                      background: 'linear-gradient(135deg, #0284c7, #2563eb)',
                      color: '#ffffff',
                      fontSize: 12,
                      fontWeight: 700,
                      textDecoration: 'none',
                    }}
                  >
                    Open Tool →
                  </Link>
                  {activePlaybook.secondaryRoute && (
                    <Link
                      href={activePlaybook.secondaryRoute}
                      style={{
                        padding: '8px 12px',
                        borderRadius: 10,
                        border: '1px solid rgba(148, 163, 184, 0.35)',
                        color: '#e2e8f0',
                        fontSize: 12,
                        fontWeight: 600,
                        textDecoration: 'none',
                      }}
                    >
                      Related: {activePlaybook.secondaryRoute}
                    </Link>
                  )}
                </div>
              </div>

              <div style={{ padding: '10px 12px', borderRadius: 10, background: 'rgba(56, 189, 248, 0.08)', border: '1px solid rgba(56, 189, 248, 0.22)', fontSize: 12.5, color: '#e0f2fe' }}>
                <strong>When to use it:</strong> {activePlaybook.whenToUse}
              </div>

              <div>
                <h5 style={{ margin: '0 0 8px', fontSize: 13, color: '#f8fafc', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                  Step-by-Step How To Use It Thoroughly
                </h5>
                <ol style={{ margin: 0, paddingLeft: 20, display: 'grid', gap: 7, fontSize: 13, color: '#e2e8f0', lineHeight: 1.55 }}>
                  {activePlaybook.stepByStepHowTo.map((step, i) => (
                    <li key={i}>{step}</li>
                  ))}
                </ol>
              </div>

              {activePlaybook.proTips?.length > 0 && (
                <div>
                  <h5 style={{ margin: '0 0 8px', fontSize: 13, color: '#fbbf24', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                    Intelligent Usage &amp; Pro Tips
                  </h5>
                  <ul style={{ margin: 0, paddingLeft: 18, display: 'grid', gap: 6, fontSize: 12.5, color: '#fde68a', lineHeight: 1.5 }}>
                    {activePlaybook.proTips.map((tip, i) => (
                      <li key={i}>{tip}</li>
                    ))}
                  </ul>
                </div>
              )}

              {activePlaybook.presetSettings?.length > 0 && (
                <div>
                  <h5 style={{ margin: '0 0 8px', fontSize: 13, color: '#7dd3fc', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                    Built-In Presets &amp; Guardrails
                  </h5>
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                    {activePlaybook.presetSettings.map((rule, i) => (
                      <span
                        key={i}
                        style={{
                          fontSize: 11.5,
                          padding: '5px 10px',
                          borderRadius: 8,
                          background: 'rgba(30, 41, 59, 0.9)',
                          border: '1px solid rgba(148, 163, 184, 0.25)',
                          color: '#cbd5e1',
                        }}
                      >
                        {rule}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {activePlaybook.cliCommands?.length > 0 && (
                <div>
                  <h5 style={{ margin: '0 0 8px', fontSize: 13, color: '#a5b4fc', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                    CLI &amp; Command Prompt Shortcuts
                  </h5>
                  <div style={{ display: 'grid', gap: 6 }}>
                    {activePlaybook.cliCommands.map((cmd) => (
                      <div
                        key={cmd}
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          gap: 8,
                          padding: '6px 10px',
                          borderRadius: 8,
                          background: '#020617',
                          border: '1px solid rgba(99, 102, 241, 0.28)',
                        }}
                      >
                        <code style={{ fontSize: 12, color: '#c7d2fe', wordBreak: 'break-all' }}>{cmd}</code>
                        <button
                          type="button"
                          onClick={() => handleCopy(cmd)}
                          style={{
                            padding: '3px 9px',
                            borderRadius: 6,
                            border: '1px solid rgba(99, 102, 241, 0.45)',
                            background: 'rgba(99, 102, 241, 0.16)',
                            color: '#e0e7ff',
                            fontSize: 11,
                            cursor: 'pointer',
                            flexShrink: 0,
                          }}
                        >
                          {copiedCmd === cmd ? 'Copied' : 'Copy'}
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {activePlaybook.quickPrompts?.length > 0 && (
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', paddingTop: 4 }}>
                  {activePlaybook.quickPrompts.map((qp) => (
                    <button
                      key={qp}
                      type="button"
                      onClick={() => handleAskBrain(qp)}
                      style={{
                        padding: '5px 10px',
                        borderRadius: 999,
                        border: '1px solid rgba(56, 189, 248, 0.4)',
                        background: 'rgba(56, 189, 248, 0.12)',
                        color: '#bae6fd',
                        fontSize: 11.5,
                        cursor: 'pointer',
                      }}
                    >
                      Ask Brain: {qp}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
