#!/usr/bin/env node
/**
 * Social Imperialism CLI (`si`) — Official 21-Command Automation Interface
 * Connects directly to https://socialimperialism.com (or SI_API_URL / --api-url).
 *
 * Examples:
 *   si login --email you@brand.com --password <pass>
 *   si status
 *   si commands
 *   si brand extract https://yourbrand.com
 *   si brand layouts
 *   si campaign generate --days 30 --url https://yourbrand.com
 *   si notebook infographic --topic "2026 Social Playbook"
 *   si notebook audio --title "Weekly Strategy Briefing" --url https://yourbrand.com
 *   si video originality --genre educational_explainer --platform tiktok
 *   si video blueprint --topic "How to double organic reach" --genre "Breaking News"
 *   si video crew --topic "Launch story" --genre "Advertising / Paid Social"
 *   si video url-to-ad https://yourbrand.com/product
 *   si video create --title "Hook Test" --script "Stop scrolling..."
 *   si video outliers "marketing tips" --min-views 50000
 *   si schedule --platforms instagram,youtube,linkedin --text "Launch!" --ai-video
 *   si planner list [--status all]
 *   si inbox list [--status open]
 *   si inbox reply --thread <id> --body "Thanks for reaching out!"
 *   si analytics
 *   si report [--brand "My Brand"]
 *   si leads sweep --query "med spas" --location "Austin, TX" --coverage quick --limit 10
 *   si leads analyze --job <jobId>
 *   si seo run --specialist seo-snippet-hunter --input "social automation"
 *   si brain ask "How do I configure the Autonomous Media Director?"
 *   si run <command_name> --json '{"key":"value"}'
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { CLI_COMMANDS, executeCliCommand } = require('../commandRegistry');

const CONFIG_PATH = path.join(os.homedir(), '.social-imperialism-cli.json');

function readSavedConfig() {
  try {
    if (fs.existsSync(CONFIG_PATH)) {
      return JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf8'));
    }
  } catch { /* ignore */ }
  return {};
}

function writeSavedConfig(cfg) {
  fs.writeFileSync(CONFIG_PATH, JSON.stringify(cfg, null, 2), { encoding: 'utf8', mode: 0o600 });
}

function parseFlags(argv) {
  const flags = {};
  const positional = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith('--')) {
      const key = a.slice(2);
      const next = argv[i + 1];
      if (!next || next.startsWith('--')) {
        flags[key] = true;
      } else {
        flags[key] = next;
        i++;
      }
    } else {
      positional.push(a);
    }
  }
  return { positional, flags };
}

function resolveRuntime(flags) {
  const saved = readSavedConfig();
  const apiUrl = String(flags['api-url'] || process.env.SI_API_URL || saved.apiUrl || 'https://socialimperialism.com').replace(/\/$/, '');
  const token = String(flags.token || process.env.SI_API_TOKEN || saved.token || '').trim();
  const projectId = String(flags['project-id'] || process.env.SI_PROJECT_ID || saved.projectId || '').trim();
  return { apiUrl, token, projectId, saved };
}

