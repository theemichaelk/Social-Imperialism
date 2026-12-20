'use client';

import '@/app/composer-studio.css';
import React from 'react';

export interface AiDisclosureState {
  isAiVideo: boolean;
  confirmed: boolean;
  addCaptionDisclosure: boolean;
}

const PLATFORM_RULES: Array<{ id: string; label: string; tag: string }> = [
  { id: 'facebook', label: 'Facebook (Meta)', tag: 'is_ai_generated' },
  { id: 'instagram', label: 'Instagram (Meta)', tag: 'has_ai_info_label' },
  { id: 'threads', label: 'Threads (Meta)', tag: 'has_ai_info_label' },
  { id: 'youtube', label: 'YouTube', tag: 'containsSyntheticMedia' },
  { id: 'linkedin', label: 'LinkedIn', tag: 'aiGenerated' },
  { id: 'tiktok', label: 'TikTok', tag: 'aigc_label_type' },
  { id: 'x', label: 'X', tag: 'synthetic_media' },
];

export default function AiDisclosureControl({
  value,
  onChange,
  platforms = [],
  isVideoDetected = false,
}: {
  value: AiDisclosureState;
  onChange: (next: AiDisclosureState) => void;
  platforms?: string[];
  isVideoDetected?: boolean;
}) {
  const activeRules = platforms.length
    ? PLATFORM_RULES.filter((r) => platforms.includes(r.id))
    : PLATFORM_RULES.slice(0, 5);

  return (
    <div className="si-ai-disc-box">
      <div className="si-ai-disc-head">
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <span className="si-ai-disc-badge">AI Video Compliance</span>
          <span className="si-ai-disc-title">
            Platform Synthetic Media Disclosure {isVideoDetected ? '(Required for Video)' : '(Optional)'}
          </span>
        </div>
        {value.confirmed && (
          <span className="si-ai-disc-confirmed">
            {value.isAiVideo ? '✓ Labeled as AI Video' : '✓ Confirmed Original Footage'}
          </span>
        )}
      </div>

      <p className="si-ai-disc-desc">
        Meta (Facebook, Instagram, Threads), YouTube, LinkedIn, and TikTok require creators to disclose AI-generated or altered videos. Confirm below before scheduling:
      </p>

      <div className="si-ai-disc-actions">
        <button
          type="button"
          onClick={() => onChange({ ...value, isAiVideo: true, confirmed: true })}
          className={`si-ai-disc-btn ${value.confirmed && value.isAiVideo ? 'yes-active' : ''}`}
        >
          Yes — Post as AI-Generated Video
        </button>
        <button
          type="button"
          onClick={() => onChange({ ...value, isAiVideo: false, confirmed: true })}
          className={`si-ai-disc-btn ${value.confirmed && !value.isAiVideo ? 'no-active' : ''}`}
        >
          No — Original / Non-AI Footage
        </button>
      </div>

      {value.confirmed && value.isAiVideo && (
        <div className="si-ai-disc-tags">
          {activeRules.map((r) => (
            <span key={r.id} className="si-ai-disc-tag">
              {r.label}: <code>{r.tag}=true</code>
            </span>
          ))}
          <label className="si-comp-check-label" style={{ width: '100%', marginTop: 4, fontSize: 11.5 }}>
            <input
              type="checkbox"
              checked={value.addCaptionDisclosure}
              onChange={(e) => onChange({ ...value, addCaptionDisclosure: e.target.checked })}
            />
            Also append <code style={{ color: '#fcd34d' }}>[AI-Generated / Synthetic Media Disclosure]</code> footer for networks without an API flag
          </label>
        </div>
      )}
    </div>
  );
}
