'use client';

import { useState } from 'react';
import { invoke } from '@/lib/api';

export type VisualLayoutOption = {
  id: string;
  styleName: string;
  bestFor: string;
  accent: string;
  bgGradient: string;
  badge: string;
  headline: string;
  subheadline: string;
  caption: string;
  cta: string;
  aspect: string;
};

type Props = {
  compact?: boolean;
  defaultTopic?: string;
  onSelectOption?: (option: VisualLayoutOption) => void;
};

export function VisualOptionPicker({ compact = false, defaultTopic = '', onSelectOption }: Props) {
  const [open, setOpen] = useState(!compact);
  const [topic, setTopic] = useState(defaultTopic);
  const [cta, setCta] = useState('');
  const [aspect, setAspect] = useState('1:1');
  const [options, setOptions] = useState<VisualLayoutOption[]>([]);
  const [selectedId, setSelectedId] = useState<string>('');
  const [loading, setLoading] = useState(false);
  const [status, setStatus] = useState('');

  const selected = options.find((o) => o.id === selectedId) || null;

  async function generate() {
    setLoading(true);
    setStatus('Creating 3 visual directions using your brand voice & Imperial Smart Memory…');
    try {
      const res = await invoke<{
        success?: boolean;
        options?: VisualLayoutOption[];
        error?: string;
      }>('generate-visual-layout-options', {
        topic: topic.trim() || undefined,
        cta: cta.trim() || undefined,
        aspect,
      });
      if (!res?.success || !Array.isArray(res.options) || !res.options.length) {
        throw new Error(res?.error || 'Could not generate visual options');
      }
      setOptions(res.options);
      setSelectedId(res.options[0].id);
      setStatus('Compare the 3 options below and click your favorite to apply it.');
    } catch (e) {
      setStatus((e as Error).message);
    } finally {
      setLoading(false);
    }
  }

  function applySelected(opt: VisualLayoutOption) {
    setSelectedId(opt.id);
    if (onSelectOption) {
      onSelectOption(opt);
      setStatus(`Applied "${opt.styleName}" — ready to edit, preview, or publish.`);
    }
  }

  async function copyCaption(text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setStatus('Caption copied to clipboard.');
    } catch {
      setStatus('Select and copy the caption below.');
    }
  }

  if (compact && !open) {
    return (
      <div
        className="post-card"
        style={{
          marginBottom: 12,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 10,
          flexWrap: 'wrap',
          borderColor: 'rgba(168, 85, 247, 0.35)',
        }}
      >
        <div>
          <strong style={{ fontSize: '0.88rem' }}>Visual Direction Picker</strong>
          <p className="settings-panel-desc" style={{ margin: '2px 0 0', fontSize: '0.8rem' }}>
            Preview 3 creative styles side-by-side and load the winner right into your post.
          </p>
        </div>
        <button type="button" className="btn" onClick={() => setOpen(true)}>
          Compare 3 Visual Styles
        </button>
      </div>
    );
  }

  return (
    <div
      className="card"
      style={{
        marginBottom: '1rem',
        borderColor: 'rgba(168, 85, 247, 0.35)',
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12, flexWrap: 'wrap' }}>
        <div>
          <span className="badge" style={{ color: '#c084fc', marginBottom: 6 }}>IMPERIAL VISUAL PICKER</span>
          <h3 style={{ margin: '4px 0 4px' }}>Compare 3 Visual Directions Side-by-Side</h3>
          <p className="settings-panel-desc" style={{ margin: 0 }}>
            Describe your post idea and see 3 completely different styles — Data Authority, Bold Hook, and Editorial Story — before you commit.
          </p>
        </div>
        {compact && (
          <button type="button" className="btn" onClick={() => setOpen(false)}>
            Hide Picker
          </button>
        )}
      </div>

      <div className="grid grid-3" style={{ marginTop: 14, gap: 10 }}>
        <div>
          <label className="ac-label">Topic or Post Idea</label>
          <input
            className="input"
            value={topic}
            onChange={(e) => setTopic(e.target.value)}
            placeholder="e.g. How automation saves 10 hours a week"
          />
        </div>
        <div>
          <label className="ac-label">Call to Action (optional)</label>
          <input
            className="input"
            value={cta}
            onChange={(e) => setCta(e.target.value)}
            placeholder="e.g. Book a free demo today"
          />
        </div>
        <div>
          <label className="ac-label">Format</label>
          <div style={{ display: 'flex', gap: 8 }}>
            <select className="input" value={aspect} onChange={(e) => setAspect(e.target.value)}>
              <option value="1:1">Square (1:1)</option>
              <option value="4:5">Portrait (4:5)</option>
              <option value="9:16">Vertical Story / Reel (9:16)</option>
              <option value="16:9">Wide Banner (16:9)</option>
            </select>
            <button type="button" className="btn primary" onClick={generate} disabled={loading} style={{ whiteSpace: 'nowrap' }}>
              {loading ? 'Creating…' : 'Generate 3 Options'}
            </button>
          </div>
        </div>
      </div>

      {status && (
        <p className="settings-panel-desc" style={{ marginTop: 10, color: '#cbd5e1' }}>
          {status}
        </p>
      )}

      {options.length > 0 && (
        <>
          <div className="grid grid-3" style={{ marginTop: 14, gap: 12 }}>
            {options.map((opt) => {
              const isSelected = opt.id === selectedId;
              return (
                <div
                  key={opt.id}
                  role="button"
                  tabIndex={0}
                  onClick={() => setSelectedId(opt.id)}
                  onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') setSelectedId(opt.id); }}
                  style={{
                    borderRadius: 12,
                    border: isSelected ? `2px solid ${opt.accent}` : '1px solid rgba(148, 163, 184, 0.25)',
                    overflow: 'hidden',
                    cursor: 'pointer',
                    background: 'rgba(15, 23, 42, 0.7)',
                    display: 'flex',
                    flexDirection: 'column',
                    transition: 'transform 0.15s ease, border-color 0.15s ease',
                  }}
                >
                  <div
                    style={{
                      background: opt.bgGradient,
                      padding: '18px 16px',
                      minHeight: 165,
                      display: 'flex',
                      flexDirection: 'column',
                      justifyContent: 'space-between',
                      borderBottom: `1px solid ${opt.accent}44`,
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                      <span
                        style={{
                          fontSize: '0.68rem',
                          fontWeight: 700,
                          letterSpacing: '0.06em',
                          padding: '3px 8px',
                          borderRadius: 999,
                          background: `${opt.accent}26`,
                          color: opt.accent,
                          border: `1px solid ${opt.accent}55`,
                        }}
                      >
                        {opt.badge}
                      </span>
                      <span style={{ fontSize: '0.7rem', color: '#94a3b8' }}>{opt.aspect}</span>
                    </div>
                    <div style={{ margin: '12px 0' }}>
                      <div style={{ fontSize: '1.02rem', fontWeight: 700, color: '#f8fafc', lineHeight: 1.25 }}>
                        {opt.headline}
                      </div>
                      <div style={{ fontSize: '0.8rem', color: '#cbd5e1', marginTop: 6, lineHeight: 1.35 }}>
                        {opt.subheadline}
                      </div>
                    </div>
                    <div style={{ fontSize: '0.74rem', color: opt.accent, fontWeight: 600 }}>
                      {opt.cta} →
                    </div>
                  </div>
                  <div style={{ padding: '10px 12px', display: 'flex', flexDirection: 'column', gap: 6, flex: 1 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                      <strong style={{ fontSize: '0.86rem' }}>{opt.styleName}</strong>
                      {isSelected && <span className="badge" style={{ color: '#34d399' }}>Selected</span>}
                    </div>
                    <span style={{ fontSize: '0.76rem', color: '#94a3b8' }}>Best for: {opt.bestFor}</span>
                    <div style={{ marginTop: 'auto', paddingTop: 6, display: 'flex', gap: 6 }}>
                      <button
                        type="button"
                        className={`btn ${isSelected ? 'primary' : ''}`}
                        style={{ flex: 1, fontSize: '0.78rem', padding: '6px 10px' }}
                        onClick={(e) => {
                          e.stopPropagation();
                          applySelected(opt);
                        }}
                      >
                        {onSelectOption ? 'Use This Style' : 'Select'}
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {selected && (
            <div className="post-card" style={{ marginTop: 12 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <strong style={{ fontSize: '0.88rem' }}>Ready-to-Post Caption ({selected.styleName})</strong>
                <div style={{ display: 'flex', gap: 8 }}>
                  <button type="button" className="btn" onClick={() => copyCaption(selected.caption)}>
                    Copy Caption
                  </button>
                  {onSelectOption && (
                    <button type="button" className="btn primary" onClick={() => applySelected(selected)}>
                      Send to Editor
                    </button>
                  )}
                </div>
              </div>
              <pre
                style={{
                  whiteSpace: 'pre-wrap',
                  fontFamily: 'inherit',
                  fontSize: '0.85rem',
                  color: '#e2e8f0',
                  margin: '8px 0 0',
                  lineHeight: 1.45,
                }}
              >
                {selected.caption}
              </pre>
            </div>
          )}
        </>
      )}
    </div>
  );
}
