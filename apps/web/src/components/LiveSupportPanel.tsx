'use client';

import type { ReactNode } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import { invoke, apiFetch } from '@/lib/api';
import { runLiveSupportDiagnostics, type CosDiagnosticReport } from '@/lib/chiefOfStaffApi';
import {
  getInitMessage,
  INIT_MESSAGE_VERSION,
  type InitContext,
  buildSeoIntelligenceFallback,
  buildConnectPlatformReply,
  buildSchedulingTroubleshootReply,
  shouldAutoExecuteRoute,
  QUICK_PROMPTS,
  approvalAcknowledgement,
  buildSupportPrompt,
  createApprovalTicket,
  getPendingApprovals,
  resolveApprovalTicket,
  requiresAdminApproval,
  resolveSearchRoute,
  sanitizeAgentReply,
  type SupportMessage,
} from '@/lib/liveSupportAgent';
import {
  displayNavLabel,
  executeLiveSupportAction,
  parseAgentNavigateDirective,
  resolveNavigationIntent,
  searchRouteToAction,
  stripNavigateDirectives,
} from '@/lib/liveSupportActions';
import {
  guardedExecute,
  failTrace,
  formatNavigationTraceLabel,
  ingestFile,
  ingestTextPayload,
  pushTrace,
  completeTrace,
  runIngestPipeline,
  redactSecrets,
} from '@/lib/theeMichaelOverlord';
import { executeGuideActions, planGuideActions } from '@/lib/guide_executor';
import { isNavigationRequest } from '@/lib/liveSupportActions';
import { isSeoIntelligencePrompt, isSeoRelatedQuery } from '@/lib/theeMichaelSeoExpert';
import { buildSeoAugmentedContext, fetchSeoBrief } from '@/lib/seoIntelligence';
import {
  buildDailyImprovementReply,
  buildSelfHealAugmentedContext,
  fetchDailyRecommendations,
  fetchSelfHealStatus,
  isDailyImprovementRequest,
  parseDailyRecsPreview,
  recNavigationLabel,
  type DailyRecsPreview,
  runSelfHealAudit,
} from '@/lib/selfHealIntelligence';
import {
  researchBrandWithTheeMichael,
  fetchOnboardingContext,
  formatBrandResearchError,
} from '@/lib/onboardingIntelligence';
import {
  buildOnboardingAugmentedContext,
  extractDomainFromText,
  formatBrandResearchSummary,
  isBrandResearchRequest,
} from '@/lib/theeMichaelOnboardingExpert';
import {
  buildMasteryAugmentedContext,
  fetchCampaignMasteryStatus,
  markMasteryStep,
  planMasteryWalkthrough,
  startMasteryWalkthrough,
  buildMasteryProgressReply,
} from '@/lib/campaignMastery';
import { isMasteryDetailedProgress, isMasteryRequest, isMasteryProgressOnly } from '@/lib/theeMichaelMasteryExpert';
import { SI_NOTIFICATION_CHANGED } from '@/lib/theeMichaelNotificationLedger';
import { listEnclaveEntries } from '@/lib/overlordEnclave';
import { ImperialismBrainAvatar } from './ImperialismBrainAvatar';
import { OverlordCognitiveTrace } from './OverlordCognitiveTrace';

const PANEL_KEY = 'si_support_panel_open';
const INIT_MSG_VERSION_KEY = 'si_support_init_version';
const MESSAGES_KEY = 'si_support_messages';