function createApiCall({ apiUrl, token, projectId }) {
  return async function apiCall(endpoint, method = 'GET', body, options) {
    const headers = { 'Content-Type': 'application/json' };
    if (token) headers.Authorization = `Bearer ${token}`;
    if (options && options.headers && typeof options.headers === 'object') Object.assign(headers, options.headers);
    if (projectId) headers['x-project-id'] = projectId;
    const res = await fetch(`${apiUrl}${endpoint}`, {
      method,
      headers,
      body: body ? JSON.stringify(body) : undefined,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
    return data;
  };
}

function printHelp() {
  console.log(`Social Imperialism CLI (si v1.2.44) — ${CLI_COMMANDS.length} Commands
Default Server: https://socialimperialism.com (override with SI_API_URL or --api-url)

Auth & Discovery:
  si login --email <email> --password <pass> [--api-url <url>]  Sign in & save session token
  si logout                                                     Clear saved CLI session
  si status                                                     Check server health & CLI catalog
  si commands [--json]                                          List all ${CLI_COMMANDS.length} supported commands
  si run <command_name> [--json '<payload>']                    Run any command directly by registry name
  si mcp                                                        Start the Imperial Studio MCP server (stdio)

Commands:`);
  for (const c of CLI_COMMANDS) {
    console.log(`  ${c.cli.padEnd(64)} ${c.description}`);
  }
}

async function main() {
  const { positional, flags } = parseFlags(process.argv.slice(2));
  const [cmd, sub, arg] = positional;

  if (!cmd || cmd === 'help' || flags.help) {
    printHelp();
    return;
  }

  const runtime = resolveRuntime(flags);
  const apiCall = createApiCall(runtime);

  if (cmd === 'mcp') {
    const { startMcpServer } = require('../mcpServer');
    await startMcpServer({ apiUrl: runtime.apiUrl, apiKey: String(process.env.SI_API_KEY || '').trim(), token: runtime.token, projectId: runtime.projectId });
    return;
  }

  if (cmd === 'commands') {
    if (flags.json) {
      console.log(JSON.stringify({ ok: true, count: CLI_COMMANDS.length, commands: CLI_COMMANDS }, null, 2));
    } else {
      for (const c of CLI_COMMANDS) {
        console.log(`[${c.category}] ${c.name}\n  Usage: ${c.cli}\n  ${c.description}\n`);
      }
    }
    return;
  }

  if (cmd === 'status') {
    const [health, cli] = await Promise.all([
      apiCall('/health', 'GET'),
      apiCall('/api/cli', 'GET'),
    ]);
    console.log(JSON.stringify({
      ok: true,
      apiUrl: runtime.apiUrl,
      authenticated: Boolean(runtime.token),
      health,
      cli: { version: cli.cli?.version, commandCount: cli.commandCount },
    }, null, 2));
    return;
  }

  if (cmd === 'login') {
    const email = flags.email || sub;
    const password = flags.password || arg;
    if (!email || !password) {
      throw new Error('Usage: si login --email you@brand.com --password <password>');
    }
    const res = await apiCall('/api/auth/login', 'POST', { email, password });
    if (!res.token) throw new Error(res.error || 'Login did not return a session token');
    writeSavedConfig({
      apiUrl: runtime.apiUrl,
      token: res.token,
      email: res.user?.email || email,
      projectId: res.project?.id || runtime.projectId || '',
      savedAt: new Date().toISOString(),
    });
    console.log(JSON.stringify({
      ok: true,
      message: `Signed in as ${res.user?.email || email} (${runtime.apiUrl})`,
      projectId: res.project?.id || null,
    }, null, 2));
    return;
  }

  if (cmd === 'logout') {
    if (fs.existsSync(CONFIG_PATH)) fs.unlinkSync(CONFIG_PATH);
    console.log(JSON.stringify({ ok: true, message: 'CLI session cleared.' }, null, 2));
    return;
  }

  if (cmd === 'run') {
    if (!sub) throw new Error('Usage: si run <command_name> [--json \'{"key":"value"}\']');
    const payload = flags.json ? JSON.parse(String(flags.json)) : {};
    const out = await executeCliCommand(sub, payload, apiCall);
    console.log(JSON.stringify(out, null, 2));
    return;
  }

  // Brand & Campaigns
  if (cmd === 'brand' && sub === 'extract') {
    const url = arg || flags.url;
    if (!url) throw new Error('Provide a website URL: si brand extract https://example.com');
    console.log(JSON.stringify(await executeCliCommand('extract_brand_dna', { url }, apiCall), null, 2));
    return;
  }
  if (cmd === 'brand' && sub === 'layouts') {
    console.log(JSON.stringify(await executeCliCommand('list_brand_layouts', {}, apiCall), null, 2));
    return;
  }
  if (cmd === 'campaign' && sub === 'generate') {
    console.log(JSON.stringify(await executeCliCommand('generate_30day_campaign', {
      days: Number(flags.days) || 30,
      websiteUrl: flags.url || arg,
    }, apiCall), null, 2));
    return;
  }

  // Notebook Creative Studio
  if (cmd === 'notebook' && sub === 'infographic') {
    const topic = flags.topic || arg;
    if (!topic) throw new Error('Provide --topic: si notebook infographic --topic "2026 Growth Strategy"');
    console.log(JSON.stringify(await executeCliCommand('generate_notebook_infographic', {
      topic,
      sourceUrl: flags.url,
      sourceText: flags.text,
      style: flags.style || 'executive-editorial',
      includeAiPoster: flags['no-poster'] ? false : true,
    }, apiCall), null, 2));
    return;
  }
  if (cmd === 'notebook' && sub === 'audio') {
    const title = flags.title || arg;
    if (!title) throw new Error('Provide --title: si notebook audio --title "Weekly Briefing"');
    console.log(JSON.stringify(await executeCliCommand('generate_notebook_audio', {
      title,
      sourceUrl: flags.url,
      sourceText: flags.text,
      tone: flags.tone || 'conversational, insightful, energetic',
    }, apiCall), null, 2));
    return;
  }

  // Video Studio & Autonomous Media Director
  if (cmd === 'video' && sub === 'url-to-ad') {
    const url = arg || flags.url;
    if (!url) throw new Error('Provide a product URL: si video url-to-ad https://example.com/product');
    console.log(JSON.stringify(await executeCliCommand('url_to_video_ad', {
      url,
      funnelStage: flags.stage || 'BOFU',
    }, apiCall), null, 2));
    return;
  }
  if (cmd === 'video' && sub === 'create') {
    if (!flags.title || !flags.script) {
      throw new Error('Usage: si video create --title "Title" --script "Script text"');
    }
    console.log(JSON.stringify(await executeCliCommand('create_video_project', {
      title: flags.title,
      scriptText: flags.script,
      mode: flags.mode || 'talking_head',
      formatTemplate: flags.format || 'standard',
      isAiGenerated: flags['ai-video'] !== false,
    }, apiCall), null, 2));
    return;
  }
  if (cmd === 'video' && sub === 'outliers') {
    const query = arg || flags.query || 'marketing tips';
    console.log(JSON.stringify(await executeCliCommand('discover_viral_outliers', {
      query,
      minViews: Number(flags['min-views']) || 50000,
    }, apiCall), null, 2));
    return;
  }
  if (cmd === 'video' && sub === 'originality') {
    console.log(JSON.stringify(await executeCliCommand('evaluate_video_originality', {
      genre: flags.genre || 'educational_explainer',
      targetPlatform: flags.platform || 'youtube_shorts',
      durationSec: Number(flags.duration) || 65,
      rawClipPct: flags['raw-clip-pct'] != null ? Number(flags['raw-clip-pct']) : 0.15,
      humanFacePct: flags['face-pct'] != null ? Number(flags['face-pct']) : 0.45,
      voiceoverPct: flags['vo-pct'] != null ? Number(flags['vo-pct']) : 0.85,
    }, apiCall), null, 2));
    return;
  }
  if (cmd === 'video' && sub === 'blueprint') {
    const topic = flags.topic || arg;
    if (!topic) throw new Error('Usage: si video blueprint --topic "Topic" [--genre educational_explainer]');
    console.log(JSON.stringify(await executeCliCommand('generate_viral_video_manifest', {
      topic,
      script: flags.script || '',
      genre: flags.genre || 'educational_explainer',
      deliverable: flags.deliverable || 'Short-Form Reel/TikTok (9:16)',
      aspectRatio: flags.aspect || '9:16',
      durationSec: Number(flags.duration) || 65,
    }, apiCall), null, 2));
    return;
  }
  if (cmd === 'video' && sub === 'crew') {
    const topic = flags.topic || arg;
    console.log(JSON.stringify(await executeCliCommand('run_autonomous_video_crew', {
      topic,
      genre: flags.genre || 'educational_explainer',
      durationSec: Number(flags.duration) || 65,
      autoQueue: Boolean(flags['auto-queue']),
    }, apiCall), null, 2));
    return;
  }
  if (cmd === 'video' && sub === 'explainer') {
    const topic = flags.topic || arg;
    if (!topic) throw new Error('Usage: si video explainer --topic "<topic>" [--style spatial-glass-tour] [--aspect 9:16]');
    console.log(JSON.stringify(await executeCliCommand('generate_code_motion_explainer', {
      topic,
      styleId: flags.style || '',
      genre: flags.genre || 'educational_explainer',
      aspectRatio: flags.aspect || '9:16',
      durationSec: Number(flags.duration) || 16,
    }, apiCall), null, 2));
    return;
  }
  if (cmd === 'video' && sub === 'readcheck') {
    console.log(JSON.stringify(await executeCliCommand('run_code_motion_readcheck', {
      aspectRatio: flags.aspect || '9:16',
    }, apiCall), null, 2));
    return;
  }

  // Publishing, Planner & Inbox
  if (cmd === 'schedule') {
    const platforms = String(flags.platforms || 'instagram,linkedin').split(',').map((s) => s.trim()).filter(Boolean);
    console.log(JSON.stringify(await executeCliCommand('schedule_post_with_ai_disclosure', {
      content: flags.text || '',
      platforms,
      mediaUrl: flags.video || flags.media || null,
      scheduledFor: flags.at || undefined,
      isAiVideo: Boolean(flags['ai-video']),
      aiDisclosureConfirmed: true,
    }, apiCall), null, 2));
    return;
  }
  if (cmd === 'planner' && (sub === 'list' || !sub)) {
    console.log(JSON.stringify(await executeCliCommand('list_planner_posts', { status: flags.status || 'all' }, apiCall), null, 2));
    return;
  }
  if (cmd === 'inbox' && (sub === 'list' || !sub)) {
    console.log(JSON.stringify(await executeCliCommand('list_inbox_threads', { status: flags.status || 'open' }, apiCall), null, 2));
    return;
  }
  if (cmd === 'inbox' && sub === 'reply') {
    if (!flags.thread || !flags.body) throw new Error('Usage: si inbox reply --thread <threadId> --body "<reply>"');
    console.log(JSON.stringify(await executeCliCommand('reply_inbox_thread', {
      threadId: flags.thread,
      body: flags.body,
      direction: flags.direction || 'outbound',
    }, apiCall), null, 2));
    return;
  }

  // Analytics & Reports
  if (cmd === 'analytics') {
    console.log(JSON.stringify(await executeCliCommand('get_video_analytics', {}, apiCall), null, 2));
    return;
  }
  if (cmd === 'report') {
    console.log(JSON.stringify(await executeCliCommand('get_white_label_report', { brandName: flags.brand || '' }, apiCall), null, 2));
    return;
  }

  // Local Maps Leads, SEO War Room & Brain
  if (cmd === 'leads' && sub === 'sweep') {
    if (!flags.query || !flags.location) {
      throw new Error('Usage: si leads sweep --query "med spas" --location "Austin, TX"');
    }
    console.log(JSON.stringify(await executeCliCommand('run_local_maps_lead_sweep', {
      query: flags.query,
      location: flags.location,
      coverage: flags.coverage || 'quick',
      limit: Number(flags.limit) || 10,
      radiusKm: Number(flags.radius) || 4,
      extractEmails: Boolean(flags.emails),
    }, apiCall), null, 2));
    return;
  }
  if (cmd === 'leads' && sub === 'analyze') {
    const jobId = flags.job || arg;
    if (!jobId) throw new Error('Usage: si leads analyze --job <jobId>');
    console.log(JSON.stringify(await executeCliCommand('analyze_local_maps_leads', { jobId }, apiCall), null, 2));
    return;
  }
  if (cmd === 'seo' && sub === 'run') {
    const input = flags.input || arg;
    if (!input) throw new Error('Usage: si seo run --specialist seo-snippet-hunter --input "<topic>"');
    console.log(JSON.stringify(await executeCliCommand('run_seo_war_room_specialist', {
      specialistId: flags.specialist || 'seo-snippet-hunter',
      input,
    }, apiCall), null, 2));
    return;
  }
  if (cmd === 'brain' && sub === 'ask') {
    const question = positional.slice(2).join(' ') || flags.question;
    if (!question) throw new Error('Usage: si brain ask "<question>"');
    console.log(JSON.stringify(await executeCliCommand('ask_imperialism_brain', { question }, apiCall), null, 2));
    return;
  }
  if (cmd === 'profiles' && sub === 'audit') {
    console.log(JSON.stringify(await executeCliCommand('audit_all_isolated_profiles', { maxProfiles: Number(flags.max) || 36 }, apiCall), null, 2));
    return;
  }
  if (cmd === 'profiles' && sub === 'sleep') {
    console.log(JSON.stringify(await executeCliCommand('run_deepsleep_sweep', {
      idleMinutes: Number(flags['idle-minutes']) || 10,
      forceAllIdle: Boolean(flags.force),
    }, apiCall), null, 2));
    return;
  }
  if (cmd === 'approvals' && (sub === 'list' || !sub)) {
    console.log(JSON.stringify(await executeCliCommand('list_approval_cards', { status: flags.status || 'pending' }, apiCall), null, 2));
    return;
  }
  if (cmd === 'webdav' && (sub === 'sync' || !sub)) {
    console.log(JSON.stringify(await executeCliCommand('webdav_encrypted_sync', { action: flags.action || 'status' }, apiCall), null, 2));
    return;
  }

  // Document Vision OCR
  if (cmd === 'ocr' && (sub === 'status' || !sub)) {
    console.log(JSON.stringify(await executeCliCommand('ocr_engine_status', {}, apiCall), null, 2));
    return;
  }
  if (cmd === 'ocr' && sub === 'scan') {
    const filePath = flags.file || arg;
    let payload = {
      mode: flags.mode || 'standard',
      languageHint: flags.lang || 'auto',
      rawText: flags.text || undefined,
      fileName: flags.name || (filePath ? path.basename(String(filePath)) : 'cli-input.txt'),
    };
    if (filePath && fs.existsSync(String(filePath))) {
      const buf = fs.readFileSync(String(filePath));
      payload.fileBase64 = buf.toString('base64');
    } else if (!payload.rawText) {
      throw new Error('Usage: si ocr scan --file <path> [--mode standard|brand_doc|competitor_teardown|thumbnail_audit] OR --text "<text>"');
    }
    console.log(JSON.stringify(await executeCliCommand('ocr_scan_document', payload, apiCall), null, 2));
    return;
  }
  if (cmd === 'ocr' && sub === 'to-brand') {
    const scanId = flags.scan || arg;
    if (!scanId) throw new Error('Usage: si ocr to-brand --scan <scanId>');
    console.log(JSON.stringify(await executeCliCommand('ocr_send_to_brand', { scanId }, apiCall), null, 2));
    return;
  }

  // Live Data Gateway
  if (cmd === 'data' && (sub === 'status' || !sub)) {
    console.log(JSON.stringify(await executeCliCommand('live_data_status', {}, apiCall), null, 2));
    return;
  }
  if (cmd === 'data' && sub === 'seo') {
    const keyword = flags.keyword || arg;
    const domain = flags.domain || undefined;
    if (!keyword && !domain) throw new Error('Usage: si data seo --keyword "<keyword>" [--domain "<domain>"]');
    console.log(JSON.stringify(await executeCliCommand('live_data_seo', {
      keyword,
      domain,
      limit: Number(flags.limit) || 10,
    }, apiCall), null, 2));
    return;
  }
  if (cmd === 'data' && sub === 'enrich') {
    const domain = flags.domain || arg;
    const fullName = flags.name || undefined;
    const email = flags.email || undefined;
    const linkedinUrl = flags.linkedin || undefined;
    if (!domain && !email && !linkedinUrl) {
      throw new Error('Usage: si data enrich --domain "<domain>" [--name "<fullName>"] [--email "<email>"]');
    }
    console.log(JSON.stringify(await executeCliCommand('live_data_enrich', {
      domain,
      fullName,
      email,
      linkedinUrl,
    }, apiCall), null, 2));
    return;
  }
  if (cmd === 'data' && sub === 'ads') {
    const query = flags.query || arg;
    if (!query) throw new Error('Usage: si data ads --query "<topic or brand>" [--platform all|tiktok|instagram|youtube|meta]');
    console.log(JSON.stringify(await executeCliCommand('live_data_ads', {
      query,
      platform: flags.platform || 'all',
      limit: Number(flags.limit) || 8,
    }, apiCall), null, 2));
    return;
  }

  // Video engineering knowledge (deterministic local commands)
  if (cmd === 'video' && ['pacing', 'genres', 'platforms', 'components', 'shot-sheet', 'triage', 'pass-everywhere'].includes(sub)) {
    const name = 'video_' + sub.replace(/-/g, '_');
    const a = { ...flags };
    if (sub === 'shot-sheet' && arg && !a.template) a.template = arg;
    if (a.duration !== undefined && a.durationSec === undefined) a.durationSec = a.duration;
    console.log(JSON.stringify(await executeCliCommand(name, a, apiCall), null, 2));
    return;
  }
  if (cmd === 'knowledge') {
    console.log(JSON.stringify(await executeCliCommand('knowledge', { ...flags, op: sub || 'list', target: arg }, apiCall), null, 2));
    return;
  }
  if (cmd === 'campaign' && sub === 'matrix') {
    console.log(JSON.stringify(await executeCliCommand('campaign_matrix', { ...flags, brief: flags.brief || arg }, apiCall), null, 2));
    return;
  }

  // Full-platform campaign setup & audit (read-only; secrets are never accepted as arguments)
  {
    const setupNames = ['campaign_setup_audit', 'where_am_i', 'token_vault_status', 'accounts_inventory', 'module_setup_guide'];
    const dashed = String(cmd).replace(/-/g, '_');
    if (setupNames.includes(dashed)) {
      const secretFlag = Object.keys(flags).find((k) => /(secret|password|api-?key|client-?id|credential|^value$|^token$)/i.test(k));
      if (secretFlag) throw new Error('Secrets are not accepted as CLI arguments. Enter tokens only in the secure Integrations / Vault / Settings input.');
      const a = { ...flags };
      if (sub && !a.module && dashed === 'module_setup_guide') a.module = sub;
      if (sub && !a.route && dashed === 'where_am_i') a.route = sub;
      console.log(JSON.stringify(await executeCliCommand(dashed, a, apiCall), null, 2));
      return;
    }
  }

  throw new Error(`Unknown command: ${positional.join(' ')}. Run "si help" to view all ${CLI_COMMANDS.length} commands.`);
}

main().catch((err) => {
  console.error('Error:', err.message);
  process.exit(1);
});
