'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { setProjectId } from '@/lib/api';
import { suiteFetch } from '@/lib/suiteApi';

interface Workspace {
  id: string;
  name: string;
  brandName: string | null;
  domain: string | null;
  tone: string | null;
  isActive: boolean;
}

interface Member {
  id: string;
  role: string;
  user: { id: string; email: string; name: string | null };
}

export default function AgencyWorkspacesPanel() {
  const [workspaces, setWorkspaces] = useState<Workspace[]>([]);
  const [members, setMembers] = useState<Member[]>([]);
  const [name, setName] = useState('');
  const [domain, setDomain] = useState('');
  const [tone, setTone] = useState('authoritative');
  const [msg, setMsg] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await suiteFetch<{ workspaces: Workspace[]; members: Member[] }>('/workspaces');
      setWorkspaces(res.workspaces || []);
      setMembers(res.members || []);
    } catch {
      /* ignore */
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const createWorkspace = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    await suiteFetch('/workspaces', {
      method: 'POST',
      body: JSON.stringify({ name: name.trim(), brandName: name.trim(), domain: domain.trim(), tone }),
    });
    setName('');
    setDomain('');
    setMsg('Client workspace created!');
    await load();
  };

  const activateWorkspace = async (w: Workspace) => {
    await suiteFetch(`/workspaces/${w.id}/activate`, { method: 'POST' });
    setProjectId(w.id);
    setMsg(`Switched active workspace to "${w.brandName || w.name}".`);
    await load();
  };

  const updateRole = async (memberId: string, role: string) => {
    await suiteFetch(`/workspaces/members/${memberId}`, {
      method: 'PATCH',
      body: JSON.stringify({ role }),
    });
    setMsg(`Updated member role to ${role}.`);
    await load();
  };

  return (
    <section className="rounded-2xl border border-sky-500/25 bg-[#071124]/95 p-5 shadow-xl space-y-4">
      <div className="border-b border-sky-500/15 pb-3">
        <span className="text-[11px] uppercase tracking-widest text-amber-400 font-semibold">Agency Multi-Tenant Control</span>
        <h2 className="text-lg font-bold text-white">Client Workspaces & Role-Based Permissions</h2>
      </div>

      {msg && <div className="rounded-lg bg-emerald-500/10 border border-emerald-500/30 px-3 py-2 text-xs text-emerald-200">{msg}</div>}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-6 space-y-3 rounded-xl border border-slate-800 bg-[#050a14] p-4">
          <h3 className="text-sm font-bold text-white">Client Workspaces ({workspaces.length})</h3>
          <form onSubmit={createWorkspace} className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Client brand name" className="rounded bg-slate-900 border border-slate-700 px-2.5 py-1.5 text-xs text-white" />
            <input value={domain} onChange={(e) => setDomain(e.target.value)} placeholder="domain.com" className="rounded bg-slate-900 border border-slate-700 px-2.5 py-1.5 text-xs text-white" />
            <button type="submit" className="rounded-lg bg-amber-400 text-slate-950 font-bold text-xs">+ Add Workspace</button>
          </form>
          <div className="space-y-1.5">
            {workspaces.map((w) => (
              <div key={w.id} className="flex items-center justify-between rounded-lg bg-slate-900 px-3 py-2 text-xs">
                <div>
                  <div className="font-bold text-white flex items-center gap-2">
                    {w.brandName || w.name}
                    {w.isActive && <span className="px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-300 text-[10px]">Active</span>}
                  </div>
                  <div className="text-[10px] text-slate-400">{w.domain || 'No domain'} · Tone: {w.tone || 'default'}</div>
                </div>
                {!w.isActive && (
                  <button type="button" onClick={() => activateWorkspace(w)} className="px-2.5 py-1 rounded bg-sky-500 text-slate-950 font-bold text-[11px]">
                    Switch
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>

        <div className="lg:col-span-6 space-y-3 rounded-xl border border-slate-800 bg-[#050a14] p-4">
          <h3 className="text-sm font-bold text-white">Team & Client Approver Roles</h3>
          <div className="space-y-2">
            {members.map((m) => (
              <div key={m.id} className="flex items-center justify-between rounded-lg bg-slate-900 px-3 py-2 text-xs">
                <div>
                  <div className="font-semibold text-white">{m.user.name || m.user.email}</div>
                  <div className="text-[10px] text-slate-400">{m.user.email}</div>
                </div>
                <select
                  value={m.role}
                  onChange={(e) => updateRole(m.id, e.target.value)}
                  className="rounded bg-slate-950 border border-slate-700 px-2 py-1 text-xs text-sky-200"
                >
                  <option value="owner">Owner</option>
                  <option value="admin">Admin</option>
                  <option value="editor">Editor</option>
                  <option value="client_approver">Client Approver</option>
                </select>
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
