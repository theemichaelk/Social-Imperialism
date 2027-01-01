/* Desktop SaaS flow panels across all 7 workspace surfaces + calendar. Non-blocking; local features keep working offline. */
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
  var BTN = 'padding:5px 10px;border-radius:8px;border:1px solid #334155;background:#0f172a;color:#e2e8f0;font-size:11px;font-weight:600;cursor:pointer;text-decoration:none;display:inline-block;';
  var PILL = 'padding:4px 10px;border-radius:999px;border:1px solid rgba(251,191,36,.45);background:rgba(251,191,36,.12);color:#fde68a;font-size:11px;font-weight:800;';

  function banner(text) {
    return el('div', 'padding:8px 10px;border-radius:8px;border:1px solid rgba(251,191,36,.4);background:rgba(251,191,36,.08);color:#fde68a;font-size:12px;', text);
  }
  function tile(label, value, color) {
    var t = el('div', TILE);
    t.appendChild(el('div', 'font-size:11px;color:#94a3b8;', label));
    t.appendChild(el('div', 'font-size:20px;font-weight:800;color:' + (color || '#38bdf8') + ';', String(value)));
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

  function header(title, sub, balance) {
    var h = el('div', 'display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:10px;');
    var left = el('div');
    left.appendChild(el('div', 'font-size:10px;letter-spacing:.12em;text-transform:uppercase;color:#fbbf24;font-weight:700;', 'Social Imperialism Cloud'));
    left.appendChild(el('div', 'font-size:15px;font-weight:800;color:#fff;', title));
    if (sub) left.appendChild(el('div', 'font-size:11px;color:#94a3b8;', sub));
    h.appendChild(left);
    if (balance !== undefined && balance !== null) {
      h.appendChild(el('span', PILL, Number(balance).toLocaleString() + ' cr'));
    }
    return h;
  }

  function navRow(links) {
    var row = el('div', 'margin-top:10px;display:flex;gap:6px;flex-wrap:wrap;');
    links.forEach(function (l) {
      var a = el('a', BTN, l.label);
      a.href = l.href;
      row.appendChild(a);
    });
    return row;
  }

  function localNotice(res) {
    if (res && res.ok) return null;
    if (res && (res.signedIn === false || res.offline)) return banner('Local mode — sign in to sync. Local features keep working.');
    return banner((res && res.error) || 'Cloud data unavailable right now.');
  }

  async function renderDashboard(card) {
    card.innerHTML = '';
    var range = card.getAttribute('data-range') || '30d';
    var results = await Promise.all([get('analytics', { range: range }), get('credits')]);
    var crBal = results[1].ok && results[1].data ? results[1].data.balance : null;
    var head = header('Command Home & Growth Insights', 'Cloud videos, publishing, performance, goals and credits', crBal);
    var actions = el('div', 'display:flex;gap:6px;');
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
    var note = localNotice(results[0]);
    if (note) { card.appendChild(note); return; }
    var d = results[0].data || {};
    var prod = d.production || {}, pub = d.publishing || {}, perf = d.performance || {}, cr = d.credits || {};
    var row = el('div', 'display:flex;gap:8px;flex-wrap:wrap;');
    row.appendChild(tile('In editing', prod.editing || 0, '#fbbf24'));
    row.appendChild(tile('Ready', prod.ready || 0));
    row.appendChild(tile('Scheduled', (prod.scheduled || 0) + (pub.scheduled || 0), '#a78bfa'));
    row.appendChild(tile('Published', (prod.published || 0) + (pub.published || 0), '#34d399'));
    row.appendChild(tile('Views', (perf.totalViews || 0).toLocaleString()));
    row.appendChild(tile('Credits', cr.balance == null ? '—' : cr.balance.toLocaleString() + ' cr', '#fcd34d'));
    card.appendChild(row);
    card.appendChild(navRow([
      { label: 'Content Hub (Posts & Quick Prompt)', href: 'content-hub.html' },
      { label: 'Design Studio (AI Wizard)', href: 'design-studio.html' },
      { label: 'Video Studio & Genre Director', href: 'video-studio.html' },
      { label: 'Inbox & Commander', href: 'history.html' },
      { label: 'Content Library', href: 'content-library.html' },
    ]));
  }

  async function renderContentHub(card) {
    card.innerHTML = '';
    var results = await Promise.all([get('plannerPosts', { status: 'all' }), get('credits')]);
    var crBal = results[1].ok && results[1].data ? results[1].data.balance : null;
    card.appendChild(header('Posts Board, Quick Prompt & AI Campaign Wizard', 'Synced cloud posts across Draft, Scheduled & Published', crBal));
    var note = localNotice(results[0]);
    if (note) { card.appendChild(note); return; }
    var posts = (results[0].data && results[0].data.posts) || [];
    var draft = 0, scheduled = 0, published = 0;
    posts.forEach(function (p) {
      if (p.status === 'published') published++;
      else if (p.status === 'scheduled' || p.status === 'publishing') scheduled++;
      else draft++;
    });
    var row = el('div', 'display:flex;gap:8px;flex-wrap:wrap;');
    row.appendChild(tile('Drafts', draft, '#fbbf24'));
    row.appendChild(tile('Scheduled', scheduled, '#a78bfa'));
    row.appendChild(tile('Published', published, '#34d399'));
    card.appendChild(row);
    card.appendChild(navRow([
      { label: 'Open Video Studio', href: 'video-studio.html' },
      { label: 'Open Design Studio', href: 'design-studio.html' },
      { label: 'Open Library', href: 'content-library.html' },
    ]));
  }

  async function renderDesignStudio(card) {
    card.innerHTML = '';
    var results = await Promise.all([get('credits'), get('libraryTopics')]);
    var crBal = results[0].ok && results[0].data ? results[0].data.balance : null;
    card.appendChild(header('Design Studio & AI Campaign Wizard Sync', 'Brand layouts, visual kits, and freeform canvas handoffs', crBal));
    var note = localNotice(results[0]);
    if (note) { card.appendChild(note); return; }
    var topics = (results[1].ok && results[1].data && results[1].data.topics) || [];
    var row = el('div', 'display:flex;gap:8px;flex-wrap:wrap;');
    row.appendChild(tile('Active Topic Pillars', topics.length, '#38bdf8'));
    row.appendChild(tile('Credits Available', crBal == null ? '—' : Number(crBal).toLocaleString() + ' cr', '#fcd34d'));
    card.appendChild(row);
    card.appendChild(navRow([
      { label: 'Content Hub', href: 'content-hub.html' },
      { label: 'Content Library', href: 'content-library.html' },
    ]));
  }

  async function renderVideoStudio(card) {
    card.innerHTML = '';
    var results = await Promise.all([get('videoBlueprints'), get('videoProjects'), get('credits')]);
    var crBal = results[2].ok && results[2].data ? results[2].data.balance : null;
    card.appendChild(header('Genre Director, Zero-Cost Media Router & Timeline NLE', '8 Genre Blueprints, 7-Platform Video Linter & AI SEO Publishing Kit', crBal));
    var note = localNotice(results[0]);
    if (note) { card.appendChild(note); return; }
    var bps = (results[0].data && results[0].data.blueprints) || [];
    var videos = (results[1].ok && results[1].data && results[1].data.projects) || [];
    var row = el('div', 'display:flex;gap:8px;flex-wrap:wrap;');
    row.appendChild(tile('Genre Blueprints', bps.length, '#38bdf8'));
    row.appendChild(tile('Cloud Video Projects', videos.length, '#a78bfa'));
    row.appendChild(tile('Credits', crBal == null ? '—' : Number(crBal).toLocaleString() + ' cr', '#fcd34d'));
    card.appendChild(row);
  }

  async function renderHistory(card) {
    card.innerHTML = '';
    var results = await Promise.all([get('inboxThreads', { status: 'all' }), get('commanderThreads'), get('credits')]);
    var crBal = results[2].ok && results[2].data ? results[2].data.balance : null;
    card.appendChild(header('Unified Inbox & Reviews + Imperial Commander', 'DMs, comments, mentions, 1–5★ reviews, and strategy threads', crBal));
    var note = localNotice(results[0]);
    if (note) { card.appendChild(note); return; }
    var threads = (results[0].data && results[0].data.threads) || [];
    var reviews = (results[0].data && results[0].data.reviewSummary) || { totalReviews: 0, averageRating: null };
    var cmdThreads = (results[1].ok && results[1].data && results[1].data.threads) || [];
    var row = el('div', 'display:flex;gap:8px;flex-wrap:wrap;');
    row.appendChild(tile('Inbox Threads', threads.length, '#38bdf8'));
    row.appendChild(tile('Reviews', reviews.totalReviews || 0, '#fbbf24'));
    row.appendChild(tile('Avg Rating', reviews.averageRating == null ? '—' : reviews.averageRating + ' ★', '#34d399'));
    row.appendChild(tile('Commander Threads', cmdThreads.length, '#a78bfa'));
    card.appendChild(row);
  }

  async function renderLibrary(card) {
    card.innerHTML = '';
    var results = await Promise.all([get('libraryTopics'), get('libraryBrandDocs'), get('credits')]);
    var crBal = results[2].ok && results[2].data ? results[2].data.balance : null;
    card.appendChild(header('Content Library — Topic Pillars & Brand Docs', 'Grounded context powering Quick Prompt, AI Wizard & Imperial Commander', crBal));
    var note = localNotice(results[0]);
    if (note) { card.appendChild(note); return; }
    var topics = (results[0].data && results[0].data.topics) || [];
    var docs = (results[1].ok && results[1].data && results[1].data.documents) || [];
    var row = el('div', 'display:flex;gap:8px;flex-wrap:wrap;');
    row.appendChild(tile('Topic Pillars', topics.length, '#38bdf8'));
    row.appendChild(tile('Brand Docs', docs.length, '#34d399'));
    card.appendChild(row);
  }

  async function renderCalendar(card) {
    card.innerHTML = '';
    var results = await Promise.all([get('plannerPosts', { status: 'all' }), get('videoProjects'), get('credits')]);
    var crBal = results[2].ok && results[2].data ? results[2].data.balance : null;
    card.appendChild(header('Cloud Pipeline & Video Studio Overlay', 'Planned → Producing → Scheduled → Published (times in ' + (Intl.DateTimeFormat().resolvedOptions().timeZone || 'local') + ')', crBal));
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
  }

  async function renderSettings(card) {
    card.innerHTML = '';
    var results = await Promise.all([get('credits'), get('studioSettings'), get('governance'), get('cliInfo')]);
    var crBal = results[0].ok && results[0].data ? results[0].data.balance : null;
    card.appendChild(header('Governance, Brand Memory, Credits & Studio Defaults', 'Synced from your Social Imperialism workspace', crBal));
    var note = localNotice(results[0]);
    if (note) card.appendChild(note);
    var row = el('div', 'display:flex;gap:8px;flex-wrap:wrap;');
    if (results[0].ok) {
      var c = results[0].data || {};
      row.appendChild(tile('Credit balance', (c.balance || 0).toLocaleString() + ' cr', '#fcd34d'));
      row.appendChild(tile('Plan', c.plan || '—', '#a78bfa'));
    }
    if (results[2].ok) {
      var g = results[2].data || {};
      row.appendChild(tile('Channel Sets', (g.channelSets || []).length, '#38bdf8'));
      row.appendChild(tile('Schedule Slots', (g.scheduleSlots || []).length, '#34d399'));
      row.appendChild(tile('Memory Rules', (g.brandMemoryRules || []).length, '#fbbf24'));
    }
    if (results[3].ok) {
      var cli = results[3].data || {};
      row.appendChild(tile('CLI Commands', cli.commandCount || 0));
    }
    card.appendChild(row);
  }

  function init() {
    if (document.getElementById('si-studio-flow-card')) return;
    var card = el('section', CARD);
    card.id = 'si-studio-flow-card';
    mount(card);
    if (page === 'calendar.html') renderCalendar(card);
    else if (page === 'settings.html') renderSettings(card);
    else if (page === 'content-hub.html') renderContentHub(card);
    else if (page === 'design-studio.html') renderDesignStudio(card);
    else if (page === 'video-studio.html') renderVideoStudio(card);
    else if (page === 'history.html') renderHistory(card);
    else if (page === 'content-library.html') renderLibrary(card);
    else renderDashboard(card);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
