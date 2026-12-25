'use client';
import { apiFetch } from '@/lib/api';

import Link from 'next/link';
import { useRouter, usePathname } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import { invoke } from '@/lib/api';
import { runChiefOfStaffCommand } from '@/lib/chiefOfStaffApi';
import { approvalAcknowledgement, requiresAdminApproval, shouldAutoExecuteRoute } from '@/lib/liveSupportAgent';
import {
  executeLiveSupportAction,
  isCantFindNavigation,
  isNavigationRequest,
  normalizeBrainQuery,
  resolveNavigationIntent,
} from '@/lib/liveSupportActions';
import {
  buildMasteryProgressReply,
  fetchCampaignMasteryStatus,
  startMasteryWalkthrough,
} from '@/lib/campaignMastery';
import { isMasteryDetailedProgress, isMasteryProgressOnly, isMasteryRequest } from '@/lib/theeMichaelMasteryExpert';
import { executeGuideActions, planGuideActions } from '@/lib/guide_executor';
import {
  OMNI_BRAIN_ADMIN,
  OMNI_PLACEHOLDERS,
  buildContentPrompt,
  buildPlannerPrompt,
  buildReplyPrompt,
  detectIntent,
  fallbackBlueprint,
  parseBlueprintJson,
  saveBlueprint,
  saveHandoff,
  handleSensitiveRequest,
  type WorkflowBlueprint,
} from '@/lib/omniBrainPlanner';
import { ImperialismBrainAvatar } from '@/components/ImperialismBrainAvatar';
import { CommandoQuickPrompts } from '@/components/CommandoQuickPrompts';

