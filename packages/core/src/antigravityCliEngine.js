/**
 * Social Imperialism — Official Antigravity CLI (agy) Headless Text Engine
 * Invokes the local signed-in Antigravity CLI non-interactively via:
 *   agy -p "<prompt>" --output-format json --disable-slash-commands --effort low --model <model> --print-timeout <N>s
 *
 * Used as the PRIMARY text/strategy/JSON engine when installed & enabled,
 * with automatic capability bypass (images, multi-speaker audio TTS, binary vision, transcription)
 * and circuit-breaker failover to Gemini REST API -> OpenRouter -> OpenAI.
 */

const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');

const DEFAULT_MODEL = process.env.ANTIGRAVITY_CLI_MODEL || 'auto';
const DEFAULT_EFFORT = process.env.ANTIGRAVITY_CLI_EFFORT || 'low';
const DEFAULT_TIMEOUT_MS = Math.min(180000, Math.max(10000, Number(process.env.ANTIGRAVITY_CLI_TIMEOUT_MS) || 90000));
const DEFAULT_MAX_CONCURRENCY = Math.min(6, Math.max(1, Number(process.env.ANTIGRAVITY_CLI_MAX_CONCURRENCY) || 3));

const AVAILABLE_MODELS = [
  { id: 'auto', label: 'Auto (Recommended · Best Available Quota)' },
  { id: 'gemini-4-carbon-low', label: 'Gemini 4 Carbon (Low)' },
  { id: 'gemini-4-carbon-medium', label: 'Gemini 4 Carbon (Medium)' },
  { id: 'gemini-4-neon-low', label: 'Gemini 4 Neon (Low)' },
  { id: 'gemini-4-neon-medium', label: 'Gemini 4 Neon (Medium)' },
  { id: 'gemini-4-hydrogen-low', label: 'Gemini 4 Hydrogen (Low)' },
  { id: 'claude-sonnet-5-5-low', label: 'Claude Sonnet 5.5 (Low)' },
];

const runtimeConfig = {
  enabled: process.env.PREFER_ANTIGRAVITY_CLI !== 'false',
  model: DEFAULT_MODEL,
  effort: DEFAULT_EFFORT,
  timeoutMs: DEFAULT_TIMEOUT_MS,
  maxConcurrency: DEFAULT_MAX_CONCURRENCY,
};

let probeCache = { at: 0, installed: false, version: null, binPath: null, error: null };
let inFlightProbe = null;
let circuit = { failures: 0, openUntil: 0, lastError: null, lastSuccessAt: null, lastLatencyMs: null };
let inFlight = 0;

