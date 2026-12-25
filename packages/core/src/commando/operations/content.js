'use strict';

/**
 * Multi-Account Operations — personas, AI Team projects, skill playbooks, content drafts,
 * Spintax preview, desk reader, monitors + reply drafts, worker registry.
 */
const cs = require('../commandoStore');
const os_ = require('./opsStore');
const spintax = require('./spintax');
const base = require('./operations');
const { createHttpError } = cs;
const { clean, guardInput, audit, loadState } = base;

// ---------------------------------------------------------------- personas
function allPersonas(state) {
  return [...base.BUILTIN_PERSONAS.map((p) => cs.clone(p)), ...state.personas.map((p) => cs.clone(p))];
}

function listPersonas(scope) {
  const state = loadState(scope);
  const personas = allPersonas(state);
  return { ok: true, total: personas.length, personas };
}

function findPersona(scope, state, id) {
  if (!id) return null;
  const b = base.BUILTIN_PERSONAS.find((p) => p.id === id);
  if (b) return b;
  return os_.findOwned(scope, state, 'personas', id, 'personaId');
}

function savePersona(scope, input = {}, runtime = {}, personaId = null) {
  const body = guardInput(input);
  const state = loadState(scope);
  os_.assertWritable(scope, state, runtime);
  if (personaId && base.BUILTIN_PERSONAS.some((p) => p.id === personaId)) throw createHttpError(409, 'BUILTIN_READ_ONLY', 'Built-in personas cannot be edited; create a custom persona instead');
  let p = personaId ? os_.findOwned(scope, state, 'personas', personaId, 'personaId') : null;
  const name = body.name !== undefined ? clean(body.name, 80) : p ? p.name : '';
  if (!name) throw createHttpError(400, 'NAME_REQUIRED', 'Persona name is required');
  const brandIds = body.brandGroupIds !== undefined ? cs.asArray(body.brandGroupIds).map((id) => os_.findOwned(scope, state, 'groups', id, 'brandGroupId').id) : null;
  if (!p) {
    if (state.personas.length >= os_.LIMITS.personas) throw createHttpError(409, 'LIMIT_PERSONAS', 'Persona limit reached');
    p = { id: cs.newId('persona'), name, voice: clean(body.voice, 600), audience: clean(body.audience, 200), tone: clean(body.tone, 60), brandGroupIds: brandIds || [], builtin: false, createdAt: cs.nowIso() };
    state.personas.push(p);
    os_.indexPut(p.id, scope);
  } else {
    p.name = name;
    if (body.voice !== undefined) p.voice = clean(body.voice, 600);
    if (body.audience !== undefined) p.audience = clean(body.audience, 200);
    if (body.tone !== undefined) p.tone = clean(body.tone, 60);
    if (brandIds) p.brandGroupIds = brandIds;
  }
  p.updatedAt = cs.nowIso();
  audit(state, personaId ? 'persona.updated' : 'persona.created', { personaId: p.id });
  os_.save(state);
  return { ok: true, persona: cs.clone(p) };
}

function deletePersona(scope, personaId, input = {}, runtime = {}) {
  const body = guardInput(input);
  const state = loadState(scope);
  os_.assertWritable(scope, state, runtime);
  if (base.BUILTIN_PERSONAS.some((p) => p.id === personaId)) throw createHttpError(409, 'BUILTIN_READ_ONLY', 'Built-in personas cannot be deleted');
  const p = os_.findOwned(scope, state, 'personas', personaId, 'personaId');
  cs.requireCriticalConfirmation(body.confirmCritical, 'Deleting a persona requires confirmCritical: true');
  state.personas = state.personas.filter((x) => x.id !== p.id);
  audit(state, 'persona.deleted', { personaId: p.id }, 'warn');
  os_.save(state);
  os_.indexDrop(p.id);
  return { ok: true, deleted: p.id };
}

// ---------------------------------------------------------------- spintax
function spintaxPreview(scope, input = {}) {
  const body = guardInput(input);
  const text = String(body.text == null ? '' : body.text);
  if (!text.trim()) throw createHttpError(400, 'TEXT_REQUIRED', 'text is required');
  if (text.length > spintax.MAX_LEN) throw createHttpError(413, 'TEXT_TOO_LONG', 'text exceeds ' + spintax.MAX_LEN + ' characters');
  const out = spintax.previewSpintax(text, body.count);
  const perAccount = [];
  if (Array.isArray(body.accountIds) && body.accountIds.length) {
    const state = loadState(scope);
    for (const id of body.accountIds.slice(0, 100)) {
      const acc = os_.findOwned(scope, state, 'accounts', id, 'accountId');
      perAccount.push({ accountId: acc.id, name: acc.name, platform: acc.platform, text: cs.redactCommando(spintax.resolveForAccount(text, acc.id + '|' + (body.seed || ''))) });
    }
  }
  return cs.redactCommando({ ok: true, ...out, perAccount });
}

