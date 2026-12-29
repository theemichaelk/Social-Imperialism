'use strict';

/**
 * Imperial Studio MCP server (stdio, newline-delimited JSON-RPC 2.0).
 * Exposes the CLI command registry and the six-tab video genre tools.
 * Auth: SI_API_KEY (scoped X-API-Key) or SI_API_TOKEN (session bearer).
 */
const readline = require('readline');
const { CLI_COMMANDS, executeCliCommand } = require('./commandRegistry');

const GENRE_TOOLS = [
  {
    name: 'video_genre_readiness',
    description: 'Check whether a video genre has its keys, CLIs and MCP servers connected, and which fallbacks it will use.',
    inputSchema: { type: 'object', properties: { tab: { type: 'string' }, genre: { type: 'string' }, topic: { type: 'string' } } },
  },
  {
    name: 'produce_genre_video',
    description: 'Render a video in the script, animated-doc or explainer tab with a specific genre.',
    inputSchema: {
      type: 'object',
      properties: {
        tab: { type: 'string', enum: ['script', 'animated-doc', 'explainer'] },
        genre: { type: 'string' },
        topic: { type: 'string' },
        durationSec: { type: 'number' },
        aspectRatio: { type: 'string' },
        formatId: { type: 'string' },
      },
      required: ['tab', 'topic'],
    },
  },
];

function schemaFor(cmd) {
  const properties = {};
  for (const [k, v] of Object.entries(cmd.argsSchema || {})) {
    const d = String(v);
    const type = /^number/i.test(d) ? 'number' : /^boolean/i.test(d) ? 'boolean' : /^array/i.test(d) ? 'array' : /^object/i.test(d) ? 'object' : /^string/i.test(d) ? 'string' : undefined;
    properties[k] = type ? { type, description: d } : { description: d };
  }
  return { type: 'object', properties, additionalProperties: true };
}

function listTools() {
  return [...GENRE_TOOLS, ...CLI_COMMANDS.map((c) => ({ name: c.name, description: c.description, inputSchema: schemaFor(c) }))];
}

function createRunner({ apiUrl, apiKey, token, projectId, fetchImpl = fetch }) {
  const base = String(apiUrl || 'https://socialimperialism.com').replace(/\/$/, '');
  const post = async (endpoint, method, body, auth) => {
    const headers = { 'Content-Type': 'application/json', ...auth };
    if (projectId) headers['x-project-id'] = projectId;
    const res = await fetchImpl(base + endpoint, { method, headers, body: body ? JSON.stringify(body) : undefined });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'HTTP ' + res.status);
    return data;
  };
  return async (command, args) => {
    if (apiKey) {
      const out = await post('/api/cli/run', 'POST', { command, args }, { 'X-API-Key': apiKey });
      return out && out.result !== undefined ? out.result : out;
    }
    const apiCall = (endpoint, method = 'GET', body) => post(endpoint, method, body, token ? { Authorization: 'Bearer ' + token } : {});
    return executeCliCommand(command, args, apiCall);
  };
}

async function callTool(name, args, run) {
  const a = args || {};
  if (name === 'video_genre_readiness') return run('video_genres', { tab: a.tab, genre: a.genre, topic: a.topic, preflight: true });
  if (name === 'produce_genre_video') {
    const reg = require('../core/src/videoGenres');
    const tab = reg.getTab(a.tab);
    if (!tab || tab.endpoint !== '/video/produce-mode') throw new Error('produce_genre_video supports script, animated-doc and explainer.');
    if (!a.topic) throw new Error('topic is required.');
    if (a.genre && a.genre !== 'auto' && !reg.getGenre(tab.id, a.genre)) throw new Error('Unknown genre for ' + tab.id + '. List genres with video_genres.');
    return run('video_genres', { produce: true, tab: tab.id, genre: a.genre, topic: a.topic, durationSec: a.durationSec, aspectRatio: a.aspectRatio, formatId: a.formatId });
  }
  if (!CLI_COMMANDS.some((c) => c.name === name)) throw new Error('Unknown tool: ' + name);
  return run(name, a);
}

function createHandler(run) {
  return async (msg) => {
    if (!msg || typeof msg !== 'object') return { jsonrpc: '2.0', id: null, error: { code: -32600, message: 'Invalid request' } };
    const { id, method, params } = msg;
    if (id === undefined || id === null) return null;
    const ok = (result) => ({ jsonrpc: '2.0', id, result });
    switch (method) {
      case 'initialize':
        return ok({ protocolVersion: (params && params.protocolVersion) || '2025-06-18', capabilities: { tools: {} }, serverInfo: { name: 'imperial-studio', version: '1.0.0' } });
      case 'ping':
        return ok({});
      case 'tools/list':
        return ok({ tools: listTools() });
      case 'tools/call':
        try {
          const out = await callTool(params && params.name, params && params.arguments, run);
          return ok({ content: [{ type: 'text', text: JSON.stringify(out, null, 2) }], isError: !!(out && out.ok === false) });
        } catch (e) {
          return ok({ content: [{ type: 'text', text: String((e && e.message) || e) }], isError: true });
        }
      default:
        return { jsonrpc: '2.0', id, error: { code: -32601, message: 'Method not found: ' + method } };
    }
  };
}

function startMcpServer(opts = {}) {
  const handle = createHandler(createRunner(opts));
  const input = opts.input || process.stdin;
  const output = opts.output || process.stdout;
  // Keep stdout clean for JSON-RPC.
  console.log = (...a) => process.stderr.write(a.join(' ') + '\n');
  const rl = readline.createInterface({ input, crlfDelay: Infinity });
  const send = (m) => { if (m) output.write(JSON.stringify(m) + '\n'); };
  rl.on('line', (line) => {
    if (!line.trim()) return;
    let msg;
    try { msg = JSON.parse(line); } catch { send({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } }); return; }
    handle(msg).then(send, (e) => send({ jsonrpc: '2.0', id: msg && msg.id !== undefined ? msg.id : null, error: { code: -32603, message: String(e && e.message) } }));
  });
  return new Promise((resolve) => rl.on('close', resolve));
}

module.exports = { startMcpServer, createHandler, createRunner, listTools, callTool };
