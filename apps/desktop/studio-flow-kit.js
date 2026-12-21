/* Desktop SaaS flow panels for calendar, dashboard and settings. Non-blocking; local features keep working offline. */
(function () {
  'use strict';
  var page = (location.pathname.split(/[\\/]/).pop() || '').toLowerCase();
  var ipc = null;
  try { ipc = require('electron').ipcRenderer; } catch (e) { ipc = null; }

  function el(tag, style, text) {
    var n = document.createElement(tag);
    if (style) n.setAttribute('style', style);
    if (text !== undefined) n.textContent = text;
    return n;
  }
  var CARD = 'margin:14px 16px;padding:14px 16px;border-radius:14px;border:1px solid rgba(56,189,248,.28);background:#071124;color:#e2e8f0;font-family:Inter,Segoe UI,sans-serif;';
  var TILE = 'flex:1;min-width:120px;padding:10px 12px;border-radius:10px;border:1px solid #1e293b;background:#050a14;';
  var BTN = 'padding:5px 10px;border-radius:8px;border:1px solid #334155;background:#0f172a;color:#e2e8f0;font-size:11px;font-weight:600;cursor:pointer;text-decoration:none;';

  function banner(text) {
    return el('div', 'padding:8px 10px;border-radius:8px;border:1px solid rgba(251,191,36,.4);background:rgba(251,191,36,.08);color:#fde68a;font-size:12px;', text);
  }
  function tile(label, value, color) {
    var t = el('div', TILE);
    t.appendChild(el('div', 'font-size:11px;color:#94a3b8;', label));
    t.appendChild(el('div', 'font-size:22px;font-weight:800;color:' + (color || '#38bdf8') + ';', String(value)));
    return t;
  }
  function esc(s) { return String(s == null ? '' : s); }

  async function get(kind, params) {
    if (!ipc) return { ok: false, error: 'Desktop bridge unavailable' };
    try { return await ipc.invoke('siStudioFlow:get', kind, params || {}); }
    catch (e) { return { ok: false, offline: true, error: 'Local mode — cloud is unreachable' }; }
  }

  function mount(card) {
    var main = document.querySelector('main') || document.querySelector('.main-content') || document.querySelector('.content') || document.body;
    if (main === document.body) document.body.appendChild(card);
    else main.insertBefore(card, main.firstChild);
  }

  function header(title, sub) {
    var h = el('div', 'display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:10px;');
    var left = el('div');
    left.appendChild(el('div', 'font-size:10px;letter-spacing:.12em;text-transform:uppercase;color:#fbbf24;font-weight:700;', 'Social Imperialism Cloud'));
    left.appendChild(el('div', 'font-size:15px;font-weight:800;color:#fff;', title));
    if (sub) left.appendChild(el('div', 'font-size:11px;color:#94a3b8;', sub));
    h.appendChild(left);
    return h;
  }

  function localNotice(res) {
    if (res && res.ok) return null;
    if (res && (res.signedIn === false || res.offline)) return banner('Local mode — sign in to sync. Local features keep working.');
    return banner((res && res.error) || 'Cloud data unavailable right now.');
  }

  async function renderDashboard(card) {
    card.innerHTML = '';
    var head = header('Studio & Production Analytics', 'Cloud videos, publishing, performance and credits');
    var actions = el('div', 'display:flex;gap:6px;');
    var range = card.getAttribute('data-range') || '30d';
    ['7d', '30d', '90d'].forEach(function (r) {
      var b = el('button', BTN + (r === range ? 'border-color:#38bdf8;color:#7dd3fc;' : ''), r);
      b.type = 'button';
      b.onclick = function () { card.setAttribute('data-range', r); renderDashboard(card); };
      actions.appendChild(b);
    });
    var refresh = el('button', BTN, 'Refresh');
    refresh.type = 'button';
    refresh.onclick = function () { renderDashboard(card); };
    actions.appendChild(refresh);
    head.appendChild(actions);
    card.appendChild(head);
    var res = await get('analytics', { range: range });
    var note = localNotice(res);
    if (note) { card.appendChild(note); return; }
    var d = res.data || {};
    if (d.emptyState) {
      card.appendChild(el('div', 'font-size:12px;color:#cbd5e1;', d.emptyState.title + ' — ' + d.emptyState.message));
      return;
    }
    var prod = d.production || {}, pub = d.publishing || {}, perf = d.performance || {}, cr = d.credits || {};
    var row = el('div', 'display:flex;gap:8px;flex-wrap:wrap;');
    row.appendChild(tile('In editing', prod.editing || 0, '#fbbf24'));
    row.appendChild(tile('Ready', prod.ready || 0));
    row.appendChild(tile('Scheduled', (prod.scheduled || 0) + (pub.scheduled || 0), '#a78bfa'));
    row.appendChild(tile('Published', (prod.published || 0) + (pub.published || 0), '#34d399'));
    row.appendChild(tile('Views', (perf.totalViews || 0).toLocaleString()));
    row.appendChild(tile('Credits', cr.balance == null ? '—' : cr.balance.toLocaleString(), '#fcd34d'));
    card.appendChild(row);
    var tops = (perf.topFormats || []).slice(0, 3).map(function (f) { return f.format + ' (' + f.engagements + ')'; });
    if (tops.length) card.appendChild(el('div', 'margin-top:8px;font-size:11px;color:#94a3b8;', 'Top formats: ' + tops.join(', ')));
  }

  async function renderCalendar(card) {
    card.innerHTML = '';
    card.appendChild(header('Cloud Pipeline & Video Studio Overlay', 'Planned → Producing → Scheduled → Published (times in ' + (Intl.DateTimeFormat().resolvedOptions().timeZone || 'local') + ')'));
    var results = await Promise.all([get('plannerPosts', { status: 'all' }), get('videoProjects')]);
    var note = localNotice(results[0]);
    if (note) { card.appendChild(note); return; }
    var posts = (results[0].data && results[0].data.posts) || [];
    var videos = (results[1].ok && results[1].data && results[1].data.projects) || [];
    var stages = { Planned: 0, Producing: 0, Scheduled: 0, Published: 0 };
    posts.forEach(function (p) {
      if (p.status === 'published') stages.Published++;
      else if (p.status === 'scheduled' || p.status === 'publishing') stages.Scheduled++;
      else if (p.videoProjectId || (p.meta && p.meta.videoProjectId)) stages.Producing++;
      else stages.Planned++;
    });
    var row = el('div', 'display:flex;gap:8px;flex-wrap:wrap;');
    Object.keys(stages).forEach(function (k) { row.appendChild(tile(k, stages[k])); });
    row.appendChild(tile('Video projects', videos.length, '#a78bfa'));
    card.appendChild(row);
    if (videos.length) {
      var list = el('div', 'margin-top:8px;display:flex;gap:6px;flex-wrap:wrap;');
      videos.slice(0, 8).forEach(function (v) {
        var a = el('a', BTN, esc(v.title) + ' · ' + esc(v.pipelineStatus));
        a.href = 'video-studio.html?projectId=' + encodeURIComponent(v.id);
        list.appendChild(a);
      });
      card.appendChild(list);
    }
    var hint = el('div', 'margin-top:8px;font-size:11px;color:#94a3b8;', 'Produce Video, AI plans, reschedule and Publish Now are available in the web calendar. ');
    card.appendChild(hint);
  }

  async function renderSettings(card) {
    card.innerHTML = '';
    card.appendChild(header('Imperial Studio CLI, Credits & Studio Defaults', 'Synced from your Social Imperialism workspace'));
    var results = await Promise.all([get('credits'), get('studioSettings'), get('cliInfo')]);
    var note = localNotice(results[0]);
    if (note) card.appendChild(note);
    var row = el('div', 'display:flex;gap:8px;flex-wrap:wrap;');
    if (results[0].ok) {
      var c = results[0].data || {};
      row.appendChild(tile('Credit balance', (c.balance || 0).toLocaleString() + ' cr', '#fcd34d'));
      row.appendChild(tile('Plan', c.plan || '—', '#a78bfa'));
    }
    if (results[2].ok) {
      var cli = results[2].data || {};
      row.appendChild(tile('Imperial Studio CLI commands', cli.commandCount || 0));
    }
    if (results[1].ok) {
      var s = (results[1].data && results[1].data.settings) || {};
      var vd = s.videoDefaults || {};
      row.appendChild(tile('Default aspect', vd.aspectRatio || '9:16', '#34d399'));
      row.appendChild(tile('Dictionary terms', ((s.transcriptionDictionary || []).length) + '/50', '#34d399'));
      row.appendChild(tile('Timezone', s.timezone || '—', '#7dd3fc'));
    }
    card.appendChild(row);
    if (results[1].ok) {
      var bc = ((results[1].data && results[1].data.settings) || {}).brandContext || {};
      if (bc.brandName) card.appendChild(el('div', 'margin-top:8px;font-size:11px;color:#94a3b8;', 'Brand Context: ' + bc.brandName + (bc.voiceTone ? ' · ' + bc.voiceTone : '')));
    }
    if (results[2].ok && results[2].data && results[2].data.cli) {
      card.appendChild(el('div', 'margin-top:6px;font-size:11px;color:#94a3b8;', 'Run: ' + (results[2].data.cli.entrypoint || 'node packages/cli/bin/si.js') + ' commands'));
    }
  }

  function init() {
    if (document.getElementById('si-studio-flow-card')) return;
    var card = el('section', CARD);
    card.id = 'si-studio-flow-card';
    mount(card);
    if (page === 'calendar.html') renderCalendar(card);
    else if (page === 'settings.html') renderSettings(card);
    else renderDashboard(card);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