// ---------------------------------------------------------------- drafts
function normalizeDraftFields(body, d = {}) {
  const out = { ...d };
  if (body.title !== undefined || !d.id) out.title = clean(body.title, 200);
  if (body.body !== undefined || !d.id) out.body = clean(body.body, 8000);
  if (!out.title && !out.body) throw createHttpError(400, 'CONTENT_REQUIRED', 'Draft title or body is required');
  if (body.direction !== undefined) out.direction = base.DIRECTIONS.includes(String(body.direction)) ? String(body.direction) : null;
  if (body.format !== undefined) out.format = base.FORMATS.includes(String(body.format)) ? String(body.format) : 'post';
  if (body.tone !== undefined) out.tone = clean(body.tone, 60);
  if (body.language !== undefined) out.language = clean(body.language, 40) || 'English';
  if (body.platforms !== undefined) out.platforms = cs.cleanStrings(body.platforms, { max: 23, maxLen: 40 });
  if (body.personaId !== undefined) out.personaId = body.personaId ? clean(body.personaId, 80) : null;
  if (body.templateId !== undefined) out.templateId = body.templateId ? clean(body.templateId, 80).toLowerCase() : null;
  for (const f of ['title', 'body']) {
    const v = spintax.validateSpintax(out[f] || '');
    if (!v.ok) throw createHttpError(400, 'INVALID_SPINTAX', f + ': ' + v.errors.join('; '));
  }
  return out;
}

function listDrafts(scope, query = {}) {
  const state = loadState(scope);
  let list = state.drafts;
  if (query && query.status && query.status !== 'all') list = list.filter((d) => d.status === String(query.status));
  if (query && query.projectId) list = list.filter((d) => d.projectId === String(query.projectId));
  return { ok: true, total: list.length, drafts: list.map((d) => cs.clone(d)) };
}

function createDraft(scope, input = {}, runtime = {}) {
  const body = guardInput(input);
  const state = loadState(scope);
  os_.assertWritable(scope, state, runtime);
  const d = normalizeDraftFields(body);
  if (d.personaId) findPersona(scope, state, d.personaId);
  d.id = cs.newId('opsdraft');
  d.status = 'review';
  d.approvalRequired = true;
  d.source = clean(body.source, 40) || 'manual';
  d.projectId = body.opsProjectId ? os_.findOwned(scope, state, 'projects', body.opsProjectId, 'opsProjectId').id : null;
  d.createdAt = cs.nowIso();
  d.updatedAt = d.createdAt;
  state.drafts.push(d);
  audit(state, 'draft.created', { draftId: d.id, status: d.status });
  os_.save(state);
  os_.indexPut(d.id, scope);
  return { ok: true, draft: cs.clone(d), message: 'Draft saved for review. It cannot be used by a campaign until approved.' };
}

function updateDraft(scope, draftId, input = {}, runtime = {}) {
  const body = guardInput(input);
  const state = loadState(scope);
  os_.assertWritable(scope, state, runtime);
  const d = os_.findOwned(scope, state, 'drafts', draftId, 'draftId');
  Object.assign(d, normalizeDraftFields(body, d));
  if (body.personaId !== undefined && d.personaId) findPersona(scope, state, d.personaId);
  if (d.status === 'approved') d.status = 'review'; // edits invalidate approval
  d.updatedAt = cs.nowIso();
  audit(state, 'draft.updated', { draftId: d.id, status: d.status });
  os_.save(state);
  return { ok: true, draft: cs.clone(d) };
}

function resolveDraft(scope, draftId, action, input = {}, runtime = {}) {
  const body = guardInput(input);
  const state = loadState(scope);
  os_.assertWritable(scope, state, runtime);
  const d = os_.findOwned(scope, state, 'drafts', draftId, 'draftId');
  if (action === 'approve') {
    if (body.approved !== true) throw createHttpError(428, 'APPROVAL_REQUIRED', 'Approving a draft requires approved: true', { requiresApproval: true });
    d.status = 'approved';
  } else d.status = 'rejected';
  d.resolvedAt = cs.nowIso();
  d.updatedAt = d.resolvedAt;
  audit(state, 'draft.' + d.status, { draftId: d.id });
  os_.save(state);
  return { ok: true, draft: cs.clone(d) };
}

// ---------------------------------------------------------------- AI Team projects + playbooks
function roleNotes(goal, audience, market) {
  return [
    { role: 'researcher', note: 'Questions for ' + audience + ' in ' + market + ': what "' + goal + '" changes, which account should say it, and what a person must check before approval.' },
    { role: 'planner', note: 'Plan directions and formats per platform window; assign brand groups and personas.' },
    { role: 'creator', note: 'Write drafts in review status with Spintax variants; never mark drafts approved.' },
    { role: 'operator', note: 'Queue only approved drafts for ready accounts. Needs-auth and paused accounts stay off the run.' },
    { role: 'analyst', note: 'Review the run log, quota skips and failures; suggest pacing changes for approval.' },
  ];
}