export function ImperialismBrainPromptBar() {
  const router = useRouter();
  const pathname = usePathname();
  const isCompoundDirective = useCallback((text: string) => /;|\bthen\b/i.test(text), []);
  const dispatchChiefOfStaffDirective = useCallback(async (directive: string) => {
    if (!isCompoundDirective(directive)) return null;
    return runChiefOfStaffCommand({ prompt: directive, mode: 'execute', route: pathname || '/dashboard' });
  }, [isCompoundDirective, pathname]);
  const [query, setQuery] = useState('');
  const [expanded, setExpanded] = useState(false);
  const [loading, setLoading] = useState(false);
  const [executing, setExecuting] = useState(false);
  const [blueprint, setBlueprint] = useState<WorkflowBlueprint | null>(null);
  const [citations, setCitations] = useState<string[]>([]);
  const [msg, setMsg] = useState('');
  const [placeholderIdx, setPlaceholderIdx] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const t = setInterval(() => setPlaceholderIdx((i) => (i + 1) % OMNI_PLACEHOLDERS.length), 5000);
    return () => clearInterval(t);
  }, []);

  const plan = useCallback(async (text: string) => {
    const trimmed = normalizeBrainQuery(text);
    if (!trimmed || loading) return;

    setLoading(true);
    setMsg('');
    setCitations([]);
    setExpanded(true);

    const isQuestion = /\?$|\b(how\s+do|how\s+to|what\s+(is|are)|why\s+|can\s+i|explain|compare|pricing|plan|features?|workflow|strategy|create\s+a|write\s+a|draft\s+a)\b/i.test(trimmed);
    const explicitNav = isNavigationRequest(trimmed) && !isQuestion;
    const cantFind = isCantFindNavigation(trimmed);

    // Fast path: Resume A→Z Campaign Mastery — open current step in sidebar
    if (isMasteryRequest(trimmed)) {
      try {
        const st = await Promise.race([
          fetchCampaignMasteryStatus(),
          new Promise<null>((r) => setTimeout(() => r(null), 5000)),
        ]);
        if (!st) {
          setBlueprint(null);
          setMsg('No active campaign yet — open Setup Wizard and enter your brand domain first.');
          setExpanded(true);
          return;
        }
        if (isMasteryProgressOnly(trimmed) && !isMasteryDetailedProgress(trimmed)) {
          setBlueprint(null);
          setMsg(buildMasteryProgressReply(st));
          setExpanded(true);
          return;
        }
        const reply = await startMasteryWalkthrough(st);
        setBlueprint(null);
        setMsg(reply || 'Opening your next A→Z setup step…');
        setExpanded(true);
        setQuery('');
        return;
      } catch (e) {
        setBlueprint(null);
        setMsg((e as Error).message || 'Could not resume A→Z setup.');
        setExpanded(true);
        return;
      } finally {
        setLoading(false);
      }
    }

    // Fast path: explicit navigation like "Take me to Integrations" — instant nav
    if (explicitNav && !cantFind) {
      const instantNav = resolveNavigationIntent(trimmed, { pathname, preferExecute: true });
      if (instantNav?.autoExecute) {
        executeLiveSupportAction(instantNav);
        router.push(instantNav.href);
        setBlueprint(null);
        setMsg(instantNav.message || `Taking you to ${instantNav.label}…`);
        setExpanded(true);
        setQuery('');
        setLoading(false);
        return;
      }
    }

    const wantsLiveGuide = cantFind
      || (/^open\s+https?:\/\//i.test(trimmed));

    if (wantsLiveGuide) {
      try {
        const planned = await Promise.race([
          planGuideActions(trimmed, pathname),
          new Promise<null>((r) => setTimeout(() => r(null), 5000)),
        ]);
        if (planned && planned.actions.length) {
          await executeGuideActions(planned.actions);
          setBlueprint(null);
          setMsg(planned.reply || 'Live actions executed.');
          setLoading(false);
          return;
        }
      } catch {
        /* fall through to Gemini + Blueprint Brain planner */
      }
    }

    if (explicitNav) {
      const navAction = resolveNavigationIntent(trimmed, { pathname, preferExecute: true });
      if (navAction?.autoExecute) {
        executeLiveSupportAction(navAction);
        router.push(navAction.href);
        setBlueprint(null);
        setMsg(navAction.message || `Navigated to ${navAction.label}`);
        setQuery('');
        setLoading(false);
        return;
      }
    }

    // CHIEF_OF_STAFF_COMPOUND_ROUTE: multi-step directives (";", "then") run through the server-side Cortex DAG.
    // Instant navigation shortcuts above stay local and fast. On Cortex failure, fall back to the existing planner.
    if (isCompoundDirective(trimmed) && trimmed.length <= 4000) {
      try {
        const cosRun = await dispatchChiefOfStaffDirective(trimmed);
        if (cosRun) {
          const steps = (cosRun.nodes || []).map((n, i) => (i + 1) + '. ' + n.title + ' [' + n.moduleId + ' | ' + n.risk.tier + ' | ' + n.status + ']');
          const pending = (cosRun.pendingDecisionCards || []).length;
          const lines = [
            'Chief of Staff run ' + cosRun.runId + ' - ' + String(cosRun.status).replace(/_/g, ' '),
            cosRun.summary || '',
            ...steps,
            pending > 0 ? pending + ' Decision Card(s) awaiting your approval in Chief of Staff Mission Control.' : '',
          ].filter(Boolean);
          setBlueprint(null);
          setMsg(lines.join('\n'));
          setQuery('');
          setLoading(false);
          return;
        }
      } catch {
        /* fall through to the existing planner */
      }
    }

    try {
      if (requiresAdminApproval(trimmed)) {
        const ticket = handleSensitiveRequest(trimmed);
        const bp = fallbackBlueprint(trimmed);
        bp.requiresApproval = true;
        setBlueprint(bp);
        saveBlueprint(bp);
        setMsg(approvalAcknowledgement(ticket));
        return;
      }

      // Fast path: deterministic Platform Feature How-To Playbooks (<100ms, grounded in live platformFeaturePlaybooks)
      if (/\b(how\s+(?:do\s+i|to)|walkthrough|playbook|guide|explain|tutorial|step[\s-]*by[\s-]*step|credit\s+(?:pool|cap)|6\s*tabs?|six[\s-]*mode|deconstructor|command\s+prompt|ctrl\+k)\b/i.test(trimmed)) {
        try {
          const howTo = await apiFetch('/api/knowledge/how-to', {
            method: 'POST',
            body: JSON.stringify({ question: trimmed.slice(0, 500) }),
          }) as {
            matched?: boolean;
            playbook?: {
              id: string;
              title: string;
              summary: string;
              route: string;
              stepByStepHowTo?: string[];
              proTips?: string[];
            };
          };
          if (howTo?.matched && howTo.playbook) {
            const pb = howTo.playbook;
            const steps = (pb.stepByStepHowTo || []).slice(0, 6).map((stepText, idx) => ({
              order: idx + 1,
              module: pb.title,
              href: pb.route,
              action: stepText,
              successCheck: pb.proTips?.[idx] || `Verified inside ${pb.route}`,
              approvalRequired: false,
            }));
            const pbBlueprint: WorkflowBlueprint = {
              id: `playbook_${pb.id}_${Date.now()}`,
              request: trimmed,
              intent: 'workflow',
              summary: `${pb.title} — ${pb.summary}`,
              primaryHref: pb.route,
              requiredInputs: [],
              successChecks: (pb.proTips || []).slice(0, 3),
              steps,
              nextStep: {
                module: pb.title,
                href: pb.route,
                action: `Open ${pb.title} (${pb.route}) and follow Step 1.`,
              },
              requiresApproval: false,
              createdAt: new Date().toISOString(),
            };
            setBlueprint(pbBlueprint);
            setCitations(['docs/knowledge/PLATFORM_HOW_TO_PLAYBOOK.md']);
            saveBlueprint(pbBlueprint);
            setMsg(`Instant Playbook loaded: ${pb.title}`);
            return;
          }
        } catch { /* fall through to AI planner */ }
      }

      // Parallel enrichment from Imperial Blueprint Brain (.md docs) + Brand Smart Memory
      const [brainRes, memoryRes] = await Promise.all([
        Promise.race([
          invoke<{ success?: boolean; answer?: string; citations?: string[] }>('ask-pinecone-brain', {
            question: trimmed,
            fastContext: true,
          }).catch(() => null),
          new Promise<null>((r) => setTimeout(() => r(null), 5500)),
        ]),
        Promise.race([
          invoke<{ success?: boolean; hits?: Array<{ title?: string; text?: string; category?: string }> }>('search-pinecone-memory', {
            query: trimmed,
            topN: 3,
          }).catch(() => null),
          new Promise<null>((r) => setTimeout(() => r(null), 3500)),
        ]),
      ]);

      const blueprintDocs = brainRes?.success && brainRes.answer ? brainRes.answer : '';
      const docCitations = Array.isArray(brainRes?.citations) ? brainRes.citations.slice(0, 3) : [];
      const brandMemory = memoryRes?.success && Array.isArray(memoryRes.hits) && memoryRes.hits.length
        ? memoryRes.hits.map((h) => `[${h.category || 'brand'}] ${h.title ? `${h.title}: ` : ''}${String(h.text || '').slice(0, 240)}`).join('\n')
        : '';

      const intent = detectIntent(trimmed);
      let knowledgeGrounding = '';
      try {
        const g = await apiFetch('/api/knowledge/grounding?q=' + encodeURIComponent(trimmed.slice(0, 500))) as { grounding?: string };
        knowledgeGrounding = g?.grounding || '';
      } catch { /* grounding is optional */ }
      const prompt = buildPlannerPrompt(trimmed, {
        knowledgeGrounding,
        pathname,
        intent: intent.intent,
        blueprintDocs,
        brandMemory,
      });

      const raw = await Promise.race([
        invoke<string>('generate-ai', prompt),
        new Promise<never>((_, reject) => setTimeout(() => reject(new Error('Gemini planner timed out — loaded instant blueprint.')), 22000)),
      ]);
      const parsed = parseBlueprintJson(String(raw || ''), trimmed);
      const bp = parsed || fallbackBlueprint(trimmed);
      setBlueprint(bp);
      setCitations(docCitations);
      saveBlueprint(bp);
      setMsg(bp.requiresApproval
        ? `Requires ${OMNI_BRAIN_ADMIN} approval before live execution.`
        : docCitations.length
          ? `Workflow blueprint ready (Gemini + ${docCitations.length} verified guidebooks).`
          : 'Workflow blueprint ready (Gemini).');
    } catch (e) {
      const bp = fallbackBlueprint(trimmed);
      setBlueprint(bp);
      saveBlueprint(bp);
      setMsg((e as Error).message || 'Workflow blueprint ready.');
    } finally {
      setLoading(false);
    }
  }, [loading, pathname, router]);

  const executePrimary = useCallback(async () => {
    if (!blueprint || executing) return;
    setExecuting(true);
    setMsg('Executing…');

    try {
      const { intent, request, primaryHref, nextStep } = blueprint;

      if (intent === 'create_content' || /create|write|draft|post|content/i.test(request)) {
        const content = await invoke<string>('generate-ai', buildContentPrompt(request));
        saveHandoff({ type: 'content', prompt: request, content, blueprintId: blueprint.id });
        router.push('/content-hub?tab=studio');
        setMsg('Draft created — opening Content Hub');
        return;
      }

      if (intent === 'reply' || /repl/i.test(request)) {
        const content = await invoke<string>('generate-ai', buildReplyPrompt(request));
        saveHandoff({ type: 'reply', prompt: request, content, blueprintId: blueprint.id });
        router.push('/history');
        setMsg('Reply draft ready — opening AI Replies');
        return;
      }

      if (intent === 'discover' || /keyword|find|talking/i.test(request)) {
        const kw = request.replace(/find|people|talking|about|discover/gi, '').trim() || request;
        saveHandoff({ type: 'keyword', prompt: request, keyword: kw.slice(0, 120), blueprintId: blueprint.id });
        router.push('/keywords');
        setMsg('Keyword routed — opening Keywords');
        return;
      }

      router.push(nextStep?.href || primaryHref);
      setMsg(`Next: ${nextStep?.action || 'Continue workflow'}`);
    } catch (e) {
      router.push(blueprint.nextStep?.href || blueprint.primaryHref);
      setMsg((e as Error).message || 'Navigating to next step');
    } finally {
      setExecuting(false);
    }
  }, [blueprint, executing, router]);

  const activePlaceholder = OMNI_PLACEHOLDERS[placeholderIdx];
  const planText = query.trim() || normalizeBrainQuery(activePlaceholder);
  const hasPanelContent = !!(blueprint || msg);

  const onSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    plan(planText);
  };

  return (
    <div className={`imperialism-brain-bar ${expanded ? 'imperialism-brain-expanded' : ''}`}>
      <CommandoQuickPrompts />
      <form className="imperialism-brain-form" onSubmit={onSubmit}>
        <div className="imperialism-brain-badge" title="Imperialism Brain">
          <ImperialismBrainAvatar size="sm" />
          <span className="imperialism-brain-label">Imperialism Brain</span>
        </div>
        <input
          ref={inputRef}
          type="text"
          className="imperialism-brain-input"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onFocus={() => setExpanded(true)}
          placeholder={activePlaceholder}
          disabled={loading}
          aria-label="Imperialism Brain keyword prompt"
        />
        <button
          type="submit"
          className="btn imperialism-brain-plan-btn"
          disabled={loading || !planText}
          title={!query.trim() ? `Plan: ${planText}` : undefined}
        >
          {loading ? 'Planning…' : 'Plan'}
        </button>
        {blueprint && (
          <button
            type="button"
            className="btn primary imperialism-brain-run-btn"
            onClick={executePrimary}
            disabled={executing || blueprint.requiresApproval}
            title={blueprint.requiresApproval ? `Requires ${OMNI_BRAIN_ADMIN} approval` : 'Run primary action'}
          >
            {executing ? 'Running…' : 'Run'}
          </button>
        )}
        {hasPanelContent && (
          <button
            type="button"
            className="imperialism-brain-toggle"
            onClick={() => setExpanded((e) => !e)}
            aria-expanded={expanded}
            aria-label={expanded ? 'Collapse Imperialism Brain results' : 'Expand Imperialism Brain results'}
            title={expanded ? 'Collapse' : 'Expand results'}
          >
            {expanded ? '▾' : '▸'}
          </button>
        )}
      </form>

      {expanded && (blueprint || msg) && (
        <div className="imperialism-brain-panel">
          {msg && <p className="imperialism-brain-msg">{msg}</p>}
          {blueprint && (
            <>
              <div className="imperialism-brain-summary">
                <strong>{blueprint.summary}</strong>
                {blueprint.requiresApproval && (
                  <span className="imperialism-brain-approval-badge">Requires {OMNI_BRAIN_ADMIN} approval</span>
                )}
              </div>
              <ol className="imperialism-brain-steps">
                {blueprint.steps.map((step) => (
                  <li key={step.order} className={step.approvalRequired ? 'imperialism-step-approval' : ''}>
                    <div className="imperialism-step-head">
                      <span className="imperialism-step-order">{step.order}</span>
                      <div>
                        <strong>{step.module}</strong> — {step.action}
                        {step.href && (
                          <Link href={step.href} className="imperialism-step-link">Open →</Link>
                        )}
                      </div>
                    </div>
                    <span className="imperialism-step-check">✓ {step.successCheck}</span>
                  </li>
                ))}
              </ol>
              {citations.length > 0 && (
                <p style={{ fontSize: '0.75rem', color: '#94a3b8', margin: '0.4rem 0 0.6rem' }}>
                  Verified blueprints: {citations.join(' · ')}
                </p>
              )}
              <div className="imperialism-brain-footer">
                <span>Next: <strong>{blueprint.nextStep.module}</strong> — {blueprint.nextStep.action}</span>
                <div className="imperialism-brain-footer-actions">
                  <Link href={blueprint.nextStep.href} className="btn">Go to next step</Link>
                  {!blueprint.requiresApproval && (
                    <button type="button" className="btn primary" onClick={executePrimary} disabled={executing}>
                      Run primary action
                    </button>
                  )}
                  {blueprint.requiresApproval && (
                    <Link href="/settings?tab=guardian-api" className="btn">Ask {OMNI_BRAIN_ADMIN}</Link>
                  )}
                </div>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}

/** @deprecated Use ImperialismBrainPromptBar */
export const OmniBrainPromptBar = ImperialismBrainPromptBar;