/**
 * Persistent OAuth flows for SaaS (survives multi-instance API + long polls).
 */
const FLOW_PREFIX = 'oauth_flow_';
const fs = require('fs');
const path = require('path');
const os = require('os');

/**
 * Offline desktop has no DATABASE_URL, so OAuth flows are kept in a local JSON file
 * instead of projectSetting. SaaS (DATABASE_URL set) always uses the database.
 */
function useLocalFlows() {
  return !process.env.DATABASE_URL || process.env.SI_OAUTH_FLOW_LOCAL === '1';
}

function localFlowFile() {
  const dir = process.env.SI_OAUTH_FLOW_DIR
    || path.join(process.env.APPDATA || path.join(os.homedir(), '.config'), 'Social Imperialism', 'storage');
  return path.join(dir, 'oauth-flows.local.json');
}

function readLocalFlows() {
  try {
    const parsed = JSON.parse(fs.readFileSync(localFlowFile(), 'utf8'));
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch (e) {
    return {};
  }
}

function writeLocalFlows(flows) {
  const file = localFlowFile();
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const now = Date.now();
  for (const k of Object.keys(flows)) {
    const t = flows[k] && flows[k].createdAt ? new Date(flows[k].createdAt).getTime() : 0;
    if (!t || now - t > 24 * 60 * 60 * 1000) delete flows[k];
  }
  const tmp = file + '.' + process.pid + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(flows));
  fs.renameSync(tmp, file);
}
const TTL_MS = 15 * 60 * 1000;

async function saveFlow(projectId, state, data) {
  const payload = {
    ...data,
    state,
    projectId,
    status: 'pending',
    createdAt: new Date().toISOString(),
  };
  if (useLocalFlows()) {
    const flows = readLocalFlows();
    flows[state] = payload;
    writeLocalFlows(flows);
    return payload;
  }
  const { prisma } = require('@si/db');
  await prisma.projectSetting.upsert({
    where: { projectId_key: { projectId, key: `${FLOW_PREFIX}${state}` } },
    create: { projectId, key: `${FLOW_PREFIX}${state}`, value: JSON.stringify(payload) },
    update: { value: JSON.stringify(payload) },
  });
  return payload;
}

async function getFlow(state) {
  if (useLocalFlows()) {
    const flow = readLocalFlows()[state];
    return flow && typeof flow === 'object' ? flow : null;
  }
  const { prisma } = require('@si/db');
  const rows = await prisma.projectSetting.findMany({
    where: { key: `${FLOW_PREFIX}${state}` },
    take: 1,
  });
  if (!rows.length) return null;
  try {
    return JSON.parse(rows[0].value);
  } catch (e) {
    return null;
  }
}

async function updateFlow(state, patch) {
  const flow = await getFlow(state);
  if (!flow) return null;
  const next = { ...flow, ...patch, updatedAt: new Date().toISOString() };
  if (useLocalFlows()) {
    const flows = readLocalFlows();
    flows[state] = next;
    writeLocalFlows(flows);
    return next;
  }
  const { prisma } = require('@si/db');
  await prisma.projectSetting.updateMany({
    where: { key: `${FLOW_PREFIX}${state}` },
    data: { value: JSON.stringify(next) },
  });
  return next;
}

async function markComplete(state, tokens) {
  return updateFlow(state, { status: 'complete', tokens });
}

async function markError(state, error) {
  return updateFlow(state, { status: 'error', error: String(error) });
}

async function removeFlow(state) {
  if (useLocalFlows()) {
    const flows = readLocalFlows();
    if (state in flows) {
      delete flows[state];
      writeLocalFlows(flows);
    }
    return;
  }
  const { prisma } = require('@si/db');
  await prisma.projectSetting.deleteMany({ where: { key: `${FLOW_PREFIX}${state}` } });
}

function isExpired(flow) {
  if (!flow?.createdAt) return true;
  return Date.now() - new Date(flow.createdAt).getTime() > TTL_MS;
}

module.exports = {
  useLocalFlows,
  localFlowFile,
  saveFlow,
  getFlow,
  updateFlow,
  markComplete,
  markError,
  removeFlow,
  isExpired,
  FLOW_PREFIX,
};