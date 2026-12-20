/**
 * Social Imperialism Desktop UI Parity Widget
 * Auto-mounts the native Electron Isolation, Group Room Approvals, and Encrypted WebDAV panels
 * into account-hub.html, engagement.html, and settings.html using live ipcRenderer calls.
 */
(function initDesktopIsolationUi() {
  let ipcRenderer = null;
  try { ipcRenderer = require('electron').ipcRenderer; } catch { return; }
  if (!ipcRenderer || typeof document === 'undefined') return;

  const page = (window.location.pathname.split('/').pop() || '').toLowerCase();
  const host = document.querySelector('main, .main-content, .content, #mainContent') || document.body;

  function esc(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function makeCard(id, borderColor, title, badgeText) {
    const existing = document.getElementById(id);
    if (existing) existing.remove();
    const sec = document.createElement('section');
    sec.id = id;
    sec.style.cssText = `margin:18px 0;padding:16px;border-radius:12px;background:rgba(7,17,36,0.95);border:1px solid ${borderColor};color:#f8fafc;font-family:system-ui,-apple-system,sans-serif;`;
    sec.innerHTML = `<div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:10px;">
      <div>
        <div style="font-size:10px;font-weight:700;letter-spacing:0.1em;text-transform:uppercase;color:${borderColor};">${esc(badgeText)}</div>
        <h3 style="margin:4px 0 0;font-size:15px;">${esc(title)}</h3>
      </div>
      <div class="si-desk-actions" style="display:flex;gap:6px;flex-wrap:wrap;"></div>
    </div><div class="si-desk-body"></div><div class="si-desk-msg" style="margin-top:8px;font-size:12px;color:#34d399;"></div>`;
    host.appendChild(sec);
    return sec;
  }

  // 1. Desktop Account Hub: Native Electron Partitions, 36-Account Audit, DeepSleep & Proxy Leak Guard
  async function mountAccountHubIsolation() {
    const sec = makeCard('siDeskIsolationCard', '#38bdf8', 'Isolated Electron Partitions, 36-Account Bulk Audit & DeepSleep', 'NATIVE DESKTOP ISOLATION · SING-BOX SIDECAR READY');
    const actions = sec.querySelector('.si-desk-actions');
    const body = sec.querySelector('.si-desk-body');
    const msgEl = sec.querySelector('.si-desk-msg');

    const btnStyle = 'padding:6px 10px;border-radius:8px;border:1px solid rgba(56,189,248,0.4);background:rgba(14,165,233,0.16);color:#e0f2fe;font-size:12px;font-weight:600;cursor:pointer;';
    actions.innerHTML = `
      <button type="button" id="siDeskQuickCreate" style="${btnStyle}">+ 1-Click Quick Create</button>
      <button type="button" id="siDeskAuditAll" style="${btnStyle}">Audit All (36)</button>
      <button type="button" id="siDeskDeepSleep" style="${btnStyle}">DeepSleep Sweep</button>
    `;

    async function renderProfiles() {
      const res = await ipcRenderer.invoke('list-isolated-profiles');
      const list = res?.profiles || [];
      body.innerHTML = `<div style="font-size:12px;color:#94a3b8;margin-bottom:10px;">${list.length} Isolated Profiles · ~${res?.ramSavedMb || 0} MB RAM Reclaimed · Native Partition Prefix: <code>persist:si-profile-*</code></div>
        <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:10px;">
          ${list.map((p) => `<div style="padding:10px;border-radius:10px;background:rgba(4,9,20,0.85);border:1px solid rgba(148,163,184,0.22);font-size:12px;">
            <div style="display:flex;justify-content:space-between;gap:6px;align-items:center;">
              <strong>@${esc(p.handle)}</strong>
              <span style="font-size:10px;padding:2px 6px;border-radius:999px;background:rgba(16,185,129,0.16);color:#34d399;">${esc(p.proxy?.countryCode || 'DIRECT')} · ${esc(p.sleepState)}</span>
            </div>
            <div style="color:#94a3b8;font-size:11px;margin:4px 0;">${esc(p.platform)} · <code>${esc(p.partitionId)}</code></div>
            <div style="display:flex;gap:6px;margin-top:6px;">
              ${p.sleepState === 'deep_sleep' ? `<button data-wake="${esc(p.id)}" style="${btnStyle}">Wake</button>` : ''}
              <button data-leak="${esc(p.id)}" style="${btnStyle}">Leak Guard</button>
            </div>
          </div>`).join('') || '<div style="color:#94a3b8;font-size:12px;">Click "+ 1-Click Quick Create" to provision your first isolated Electron profile.</div>'}
        </div>`;

      body.querySelectorAll('[data-wake]').forEach((b) => b.addEventListener('click', async () => {
        const r = await ipcRenderer.invoke('wake-isolated-profile', { profileId: b.dataset.wake, reason: 'desktop_manual' });
        msgEl.textContent = r?.success ? `Woke @${r.profile?.handle} cleanly.` : 'Wake failed.';
        renderProfiles();
      }));
      body.querySelectorAll('[data-leak]').forEach((b) => b.addEventListener('click', async () => {
        const r = await ipcRenderer.invoke('check-profile-leak-guard', { profileId: b.dataset.leak });
        msgEl.textContent = r?.leakGuard?.lastMessage || 'Leak Guard checked.';
        renderProfiles();
      }));
    }

    sec.querySelector('#siDeskQuickCreate').addEventListener('click', async () => {
      const r = await ipcRenderer.invoke('quick-create-isolated-profile', { platform: 'Instagram', countryCode: 'US' });
      msgEl.textContent = r?.success ? `Provisioned @${r.profile?.handle} (${r.profile?.partitionId}).` : (r?.error || 'Failed');
      renderProfiles();
    });
    sec.querySelector('#siDeskAuditAll').addEventListener('click', async () => {
      const r = await ipcRenderer.invoke('audit-all-isolated-profiles', { maxProfiles: 36 });
      msgEl.textContent = r?.summary ? `Audited ${r.summary.auditedCount} profile(s): ${r.summary.ok} OK, ${r.summary.warn} Warn, ${r.summary.fail} Fail.` : 'Audit complete.';
      renderProfiles();
    });
    sec.querySelector('#siDeskDeepSleep').addEventListener('click', async () => {
      const r = await ipcRenderer.invoke('run-deepsleep-sweep', { idleMinutes: 10, forceAllIdle: true });
      msgEl.textContent = `DeepSleep suspended ${r?.suspendedNow || 0} profile(s) — ~${r?.ramReclaimedMb || 0} MB reclaimed.`;
      renderProfiles();
    });

    await renderProfiles();
  }

  // 2. Desktop Engagement: Multi-Account Group Room & Account-Badged Approval Cards
  async function mountDesktopGroupRoom() {
    const sec = makeCard('siDeskGroupRoomCard', '#c084fc', 'Group Room (@mention Auto-Relay) & Account-Badged Approval Cards', 'MULTI-ACCOUNT ORCHESTRATION · LIVE HUMAN APPROVAL GATE');
    const body = sec.querySelector('.si-desk-body');
    const msgEl = sec.querySelector('.si-desk-msg');
    const btnStyle = 'padding:6px 10px;border-radius:8px;border:1px solid rgba(192,132,252,0.4);background:rgba(168,85,247,0.18);color:#f3e8ff;font-size:12px;font-weight:600;cursor:pointer;';

    async function renderRoom() {
      const [roomRes, apprRes] = await Promise.all([
        ipcRenderer.invoke('list-group-rooms'),
        ipcRenderer.invoke('list-approval-cards', { status: 'pending' }),
      ]);
      const room = roomRes?.rooms?.[0];
      const pending = apprRes?.approvals || [];

      body.innerHTML = `
        ${pending.length ? `<div style="margin-bottom:10px;display:flex;flex-direction:column;gap:6px;">
          ${pending.map((c) => `<div style="padding:10px;border-radius:10px;border:1px solid rgba(251,191,36,0.55);background:rgba(251,191,36,0.1);display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;font-size:12px;">
            <div><strong>@${esc(c.handle)}</strong> (${esc(c.platform)} · ${esc(c.proxyCountry)}) — ${esc(c.summary)}</div>
            <div style="display:flex;gap:6px;">
              <button data-allow="${esc(c.id)}" style="${btnStyle}">Allow</button>
              <button data-deny="${esc(c.id)}" style="${btnStyle}">Deny</button>
            </div>
          </div>`).join('')}
        </div>` : ''}
        <div style="max-height:200px;overflow-y:auto;padding:10px;border-radius:10px;background:rgba(4,9,20,0.8);border:1px solid rgba(148,163,184,0.2);font-size:12px;margin-bottom:8px;">
          ${(room?.messages || []).slice(-8).map((m) => `<div style="margin-bottom:6px;"><strong style="color:#7dd3fc;">@${esc(m.senderHandle)}</strong> <span style="color:#94a3b8;font-size:10px;">[${esc(m.senderPlatform)} · ${esc(m.proxyCountry)}]</span>: ${esc(m.text)}</div>`).join('')}
        </div>
        <div style="display:flex;gap:8px;">
          <input id="siDeskRoomInput" type="text" placeholder="Type @handle to auto-relay (e.g. @profile_1 publish launch post)..." style="flex:1;padding:8px;border-radius:8px;border:1px solid rgba(148,163,184,0.3);background:#040914;color:#f8fafc;font-size:12px;" />
          <button id="siDeskRoomSend" type="button" style="${btnStyle}">Send &amp; Relay</button>
        </div>`;

      body.querySelectorAll('[data-allow]').forEach((b) => b.addEventListener('click', async () => {
        await ipcRenderer.invoke('resolve-approval-card', { approvalId: b.dataset.allow, decision: 'allow' });
        msgEl.textContent = 'Approval granted.';
        renderRoom();
      }));
      body.querySelectorAll('[data-deny]').forEach((b) => b.addEventListener('click', async () => {
        await ipcRenderer.invoke('resolve-approval-card', { approvalId: b.dataset.deny, decision: 'deny' });
        msgEl.textContent = 'Approval denied.';
        renderRoom();
      }));
      body.querySelector('#siDeskRoomSend').addEventListener('click', async () => {
        const inp = body.querySelector('#siDeskRoomInput');
        if (!inp.value.trim()) return;
        const r = await ipcRenderer.invoke('post-group-room-message', { roomId: room?.id || 'room_command_hq', text: inp.value.trim() });
        msgEl.textContent = r?.createdApprovals?.length ? `Created ${r.createdApprovals.length} Account-Badged Approval Card(s).` : `Relayed to ${r?.relays?.length || 0} profile(s).`;
        renderRoom();
      });
    }
    await renderRoom();
  }

  // 3. Desktop Settings: AES-256-GCM Encrypted WebDAV Auto-Sync
  async function mountDesktopWebDav() {
    const sec = makeCard('siDeskWebDavCard', '#10b981', 'Encrypted WebDAV Auto-Sync (AES-256-GCM)', 'END-TO-END ENCRYPTED VAULT · USER-CONTROLLED SERVER');
    const body = sec.querySelector('.si-desk-body');
    const msgEl = sec.querySelector('.si-desk-msg');
    const inpStyle = 'padding:7px;border-radius:8px;border:1px solid rgba(148,163,184,0.3);background:#040914;color:#f8fafc;font-size:12px;width:100%;box-sizing:border-box;';
    const btnStyle = 'padding:6px 10px;border-radius:8px;border:1px solid rgba(16,185,129,0.45);background:rgba(16,185,129,0.16);color:#d1fae5;font-size:12px;font-weight:600;cursor:pointer;';

    const st = await ipcRenderer.invoke('webdav-encrypted-sync', { action: 'status' });
    body.innerHTML = `
      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(190px,1fr));gap:8px;margin-bottom:10px;">
        <input id="siDavUrl" type="url" value="${esc(st?.url || '')}" placeholder="https://cloud.yourdomain.com/dav" style="${inpStyle}" />
        <input id="siDavUser" type="text" value="${esc(st?.username || '')}" placeholder="WebDAV username" style="${inpStyle}" />
        <input id="siDavPass" type="password" placeholder="WebDAV password" style="${inpStyle}" />
        <input id="siDavSecret" type="password" placeholder="AES-256 passphrase (8+ chars)" style="${inpStyle}" />
      </div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;">
        <button id="siDavSave" type="button" style="${btnStyle}">Save Vault</button>
        <button id="siDavTest" type="button" style="${btnStyle}">Test Connection</button>
        <button id="siDavPush" type="button" style="${btnStyle}">Push Encrypted Backup</button>
        <button id="siDavPull" type="button" style="${btnStyle}">Pull &amp; Restore</button>
      </div>`;

    async function runDav(action) {
      try {
        const r = await ipcRenderer.invoke('webdav-encrypted-sync', {
          action,
          url: body.querySelector('#siDavUrl').value.trim(),
          username: body.querySelector('#siDavUser').value.trim(),
          password: body.querySelector('#siDavPass').value || undefined,
          passphrase: body.querySelector('#siDavSecret').value || undefined,
        });
        msgEl.textContent = r?.message || (r?.success ? `WebDAV ${action} succeeded.` : (r?.error || 'Failed'));
      } catch (e) {
        msgEl.textContent = e.message;
      }
    }
    body.querySelector('#siDavSave').addEventListener('click', () => runDav('save'));
    body.querySelector('#siDavTest').addEventListener('click', () => runDav('test'));
    body.querySelector('#siDavPush').addEventListener('click', () => runDav('push'));
    body.querySelector('#siDavPull').addEventListener('click', () => runDav('pull'));
  }

  const start = () => {
    if (page === 'account-hub.html') void mountAccountHubIsolation();
    else if (page === 'engagement.html') void mountDesktopGroupRoom();
    else if (page === 'settings.html') void mountDesktopWebDav();
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();
