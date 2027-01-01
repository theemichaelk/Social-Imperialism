'use client';

export type FacebookPlacement = 'feed' | 'story' | 'both';
export type FacebookTarget = 'page' | 'personal' | 'both';

export function isFacebookPlatformName(platform?: string | null): boolean {
  const s = String(platform || '').trim().toLowerCase();
  return s.includes('facebook') || s === 'fb' || s === 'meta';
}

interface FacebookPublishOptionsProps {
  placement: FacebookPlacement;
  onPlacementChange: (next: FacebookPlacement) => void;
  target: FacebookTarget;
  onTargetChange: (next: FacebookTarget) => void;
  compact?: boolean;
  label?: string;
}

const TARGET_OPTIONS: Array<{ value: FacebookTarget; label: string }> = [
  { value: 'page', label: 'Facebook Page' },
  { value: 'personal', label: 'Personal Profile' },
  { value: 'both', label: 'Personal + Page' },
];

const PLACEMENT_OPTIONS: Array<{ value: FacebookPlacement; label: string }> = [
  { value: 'feed', label: 'Feed' },
  { value: 'story', label: 'Story' },
  { value: 'both', label: 'Feed + Story' },
];

export function FacebookPublishOptions({
  placement,
  onPlacementChange,
  target,
  onTargetChange,
  compact = false,
  label = 'Facebook Destination & Placement',
}: FacebookPublishOptionsProps) {
  return (
    <div
      style={{
        display: 'grid',
        gap: compact ? 8 : 10,
        padding: compact ? '10px 12px' : '12px 14px',
        borderRadius: 10,
        border: '1px solid rgba(59, 130, 246, 0.28)',
        background: 'rgba(24, 119, 242, 0.06)',
      }}
    >
      <div style={{ fontSize: '0.82rem', fontWeight: 600, color: '#93c5fd' }}>
        {label}
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))', gap: 10 }}>
        <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: '0.8rem' }}>
          <span style={{ opacity: 0.8 }}>Facebook Target</span>
          <select
            className="input"
            aria-label="Facebook Target"
            value={target}
            onChange={(e) => onTargetChange(e.target.value as FacebookTarget)}
          >
            {TARGET_OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>{o.label}</option>
            ))}
          </select>
        </label>
        <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: '0.8rem' }}>
          <span style={{ opacity: 0.8 }}>Facebook Placement</span>
          <select
            className="input"
            aria-label="Facebook Placement"
            value={placement}
            onChange={(e) => onPlacementChange(e.target.value as FacebookPlacement)}
          >
            {PLACEMENT_OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>{o.label}</option>
            ))}
          </select>
        </label>
      </div>
      {!compact && (
        <div style={{ fontSize: '0.74rem', opacity: 0.72, lineHeight: 1.4 }}>
          Page Stories publish via the Meta Graph API (with signed-in browser fallback); Personal Profile posts &amp; Stories publish via signed-in browser automation.
        </div>
      )}
    </div>
  );
}