function loadInitialMessages(initContext: InitContext): SupportMessage[] {
  const greeting = getInitMessage(initContext);
  if (typeof window === 'undefined') {
    return [{ role: 'assistant', content: greeting, ts: new Date().toISOString() }];
  }
  try {
    const version = Number(localStorage.getItem(INIT_MSG_VERSION_KEY) || '0');
    if (version !== INIT_MESSAGE_VERSION) {
      localStorage.setItem(INIT_MSG_VERSION_KEY, String(INIT_MESSAGE_VERSION));
      sessionStorage.removeItem(MESSAGES_KEY);
    } else {
      const raw = sessionStorage.getItem(MESSAGES_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as SupportMessage[];
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    }
  } catch { /* ignore */ }
  return [{ role: 'assistant', content: greeting, ts: new Date().toISOString() }];
}

/** Renders assistant/user text with basic **bold** (no raw markdown in UI). */
function SupportMessageBody({ content }: { content: string }) {
  const parts: ReactNode[] = [];
  const re = /\*\*([^*]+)\*\*/g;
  let last = 0;
  let match: RegExpExecArray | null;
  let key = 0;
  while ((match = re.exec(content)) !== null) {
    if (match.index > last) parts.push(content.slice(last, match.index));
    parts.push(<strong key={key++}>{match[1]}</strong>);
    last = match.index + match[0].length;
  }
  if (last < content.length) parts.push(content.slice(last));
  return <div className="live-support-bubble-body">{parts.length ? parts : content}</div>;
}

export function LiveSupportPanel({
  embedded = false,
  initContext = 'default',
}: {
  embedded?: boolean;
  initContext?: InitContext;
}) {
  const pathname = usePathname();
  const [open, setOpen] = useState(embedded);
  const [messages, setMessages] = useState<SupportMessage[]>(() => loadInitialMessages(initContext));
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [cosDiag, setCosDiag] = useState<CosDiagnosticReport | null>(null);
  const [cosDiagBusy, setCosDiagBusy] = useState(false);
  const [cosDiagErr, setCosDiagErr] = useState<string | null>(null);
  const cosDiagMountedRef = useRef(true);
  useEffect(() => {
    cosDiagMountedRef.current = true;
    return () => { cosDiagMountedRef.current = false; };
  }, []);
  const runProactiveDiag = useCallback(async () => {
    setCosDiagBusy(true);
    setCosDiagErr(null);
    try {
      const res = await runLiveSupportDiagnostics();
      if (cosDiagMountedRef.current) setCosDiag(res.report);
    } catch (e: unknown) {
      if (cosDiagMountedRef.current) setCosDiagErr(e instanceof Error ? e.message : 'Diagnostics failed');
    } finally {
      if (cosDiagMountedRef.current) setCosDiagBusy(false);
    }
  }, []);
  const [pendingCount, setPendingCount] = useState(0);
  const [dragOver, setDragOver] = useState(false);
  const [showTrace, setShowTrace] = useState(false);
  const [dailyRecs, setDailyRecs] = useState<DailyRecsPreview | null>(null);
  const [dailyRecsDismissed, setDailyRecsDismissed] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!embedded) {
      try { setOpen(localStorage.getItem(PANEL_KEY) === '1'); } catch { /* ignore */ }
    }
    const refreshPending = () => setPendingCount(getPendingApprovals().length);
    refreshPending();
    window.addEventListener(SI_NOTIFICATION_CHANGED, refreshPending);
    return () => window.removeEventListener(SI_NOTIFICATION_CHANGED, refreshPending);
  }, [embedded, open]);

  useEffect(() => {
    if (!pathname.startsWith('/settings')) return;
    const tab = typeof window !== 'undefined' ? new URLSearchParams(window.location.search).get('tab') : null;
    if (tab !== 'guardian-api') return;
    for (const ticket of getPendingApprovals()) {
      resolveApprovalTicket(ticket.id, 'routed', 'Opened Security Control for review');
    }
    setPendingCount(0);
  }, [pathname]);

  useEffect(() => {
    if (!open && !embedded) return;
    try {
      const dismissed = sessionStorage.getItem('si_daily_recs_dismissed');
      if (dismissed === new Date().toISOString().slice(0, 10)) setDailyRecsDismissed(true);
    } catch { /* ignore */ }
    let cancelled = false;
    (async () => {
      const recs = await fetchDailyRecommendations();
      if (!cancelled) setDailyRecs(parseDailyRecsPreview(recs));
    })();
    return () => { cancelled = true; };
  }, [open, embedded]);

  const dismissDailyRecs = useCallback(() => {
    setDailyRecsDismissed(true);
    try {
      sessionStorage.setItem('si_daily_recs_dismissed', new Date().toISOString().slice(0, 10));
    } catch { /* ignore */ }
  }, []);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: 'smooth' });
  }, [messages, loading]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      sessionStorage.setItem(MESSAGES_KEY, JSON.stringify(messages.slice(-40)));
    } catch { /* ignore */ }
  }, [messages]);

  const handleIngest = useCallback(async (file: File) => {
    setLoading(true);
    const t = pushTrace(`Ingesting ${file.name}`);
    try {
      const result = await ingestFile(file);
      runIngestPipeline(result);
      const enclave = listEnclaveEntries().slice(0, 3).map((e) => `${e.label} (${e.fingerprint})`).join(', ');
      setMessages((prev) => [
        ...prev,
        {
          role: 'user',
          content: `[File drop: ${file.name}]`,
          ts: new Date().toISOString(),
        },
        {
          role: 'assistant',
          content: `${result.summary}\n\n${enclave ? `Enclave fingerprints: ${enclave}\n\n` : ''}Navigating to the right module now — secrets never entered chat logs.`,
          ts: new Date().toISOString(),
        },
      ]);
      completeTrace(t);
    } catch (e) {
      failTrace(t, (e as Error).message);
      setMessages((prev) => [
        ...prev,
        { role: 'assistant', content: `Ingest failed — ${(e as Error).message}`, ts: new Date().toISOString() },
      ]);
    } finally {
      setLoading(false);
    }
  }, []);

  const onDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setDragOver(false);
    const file = e.dataTransfer.files?.[0];
    if (file) handleIngest(file);
  }, [handleIngest]);

  const send = useCallback(async (text: string) => {
    const trimmed = text.trim();
    if (!trimmed || loading) return;

    const route = resolveSearchRoute(trimmed);
    const isQuestion = /\?$|\b(how\s+do|how\s+to|what\s+(is|are)|why\s+|can\s+i|does\s+|explain|compare|pricing|plans?|features?|tell\s+me)\b/i.test(trimmed);
    const explicitNavOnly = (isNavigationRequest(trimmed) || /take\s+me\s+to|open\s+|go\s+to/i.test(trimmed)) && !isQuestion;
    const navAction = resolveNavigationIntent(trimmed, {
      pathname,
      preferExecute: explicitNavOnly || (!isQuestion && shouldAutoExecuteRoute(trimmed)),
    });
    const userMsg: SupportMessage = { role: 'user', content: trimmed, ts: new Date().toISOString() };

    setMessages((prev) => [...prev, userMsg]);
    setInput('');
    setLoading(true);

    // Full-platform campaign setup & audit: deterministic answer for where-am-I / setup / token status / accounts / resources.
    try {
      const setupAnswer = await apiFetch('/api/campaign-setup/support-answer', { method: 'POST', body: JSON.stringify({ question: trimmed.slice(0, 1000), route: typeof window !== 'undefined' ? window.location.pathname : undefined }) }) as { matched?: boolean; answer?: string; openIn?: { label: string; href: string } | null };
      if (setupAnswer?.matched && setupAnswer.answer) {
        const link = setupAnswer.openIn ? '\n\nOpen in ' + setupAnswer.openIn.label + ': ' + setupAnswer.openIn.href : '';
        setMessages((prev) => [...prev, { role: 'assistant', content: setupAnswer.answer + link, ts: new Date().toISOString() }]);
        setLoading(false);
        return;
      }
    } catch { /* fall through to the knowledge lookup */ }

    // Unified knowledge & platform how-to playbooks: deterministic rule lookup, retention diagnosis, feature guides, guardrails.
    try {
      const knowledge = await apiFetch('/api/knowledge/support-answer', { method: 'POST', body: JSON.stringify({ question: trimmed.slice(0, 1000) }) }) as { matched?: boolean; answer?: string; openIn?: { label: string; href: string } | null };
      if (knowledge?.matched && knowledge.answer) {
        const link = knowledge.openIn ? '\n\nOpen in ' + knowledge.openIn.label + ': ' + knowledge.openIn.href : '';
        setMessages((prev) => [...prev, { role: 'assistant', content: knowledge.answer + link, ts: new Date().toISOString() }]);
        setLoading(false);
        return;
      }
    } catch { /* fall through to the regular support flow */ }

    const dailyPick = /^[123]$/.test(trimmed) ? Number(trimmed) - 1 : -1;
    if (dailyPick >= 0 && dailyRecs?.items[dailyPick]) {
      const item = dailyRecs.items[dailyPick];
      const navLabel = recNavigationLabel(item);
      const t = pushTrace(formatNavigationTraceLabel(navLabel));
      executeLiveSupportAction({
        type: 'navigate',
        label: navLabel,
        href: item.href,
        autoExecute: true,
        message: `Opening ${navLabel}…`,
      });
      completeTrace(t);
      setMessages((prev) => [
        ...prev,
        {
          role: 'assistant',
          content: `**${item.title}** — ${item.action}\n\nTaking you to **${navLabel}** now.`,
          ts: new Date().toISOString(),
        },
      ]);
      setLoading(false);
      return;
    }

    const wantsMastery = isMasteryRequest(trimmed) || /^(done|next\s+step|mark\s+done)$/i.test(trimmed);
    if (wantsMastery) {
      const tMastery = pushTrace('Imperialism Brain · Campaign Mastery A→Z');
      try {
        let mastery = await fetchCampaignMasteryStatus();
        if (/^(done|next\s+step|mark\s+done)$/i.test(trimmed) && mastery?.currentStep?.id) {
          mastery = await markMasteryStep(mastery.currentStep.id, true);
        }
        if (mastery) {
          if (isMasteryProgressOnly(trimmed)) {
            const progressReply = buildMasteryProgressReply(mastery, {
              detailed: isMasteryDetailedProgress(trimmed),
            });
            setMessages((prev) => [
              ...prev,
              {
                role: 'assistant',
                content: progressReply,
                ts: new Date().toISOString(),
              },
            ]);
          } else {
            const plan = planMasteryWalkthrough(mastery);
            await executeGuideActions(plan.actions);
            setMessages((prev) => [
              ...prev,
              {
                role: 'assistant',
                content: `${plan.reply}\n\nProgress: **${mastery.doneCount}/${mastery.totalSteps}** (${mastery.percent}%). Say **done** when finished to advance.`,
                ts: new Date().toISOString(),
              },
            ]);
          }
        } else {
          const reply = await startMasteryWalkthrough(null);
          setMessages((prev) => [
            ...prev,
            {
              role: 'assistant',
              content: reply || 'Starting A→Z at Setup Wizard — enter your brand domain.',
              ts: new Date().toISOString(),
            },
          ]);
        }
      } catch (e) {
        setMessages((prev) => [
          ...prev,
          { role: 'assistant', content: `Mastery walkthrough error — ${(e as Error).message}`, ts: new Date().toISOString() },
        ]);
      } finally {
        completeTrace(tMastery);
        setLoading(false);
      }
      return;
    }

    const wantsBrandResearch = isBrandResearchRequest(trimmed);
    if (wantsBrandResearch) {
      const tBrand = pushTrace('Imperialism Brain · brand research · web + SEO + module propagation');
      let domain = extractDomainFromText(trimmed);
      if (!domain) {
        try {
          const camp = await invoke<{ domain?: string }>('get-active-campaign');
          domain = camp?.domain?.trim() || null;
        } catch { /* optional */ }
      }
      if (!domain) {
        completeTrace(tBrand);
        setMessages((prev) => [
          ...prev,
          {
            role: 'assistant',
            content: 'I can research your brand and auto-fill every Setup Wizard field.\n\n**Reply with your domain** (e.g. `acme.com`) or enter it in Setup Wizard step 1, then tap **Imperialism Brain — Research & Auto-Fill from Web**.\n\nOpening Setup Wizard now.',
            ts: new Date().toISOString(),
          },
        ]);
        executeLiveSupportAction(searchRouteToAction({ label: 'Setup Wizard', href: '/onboarding' }, true));
        setLoading(false);
        return;
      }
      try {
        const result = await researchBrandWithTheeMichael(domain);
        completeTrace(tBrand);
        setMessages((prev) => [
          ...prev,
          {
            role: 'assistant',
            content: `${formatBrandResearchSummary(result)}\n\n[[NAV:/onboarding|Setup Wizard]] — fields are pre-filled. Finish Integrations then Campaign Command.`,
            ts: new Date().toISOString(),
          },
        ]);
        executeLiveSupportAction(searchRouteToAction({ label: 'Setup Wizard', href: '/onboarding' }, true));
      } catch (e) {
        completeTrace(tBrand);
        setMessages((prev) => [
          ...prev,
          {
            role: 'assistant',
            content: `Research failed for **${domain}** — ${formatBrandResearchError(e)}\n\n[[NAV:/onboarding|Setup Wizard]] · [[NAV:/integrations?tab=connections|Integrations]]`,
            ts: new Date().toISOString(),
          },
        ]);
      }
      setLoading(false);
      return;
    }

    if (isDailyImprovementRequest(trimmed)) {
      const tImprove = pushTrace('Daily improvement recommendations');
      try {
        let recs = await fetchDailyRecommendations();
        if (!recs?.items?.length) {
          const tAudit = pushTrace('Self-heal audit · generating daily recommendations');
          await runSelfHealAudit();
          completeTrace(tAudit);
          recs = await fetchDailyRecommendations();
        }
        const preview = parseDailyRecsPreview(recs);
        if (preview) setDailyRecs(preview);
        setMessages((prev) => [
          ...prev,
          {
            role: 'assistant',
            content: buildDailyImprovementReply(recs),
            ts: new Date().toISOString(),
          },
        ]);
      } catch (e) {
        setMessages((prev) => [
          ...prev,
          {
            role: 'assistant',
            content: `Could not load daily recommendations — ${(e as Error).message}. Try **run audit now**.`,
            ts: new Date().toISOString(),
          },
        ]);
      } finally {
        completeTrace(tImprove);
        setLoading(false);
      }
      return;
    }

    const wantsAudit = /run\s+(?:self[\s-]?)?audit|self[\s-]?heal\s+audit|audit\s+now|daily\s+audit/i.test(trimmed);

    if (wantsAudit) {
      const tAudit = pushTrace('Self-heal audit · Guardian + SEO rollup');
      const audit = await runSelfHealAudit();
      completeTrace(tAudit);
      const recs = audit.recommendations?.slice(0, 5) || [];
      const lines = recs.length
        ? recs.map((r, i) => `${i + 1}. **${r.title}** — ${r.action}`).join('\n')
        : 'Audit complete — no urgent items. Keep your daily SEO + engagement rhythm.';
      setMessages((prev) => [
        ...prev,
        {
          role: 'assistant',
          content: `**Self-heal audit complete.**\n\n${lines}\n\nDocumented in error journal with learnings for next session.`,
          ts: new Date().toISOString(),
        },
      ]);
      setLoading(false);
      return;
    }

    const isBulkSetup = /set\s+up\s+(my\s+)?(entire\s+)?(agency|profile|account)/i.test(trimmed)
      || /from\s+this\s+(text|dump|payload)/i.test(trimmed);

    if (isBulkSetup && trimmed.length > 80) {
      const t = pushTrace('Protocol Beta: autonomous setup parse');
      const result = ingestTextPayload(trimmed);
      runIngestPipeline(result);
      completeTrace(t);
      setMessages((prev) => [
        ...prev,
        {
          role: 'assistant',
          content: `${result.summary}\n\n**Autonomous setup** routed — ${result.keyCount} secrets sealed in session enclave. Review Integrations connections next.`,
          ts: new Date().toISOString(),
        },
      ]);
      setLoading(false);
      return;
    }

    if (isSeoIntelligencePrompt(trimmed) || (isSeoRelatedQuery(trimmed) && /plan|audit|strategy/i.test(trimmed))) {
      const tSeo = pushTrace('SEO Intelligence · live SERP pulse');
      let brandHint: string | undefined;
      try {
        const camp = await invoke<{ brandName?: string; domain?: string }>('get-active-campaign');
        brandHint = camp?.brandName || camp?.domain || undefined;
      } catch { /* optional */ }
      const brief = await fetchSeoBrief(trimmed, pathname);
      const seoIntel = buildSeoAugmentedContext(brief);
      completeTrace(tSeo);
      try {
        const tAi = pushTrace(/\bgeo\b/i.test(trimmed) ? 'GEO visibility audit synthesis' : 'SEO intelligence synthesis');
        const prompt = buildSupportPrompt(messages, redactSecrets(trimmed), {
          pathname,
          seoIntel,
          selfHealIntel: '',
          onboardingIntel: '',
          masteryIntel: '',
        });
        const reply = await invoke<string>('generate-ai', prompt);
        let raw = sanitizeAgentReply(String(reply || '').trim());
        completeTrace(tAi);
        if (!raw) raw = buildSeoIntelligenceFallback(trimmed, brandHint);
        const directive = parseAgentNavigateDirective(raw);
        if (directive) {
          executeLiveSupportAction(directive);
          raw = stripNavigateDirectives(raw);
          raw += `\n\n**${directive.label}** — opening now.`;
        } else {
          executeLiveSupportAction(searchRouteToAction({ label: 'SEO Tools', href: '/seo-tools' }, true));
        }
        setMessages((prev) => [...prev, { role: 'assistant', content: raw, ts: new Date().toISOString() }]);
      } catch (e) {
        setMessages((prev) => [
          ...prev,
          {
            role: 'assistant',
            content: `${buildSeoIntelligenceFallback(trimmed, brandHint)}\n\n_(Live AI unavailable — ${(e as Error).message})_`,
            ts: new Date().toISOString(),
          },
        ]);
        executeLiveSupportAction(searchRouteToAction({ label: 'SEO Tools', href: '/seo-tools' }, true));
      } finally {
        setLoading(false);
      }
      return;
    }

    const navHref = navAction?.href?.split('?')[0];
    const onSamePage = navHref && pathname.replace(/\/$/, '') === navHref;

    if (navAction?.autoExecute && !onSamePage && !isQuestion) {
      const sidebarLabel = displayNavLabel(navAction);
      const t = pushTrace(formatNavigationTraceLabel(sidebarLabel));
      executeLiveSupportAction({ ...navAction, label: sidebarLabel });
      completeTrace(t);
      let content: string;
      if (route?.action === 'connect-platform') {
        content = buildConnectPlatformReply();
      } else if (route?.action === 'scheduling-troubleshoot') {
        content = buildSchedulingTroubleshootReply();
      } else {
        const tabHint = navAction.tab === 'connections'
          ? '\n\nOpen the **Connections** tab to add API keys and OAuth.'
          : navAction.href?.startsWith('/integrations')
            ? '\n\nUse **Connections** for API keys/OAuth and **Live Probes** to verify health.'
            : '';
        content = `${navAction.message || `Taking you to ${sidebarLabel}…`}\n\nYou should see **${sidebarLabel}** in the left sidebar.${tabHint} Tell me if the screen looks wrong and I will audit it.`;
      }
      setMessages((prev) => [
        ...prev,
        { role: 'assistant', content, ts: new Date().toISOString() },
      ]);
      setLoading(false);
      return;
    }

    try {
      if (requiresAdminApproval(trimmed)) {
        guardedExecute('Sensitive change request', trimmed, () => {
          const ticket = createApprovalTicket(trimmed);
          setPendingCount(getPendingApprovals().length);
          setMessages((prev) => [
            ...prev,
            { role: 'assistant', content: approvalAcknowledgement(ticket), ts: new Date().toISOString() },
          ]);
        });
        setLoading(false);
        return;
      }

      const wantsLiveGuide = /don'?t\s+see|can'?t\s+find|prompt\s+vault|open\s+https?:\/\//i.test(trimmed)
        || (!/take\s+me\s+to|go\s+to|open\s+(?:the\s+)?\w/i.test(trimmed) && /integrations|browse\s+posts/i.test(trimmed));

      if (wantsLiveGuide) {
        try {
          const planned = await planGuideActions(trimmed, pathname);
          if (planned.actions.length) {
            const t = pushTrace('Imperialism Brain · live action plan');
            await executeGuideActions(planned.actions);
            completeTrace(t);
            setMessages((prev) => [
              ...prev,
              {
                role: 'assistant',
                content: planned.reply || 'Live actions executed.',
                ts: new Date().toISOString(),
              },
            ]);
            return;
          }
        } catch {
          /* fall through to legacy nav */
        }
      }

      const wantsSeo = isSeoRelatedQuery(trimmed);
      const wantsImprovement = /improve|betterment|recommend|what\s+should\s+i|audit|optimize/i.test(trimmed);
      const wantsOnboarding = /setup|onboard|brand|wizard|campaign\s+command/i.test(trimmed);

      // Run ALL live context enrichment in PARALLEL with strict timeouts (max ~4.5s total)
      const tCtx = pushTrace('Imperialism Brain · Blueprint docs + Brand Smart Memory + live status');
      const withBudget = <T,>(p: Promise<T>, ms: number, fallback: T): Promise<T> =>
        Promise.race([p.catch(() => fallback), new Promise<T>((r) => setTimeout(() => r(fallback), ms))]);

      const [seoBrief, selfHealStatus, obCtx, masteryStatus, brainRes, memoryRes] = await Promise.all([
        wantsSeo ? withBudget(fetchSeoBrief(trimmed, pathname), 4500, null) : Promise.resolve(null),
        (wantsImprovement || wantsSeo) ? withBudget(fetchSelfHealStatus(), 3500, null) : Promise.resolve(null),
        wantsOnboarding ? withBudget(fetchOnboardingContext(), 3500, null) : Promise.resolve(null),
        withBudget(fetchCampaignMasteryStatus(), 3000, null),
        withBudget(
          invoke<{ success?: boolean; answer?: string; citations?: string[] }>('ask-pinecone-brain', {
            question: redactSecrets(trimmed),
            fastContext: true,
          }),
          5500,
          null,
        ),
        withBudget(
          invoke<{ success?: boolean; hits?: Array<{ title?: string; text?: string; category?: string }> }>('search-pinecone-memory', {
            query: redactSecrets(trimmed),
            topN: 3,
          }),
          3500,
          null,
        ),
      ]);
      completeTrace(tCtx);

      const seoIntel = seoBrief ? buildSeoAugmentedContext(seoBrief) : '';
      const selfHealIntel = selfHealStatus ? buildSelfHealAugmentedContext(selfHealStatus) : '';
      const onboardingIntel = obCtx ? buildOnboardingAugmentedContext(obCtx) : '';
      const masteryIntel = masteryStatus ? buildMasteryAugmentedContext(masteryStatus) : '';

      let brainGuideNote = '';
      let brainCitations: string[] = [];
      if (brainRes?.success && brainRes.answer) {
        brainGuideNote = `\n\nVERIFIED PRODUCT BLUEPRINTS (.md guidebooks — Imperialism Brain):\n${brainRes.answer.slice(0, 1400)}`;
        brainCitations = (brainRes.citations || []).slice(0, 3);
      }
      if (memoryRes?.success && Array.isArray(memoryRes.hits) && memoryRes.hits.length) {
        const memLines = memoryRes.hits
          .map((h) => `- [${h.category || 'brand'}] ${h.title ? `${h.title}: ` : ''}${String(h.text || '').slice(0, 260)}`)
          .join('\n');
        brainGuideNote += `\n\nBRAND SMART MEMORY:\n${memLines}`;
      }

      const tAi = pushTrace('Gemini synthesis · grounded in verified blueprints');
      let knowledgeIntel = '';
      try {
        const kg = await withBudget(apiFetch(`/api/knowledge/grounding?q=${encodeURIComponent(trimmed.slice(0, 500))}`) as Promise<{ grounding?: string }>, 3000, null);
        if (kg?.grounding) knowledgeIntel = kg.grounding;
      } catch { /* knowledge grounding is optional */ }
      const prompt = buildSupportPrompt(messages, redactSecrets(trimmed), {
        pathname,
        seoIntel,
        selfHealIntel,
        onboardingIntel,
        knowledgeIntel,
        masteryIntel: `${masteryIntel}${brainGuideNote}`,
      });
      const reply = await Promise.race([
        invoke<string>('generate-ai', prompt),
        new Promise<never>((_, reject) => setTimeout(() => reject(new Error('Gemini took too long to reply — please try again.')), 25000)),
      ]);
      let raw = sanitizeAgentReply(String(reply || '').trim()) || 'Hmm — I did not get a response. Try again or open Integrations to check connections.';
      if (brainCitations.length) {
        raw += `\n\n_Sources: ${brainCitations.join(' · ')}_`;
      }
      completeTrace(tAi);

      const directive = parseAgentNavigateDirective(raw);
      const shouldAutoFollowDirective = Boolean(directive) && (!isQuestion || isNavigationRequest(trimmed));
      if (directive) {
        if (shouldAutoFollowDirective) {
          const tNav = pushTrace(formatNavigationTraceLabel(directive.label));
          executeLiveSupportAction(directive);
          completeTrace(tNav);
        }
        raw = stripNavigateDirectives(raw);
      } else if (route && !isQuestion) {
        executeLiveSupportAction(searchRouteToAction(route, true));
      }

      let content = raw;
      if (directive && shouldAutoFollowDirective) {
        content += `\n\n**${directive.label}** — navigating now.`;
      } else if (directive) {
        content += `\n\n_Tip: say **"Take me to ${directive.label}"** anytime to jump straight there._`;
      } else if (route && !navAction && !isQuestion) {
        content += `\n\n**${route.label}** — opening now.`;
      }

      setMessages((prev) => [
        ...prev,
        { role: 'assistant', content, ts: new Date().toISOString() },
      ]);
    } catch (e) {
      if (navAction || route) {
        const fallback = navAction || (route ? searchRouteToAction(route, true) : null);
        if (fallback) executeLiveSupportAction(fallback);
      }
      setMessages((prev) => [
        ...prev,
        {
          role: 'assistant',
          content: navAction || route
            ? `AI hiccup — still taking you to ${(navAction || route)!.label}. ${(e as Error).message}`
            : `Connection hiccup — ${(e as Error).message}. Check Integrations Hub or try again in a moment.`,
          ts: new Date().toISOString(),
        },
      ]);
    } finally {
      setLoading(false);
    }
  }, [loading, messages, pathname, dailyRecs]);

  const toggle = useCallback(() => {
    setOpen((o) => {
      const next = !o;
      if (!embedded) {
        try { localStorage.setItem(PANEL_KEY, next ? '1' : '0'); } catch { /* ignore */ }
      }
      return next;
    });
  }, [embedded]);

  const sendRef = useRef(send);
  sendRef.current = send;

  useEffect(() => {
    const onAsk = (ev: Event) => {
      const detail = (ev as CustomEvent<{ prompt?: string }>).detail;
      const q = String(detail?.prompt || '').trim();
      if (!q) return;
      if (!embedded) setOpen(true);
      void sendRef.current(q);
    };
    window.addEventListener('si-live-support-ask', onAsk);
    return () => window.removeEventListener('si-live-support-ask', onAsk);
  }, [embedded]);

  if (!embedded && !open) {
    return (
      <button type="button" className="live-support-fab" onClick={toggle} title="Imperialism Brain · Live Support">
        <ImperialismBrainAvatar size="fab" className="live-support-fab-avatar" />
        {pendingCount > 0 && <span className="live-support-fab-badge">{pendingCount}</span>}
      </button>
    );
  }

  return (
    <div
      className={`live-support-panel ${embedded ? 'live-support-embedded' : ''} ${dragOver ? 'live-support-drag-over' : ''}`}
      onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
      onDragLeave={() => setDragOver(false)}
      onDrop={onDrop}
    >
      <div className="live-support-header">
        <div className="live-support-header-brand">
          <div className="imperialism-brain-badge live-support-header-badge" title="Imperialism Brain">
            <ImperialismBrainAvatar size="lg" />
          </div>
          <div>
            <p className="live-support-eyebrow">
              {initContext === '404' ? 'Imperialism Brain · Guide' : 'Live Support'}
            </p>
            <h3 className="live-support-title">Imperialism Brain</h3>
            <p className="live-support-sub">
              {initContext === '404'
                ? 'What can I help you find? Describe your goal and I\'ll route you.'
                : 'Setup, troubleshooting, SEO intelligence, and growth guidance'}
            </p>
          </div>
        </div>
        <div className="live-support-header-actions">
          {pendingCount > 0 && (
            <span className="live-support-pending">Admin approval pending ({pendingCount})</span>
          )}
          <button
            type="button"
            className="live-support-trace-toggle"
            onClick={() => setShowTrace((s) => !s)}
            aria-expanded={showTrace}
            aria-label={showTrace ? 'Hide live trace' : 'Show live trace'}
            title="Live trace — steps while Brain navigates, audits, or ingests files (optional)"
          >
            {showTrace ? 'Trace ▾' : 'Trace ▸'}
          </button>
          {!embedded && (
            <button type="button" className="live-support-close" onClick={toggle} aria-label="Close Imperialism Brain panel" title="Close">×</button>
          )}
        </div>
      </div>

      {showTrace && (
        <div className="live-support-activity-panel">
          <OverlordCognitiveTrace compact showEmptyHint />
        </div>
      )}

      {dailyRecs && !dailyRecsDismissed && (
        <div className="live-support-daily-recs">
          <div className="live-support-daily-recs-head">
            <span className="live-support-daily-recs-title">
              Today&apos;s top improvements ({dailyRecs.dateLabel})
            </span>
            <button type="button" className="live-support-daily-recs-dismiss" onClick={dismissDailyRecs} aria-label="Dismiss daily tips">
              ×
            </button>
          </div>
          <ol className="live-support-daily-recs-list" style={{ listStyle: 'none', paddingLeft: 0 }}>
            {dailyRecs.items.map((r, i) => (
              <li key={`${r.category}-${r.title}`}>
                <button
                  type="button"
                  className="live-support-daily-recs-item"
                  onClick={() => send(String(i + 1))}
                  disabled={loading}
                  title={r.action}
                >
                  <span className="live-support-daily-recs-num">{i + 1}.</span>
                  <strong>{r.title}</strong>
                  <span> — {r.action}</span>
                </button>
              </li>
            ))}
          </ol>
        </div>
      )}

      <div style={{ padding: "8px 12px", borderBottom: "1px solid rgba(148,163,184,0.18)", display: "flex", flexDirection: "column", gap: 6, background: "rgba(15,23,42,0.55)" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
          <span style={{ fontSize: 11, color: "#94a3b8" }}>
            {cosDiag ? ("Health: " + cosDiag.healthScore + "/100 (" + cosDiag.overallStatus + ") · " + cosDiag.decisionCards.length + " fix card(s)") : "Proactive Chief of Staff Diagnostics"}
          </span>
          <button type="button" onClick={runProactiveDiag} disabled={cosDiagBusy} style={{ fontSize: 11, padding: "4px 8px", borderRadius: 6, border: "1px solid rgba(99,102,241,0.45)", background: "rgba(99,102,241,0.18)", color: "#e0e7ff", cursor: cosDiagBusy ? "not-allowed" : "pointer" }}>
            {cosDiagBusy ? "Scanning…" : "Run Diagnostics"}
          </button>
        </div>
        {cosDiagErr && <div role="alert" style={{ fontSize: 11, color: "#fecaca" }}>{cosDiagErr}</div>}
        {cosDiag?.oauthPreflight && (
          <div style={{ fontSize: 11, color: "#cbd5e1" }} data-testid="live-support-oauth-matrix">
            <div>
              OAuth preflight: {cosDiag.oauthPreflight.overallStatus} ({cosDiag.oauthPreflight.score}/100)
            </div>
            <ul style={{ margin: "4px 0 0", paddingLeft: 16 }}>
              {cosDiag.oauthPreflight.points.map((p) => (
                <li key={p.id} style={{ color: p.status === "healthy" ? "#34d399" : p.status === "warning" ? "#fbbf24" : "#fca5a5" }}>
                  {p.label}: {p.details}
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
      <div className="live-support-messages" ref={scrollRef}>
        {messages.map((m, i) => (
          <div key={i} className={`live-support-bubble ${m.role}`}>
            <SupportMessageBody content={m.content} />
          </div>
        ))}
        {loading && <div className="live-support-bubble assistant"><div className="live-support-typing">Thinking…</div></div>}
      </div>

      <div className="live-support-quick">
        {QUICK_PROMPTS.map((q) => (
          <button key={q} type="button" className="live-support-chip" onClick={() => send(q)} disabled={loading}>
            {q}
          </button>
        ))}
      </div>

      <form
        className="live-support-input-row"
        onSubmit={(e) => { e.preventDefault(); send(input); }}
      >
        <input
          ref={fileRef}
          type="file"
          accept=".txt,.csv,.json,.md,.env,.tsv"
          className="live-support-file-input"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) handleIngest(f);
            e.target.value = '';
          }}
        />
        <button
          type="button"
          className="btn live-support-attach"
          onClick={() => fileRef.current?.click()}
          disabled={loading}
          title="Drop API sheet, .env, CSV, or config"
        >
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="m21.44 11.05-9.19 9.19a6 6 0 0 1-8.49-8.49l8.57-8.57A4 4 0 1 1 18 8.84l-8.59 8.57a2 2 0 0 1-2.83-2.83l8.49-8.48" />
          </svg>
        </button>
        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Ask anything, navigate, or attach keys…"
          aria-label="Message Imperialism Brain — ask a question, request navigation, or attach API keys"
          disabled={loading}
          className="live-support-input"
        />
        <button
          type="submit"
          className={`btn live-support-send${input.trim() ? ' primary' : ''}`}
          disabled={loading || !input.trim()}
          aria-label={input.trim() ? 'Send message' : 'Type a message to send'}
          title={input.trim() ? 'Send (Enter)' : 'Type a message or use a quick action above'}
        >
          {loading ? '…' : 'Send'}
        </button>
      </form>

      {!embedded && (
        <p className="live-support-footer">
          <Link href="/support">Open full support workspace</Link>
          <span className="live-support-drop-hint"> · Attach or drag API keys onto this panel</span>
        </p>
      )}
    </div>
  );
}

/** Engagement Commando quick actions surfaced by LIVE SUPPORT (diagnostics + watchlist setup + onboarding). */
export const COMMANDO_LIVE_SUPPORT_HINTS = [
  { id: 'commando_diagnose', label: 'Why did Commando not comment?', endpoint: 'GET /api/commando/diagnostics' },
  { id: 'commando_watchlist', label: 'Watch my competitor every 30 minutes', endpoint: 'POST /api/commando/watchlists' },
  { id: 'commando_onboard', label: 'Set up my business', endpoint: 'POST /api/commando/onboarding/start' },
] as const;
