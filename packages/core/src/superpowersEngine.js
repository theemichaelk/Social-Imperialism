/**
 * Social Imperialism — Superpowers Engine
 * Brings Superpowers methodology directly into the SaaS:
 *  1. Guided Campaign Brainstormer -> Blueprint -> Bite-Sized Execution Plan
 *  2. Side-by-Side Visual Layout Option Picker (3 creative directions)
 *  3. One-Click Campaign Health Diagnostics (evidence-backed stumbles & next moves)
 *  4. 4-Phase Root-Cause Self-Heal Diagnosis (grounded in THEE_MICHAEL Self-Heal Memory)
 */
const {
  buildBrandMemoryContext,
  findSimilarSelfHealFixes,
  recordSelfHealMemory,
  upsertRecords,
  brandNamespace,
  getPineconeStatus,
  isPineconeConfigured,
} = require('./pineconeMemory');
const { appendFixJournal, getJournal } = require('./selfHealJournal');

function safeParse(store, key, fallback) {
  try {
    const raw = store.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function getActiveBrand(store) {
  const activeId = store.getItem('activeCampaignId') || 'default';
  const campaigns = safeParse(store, 'campaigns', []);
  const camp = Array.isArray(campaigns)
    ? (campaigns.find((c) => c.id === activeId) || campaigns[0] || {})
    : {};
  return { activeId, camp };
}

function blueprintStorageKey(activeId) {
  return `superpowersBlueprint_${activeId || 'default'}`;
}

function extractJsonBlock(text) {
  const raw = String(text || '').trim();
  const fenced = raw.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1].trim() : raw;
  const start = candidate.indexOf('{');
  const end = candidate.lastIndexOf('}');
  if (start >= 0 && end > start) {
    try {
      return JSON.parse(candidate.slice(start, end + 1));
    } catch { /* fall through */ }
  }
  return null;
}

function fallbackBlueprint(camp, input = {}) {
  const brand = input.brandName || camp.brandName || 'Your Brand';
  const goal = input.goal || 'Grow qualified leads and brand authority';
  const audience = input.audience || camp.audience || 'Decision makers and buyers in your niche';
  const offer = input.offer || camp.description || `${brand}'s core solution`;
  const tone = input.tone || camp.tone || 'Confident, helpful, plain-English';
  const platforms = Array.isArray(input.platforms) && input.platforms.length
    ? input.platforms
    : ['LinkedIn', 'Twitter', 'Reddit', 'Instagram'];

  return {
    title: `${brand} Growth Blueprint`,
    summary: `Position ${brand} as the go-to authority for ${audience} with a repeatable daily discovery, content, and verified engagement loop focused on: ${goal}.`,
    positioning: `${brand} helps ${audience} achieve faster results through ${offer}.`,
    tone,
    platforms,
    pillars: [
      { name: 'Proof & Real Results', angle: 'Share concrete before/after stories, numbers, and behind-the-scenes wins.' },
      { name: 'Helpful Answers', angle: 'Answer high-intent buyer questions directly on Reddit, Quora, and LinkedIn.' },
      { name: 'Clear Product Value', angle: 'Show how the offer removes daily friction in 60 seconds or less.' },
    ],
    replyVoice: `Speak like a sharp, helpful insider representing ${brand}. Lead with genuine value, keep tone ${tone.toLowerCase()}, and mention ${brand} naturally only when relevant.`,
    steps: [
      { day: 'Day 1', title: 'Lock in Brand Voice & Memory', action: 'Confirm brand description, tone, and sync Content Library to Imperial Smart Memory.', href: '/content-library', done: false },
      { day: 'Day 2', title: 'Track 5 High-Intent Keywords', action: 'Add buyer-intent keywords across your top platforms in Keywords.', href: '/keywords', done: false },
      { day: 'Day 3', title: 'Connect & Verify Social Accounts', action: 'Link accounts in Account Hub and verify live publishing health.', href: '/account-hub', done: false },
      { day: 'Day 4', title: 'Pick Visual Creative Direction', action: 'Choose your winning visual layout style in Design Studio.', href: '/design-studio', done: false },
      { day: 'Day 5', title: 'Draft & Freshness-Check 3 Posts', action: 'Create 3 pillar posts in Content Hub and run Check Freshness before scheduling.', href: '/content-hub', done: false },
      { day: 'Day 6', title: 'Schedule Runway & Auto-Rules', action: 'Queue a full week on Calendar and enable Be-First keyword monitoring.', href: '/calendar', done: false },
      { day: 'Day 7', title: 'Review AI Replies & Diagnose Health', action: 'Approve top AI replies and run Campaign Diagnostics to double down on winners.', href: '/campaign-manager', done: false },
    ],
  };
}

async function runCampaignBrainstorm({ store, keys, generateAI, payload = {} }) {
  const { activeId, camp } = getActiveBrand(store);
  const mode = payload.mode || 'blueprint';
  const brand = payload.brandName || camp.brandName || 'Your Brand';
  const goal = String(payload.goal || '').trim();
  const offer = String(payload.offer || camp.description || '').trim();
  const audience = String(payload.audience || camp.audience || '').trim();
  const tone = String(payload.tone || camp.tone || 'Professional & approachable').trim();
  const platforms = Array.isArray(payload.platforms) && payload.platforms.length
    ? payload.platforms
    : ['LinkedIn', 'Twitter', 'Reddit', 'Instagram'];

  if (mode === 'questions') {
    return {
      success: true,
      mode: 'questions',
      brand,
      questions: [
        {
          id: 'goal',
          prompt: `What single outcome matters most for ${brand} over the next 30 days?`,
          placeholder: 'e.g. Book 20 agency demos, drive affiliate clicks, grow newsletter signups',
          current: goal,
        },
        {
          id: 'audience',
          prompt: 'Who are you trying to reach, and what frustrates them most right now?',
          placeholder: 'e.g. Busy small-business owners tired of posting manually every day',
          current: audience,
        },
        {
          id: 'offer',
          prompt: 'What makes your product or service the easiest yes for them?',
          placeholder: 'e.g. All-in-one automation that drafts on-brand replies and schedules a whole week in 10 minutes',
          current: offer,
        },
      ],
    };
  }

  let memoryCtx = '';
  if (isPineconeConfigured(keys)) {
    memoryCtx = await Promise.race([
      buildBrandMemoryContext(keys, activeId, `${brand} ${goal} ${offer} ${audience}`, { topK: 5, topN: 3 }),
      new Promise((r) => setTimeout(() => r(''), 3500)),
    ]);
  }

  let blueprint = fallbackBlueprint(camp, { brandName: brand, goal, offer, audience, tone, platforms });

  if (generateAI) {
    try {
      const prompt = `You are the Social Imperialism Superpowers Campaign Strategist.
Create a crisp, practical, plain-English Campaign Blueprint and 7-day bite-sized execution plan.
Brand: ${brand}
Website: ${camp.domain || 'n/a'}
Goal: ${goal || 'Grow qualified leads and visibility'}
Audience: ${audience || 'Target buyers'}
Offer: ${offer || 'Core brand offering'}
Tone: ${tone}
Platforms: ${platforms.join(', ')}${memoryCtx}

Return ONLY valid JSON matching this exact shape:
{
  "title": "short title",
  "summary": "2-sentence plain-English executive summary",
  "positioning": "1-sentence clear value promise",
  "pillars": [{"name": "string", "angle": "string"}],
  "replyVoice": "short voice guidance for AI Replies",
  "steps": [{"day": "Day 1", "title": "string", "action": "string", "href": "/keywords|/content-hub|/design-studio|/calendar|/rules|/account-hub|/content-library|/campaign-manager"}]
}`;
      const raw = await Promise.race([
        generateAI(prompt),
        new Promise((_, rej) => setTimeout(() => rej(new Error('AI timeout')), 20000)),
      ]);
      const parsed = extractJsonBlock(raw);
      if (parsed && parsed.title && Array.isArray(parsed.steps) && parsed.steps.length >= 3) {
        blueprint = {
          ...blueprint,
          title: String(parsed.title),
          summary: String(parsed.summary || blueprint.summary),
          positioning: String(parsed.positioning || blueprint.positioning),
          pillars: Array.isArray(parsed.pillars) && parsed.pillars.length ? parsed.pillars.slice(0, 4) : blueprint.pillars,
          replyVoice: String(parsed.replyVoice || blueprint.replyVoice),
          steps: parsed.steps.slice(0, 7).map((s, idx) => ({
            day: s.day || `Day ${idx + 1}`,
            title: String(s.title || `Step ${idx + 1}`),
            action: String(s.action || ''),
            href: String(s.href || '/dashboard').startsWith('/') ? String(s.href) : '/dashboard',
            done: false,
          })),
        };
      }
    } catch { /* fallback blueprint already ready */ }
  }

  const saved = {
    ...blueprint,
    brand,
    goal: goal || 'Grow qualified leads and brand authority',
    audience: audience || camp.audience || '',
    offer: offer || camp.description || '',
    createdAt: new Date().toISOString(),
  };

  store.setItem(blueprintStorageKey(activeId), JSON.stringify(saved));

  // Sync blueprint into brand's private Pinecone namespace (non-blocking)
  if (isPineconeConfigured(keys)) {
    upsertRecords(keys, brandNamespace(activeId), [{
      _id: `blueprint_${activeId}`,
      chunk_text: `${saved.title} — ${saved.summary} | Positioning: ${saved.positioning} | Reply Voice: ${saved.replyVoice} | Pillars: ${(saved.pillars || []).map((p) => `${p.name}: ${p.angle}`).join('; ')}`,
      category: 'brand',
      title: saved.title,
      sourceId: activeId,
    }]).catch(() => {});
  }

  return { success: true, mode: 'blueprint', blueprint: saved };
}

function getSavedBlueprint(store) {
  const { activeId } = getActiveBrand(store);
  const blueprint = safeParse(store, blueprintStorageKey(activeId), null);
  return { success: true, blueprint };
}

async function generateVisualLayoutOptions({ store, keys, generateAI, payload = {} }) {
  const { activeId, camp } = getActiveBrand(store);
  const brand = payload.brandName || camp.brandName || 'Your Brand';
  const topic = String(payload.topic || payload.prompt || `Why ${brand} saves hours every week`).trim();
  const cta = String(payload.cta || `Learn more at ${camp.domain || 'our site'}`).trim();
  const aspect = String(payload.aspect || '1:1');

  const presets = [
    {
      id: 'opt_authority',
      styleName: 'Executive Data Authority',
      bestFor: 'LinkedIn & B2B Decision Makers',
      accent: '#38bdf8',
      bgGradient: 'linear-gradient(135deg, #061326 0%, #0f2942 55%, #020617 100%)',
      badge: 'DATA-LED',
      headline: `${brand}: Turn Hours of Manual Work Into Minutes`,
      subheadline: `A cleaner, measurable system built around ${topic.slice(0, 80)}.`,
      caption: `Most teams still do ${topic} the slow way.\n\nHere is how ${brand} simplifies it into one repeatable dashboard workflow:\n• Clear visibility at a glance\n• Consistent on-brand messaging\n• Measurable weekly growth\n\n${cta}`,
      cta,
      aspect,
    },
    {
      id: 'opt_kinetic',
      styleName: 'Bold Kinetic Hook',
      bestFor: 'Instagram, Reels & X Scroll-Stopper',
      accent: '#a855f7',
      bgGradient: 'linear-gradient(135deg, #1b0b33 0%, #31105c 50%, #090d1f 100%)',
      badge: 'HIGH CONTRAST',
      headline: `Stop Guessing. Start Scaling ${topic.slice(0, 42)}.`,
      subheadline: `Built for fast-moving founders who want results without busywork.`,
      caption: `Hot take: consistency beats perfection every single time.\n\nWhen you automate ${topic} with ${brand}, you show up every day while focusing on your real business.\n\n${cta}`,
      cta,
      aspect,
    },
    {
      id: 'opt_editorial',
      styleName: 'Clean Editorial Story',
      bestFor: 'Carousels, Founder Stories & Trust Building',
      accent: '#10b981',
      bgGradient: 'linear-gradient(135deg, #05231b 0%, #0d3b2e 55%, #061214 100%)',
      badge: 'STORYTELLING',
      headline: `How Real Teams Win With ${topic.slice(0, 45)}`,
      subheadline: `Three practical lessons you can apply this week.`,
      caption: `We studied what separates growing brands from quiet ones on social media:\n\n1. They answer real customer questions fast.\n2. They stay on-brand without sounding robotic.\n3. They verify every campaign step.\n\nSee how ${brand} makes this effortless — ${cta}`,
      cta,
      aspect,
    },
  ];

  if (generateAI) {
    try {
      let memoryCtx = '';
      if (isPineconeConfigured(keys)) {
        memoryCtx = await Promise.race([
          buildBrandMemoryContext(keys, activeId, topic, { topK: 4, topN: 2 }),
          new Promise((r) => setTimeout(() => r(''), 3000)),
        ]);
      }
      const prompt = `Create 3 distinct social media visual post directions for "${brand}" about: "${topic}".
CTA: "${cta}". Aspect: ${aspect}.${memoryCtx}
Return ONLY valid JSON:
{"options":[{"headline":"short punchy headline max 8 words","subheadline":"1 crisp sentence","caption":"engaging social post caption 3-4 lines"}]}
Give exactly 3 distinct creative angles: (1) Data Authority, (2) Bold Hook, (3) Practical Story.`;
      const raw = await Promise.race([
        generateAI(prompt),
        new Promise((_, rej) => setTimeout(() => rej(new Error('AI timeout')), 15000)),
      ]);
      const parsed = extractJsonBlock(raw);
      if (Array.isArray(parsed?.options) && parsed.options.length >= 3) {
        parsed.options.slice(0, 3).forEach((o, i) => {
          if (o?.headline) presets[i].headline = String(o.headline).slice(0, 110);
          if (o?.subheadline) presets[i].subheadline = String(o.subheadline).slice(0, 180);
          if (o?.caption) presets[i].caption = String(o.caption).slice(0, 900);
        });
      }
    } catch { /* fallback presets are already complete */ }
  }

  return {
    success: true,
    topic,
    aspect,
    brand,
    options: presets,
    generatedAt: new Date().toISOString(),
  };
}

async function diagnoseCampaignHealth({ store, keys }) {
  const { activeId, camp } = getActiveBrand(store);
  const keywords = safeParse(store, 'keywords', []);
  const activeKw = Array.isArray(keywords)
    ? keywords.filter((k) => !k.campaignId || k.campaignId === activeId)
    : [];
  const linked = safeParse(store, `linkedAccounts_${activeId}`, []);
  const scheduled = safeParse(store, 'scheduled_posts', []);
  const upcomingScheduled = (Array.isArray(scheduled) ? scheduled : []).filter(
    (p) => p && String(p.status || 'scheduled').toLowerCase() === 'scheduled',
  );
  const replies = safeParse(store, 'aiRepliesHistory', []);
  const pendingReplies = (Array.isArray(replies) ? replies : []).filter(
    (r) => r && String(r.status || '').toLowerCase() === 'draft',
  );
  const library = safeParse(store, `contentLibrary_${activeId}`, null) || safeParse(store, 'contentLibrary', []);
  const libAssets = Array.isArray(library) ? library : (Array.isArray(library?.assets) ? library.assets : []);
  const vault = safeParse(store, `promptVault_${activeId}`, null) || safeParse(store, 'promptVault', []);
  const vaultItems = Array.isArray(vault) ? vault : [];
  const workerRunning = store.getItem('workerRunningFlag') === 'true';
  const blueprint = safeParse(store, blueprintStorageKey(activeId), null);
  const journal = getJournal(store);
  const unresolvedErrors = journal.filter((j) => j.kind === 'error' && !j.resolved);

  let pineconeStatus = { configured: false, brandRecords: 0, indexReady: false };
  try {
    pineconeStatus = await Promise.race([
      getPineconeStatus(keys, activeId),
      new Promise((r) => setTimeout(() => r(pineconeStatus), 4000)),
    ]);
  } catch { /* optional */ }

  const checks = [];
  const stumbles = [];
  let score = 0;

  // 1. Brand profile (15 pts)
  const brandComplete = Boolean(camp?.brandName && (camp?.description || camp?.domain));
  if (brandComplete) {
    score += 15;
    checks.push({ id: 'brand', label: 'Brand Profile', status: 'ok', detail: `${camp.brandName}${camp.domain ? ` (${camp.domain})` : ''}` });
  } else {
    score += camp?.brandName ? 7 : 0;
    checks.push({ id: 'brand', label: 'Brand Profile', status: 'warn', detail: 'Missing website or brand description' });
    stumbles.push({
      severity: 'high',
      area: 'Brand Setup',
      finding: 'Your brand profile is missing a website or description, which limits how tailored AI replies and posts can be.',
      fix: 'Complete your Brand Voice & website details in Brand or Setup Wizard.',
      href: '/onboarding',
    });
  }

  // 2. Keywords (15 pts)
  if (activeKw.length >= 5) {
    score += 15;
    checks.push({ id: 'keywords', label: 'Monitored Keywords', status: 'ok', detail: `${activeKw.length} active keywords` });
  } else if (activeKw.length > 0) {
    score += 8;
    checks.push({ id: 'keywords', label: 'Monitored Keywords', status: 'warn', detail: `Only ${activeKw.length} keyword(s) tracked` });
    stumbles.push({
      severity: 'medium',
      area: 'Discovery',
      finding: `You are only tracking ${activeKw.length} keyword(s), so post discovery will find fewer conversations.`,
      fix: 'Add at least 5 buyer-intent keywords in Keywords.',
      href: '/keywords',
    });
  } else {
    checks.push({ id: 'keywords', label: 'Monitored Keywords', status: 'missing', detail: '0 keywords tracked' });
    stumbles.push({
      severity: 'high',
      area: 'Discovery',
      finding: 'No keywords are tracked yet — Browse Posts and Auto-Rules have nothing to monitor.',
      fix: 'Open Keywords and generate 5–8 keywords for your brand.',
      href: '/keywords',
    });
  }

  // 3. Connected social accounts (15 pts)
  if (Array.isArray(linked) && linked.length > 0) {
    score += 15;
    checks.push({ id: 'accounts', label: 'Connected Accounts', status: 'ok', detail: `${linked.length} account(s) linked` });
  } else {
    checks.push({ id: 'accounts', label: 'Connected Accounts', status: 'missing', detail: '0 accounts connected' });
    stumbles.push({
      severity: 'high',
      area: 'Publishing',
      finding: 'No social accounts are linked yet, so scheduled posts cannot publish live.',
      fix: 'Connect at least one social account in Account Hub.',
      href: '/account-hub',
    });
  }

  // 4. Content Calendar runway (15 pts)
  if (upcomingScheduled.length >= 3) {
    score += 15;
    checks.push({ id: 'calendar', label: 'Scheduled Runway', status: 'ok', detail: `${upcomingScheduled.length} posts queued` });
  } else if (upcomingScheduled.length > 0) {
    score += 8;
    checks.push({ id: 'calendar', label: 'Scheduled Runway', status: 'warn', detail: `${upcomingScheduled.length} post(s) queued` });
    stumbles.push({
      severity: 'low',
      area: 'Consistency',
      finding: `Only ${upcomingScheduled.length} upcoming post(s) scheduled on your Calendar.`,
      fix: 'Draft and schedule 3+ posts in Content Hub to build a full week of runway.',
      href: '/content-hub',
    });
  } else {
    checks.push({ id: 'calendar', label: 'Scheduled Runway', status: 'warn', detail: 'No upcoming posts queued' });
    stumbles.push({
      severity: 'medium',
      area: 'Consistency',
      finding: 'Your Content Calendar has no upcoming scheduled posts.',
      fix: 'Create and schedule your next posts in Content Hub or Calendar.',
      href: '/calendar',
    });
  }

  // 5. Automation worker & replies (10 pts)
  if (workerRunning) {
    score += 10;
    checks.push({ id: 'worker', label: 'Automation Worker', status: 'ok', detail: 'Active' });
  } else {
    score += 4;
    checks.push({ id: 'worker', label: 'Automation Worker', status: 'warn', detail: 'Idle (paused)' });
    stumbles.push({
      severity: 'low',
      area: 'Automation',
      finding: 'Background auto-rules worker is currently idle.',
      fix: 'Review your Auto-Rules and start the worker when ready to automate.',
      href: '/rules',
    });
  }

  if (pendingReplies.length > 5) {
    stumbles.push({
      severity: 'medium',
      area: 'AI Replies',
      finding: `${pendingReplies.length} AI reply drafts are sitting waiting for your approval.`,
      fix: 'Review and approve or send your top drafts in AI Replies.',
      href: '/history',
    });
  }

  // 6. Imperial Smart Memory (15 pts)
  if (pineconeStatus.indexReady && (pineconeStatus.brandRecords || 0) > 0) {
    score += 15;
    checks.push({ id: 'pinecone', label: 'Imperial Smart Memory', status: 'ok', detail: `${pineconeStatus.brandRecords} memories synced` });
  } else if (pineconeStatus.configured) {
    score += 7;
    checks.push({ id: 'pinecone', label: 'Imperial Smart Memory', status: 'warn', detail: 'Connected, 0 brand records synced' });
    stumbles.push({
      severity: 'low',
      area: 'Smart Memory',
      finding: 'Imperial Smart Memory is connected but has no synced brand memories yet.',
      fix: 'Click "Sync Brand Memory" in Integrations or Content Library.',
      href: '/integrations?tab=connections',
    });
  } else {
    checks.push({ id: 'pinecone', label: 'Imperial Smart Memory', status: 'warn', detail: 'Not configured' });
  }

  // 7. Campaign Blueprint & Library/Vault (15 pts)
  const hasStrategy = Boolean(blueprint) || libAssets.length > 0 || vaultItems.length > 0;
  if (blueprint && (libAssets.length > 0 || vaultItems.length > 0)) {
    score += 15;
    checks.push({ id: 'strategy', label: 'Blueprint & Creative Vault', status: 'ok', detail: `${libAssets.length} library assets · ${vaultItems.length} prompts` });
  } else if (hasStrategy) {
    score += 9;
    checks.push({ id: 'strategy', label: 'Blueprint & Creative Vault', status: 'ok', detail: `${libAssets.length} assets · ${vaultItems.length} prompts${blueprint ? ' · Blueprint saved' : ''}` });
  } else {
    checks.push({ id: 'strategy', label: 'Blueprint & Creative Vault', status: 'warn', detail: 'No blueprint or library assets yet' });
    stumbles.push({
      severity: 'low',
      area: 'Strategy',
      finding: 'No Imperial Campaign Blueprint has been created for this brand yet.',
      fix: 'Generate a 7-day Campaign Blueprint right here in Campaign Command.',
      href: '/campaign-manager',
    });
  }

  if (unresolvedErrors.length > 0) {
    score = Math.max(0, score - Math.min(10, unresolvedErrors.length * 3));
    stumbles.push({
      severity: 'high',
      area: 'System Health',
      finding: `${unresolvedErrors.length} unresolved health issue(s) logged in Self-Heal.`,
      fix: 'Run a 4-Phase Root-Cause Diagnosis in Issue Control.',
      href: '/dashboard/issues',
    });
  }

  const grade = score >= 85 ? 'Strong' : score >= 60 ? 'Building Momentum' : 'Needs Setup';
  const nextMoves = stumbles
    .sort((a, b) => ({ high: 3, medium: 2, low: 1 }[b.severity] - { high: 3, medium: 2, low: 1 }[a.severity]))
    .slice(0, 3)
    .map((s, i) => ({ step: i + 1, area: s.area, action: s.fix, href: s.href }));

  return {
    success: true,
    brand: camp?.brandName || 'Active Brand',
    score,
    grade,
    checks,
    stumbles,
    nextMoves,
    summary: stumbles.length
      ? `Campaign Health is ${score}/100 (${grade}). Found ${stumbles.length} area(s) holding back growth — start with the top ${nextMoves.length} action(s) below.`
      : `Campaign Health is ${score}/100 (${grade}). Every core growth engine is active and verified!`,
    diagnosedAt: new Date().toISOString(),
  };
}

async function runFourPhaseDiagnosis({ store, keys, generateAI, payload = {} }) {
  const { activeId } = getActiveBrand(store);
  const symptom = String(payload.symptom || payload.errorMessage || '').trim() || 'General system health check';
  const moduleName = String(payload.module || 'Platform').trim();

  // Phase 1: Reproduce & Isolate
  const journal = getJournal(store);
  const recentErrors = journal.filter((j) => j.kind === 'error').slice(0, 5);
  const phase1 = {
    phase: 1,
    title: 'Reproduce & Isolate',
    summary: `Captured symptom in ${moduleName}: "${symptom}". Checked ${recentErrors.length} recent error journal record(s).`,
    recentErrorsCount: recentErrors.length,
  };

  // Phase 2: Root-Cause Trace (with Pinecone Self-Heal recall)
  const pastMatches = await findSimilarSelfHealFixes(keys, activeId, `${moduleName} ${symptom}`).catch(() => []);
  let rootCause = pastMatches.length
    ? `Matches prior verified fix (${Math.round((pastMatches[0].score || 0) * 100)}% match): ${pastMatches[0].text.slice(0, 220)}`
    : `Isolated to ${moduleName}. Verify required API key/OAuth token, local server connection, and input format before retrying.`;

  let verifiedFixPlan = [
    `Confirm ${moduleName} connection status in Integrations → Live Probes.`,
    'Verify the active brand has required accounts/keys configured.',
    'Re-run the action once the root cause is addressed and confirm a live 200 OK response.',
  ];
  let preventionRule = `Always verify ${moduleName} prerequisites and record verified resolutions in THEE_MICHAEL Self-Heal Memory.`;

  if (generateAI) {
    try {
      const prompt = `Perform a Superpowers 4-Phase Root-Cause Diagnosis in plain, friendly English (no heavy jargon).
Module: ${moduleName}
Symptom: ${symptom}
Past similar fixes from Self-Heal Memory: ${pastMatches.map((m) => m.text).join(' | ') || 'None yet'}
Return ONLY valid JSON:
{"rootCause":"plain English root cause (1-2 sentences)","fixSteps":["step 1","step 2","step 3"],"preventionRule":"1 sentence rule to prevent this happening again"}`;
      const raw = await Promise.race([
        generateAI(prompt),
        new Promise((_, rej) => setTimeout(() => rej(new Error('AI timeout')), 15000)),
      ]);
      const parsed = extractJsonBlock(raw);
      if (parsed?.rootCause) rootCause = String(parsed.rootCause);
      if (Array.isArray(parsed?.fixSteps) && parsed.fixSteps.length) verifiedFixPlan = parsed.fixSteps.slice(0, 4).map(String);
      if (parsed?.preventionRule) preventionRule = String(parsed.preventionRule);
    } catch { /* fallback already complete */ }
  }

  const phase2 = {
    phase: 2,
    title: 'Root-Cause Trace',
    rootCause,
    pastSimilarFixes: pastMatches.slice(0, 2),
  };

  const phase3 = {
    phase: 3,
    title: 'Verified Fix Plan',
    steps: verifiedFixPlan,
  };

  const phase4 = {
    phase: 4,
    title: 'Prevention Rule & Memory Sync',
    preventionRule,
    savedToPinecone: false,
  };

  // Save to Self-Heal journal & Pinecone memory
  try {
    const entry = await appendFixJournal(store, {
      source: 'superpowers-4phase',
      errorCode: `DIAG_${moduleName.toUpperCase().replace(/[^A-Z0-9]/g, '_').slice(0, 18)}`,
      message: symptom,
      fixAction: verifiedFixPlan[0] || rootCause,
      fixResult: 'diagnosed',
      learning: preventionRule,
    });
    const mem = await recordSelfHealMemory(keys, activeId, entry);
    phase4.savedToPinecone = Boolean(mem?.success);
  } catch { /* non-fatal */ }

  return {
    success: true,
    module: moduleName,
    symptom,
    phases: [phase1, phase2, phase3, phase4],
    diagnosedAt: new Date().toISOString(),
  };
}

function registerSuperpowersHandlers({ ipcMain, store, resolveKeys, generateAI }) {
  const channels = [
    'run-superpowers-campaign-brainstorm',
    'get-superpowers-campaign-blueprint',
    'generate-visual-layout-options',
    'diagnose-campaign-health',
    'run-four-phase-diagnosis',
  ];
  channels.forEach((ch) => {
    try { ipcMain.removeHandler(ch); } catch { /* noop */ }
  });

  const getKeys = () => {
    try {
      return resolveKeys(JSON.parse(store.getItem('globalApiKeys') || '{}'));
    } catch {
      return resolveKeys({});
    }
  };

  ipcMain.handle('run-superpowers-campaign-brainstorm', async (_event, payload = {}) => (
    runCampaignBrainstorm({ store, keys: getKeys(), generateAI, payload })
  ));

  ipcMain.handle('get-superpowers-campaign-blueprint', async () => getSavedBlueprint(store));

  ipcMain.handle('generate-visual-layout-options', async (_event, payload = {}) => (
    generateVisualLayoutOptions({ store, keys: getKeys(), generateAI, payload })
  ));

  ipcMain.handle('diagnose-campaign-health', async () => (
    diagnoseCampaignHealth({ store, keys: getKeys() })
  ));

  ipcMain.handle('run-four-phase-diagnosis', async (_event, payload = {}) => (
    runFourPhaseDiagnosis({ store, keys: getKeys(), generateAI, payload })
  ));

  console.log('[superpowersEngine] Registered: run-superpowers-campaign-brainstorm, get-superpowers-campaign-blueprint, generate-visual-layout-options, diagnose-campaign-health, run-four-phase-diagnosis');
}

module.exports = {
  runCampaignBrainstorm,
  getSavedBlueprint,
  generateVisualLayoutOptions,
  diagnoseCampaignHealth,
  runFourPhaseDiagnosis,
  registerSuperpowersHandlers,
};