function resolveAgyBinary() {
  if (!process.env.ANTIGRAVITY_CLI_BIN && process.env.AGY_CLI_PATH && fs.existsSync(process.env.AGY_CLI_PATH)) {
    return process.env.AGY_CLI_PATH;
  }
  if (process.env.ANTIGRAVITY_CLI_BIN && fs.existsSync(process.env.ANTIGRAVITY_CLI_BIN)) {
    return process.env.ANTIGRAVITY_CLI_BIN;
  }
  if (process.platform === 'win32') {
    const candidates = [
      path.join(process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local'), 'agy', 'bin', 'agy.exe'),
      path.join(os.homedir(), 'AppData', 'Local', 'agy', 'bin', 'agy.exe'),
    ];
    for (const c of candidates) {
      if (fs.existsSync(c)) return c;
    }
    return 'agy.exe';
  }
  return 'agy';
}

function getAntigravityCliConfig() {
  return {
    ...runtimeConfig,
    availableModels: AVAILABLE_MODELS,
  };
}

function setAntigravityCliConfig(patch = {}) {
  if (patch.enabled !== undefined) runtimeConfig.enabled = Boolean(patch.enabled);
  if (patch.model && typeof patch.model === 'string') runtimeConfig.model = patch.model.trim();
  if (patch.effort && ['none', 'low', 'medium', 'high'].includes(String(patch.effort))) {
    runtimeConfig.effort = String(patch.effort);
  }
  if (patch.timeoutMs !== undefined) {
    runtimeConfig.timeoutMs = Math.min(120000, Math.max(10000, Number(patch.timeoutMs) || DEFAULT_TIMEOUT_MS));
  }
  if (patch.maxConcurrency !== undefined) {
    runtimeConfig.maxConcurrency = Math.min(6, Math.max(1, Number(patch.maxConcurrency) || DEFAULT_MAX_CONCURRENCY));
  }
  // Reset circuit breaker when Admin updates config
  circuit.failures = 0;
  circuit.openUntil = 0;
  probeCache.at = 0;
  return getAntigravityCliConfig();
}

function probeAntigravityCli(force = false) {
  const now = Date.now();
  if (!force && probeCache.at > 0 && now - probeCache.at < 60000) {
    return Promise.resolve({ ...probeCache });
  }
  if (!force && inFlightProbe) {
    return inFlightProbe;
  }
  const bin = resolveAgyBinary();
  const p = new Promise((resolve) => {
    let stdout = '';
    let stderr = '';
    let settled = false;
    const finish = (res) => {
      if (settled) return;
      settled = true;
      inFlightProbe = null;
      probeCache = { at: Date.now(), ...res };
      resolve({ ...probeCache });
    };
    try {
      const child = spawn(bin, ['--version'], {
        stdio: ['ignore', 'pipe', 'pipe'],
        windowsHide: true,
      });
      const timer = setTimeout(() => {
        try { child.kill(); } catch { /* ignore */ }
        finish({ installed: false, version: null, binPath: bin, error: 'Version check timed out' });
      }, 12000);
      child.stdout.on('data', (d) => { stdout += d.toString('utf8'); });
      child.stderr.on('data', (d) => { stderr += d.toString('utf8'); });
      child.on('error', (err) => {
        clearTimeout(timer);
        finish({ installed: false, version: null, binPath: bin, error: err.message });
      });
      child.on('close', (code) => {
        clearTimeout(timer);
        const ver = (stdout || stderr).trim().split(/\r?\n/)[0] || '';
        if (code === 0 && ver) {
          finish({ installed: true, version: ver, binPath: bin, error: null });
        } else {
          finish({ installed: false, version: null, binPath: bin, error: (stderr || stdout || `Exit ${code}`).trim().slice(0, 200) });
        }
      });
    } catch (err) {
      finish({ installed: false, version: null, binPath: bin, error: err.message });
    }
  });
  inFlightProbe = p;
  return p;
}

function getAntigravityCliStatusSync() {
  const now = Date.now();
  const circuitOpen = circuit.openUntil > now;
  return {
    enabled: runtimeConfig.enabled,
    installed: probeCache.installed,
    version: probeCache.version,
    binPath: probeCache.binPath || resolveAgyBinary(),
    probeError: probeCache.error,
    model: runtimeConfig.model,
    effort: runtimeConfig.effort,
    timeoutMs: runtimeConfig.timeoutMs,
    maxConcurrency: runtimeConfig.maxConcurrency,
    inFlight,
    circuitOpen,
    circuitCooldownSec: circuitOpen ? Math.ceil((circuit.openUntil - now) / 1000) : 0,
    lastError: circuit.lastError,
    lastSuccessAt: circuit.lastSuccessAt,
    lastLatencyMs: circuit.lastLatencyMs,
    availableModels: AVAILABLE_MODELS,
  };
}

function stripAnsi(text) {
  return String(text || '').replace(/\x1B\[[0-?]*[ -/]*[@-~]/g, '');
}

function parseAgyJsonOutput(rawStdout) {
  const clean = stripAnsi(rawStdout).trim();
  if (!clean) return { ok: false, error: 'Empty response from Antigravity CLI' };

  // Find the final JSON object emitted by `agy --output-format json`
  const lines = clean.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  for (let i = lines.length - 1; i >= 0; i--) {
    const line = lines[i];
    if (line.startsWith('{') && line.endsWith('}')) {
      try {
        const obj = JSON.parse(line);
        if (obj.status === 'ERROR' || obj.error) {
          return { ok: false, error: obj.error || obj.short_error || 'Antigravity CLI returned an error', raw: obj };
        }
        const text = String(obj.response || obj.text || obj.output || '').trim();
        if (text) {
          return {
            ok: true,
            text,
            usage: obj.usage || null,
            durationSec: obj.duration_seconds || null,
            conversationId: obj.conversation_id || null,
          };
        }
      } catch { /* continue scanning */ }
    }
  }

  // Try parsing entire output as JSON
  try {
    const obj = JSON.parse(clean);
    if (obj.status === 'ERROR' || obj.error) {
      return { ok: false, error: obj.error || 'Antigravity CLI error' };
    }
    const text = String(obj.response || obj.text || '').trim();
    if (text) return { ok: true, text, usage: obj.usage || null };
  } catch { /* fallback to plain text below */ }

  // If clean stdout contains non-error plain text
  if (!/AGY_ERROR:|DEADLINE_EXCEEDED|not authenticated|login required/i.test(clean)) {
    return { ok: true, text: clean };
  }
  return { ok: false, error: clean.slice(0, 240) };
}

/**
 * Primary headless text generation via official Antigravity CLI (`agy`).
 * Returns `{ text, model, provider: 'antigravity-cli', latencyMs }` or `null` to trigger automatic fallback.
 */
async function antigravityCliGenerateText({
  prompt,
  systemInstruction = '',
  model = null,
  effort = null,
  timeoutMs = null,
  bypassCircuit = false,
} = {}) {
  if (!runtimeConfig.enabled) return null;
  if (!bypassCircuit && circuit.openUntil > Date.now()) return null;
  if (inFlight >= runtimeConfig.maxConcurrency) return null;

  const probe = await probeAntigravityCli(false);
  if (!probe.installed) return null;

  const chosenModel = model || runtimeConfig.model || DEFAULT_MODEL;
  const chosenEffort = effort || runtimeConfig.effort || DEFAULT_EFFORT;
  const effectiveTimeout = Math.min(120000, Math.max(8000, Number(timeoutMs) || runtimeConfig.timeoutMs || DEFAULT_TIMEOUT_MS));
  const printTimeoutSec = Math.max(8, Math.floor(effectiveTimeout / 1000) - 2);

  const combinedPrompt = systemInstruction
    ? `${String(systemInstruction).trim()}\n\n${String(prompt || '').trim()}`
    : String(prompt || '').trim();

  if (!combinedPrompt) return null;

  // Windows CreateProcessW supports up to 32,767 chars when shell:false.
  // Place all flags BEFORE --print so agy never mistakes a flag for the prompt!
  const useStdin = combinedPrompt.length > 20000;
  const args = [
    '--output-format', 'json',
    '--disable-slash-commands',
    '--effort', chosenEffort,
    '--print-timeout', `${printTimeoutSec}s`,
  ];
  if (chosenModel && chosenModel !== 'auto') {
    args.push('--model', chosenModel);
  }
  if (useStdin) {
    args.push('--print');
  } else {
    args.push('--print', combinedPrompt);
  }

  inFlight += 1;
  const startedAt = Date.now();

  try {
    const result = await new Promise((resolve) => {
      let stdout = '';
      let stderr = '';
      let done = false;

      const finish = (val) => {
        if (done) return;
        done = true;
        resolve(val);
      };

      const child = spawn(probe.binPath || resolveAgyBinary(), args, {
        stdio: [useStdin ? 'pipe' : 'ignore', 'pipe', 'pipe'],
        windowsHide: true,
        cwd: os.tmpdir(),
        env: { ...process.env, NO_COLOR: '1', FORCE_COLOR: '0' },
      });

      const timer = setTimeout(() => {
        try { child.kill('SIGTERM'); } catch { /* ignore */ }
        finish({ ok: false, error: `Antigravity CLI exceeded ${effectiveTimeout}ms timeout` });
      }, effectiveTimeout);

      child.stdout.on('data', (chunk) => { stdout += chunk.toString('utf8'); });
      child.stderr.on('data', (chunk) => { stderr += chunk.toString('utf8'); });

      child.on('error', (err) => {
        clearTimeout(timer);
        finish({ ok: false, error: err.message });
      });

      child.on('close', (code) => {
        clearTimeout(timer);
        const parsed = parseAgyJsonOutput(stdout);
        if (parsed.ok && parsed.text) {
          finish(parsed);
        } else {
          finish({
            ok: false,
            error: parsed.error || stripAnsi(stderr).trim().slice(0, 240) || `Antigravity CLI exited with code ${code}`,
          });
        }
      });

      if (useStdin && child.stdin) {
        try {
          child.stdin.write(combinedPrompt, 'utf8');
          child.stdin.end();
        } catch { /* ignore */ }
      }
    });

    const latencyMs = Date.now() - startedAt;
    if (result?.ok && result.text) {
      circuit.failures = 0;
      circuit.openUntil = 0;
      circuit.lastError = null;
      circuit.lastSuccessAt = new Date().toISOString();
      circuit.lastLatencyMs = latencyMs;
      return {
        text: result.text,
        model: chosenModel,
        provider: 'antigravity-cli',
        latencyMs,
        usage: result.usage || null,
      };
    }

    circuit.failures += 1;
    circuit.lastError = result?.error || 'Unknown Antigravity CLI failure';
    if (circuit.failures >= 2) {
      circuit.openUntil = Date.now() + 60000;
    }
    return null;
  } finally {
    inFlight = Math.max(0, inFlight - 1);
  }
}

// Non-blocking startup probe so status is warm immediately
probeAntigravityCli(false).catch(() => {});

module.exports = {
  antigravityCliGenerateText,
  probeAntigravityCli,
  getAntigravityCliConfig,
  setAntigravityCliConfig,
  getAntigravityCliStatusSync,
  AVAILABLE_MODELS,
};
