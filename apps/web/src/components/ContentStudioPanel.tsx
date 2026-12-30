'use client';

import { useEffect, useState } from 'react';
import { invoke } from '@/lib/api';
import { whiteLabelModelLabel } from '@/lib/whiteLabelLabels';
import { enrichGeneratedItem } from '@/lib/imperialContentTemplates';
import { SocialPostCard } from '@/components/SocialPostCard';

type StudioConfig = {
  models?: Array<{ id: string; label: string }>;
  contentTypes?: Array<{ id: string; label: string }>;
  frequencies?: Array<{ id: string; label: string }>;
  maxCampaignDays?: number;
};

type GeneratedItem = {
  id?: string;
  content?: string;
  type?: string;
  platform?: string;
  mediaUrl?: string;
};

function defaultEndDate(days = 180) {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
}

export function ContentStudioPanel() {
  const [config, setConfig] = useState<StudioConfig>({});
  const [keywords, setKeywords] = useState('marketing, automation');
  const [types, setTypes] = useState<string[]>(['post', 'image']);
  const [model, setModel] = useState('');
  const [count, setCount] = useState(3);
  const [scheduleMode, setScheduleMode] = useState('preview');
  const [frequency, setFrequency] = useState('weekly');
  const [startDate, setStartDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [endDate, setEndDate] = useState(() => defaultEndDate(180));
  const [timeOfDay, setTimeOfDay] = useState('10:00');
  const [singleDateTime, setSingleDateTime] = useState('');
  const [results, setResults] = useState<GeneratedItem[]>([]);
  const [msg, setMsg] = useState('');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    invoke<StudioConfig>('get-content-studio-config').then((c) => {
      setConfig(c);
      if (c.models?.[0]) setModel(c.models[0].id);
      if (c.frequencies?.some((f) => f.id === 'weekly')) setFrequency('weekly');
    }).catch(console.error);
  }, []);

  function buildScheduleConfig() {
    if (scheduleMode === 'preview') return { mode: 'generate_only' as const };
    if (scheduleMode === 'now') return { mode: 'now' as const, publishNow: true };
    if (scheduleMode === 'single') {
      return {
        mode: 'single' as const,
        singleDateTime: singleDateTime
          ? new Date(singleDateTime).toISOString()
          : null,
      };
    }
    // campaign | daily | weekly | biweekly etc.
    return {
      mode: scheduleMode === 'campaign' ? 'campaign' : scheduleMode,
      startDate,
      endDate,
      frequency: scheduleMode === 'campaign' ? frequency : scheduleMode,
      timeOfDay,
    };
  }

  async function run() {
    setLoading(true);
    setMsg('Social Imperialism is generating your batch…');
    try {
      const scheduleConfig = buildScheduleConfig();
      if (scheduleMode === 'single' && !singleDateTime) {
        throw new Error('Pick a date/time for single schedule');
      }
      const res = await invoke<{
        success?: boolean;
        items?: GeneratedItem[];
        message?: string;
        error?: string;
        scheduledCount?: number;
        dateRange?: { from?: string; to?: string };
      }>('run-content-studio', {
        keywords: keywords.split(/[,\n]+/).map((s) => s.trim()).filter(Boolean),
        types,
        count,
        model,
        scheduleConfig,
      });
      if (res.error) throw new Error(res.error);
      setResults(res.items || []);
      if (res.scheduledCount) {
        const until = res.dateRange?.to ? new Date(res.dateRange.to).toLocaleDateString() : 'campaign end';
        setMsg(res.message || `Scheduled ${res.scheduledCount} post(s) through ${until}`);
      } else {
        setMsg(res.message || `Generated ${res.items?.length ?? 0} piece(s)`);
      }
    } catch (e) {
      setMsg((e as Error).message);
    } finally {
      setLoading(false);
    }
  }

  function toggleType(id: string) {
    setTypes((prev) => prev.includes(id) ? prev.filter((t) => t !== id) : [...prev, id]);
  }

  const showCampaignFields = scheduleMode === 'campaign' || scheduleMode === 'daily' || scheduleMode === 'weekly' || scheduleMode === 'biweekly';
  const showSingle = scheduleMode === 'single';
  const freqOptions = config.frequencies?.length
    ? config.frequencies
    : [
      { id: 'daily', label: 'Daily' },
      { id: 'every2days', label: 'Every 2 days' },
      { id: '3xweek', label: '3× per week' },
      { id: 'weekly', label: 'Weekly' },
      { id: 'biweekly', label: 'Bi-weekly' },
    ];

  return (
    <div className="content-studio-panel">
      <p style={{ color: '#94a3b8', fontSize: '0.85rem', marginBottom: 12 }}>
        Advanced batch mode — same engine as Create. Multi-month campaigns fill every weekly/daily slot (content cycles across dates).
      </p>
      <div className="grid grid-2">
        <div>
          <label className="ac-label">Keywords (comma or newline)</label>
          <textarea className="input" rows={3} value={keywords} onChange={(e) => setKeywords(e.target.value)} />
        </div>
        <div>
          <label className="ac-label">AI Model</label>
          <select className="input" value={model} onChange={(e) => setModel(e.target.value)}>
            {(config.models || []).map((m) => <option key={m.id} value={m.id}>{whiteLabelModelLabel(m)}</option>)}
          </select>
          <label className="ac-label" style={{ marginTop: 8, display: 'block' }}>Count per type</label>
          <input className="input" type="number" min={1} max={10} value={count} onChange={(e) => setCount(parseInt(e.target.value, 10) || 1)} />
        </div>
      </div>
      <div style={{ margin: '12px 0' }}>
        <label className="ac-label">Content types</label>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 6 }}>
          {(config.contentTypes || [
            { id: 'post', label: 'Text Post' },
            { id: 'image', label: 'Image' },
            { id: 'carousel', label: 'Carousel' },
            { id: 'thread', label: 'Thread' },
            { id: 'video', label: 'Video' },
          ]).map((t) => (
            <button key={t.id} type="button" className={`btn ${types.includes(t.id) ? 'primary' : ''}`} style={{ fontSize: '0.75rem', padding: '4px 10px' }} onClick={() => toggleType(t.id)}>
              {t.label}
            </button>
          ))}
        </div>
      </div>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', marginBottom: 8 }}>
        <select className="input" value={scheduleMode} onChange={(e) => setScheduleMode(e.target.value)} style={{ maxWidth: 220, margin: 0 }}>
          <option value="preview">Preview only</option>
          <option value="now">Publish now</option>
          <option value="single">Schedule once</option>
          <option value="campaign">Multi-month campaign</option>
          <option value="weekly">Weekly (campaign)</option>
          <option value="daily">Daily (campaign)</option>
          <option value="biweekly">Bi-weekly (campaign)</option>
        </select>
        <button className="btn primary" onClick={run} disabled={loading || !types.length}>
          {loading ? 'Generating…' : 'Run Batch'}
        </button>
      </div>
      {showSingle && (
        <label className="ac-label" style={{ display: 'block', marginBottom: 8 }}>
          Schedule date &amp; time
          <input
            className="input"
            type="datetime-local"
            value={singleDateTime}
            onChange={(e) => setSingleDateTime(e.target.value)}
            style={{ marginTop: 4 }}
          />
        </label>
      )}
      {showCampaignFields && (
        <div className="grid grid-2" style={{ gap: 12, marginBottom: 8 }}>
          <label className="ac-label">
            Start date
            <input className="input" type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} style={{ marginTop: 4 }} />
          </label>
          <label className="ac-label">
            End date (max {config.maxCampaignDays || 180} days)
            <input className="input" type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} style={{ marginTop: 4 }} />
          </label>
          {scheduleMode === 'campaign' && (
            <label className="ac-label">
              Frequency
              <select className="input" value={frequency} onChange={(e) => setFrequency(e.target.value)} style={{ marginTop: 4 }}>
                {freqOptions.map((f) => <option key={f.id} value={f.id}>{f.label}</option>)}
              </select>
            </label>
          )}
          <label className="ac-label">
            Time of day
            <input className="input" type="time" value={timeOfDay} onChange={(e) => setTimeOfDay(e.target.value)} style={{ marginTop: 4 }} />
          </label>
        </div>
      )}
      {msg && <p style={{ marginTop: 8, fontSize: '0.85rem', color: '#94a3b8' }}>{msg}</p>}
      {results.length > 0 && (
        <div className="si-post-grid" style={{ marginTop: 16 }}>
          {results.map((item, i) => (
            <SocialPostCard
              key={item.id || i}
              post={enrichGeneratedItem({
                id: item.id || `batch_${i}`,
                type: item.type || 'post',
                content: item.content || '',
                mediaUrl: item.mediaUrl,
                platform: item.platform,
                status: 'draft',
              }, i)}
            />
          ))}
        </div>
      )}
    </div>
  );
}