function listProjects(scope) {
  const state = loadState(scope);
  return { ok: true, total: state.projects.length, projects: state.projects.map((p) => ({ ...cs.clone(p), tasks: state.tasks.filter((t) => t.projectId === p.id).map((t) => cs.clone(t)) })) };
}

function buildProject(scope, state, body, source) {
  const goal = clean(body.goal, 400);
  if (!goal) throw createHttpError(400, 'GOAL_REQUIRED', 'goal is required');
  const audience = clean(body.audience, 200) || 'your audience';
  const market = clean(body.market, 60) || 'US';
  const project = {
    id: cs.newId('opsproj'), goal, audience, market, language: clean(body.language, 40) || 'English',
    personaId: body.personaId ? findPersona(scope, state, body.personaId).id : null,
    roles: roleNotes(goal, audience, market), source: source || 'manual', status: 'planning', createdAt: cs.nowIso(),
  };
  state.projects.push(project);
  const tasks = base.AI_TEAM_ROLES.map((role, i) => ({ id: cs.newId('opstask'), projectId: project.id, role, title: role[0].toUpperCase() + role.slice(1) + ': ' + goal.slice(0, 120), status: i === 0 ? 'ready' : 'waiting', order: i + 1, createdAt: cs.nowIso() }));
  state.tasks.push(...tasks);
  os_.indexPut([project.id, ...tasks.map((t) => t.id)], scope);
  return { project, tasks };
}

function createProject(scope, input = {}, runtime = {}) {
  const body = guardInput(input);
  const state = loadState(scope);
  os_.assertWritable(scope, state, runtime);
  const { project, tasks } = buildProject(scope, state, body, 'manual');
  audit(state, 'project.created', { projectId: project.id });
  os_.save(state);
  return { ok: true, project: cs.clone(project), tasks: tasks.map((t) => cs.clone(t)) };
}

function listPlaybooks() {
  return { ok: true, total: base.BUILTIN_PLAYBOOKS.length, playbooks: base.BUILTIN_PLAYBOOKS.map((p) => cs.clone(p)) };
}

/** Playbook run emits a project + review drafts (+ optional pending-approval campaign). Approval always required. */
function runPlaybook(scope, playbookId, input = {}, runtime = {}) {
  const body = guardInput(input);
  const state = loadState(scope);
  os_.assertWritable(scope, state, runtime);
  const pb = base.BUILTIN_PLAYBOOKS.find((p) => p.id === playbookId);
  if (!pb) throw createHttpError(404, 'NOT_FOUND', 'Playbook not found');
  const topic = clean(body.topic, 200);
  if (!topic) throw createHttpError(400, 'TOPIC_REQUIRED', 'topic is required');
  const persona = body.personaId ? findPersona(scope, state, body.personaId) : null;
  const goal = pb.goalTemplate.replace('{topic}', topic);
  const { project, tasks } = buildProject(scope, state, { goal, audience: pb.audience, market: pb.market, personaId: persona ? persona.id : null }, 'playbook:' + pb.id);
  const drafts = pb.formats.map((format, i) => {
    const direction = pb.directions[i % pb.directions.length];
    const tone = persona && persona.tone ? persona.tone : pb.tones[i % pb.tones.length];
    const d = {
      id: cs.newId('opsdraft'),
      title: clean(topic + ' — ' + direction, 200),
      body: clean(goal + '\n\n{' + direction + ' angle|' + direction + ' breakdown}: {one concrete example|one practical check}.' + (persona ? '\n\nVoice: ' + persona.voice : ''), 8000),
      direction, format, tone, language: project.language, platforms: [], personaId: persona ? persona.id : null, templateId: null,
      status: 'review', approvalRequired: true, source: 'playbook:' + pb.id, projectId: project.id, createdAt: cs.nowIso(),
    };
    d.updatedAt = d.createdAt;
    return d;
  });
  state.drafts.push(...drafts);
  os_.indexPut(drafts.map((d) => d.id), scope);
  const run = { id: cs.newId('opsplay'), playbookId: pb.id, topic, projectId: project.id, draftIds: drafts.map((d) => d.id), campaignId: null, at: cs.nowIso() };
  state.playbookRuns.push(run);
  audit(state, 'playbook.run', { playbookId: pb.id, projectId: project.id, drafts: drafts.length });
  os_.save(state);
  return { ok: true, run: cs.clone(run), project: cs.clone(project), tasks: tasks.map((t) => cs.clone(t)), drafts: drafts.map((d) => cs.clone(d)), message: 'Playbook created a project and review drafts. Drafts and campaigns still require explicit approval.' };
}

module.exports = {
  allPersonas, listPersonas, findPersona, savePersona, deletePersona, spintaxPreview,
  listDrafts, createDraft, updateDraft, resolveDraft,
  listProjects, createProject, buildProject, listPlaybooks, runPlaybook,
};
