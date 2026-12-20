/**
 * Social Imperialism — Official Antigravity CLI (`agy`) & `si` CLI Endpoint (/api/cli)
 * Exposes live Antigravity CLI (`agy`) headless engine status, 21 CLI command definitions,
 * and authenticated command execution.
 */
const express = require('express');
const path = require('path');
const { CLI_COMMANDS, executeCliCommand } = require(path.resolve(__dirname, '../../../../packages/cli/commandRegistry'));
const { getAntigravityCliStatusSync, antigravityCliGenerateText } = require('@si/core/src/antigravityCliEngine');

const router = express.Router();

const CLI_INFO = {
  name: 'antigravity-social-imperialism-cli',
  antigravityBinary: 'agy',
  workspaceBinary: 'si',
  version: '1.2.44',
  entrypoint: 'node packages/cli/bin/si.js',
};

/** Public Antigravity CLI + Social Imperialism CLI discovery endpoint */
router.get('/', (req, res) => {
  const proto = req.headers['x-forwarded-proto'] || req.protocol || 'https';
  const host = req.get('host');
  const baseUrl = `${proto}://${host}`;
  const agy = getAntigravityCliStatusSync();
  res.json({
    ok: true,
    cli: CLI_INFO,
    antigravityCli: {
      installed: Boolean(agy.installed),
      enabled: Boolean(agy.enabled),
      version: agy.version || null,
      model: agy.model || 'auto',
      effort: agy.effort || 'low',
      headlessCommand: `agy --print --output-format json --model ${agy.model || 'auto'} --effort ${agy.effort || 'low'} "<prompt>"`,
    },
    apiBase: baseUrl,
    commandCount: CLI_COMMANDS.length,
    commands: CLI_COMMANDS.map((c) => ({
      name: c.name,
      cli: c.cli,
      category: c.category,
      description: c.description,
    })),
    quickStart: {
      antigravityHeadless: `agy --print --output-format json --model ${agy.model || 'auto'} --effort ${agy.effort || 'low'} "Draft a 7-day social campaign"`,
      login: `node packages/cli/bin/si.js login --api-url ${baseUrl} --email <you@brand.com> --password <password>`,
      status: `node packages/cli/bin/si.js status --api-url ${baseUrl}`,
      videoCrew: `node packages/cli/bin/si.js video crew --topic "Your topic" --genre educational_explainer`,
      leadsSweep: `node packages/cli/bin/si.js leads sweep --query "med spas" --location "Austin, TX"`,
    },
  });
});

/** Authenticated CLI command runner (`POST /api/cli/run`) */
router.post('/run', async (req, res) => {
  const { command, args = {} } = req.body || {};
  if (!command || typeof command !== 'string') {
    return res.status(400).json({ ok: false, error: 'Missing required "command" name.' });
  }

  const authHeader = req.headers.authorization || '';
  const apiKeyHeader = req.headers['x-api-key'] || '';
  const projectIdHeader = req.headers['x-project-id'] || '';

  if (!authHeader && !apiKeyHeader) {
    return res.status(401).json({
      ok: false,
      error: 'Authentication required. Sign in via `si login` or pass Authorization: Bearer <JWT>.',
    });
  }

  if (command === 'agy_prompt') {
    if (!args.prompt) {
      return res.status(400).json({ ok: false, error: 'Missing args.prompt for agy_prompt' });
    }
    try {
      const out = await antigravityCliGenerateText({
        prompt: String(args.prompt),
        systemInstruction: args.systemInstruction ? String(args.systemInstruction) : undefined,
      });
      if (!out) {
        return res.status(503).json({ ok: false, error: 'Antigravity CLI is not installed or unavailable on this host.' });
      }
      return res.json({ ok: true, command, result: out });
    } catch (err) {
      return res.status(500).json({ ok: false, command, error: err.message || 'Antigravity CLI execution failed' });
    }
  }

  const baseUrl = `http://127.0.0.1:${process.env.PORT || process.env.API_PORT || 4000}`;
  const apiCall = async (endpoint, method = 'GET', payload) => {
    const headers = { 'Content-Type': 'application/json' };
    if (authHeader) headers.Authorization = authHeader;
    if (apiKeyHeader) headers['X-API-Key'] = apiKeyHeader;
    if (projectIdHeader) headers['x-project-id'] = projectIdHeader;
    const response = await fetch(`${baseUrl}${endpoint}`, {
      method,
      headers,
      body: payload ? JSON.stringify(payload) : undefined,
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      throw new Error(data.error || `Social Imperialism API returned HTTP ${response.status}`);
    }
    return data;
  };

  try {
    const result = await executeCliCommand(command, args, apiCall);
    return res.json({ ok: true, command, result });
  } catch (err) {
    const status = /Unknown CLI command/i.test(err.message) ? 404 : 500;
    return res.status(status).json({ ok: false, command, error: err.message || 'CLI command failed' });
  }
});

module.exports = router;
