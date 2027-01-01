'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { invoke } from '@/lib/api';
import { useSiEvents } from '@/hooks/useSiEvents';

type RoomProfile = {
  id: string;
  handle: string;
  displayName: string;
  platform: string;
  sleepState: string;
  countryCode: string;
  leakGuardStatus: string;
};

type RoomMessage = {
  id: string;
  roomId: string;
  senderHandle: string;
  senderPlatform: string;
  proxyCountry: string;
  text: string;
  wokeFromDeepSleep?: boolean;
  createdAt: string;
};

type GroupRoom = {
  id: string;
  name: string;
  description: string;
  messages: RoomMessage[];
};

type ApprovalCard = {
  id: string;
  roomId: string;
  profileId: string;
  handle: string;
  platform: string;
  proxyCountry: string;
  actionType: string;
  summary: string;
  status: 'pending' | 'approved' | 'denied';
  createdAt: string;
};

export function GroupRoomApprovalPanel() {
  const [rooms, setRooms] = useState<GroupRoom[]>([]);
  const [activeRoomId, setActiveRoomId] = useState('room_command_hq');
  const [profiles, setProfiles] = useState<RoomProfile[]>([]);
  const [approvals, setApprovals] = useState<ApprovalCard[]>([]);
  const [senderProfileId, setSenderProfileId] = useState('');
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [status, setStatus] = useState('');

  const load = useCallback(async () => {
    try {
      const [roomRes, apprRes] = await Promise.all([
        invoke<{ success?: boolean; rooms?: GroupRoom[]; profiles?: RoomProfile[] }>('list-group-rooms'),
        invoke<{ success?: boolean; approvals?: ApprovalCard[] }>('list-approval-cards', { status: 'all' }),
      ]);
      if (roomRes?.success) {
        setRooms(roomRes.rooms || []);
        setProfiles(roomRes.profiles || []);
        if (roomRes.rooms?.length && !roomRes.rooms.some((r) => r.id === activeRoomId)) {
          setActiveRoomId(roomRes.rooms[0].id);
        }
      }
      if (apprRes?.success) {
        setApprovals(apprRes.approvals || []);
      }
    } catch { /* ignore */ }
  }, [activeRoomId]);

  useEffect(() => {
    void load();
  }, [load]);

  // Live SSE push updates for cross-room approval cards & @mention relays
  useSiEvents({
    onEvent: (evt) => {
      if (evt.type === 'approval.created' || evt.type === 'approval.resolved' || evt.type === 'grouproom.message') {
        void load();
      }
    },
  });

  const activeRoom = rooms.find((r) => r.id === activeRoomId) || rooms[0];
  const pendingApprovals = approvals.filter((a) => a.status === 'pending');

  async function handleSend(e: React.FormEvent) {
    e.preventDefault();
    if (!draft.trim()) return;
    setSending(true);
    setStatus('');
    try {
      const res = await invoke<{
        success?: boolean;
        relays?: unknown[];
        createdApprovals?: ApprovalCard[];
        error?: string;
      }>('post-group-room-message', {
        roomId: activeRoom?.id || 'room_command_hq',
        senderProfileId: senderProfileId || undefined,
        text: draft.trim(),
      });
      if (!res?.success) throw new Error(res?.error || 'Could not send message');
      setDraft('');
      if (res.createdApprovals?.length) {
        setStatus(`Triggered ${res.createdApprovals.length} Account-Badged Approval Card(s) across active rooms.`);
      } else if (res.relays?.length) {
        setStatus(`Auto-relayed to ${res.relays.length} isolated profile(s).`);
      }
      await load();
    } catch (err) {
      setStatus((err as Error).message);
    } finally {
      setSending(false);
    }
  }

  async function handleResolve(approvalId: string, decision: 'allow' | 'deny') {
    try {
      await invoke('resolve-approval-card', { approvalId, decision });
      setStatus(decision === 'allow' ? 'Approval granted — isolated profile executing.' : 'Approval denied — action halted safely.');
      await load();
    } catch (err) {
      setStatus((err as Error).message);
    }
  }

  return (
    <section
      aria-label="Multi-Account Group Room and Cross-Room Approval Cards"
      className="card"
      style={{ borderColor: 'rgba(168, 85, 247, 0.35)', display: 'flex', flexDirection: 'column', gap: 14 }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12, flexWrap: 'wrap' }}>
        <div>
          <span className="badge" style={{ color: '#c084fc', marginBottom: 6, whiteSpace: 'normal', textAlign: 'left' }}>
            GROUP ROOM · @MENTION AUTO-RELAY · CROSS-ROOM APPROVALS
          </span>
          <h3 style={{ margin: '4px 0' }}>Multi-Account Group Room &amp; Interactive Approval Center</h3>
          <p className="settings-panel-desc" style={{ margin: 0 }}>
            Mention any isolated profile with <code>@handle</code> to wake sleeping accounts and auto-relay tasks. Sensitive actions surface an <strong>Account-Badged Approval Card</strong> across every active room before execution.
          </p>
        </div>
        <span className="badge" style={{ color: pendingApprovals.length ? '#fbbf24' : '#34d399', fontVariantNumeric: 'tabular-nums' }}>
          {pendingApprovals.length} Pending Approval{pendingApprovals.length === 1 ? '' : 's'}
        </span>
      </div>

      {/* Cross-Room Pending Account-Badged Approval Cards */}
      {pendingApprovals.length > 0 && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div style={{ fontSize: 11.5, fontWeight: 700, textTransform: 'uppercase', color: '#fbbf24' }}>
            Pending Account-Badged Approval Cards (Cross-Room Live)
          </div>
          {pendingApprovals.map((card) => (
            <div
              key={card.id}
              className="post-card"
              style={{
                margin: 0,
                borderColor: 'rgba(251, 191, 36, 0.55)',
                background: 'rgba(251, 191, 36, 0.08)',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: 12,
                flexWrap: 'wrap',
              }}
            >
              <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                  <span className="badge" style={{ color: '#38bdf8', fontWeight: 700 }}>@{card.handle}</span>
                  <span className="badge" style={{ color: '#e2e8f0' }}>{card.platform}</span>
                  <span className="badge" style={{ color: '#34d399' }}>Region: {card.proxyCountry}</span>
                  <span className="badge" style={{ color: '#fbbf24' }}>{card.actionType}</span>
                </div>
                <div style={{ fontSize: 12.5, color: '#f8fafc' }}>{card.summary}</div>
              </div>
              <div style={{ display: 'flex', gap: 6 }}>
                <button type="button" className="btn primary btn-sm" onClick={() => handleResolve(card.id, 'allow')}>
                  Allow (@{card.handle})
                </button>
                <button type="button" className="btn btn-sm" onClick={() => handleResolve(card.id, 'deny')}>
                  Deny
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Quick @mention chips */}
      {profiles.length > 0 && (
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
          <span style={{ fontSize: 11.5, color: '#94a3b8' }}>Quick @mention:</span>
          {profiles.slice(0, 8).map((p) => (
            <button
              key={p.id}
              type="button"
              className="btn btn-sm"
              onClick={() => setDraft((prev) => `${prev ? `${prev} ` : ''}@${p.handle} `)}
              title={`${p.platform} · ${p.countryCode} · ${p.sleepState}`}
            >
              @{p.handle} ({p.countryCode}{p.sleepState === 'deep_sleep' ? ' · zzz' : ''})
            </button>
          ))}
        </div>
      )}

      {/* Room Timeline */}
      <div
        className="post-card"
        style={{ margin: 0, maxHeight: 320, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 8 }}
      >
        {(activeRoom?.messages || []).map((m) => (
          <div key={m.id} style={{ borderBottom: '1px solid rgba(148,163,184,0.12)', paddingBottom: 8 }}>
            <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap', marginBottom: 3 }}>
              <strong style={{ fontSize: 12.5, color: m.senderHandle === 'system' ? '#94a3b8' : '#7dd3fc' }}>
                @{m.senderHandle}
              </strong>
              <span className="badge" style={{ fontSize: 10 }}>{m.senderPlatform}</span>
              <span className="badge" style={{ fontSize: 10, color: '#34d399' }}>{m.proxyCountry}</span>
              {m.wokeFromDeepSleep && <span className="badge" style={{ fontSize: 10, color: '#c084fc' }}>Woke from DeepSleep</span>}
            </div>
            <div style={{ fontSize: 12.5, color: '#e2e8f0', lineHeight: 1.45 }}>{m.text}</div>
          </div>
        ))}
      </div>

      {/* Composer */}
      <form onSubmit={handleSend} style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <select
          aria-label="Send as profile"
          className="input"
          style={{ width: 175 }}
          value={senderProfileId}
          onChange={(e) => setSenderProfileId(e.target.value)}
        >
          <option value="">Operator (You)</option>
          {profiles.map((p) => (
            <option key={p.id} value={p.id}>@{p.handle} ({p.platform})</option>
          ))}
        </select>
        <input
          type="text"
          className="input"
          style={{ flex: '1 1 200px', minWidth: 0 }}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder="Type @handle to auto-relay (e.g. @growth_lead publish today's video)…"
        />
        <button type="submit" className="btn primary btn-sm" disabled={sending || !draft.trim()}>
          {sending ? 'Relaying…' : 'Send & Relay'}
        </button>
      </form>

      {status && (
        <div role="status" aria-live="polite" style={{ fontSize: 12, color: '#a7f3d0' }}>
          {status}
        </div>
      )}
    </section>
  );
}
