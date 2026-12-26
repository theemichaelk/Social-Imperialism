/** Typed frontend client for /api/commando/* (Engagement Commando — First-Comment Radar). */
import { apiFetch } from '@/lib/api';

/** apiFetch is untyped; narrow its JSON result to the declared Commando response shape. */
async function commandoFetch<T>(path: string, options?: RequestInit): Promise<T> {
  return (await apiFetch(path, options)) as T;
}

export type CommandoMode = 'draft_first' | 'auto_approved';

export interface CommandoScopeQuery {
  campaignId?: string;
  projectId?: string;
}

export interface CommandoPlatform {
  id: string;
  label: string;
  primaryTier: number;
  fallbackTier: number | null;
  tiers: number[];
  draftOnly: boolean;
  tone: string;
  readiness: string;
  keyConfigured: boolean;
  hourlyUtilization: number;
}

export interface CommandoWatchlist {
  id: string;
  name: string;
  niches: string[];
  keywords: string[];
  hashtags: string[];
  brandsToWatch: string[];
  targetAccounts: string[];
  platforms: string[];
  replyStyle: 'standard' | 'puzzle_tease' | 'authority_insight';
  schedule: string;
  maxCommentsPerRun: number;
  mode: CommandoMode;
  enabled: boolean;
  lastRunAt: string | null;
}

export interface CommandoDraft {
  id: string;
  platform: string;
  postId: string | null;
  targetUrl: string | null;
  comment: string;
  status: 'pending' | 'approved' | 'rejected';
  replyStyle: string;
  createdAt: string;
}

export interface CommandoApiError extends Error {
  status?: number;
  code?: string;
  requiresApproval?: boolean;
  secureInputRequired?: boolean;
}

export const COMMANDO_PLATFORMS = [
  'facebook_business_page', 'facebook_pages', 'facebook_personal', 'instagram', 'twitter', 'youtube', 'tiktok',
  'pinterest', 'snapchat', 'threads', 'twitch', 'bluesky', 'linkedin', 'linkedin_company', 'quora', 'google_business',
  'reddit', 'discord', 'tumblr', 'flickr', 'medium', 'whatsapp', 'telegram',
] as const;

function qs(params: Record<string, string | number | undefined | null>): string {
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== null && String(v) !== '') sp.set(k, String(v));
  }
  const s = sp.toString();
  return s ? `?${s}` : '';
}

const enc = (s: string) => encodeURIComponent(s);

export const commandoApi = {
  platforms: (q: CommandoScopeQuery = {}) => commandoFetch<{ ok: boolean; platforms: CommandoPlatform[] }>(`/api/commando/platforms${qs({ ...q })}`),
  listWatchlists: (q: CommandoScopeQuery = {}) => commandoFetch<{ ok: boolean; watchlists: CommandoWatchlist[]; settings: Record<string, unknown> }>(`/api/commando/watchlists${qs({ ...q })}`),
  createWatchlist: (body: Partial<CommandoWatchlist> & { confirmCritical?: boolean; campaignId?: string }) =>
    commandoFetch<{ ok: boolean; watchlist: CommandoWatchlist }>('/api/commando/watchlists', { method: 'POST', body: JSON.stringify(body) }),
  updateWatchlist: (id: string, body: Partial<CommandoWatchlist> & { confirmCritical?: boolean }) =>
    commandoFetch<{ ok: boolean; watchlist: CommandoWatchlist }>(`/api/commando/watchlists/${enc(id)}`, { method: 'PATCH', body: JSON.stringify(body) }),
  deleteWatchlist: (id: string) => commandoFetch<{ ok: boolean }>(`/api/commando/watchlists/${enc(id)}`, { method: 'DELETE' }),
  runSweep: (id: string, body: { dryRun?: boolean; mode?: CommandoMode; confirmCritical?: boolean; candidates?: unknown[] } = {}) =>
    commandoFetch<Record<string, unknown>>(`/api/commando/watchlists/${enc(id)}/run`, { method: 'POST', body: JSON.stringify(body) }),
  queue: (status = 'pending') => commandoFetch<{ ok: boolean; total: number; drafts: CommandoDraft[] }>(`/api/commando/queue${qs({ status })}`),
  approveDraft: (draftId: string, body: { comment?: string } = {}) =>
    commandoFetch<Record<string, unknown>>(`/api/commando/queue/${enc(draftId)}/approve`, { method: 'POST', body: JSON.stringify(body) }),
  rejectDraft: (draftId: string) => commandoFetch<Record<string, unknown>>(`/api/commando/queue/${enc(draftId)}/reject`, { method: 'POST', body: '{}' }),
  ledger: (q: { limit?: number; offset?: number } = {}) => commandoFetch<{ ok: boolean; total: number; entries: Record<string, unknown>[]; stats: Record<string, number> }>(`/api/commando/ledger${qs(q)}`),
  diagnostics: () => commandoFetch<Record<string, unknown>>('/api/commando/diagnostics'),
  seedRoutines: () => commandoFetch<Record<string, unknown>>('/api/commando/routines/seed', { method: 'POST', body: '{}' }),
  analytics: (q: { range?: '7d' | '30d' | '90d'; platform?: string } = {}) => commandoFetch<{ ok: boolean; metrics: Record<string, number | null>; rateBudget: unknown[] }>(`/api/commando/analytics${qs(q)}`),
  rateBudget: () => commandoFetch<{ ok: boolean; platforms: Array<{ platform: string; hourly: { used: number; cap: number; utilization: number }; backoff: unknown }> }>('/api/commando/rate-budget'),
  publishWatch: () => commandoFetch<{ ok: boolean; entries: Array<Record<string, unknown>>; windowMinutes: number }>('/api/commando/publish-watch'),
  updatePublishWatch: (postId: string, body: { action: 'pause' | 'resume' | 'extend' | 'stop'; minutes?: number }) =>
    commandoFetch<Record<string, unknown>>(`/api/commando/publish-watch/${enc(postId)}`, { method: 'PATCH', body: JSON.stringify(body) }),
  moduleContext: (moduleId: string) => commandoFetch<CommandoModuleContext>(`/api/commando/modules/${enc(moduleId)}`),
  onboardingStart: (body: { source?: string } = {}) => commandoFetch<{ ok: boolean; session: OnboardingSession }>('/api/commando/onboarding/start', { method: 'POST', body: JSON.stringify(body) }),
  onboardingStatus: (sessionId: string) => commandoFetch<{ ok: boolean; session: OnboardingSession }>(`/api/commando/onboarding/${enc(sessionId)}`),
  onboardingIntake: (sessionId: string, fields: Record<string, unknown>) =>
    commandoFetch<{ ok: boolean; status: string; session?: OnboardingSession; secureInputRequired?: boolean }>(`/api/commando/onboarding/${enc(sessionId)}/intake`, { method: 'POST', body: JSON.stringify(fields) }),
  /** Secure-input modal only. Values are never placed in chat state. */
  onboardingSecrets: (sessionId: string, body: { platform: string; credentials: Record<string, string>; approved?: boolean }) =>
    commandoFetch<{ ok: boolean; stored: Record<string, unknown> }>(`/api/commando/onboarding/${enc(sessionId)}/secrets`, { method: 'POST', body: JSON.stringify(body) }),
  onboardingProvision: (sessionId: string, body: Record<string, unknown> = {}) =>
    commandoFetch<{ ok: boolean; session: OnboardingSession }>(`/api/commando/onboarding/${enc(sessionId)}/provision`, { method: 'POST', body: JSON.stringify(body) }),
  onboardingCompleteCheckpoint: (sessionId: string, checkpointId: string) =>
    commandoFetch<{ ok: boolean; session: OnboardingSession }>(`/api/commando/onboarding/${enc(sessionId)}/checkpoints/${enc(checkpointId)}/complete`, { method: 'POST', body: JSON.stringify({ confirmed: true }) }),
  onboardingLaunch: (sessionId: string, body: { mode?: CommandoMode; confirmCritical?: boolean } = {}) =>
    commandoFetch<{ ok: boolean; launch: Record<string, unknown>; session: OnboardingSession }>(`/api/commando/onboarding/${enc(sessionId)}/launch`, { method: 'POST', body: JSON.stringify(body) }),
};

export interface CommandoModuleContext {
  ok: boolean;
  moduleId: string;
  group: string;
  label: string;
  capability: string;
  enabled: boolean;
  whiteLabel: string;
  data: Record<string, unknown>;
  commandCenter: string;
}

export interface OnboardingCheckpoint {
  checkpointId: string;
  platform: string;
  step: string;
  status: 'open' | 'completed';
  handoff: { title: string; href: string; note: string };
}

export interface OnboardingSession {
  sessionId: string;
  status: string;
  intake: Record<string, unknown>;
  intakeComplete: boolean;
  platforms: Record<string, { platform: string; state: string; tier?: string; checkpointId?: string | null; remediation?: string }>;
  checkpoints: OnboardingCheckpoint[];
  secretsStored: Array<{ platform: string; encryptedAtRest: boolean }>;
  verification: Record<string, unknown>;
  launch: Record<string, unknown> | null;
}

// ---- Viral Format Deconstructor & Replicator (Viral Format Studio) ----
export interface ViralKitSummary {
  kitId: string;
  jobId: string;
  formatName: string;
  rootFolderName: string;
  batchFolderName: string;
  status: string;
  variations: number;
  drive: { folderId: string; link: string; verified: boolean } | null;
  createdAt: string;
}

export interface ViralJob {
  jobId: string;
  kitId: string | null;
  status: string;
  message?: string;
  reason?: string;
  study?: { formatName: string; formatFamily: string; hook?: { text: string; type: string }; commentTrigger?: string };
  captionBlueprint?: { structure?: string[]; spacerPattern?: string };
}

export interface ViralVariation {
  id: string;
  file: string;
  day: string;
  slot: string;
  hook: string;
  caption: string;
  status: string;
  qa?: { score: number; passed: boolean };
}

export interface ViralDrivePlan {
  planId: string;
  kitId: string;
  status: string;
  fileCount: number;
  rootFolder: { name: string; existingId: string | null };
}

export const viralDeconstructorApi = {
  startJob: (body: Record<string, unknown>) =>
    commandoFetch<{ ok: boolean; status: string; job: ViralJob; kit?: ViralKitSummary }>('/api/commando/deconstruct/jobs', { method: 'POST', body: JSON.stringify(body) }),
  listJobs: () => commandoFetch<{ ok: boolean; jobs: ViralJob[]; kits: ViralKitSummary[] }>('/api/commando/deconstruct/jobs'),
  getJob: (jobId: string) => commandoFetch<{ ok: boolean; job: ViralJob; kit: ViralKitSummary | null }>(`/api/commando/deconstruct/jobs/${enc(jobId)}`),
  downloadKitZip: (kitId: string) => commandoFetch<{ ok: boolean; kitId: string; zip: { fileName: string; sizeBytes: number; bytesBase64: string } }>(`/api/commando/deconstruct/kits/${enc(kitId)}?zip=1`),
  getKit: (kitId: string) => commandoFetch<{ ok: boolean; kit: ViralKitSummary & { tree: Array<{ path: string; type: string }> } }>(`/api/commando/deconstruct/kits/${enc(kitId)}`),
  listComponents: (kitId: string, part: 'words' | 'backgrounds' | 'characters') =>
    commandoFetch<{ ok: boolean; part: string; folder: string; files: Array<{ name: string; sizeBytes: number }>; metadata: unknown }>(`/api/commando/deconstruct/kits/${enc(kitId)}/components/${enc(part)}`),
  generateVariations: (kitId: string, body: { count?: number; niches?: string[]; platforms?: string[]; slots?: string[] } = {}) =>
    commandoFetch<{ ok: boolean; variations: ViralVariation[]; contactSheets: string[]; stats: Record<string, number> }>(`/api/commando/deconstruct/kits/${enc(kitId)}/variations`, { method: 'POST', body: JSON.stringify(body) }),
  listVariations: (kitId: string) =>
    commandoFetch<{ ok: boolean; variations: ViralVariation[]; contactSheets: string[] }>(`/api/commando/deconstruct/kits/${enc(kitId)}/variations`),
  planDriveExport: (kitId: string, body: { parentFolderId?: string } = {}) =>
    commandoFetch<{ ok: boolean; plan: ViralDrivePlan }>(`/api/commando/deconstruct/kits/${enc(kitId)}/drive-export/plan`, { method: 'POST', body: JSON.stringify(body) }),
  /** approved must be literal true; the API returns 428 otherwise. */
  driveExport: (kitId: string, approved: true) =>
    commandoFetch<{ ok: boolean; status: string; drive?: { folderId: string; link: string; verified: boolean } }>(`/api/commando/deconstruct/kits/${enc(kitId)}/drive-export`, { method: 'POST', body: JSON.stringify({ approved }) }),
  handoff: (kitId: string, to: 'library' | 'design' | 'create' | 'scheduler') =>
    commandoFetch<{ ok: boolean; drafts: Array<Record<string, unknown>>; draftOnly: boolean }>(`/api/commando/deconstruct/kits/${enc(kitId)}/handoff`, { method: 'POST', body: JSON.stringify({ to }) }),
};

// ---- Categorized Viral Template Library ----
export interface ViralTemplateExample {
  exampleId: string;
  fileName: string;
  categories: string[];
  gold: boolean;
  source: string;
  mime: string;
  width: number | null;
  height: number | null;
  label: string | null;
  previewDataUrl?: string;
}

export interface ViralTemplateLayer {
  folder: string;
  summary?: string;
  formulas?: string[];
  templates?: string[];
}

export interface ViralTemplate {
  templateId: string;
  formatName: string;
  categories: string[];
  keywords: string[];
  niches: string[];
  drive: { folderId: string | null; folderName: string | null; link: string | null } | null;
  layers: { words?: ViralTemplateLayer; background?: ViralTemplateLayer; character?: ViralTemplateLayer } | null;
  captionBlueprint: { formulas?: string[] } | null;
  goldExample: string | null;
  builtIn: boolean;
  source: string;
  examples: ViralTemplateExample[];
  exampleCount: number;
  hasGoldExample: boolean;
}

export interface ViralTemplateRecommendation {
  templateId: string;
  formatName: string;
  categories: string[];
  score: number;
  reasons: string[];
  examples: ViralTemplateExample[];
}

export interface ViralTemplateListResponse {
  ok: boolean;
  category: string | null;
  total: number;
  count: number;
  categories: string[];
  firstClassCategories: string[];
  templates: ViralTemplate[];
  recommendations?: ViralTemplateRecommendation[];
}

export const viralTemplateLibraryApi = {
  list: (q: { category?: string; search?: string; topic?: string; niche?: string; previews?: boolean } = {}) =>
    commandoFetch<ViralTemplateListResponse>(`/api/commando/deconstruct/templates${qs({ category: q.category, search: q.search, topic: q.topic, niche: q.niche, previews: q.previews === false ? '0' : undefined })}`),
  upsert: (body: { templateId?: string; formatName?: string; categories?: string[]; keywords?: string[]; niches?: string[] }) =>
    commandoFetch<{ ok: boolean; created: boolean; template: ViralTemplate }>('/api/commando/deconstruct/templates', { method: 'POST', body: JSON.stringify(body) }),
  addExample: (templateId: string, body: { bytesBase64?: string; mimeType?: string; fileName?: string; url?: string; categories?: string[]; label?: string; gold?: boolean }) =>
    commandoFetch<{ ok: boolean; duplicate: boolean; templateId: string; example: ViralTemplateExample; template: ViralTemplate }>(`/api/commando/deconstruct/templates/${enc(templateId)}/examples`, { method: 'POST', body: JSON.stringify(body) }),
  assignCategories: (templateId: string, categories: string[], mode: 'replace' | 'add' | 'remove' = 'replace') =>
    commandoFetch<{ ok: boolean; templateId: string; categories: string[]; template: ViralTemplate }>(`/api/commando/deconstruct/templates/${enc(templateId)}/categories`, { method: 'PATCH', body: JSON.stringify({ categories, mode }) }),
};

// ---- Content Sourcing & Publishing (Auto-Source & Publish) ----
export interface SourcingProfile {
  id: string;
  url: string;
  platform: string;
  displayName: string;
  bio: string;
  postCount: number;
  fallbackUsed: boolean;
  analyzedAt: string;
  topPosts: Array<{ rank: number; text: string; engagementScore: number; image: string | null; url: string | null }>;
  style: {
    visual: { palette: string[]; tone: string; layoutHints: string[] };
    hookPatterns: Array<{ pattern: string; count: number; share: number }>;
    ctaPatterns: Array<{ pattern: string; count: number }>;
    linkInComments: boolean;
  };
}

export interface SourcingFeed {
  id: string;
  url: string;
  name: string | null;
  enabled: boolean;
  lastStatus: string;
  lastPolledAt: string | null;
  pendingCount?: number;
}

export interface SourcingRule {
  id: string;
  name: string;
  source: { type: 'profile_url' | 'rss_feed'; profileId?: string; url?: string; feedId?: string };
  templates: { strategy: string; templateIds: string[]; categories: string[] };
  timing: { slots: string[]; timezone: string };
  cadence: { type: 'daily_count' | 'weekdays' | 'interval_hours' | 'on_new_rss_item'; dailyCount: number; weekdays: string[]; intervalHours: number; dailyCap: number };
  platforms: string[];
  brandGroupId: string | null;
  mode: 'approval_queue' | 'auto_schedule';
  enabled: boolean;
}

export interface SourcingQueueItem {
  id: string;
  ruleId: string;
  status: 'pending_approval' | 'scheduled' | 'rejected' | string;
  scheduledAt: string | null;
  templateId: string | null;
  caption: string;
  slots?: { words?: { text: string }; background?: { image: string | null }; character?: { subject: string | null } };
}

export interface SourcingOverview {
  ok: boolean;
  frozen: boolean;
  profiles: number;
  feeds: number;
  rules: number;
  queue: { pending_approval: number; scheduled: number; approved: number; rejected: number };
}

const SRC = '/api/commando/sourcing';

export const contentSourcingApi = {
  overview: () => commandoFetch<SourcingOverview>(`${SRC}/overview`),
  analyzeProfile: (body: { url: string; samplePosts?: Array<string | Record<string, unknown>>; bio?: string; displayName?: string }) =>
    commandoFetch<{ ok: boolean; status: string; message?: string; profile?: SourcingProfile }>(`${SRC}/profiles/analyze`, { method: 'POST', body: JSON.stringify(body) }),
  listProfiles: () => commandoFetch<{ ok: boolean; profiles: SourcingProfile[] }>(`${SRC}/profiles`),
  deconstructWinner: (profileId: string, body: { rank?: number; categories?: string[] } = {}) =>
    commandoFetch<{ ok: boolean; template: { templateId: string; formatName: string; categories: string[] } }>(`${SRC}/profiles/${enc(profileId)}/deconstruct-winner`, { method: 'POST', body: JSON.stringify(body) }),
  reproduce: (profileId: string, body: { count?: number; topics?: string[]; brandGroupId?: string } = {}) =>
    commandoFetch<{ ok: boolean; drafts: Array<{ words: string; caption: string }> }>(`${SRC}/profiles/${enc(profileId)}/reproduce`, { method: 'POST', body: JSON.stringify(body) }),
  listFeeds: () => commandoFetch<{ ok: boolean; feeds: SourcingFeed[] }>(`${SRC}/feeds`),
  connectFeed: (body: { url: string; name?: string; filters?: Record<string, string[]> }) =>
    commandoFetch<{ ok: boolean; feed: SourcingFeed }>(`${SRC}/feeds`, { method: 'POST', body: JSON.stringify(body) }),
  deleteFeed: (feedId: string) => commandoFetch<{ ok: boolean }>(`${SRC}/feeds/${enc(feedId)}`, { method: 'DELETE' }),
  pollFeed: (feedId: string) =>
    commandoFetch<{ ok: boolean; newItems: unknown[]; duplicates: number; filtered: number }>(`${SRC}/feeds/${enc(feedId)}/poll`, { method: 'POST', body: '{}' }),
  listRules: () => commandoFetch<{ ok: boolean; rules: SourcingRule[] }>(`${SRC}/rules`),
  createRule: (body: Record<string, unknown>) => commandoFetch<{ ok: boolean; rule: SourcingRule }>(`${SRC}/rules`, { method: 'POST', body: JSON.stringify(body) }),
  deleteRule: (ruleId: string) => commandoFetch<{ ok: boolean }>(`${SRC}/rules/${enc(ruleId)}`, { method: 'DELETE' }),
  previewRule: (ruleId: string) => commandoFetch<{ ok: boolean; items: SourcingQueueItem[] }>(`${SRC}/rules/${enc(ruleId)}/preview`, { method: 'POST', body: '{}' }),
  runRule: (ruleId: string) => commandoFetch<{ ok: boolean; created: number; queued: number; scheduled: number }>(`${SRC}/rules/${enc(ruleId)}/run`, { method: 'POST', body: '{}' }),
  queue: (status?: string) => commandoFetch<{ ok: boolean; items: SourcingQueueItem[] }>(`${SRC}/queue${qs({ status })}`),
  resolveItem: (itemId: string, action: 'approve' | 'reject') =>
    commandoFetch<{ ok: boolean; item: SourcingQueueItem }>(`${SRC}/queue/${enc(itemId)}/resolve`, { method: 'POST', body: JSON.stringify({ action }) }),
  extensionTokenStatus: () => commandoFetch<{ ok: boolean; total: number; active: number; tokens: ExtensionTokenRecord[] }>(`${SRC}/extension/token/status`),
  extensionTokenIssue: (label?: string) =>
    commandoFetch<{ ok: boolean; oneTimeToken: string; record: ExtensionTokenRecord; shownOnce: boolean; note: string }>(`${SRC}/extension/token/issue`, { method: 'POST', body: JSON.stringify({ label }) }),
  extensionTokenRevoke: (tokenId?: string) =>
    commandoFetch<{ ok: boolean; revoked: number; tokens: ExtensionTokenRecord[] }>(`${SRC}/extension/token/revoke`, { method: 'POST', body: JSON.stringify({ tokenId }) }),
};

export interface ExtensionTokenRecord {
  id: string;
  label: string;
  prefix: string;
  createdAt: string;
  lastUsedAt: string | null;
  revokedAt: string | null;
  active: boolean;
  captures: number;
}

// ---------------------------------------------------------------------------
// Research Library & Outlier Scoring Engine (/api/commando/research/*)
// ---------------------------------------------------------------------------
const RESEARCH = '/api/commando/research';

export interface ResearchPost {
  id: string;
  profileId: string | null;
  groupId: string | null;
  content: string;
  url: string | null;
  author: string;
  platform: string;
  contentType: string;
  postedAt: string | null;
  reactions: number;
  comments: number;
  shares: number;
  views: number;
  engagementScore: number;
  baseline: number | null;
  baselineSource: 'profile_median' | 'library_median';
  outlierRatio: number | null;
  zScore: number;
  outlier: boolean;
  hooks: string[];
  primaryHook: string | null;
  bookmarked: boolean;
  swipe: string | null;
  folderIds: string[];
}

export interface ResearchRecommendations {
  templates: Array<{ templateId: string; formatName: string | null; categories: string[] }>;
  character: { templateId: string; pose: string | null; sceneDirective: string | null; uniqueCharacterSceneRule: string | null; layoutRule: string | null } | null;
  whiteboardOnly: boolean;
}

export interface ResearchOverview {
  ok: boolean;
  kpis: {
    profiles: number; groups: number; posts: number; comments: number; outliers: number; outlierProfiles: number;
    bookmarks: number; folders: number; clients: number; draftsPendingApproval: number; medianScore: number | null; topHook: string | null;
    topOutlier: { id: string; excerpt: string; outlierRatio: number | null; primaryHook: string | null } | null;
  };
  scoring: { formula: string; outlierThreshold: string; baseline: string };
}

export interface ResearchPrompt { id: string; title: string; ask: string; note: string }

function researchQs(params: Record<string, string | number | boolean | undefined | null>): string {
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== null && v !== '') sp.set(k, String(v));
  const s = sp.toString();
  return s ? '?' + s : '';
}

export const researchLibraryApi = {
  overview: () => commandoFetch<ResearchOverview>(RESEARCH + '/overview'),
  posts: (q: { outliersOnly?: boolean; q?: string; profileId?: string; folderId?: string; sort?: string } = {}) =>
    commandoFetch<{ ok: boolean; total: number; posts: ResearchPost[] }>(RESEARCH + '/posts' + researchQs(q)),
  discovery: (q: { includeOutliers?: boolean } = {}) =>
    commandoFetch<{ ok: boolean; total: number; posts: ResearchPost[] }>(RESEARCH + '/discovery' + researchQs(q)),
  capture: (body: Record<string, unknown>) =>
    commandoFetch<{ ok: boolean; posts: ResearchPost[]; created: number; updated: number }>(RESEARCH + '/capture', { method: 'POST', body: JSON.stringify(body) }),
  profiles: () => commandoFetch<{ ok: boolean; profiles: Array<Record<string, unknown> & { id: string; name: string }> }>(RESEARCH + '/profiles'),
  compare: (profileIds: string[]) =>
    commandoFetch<{ ok: boolean; rows: Array<Record<string, unknown>>; leaderProfileId: string | null }>(RESEARCH + '/compare' + researchQs({ profileIds: profileIds.join(',') })),
  folders: () => commandoFetch<{ ok: boolean; folders: Array<{ id: string; name: string; itemCount: number }> }>(RESEARCH + '/folders'),
  createFolder: (body: { name: string; postIds?: string[] }) =>
    commandoFetch<{ ok: boolean; folder: { id: string; name: string } }>(RESEARCH + '/folders', { method: 'POST', body: JSON.stringify(body) }),
  addFolderItems: (folderId: string, postIds: string[]) =>
    commandoFetch<{ ok: boolean }>(RESEARCH + '/folders/' + enc(folderId) + '/items', { method: 'POST', body: JSON.stringify({ postIds }) }),
  addBookmark: (postId: string) =>
    commandoFetch<{ ok: boolean; postId: string; bookmarked: boolean }>(RESEARCH + '/bookmarks', { method: 'POST', body: JSON.stringify({ postId }) }),
  removeBookmark: (postId: string) =>
    commandoFetch<{ ok: boolean; postId: string; bookmarked: boolean }>(RESEARCH + '/bookmarks/' + enc(postId), { method: 'DELETE' }),
  settings: () =>
    commandoFetch<{ ok: boolean; weights: { reactions: number; comments: number; shares: number; outlierRatio: number; minProfilePosts?: number }; formula: string }>(RESEARCH + '/settings'),
  swipe: (body: { postId: string; direction: 'save' | 'skip' | 'select' }) =>
    commandoFetch<{ ok: boolean }>(RESEARCH + '/swipes', { method: 'POST', body: JSON.stringify(body) }),
  prompts: () => commandoFetch<{ ok: boolean; count: number; prompts: ResearchPrompt[] }>(RESEARCH + '/prompts'),
  analyze: (body: { postId: string }) =>
    commandoFetch<{ ok: boolean; analyses: Array<{ postId: string; why: string; hooks: string[]; structure: { openingLine: string }; recommendations: ResearchRecommendations }> }>(RESEARCH + '/analyze', { method: 'POST', body: JSON.stringify(body) }),
  hooks: (body: { postId: string }) =>
    commandoFetch<{ ok: boolean; results: Array<{ postId: string; originalHook: string; rewrites: Array<{ hook: string; text: string }> }> }>(RESEARCH + '/hooks', { method: 'POST', body: JSON.stringify(body) }),
  remixDraft: (body: { postId: string }) =>
    commandoFetch<{ ok: boolean; message: string; handoff: { captionText: string; topic: string; templateId: string | null } }>(RESEARCH + '/remix/draft', { method: 'POST', body: JSON.stringify(body) }),
  remixVideo: (body: { postId: string }) =>
    commandoFetch<{ ok: boolean; videoProject: { id: string; title: string } | null; handoff: { captionText: string; topic: string; templateId: string | null } }>(RESEARCH + '/remix/video', { method: 'POST', body: JSON.stringify(body) }),
  exportLibrary: (body: { format: 'csv' | 'json' | 'markdown'; folderId?: string }) =>
    commandoFetch<{ ok: boolean; format: string; mime: string; count: number; fileName: string; content: string }>(RESEARCH + '/export', { method: 'POST', body: JSON.stringify(body) }),
  clients: () => commandoFetch<{ ok: boolean; clients: Array<{ id: string; name: string; profileIds?: string[]; postCount: number; outlierCount: number }> }>(RESEARCH + '/clients'),
  createClient: (body: { name: string }) => commandoFetch<{ ok: boolean }>(RESEARCH + '/clients', { method: 'POST', body: JSON.stringify(body) }),
  assignClient: (clientId: string, body: { profileId: string }) =>
    commandoFetch<{ ok: boolean }>(RESEARCH + '/clients/' + enc(clientId) + '/assign', { method: 'POST', body: JSON.stringify(body) }),
  snapshotBenchmarks: (body: { profileId?: string } = {}) =>
    commandoFetch<{ ok: boolean; snapshots: Array<Record<string, unknown>> }>(RESEARCH + '/benchmarks/snapshot', { method: 'POST', body: JSON.stringify(body) }),
};

// ---- Multi-Account Operations (safe brand-group orchestration, approval-gated) ----
const OPS = '/api/commando/ops';
const opsEnc = (s: string) => encodeURIComponent(s);

export interface OpsAccount {
  id: string; name: string; handle: string; platform: string; group: string; market: string; language: string; timeZone: string;
  status: 'ready' | 'needs_auth' | 'paused'; dailyCap: number; hourlyCap: number; connectorType: string; officialConnected: boolean; brandGroupId: string | null;
}
export interface OpsDraft { id: string; title: string; body: string; status: 'draft' | 'review' | 'approved' | 'rejected'; source?: string }
export interface OpsCampaign {
  id: string; name: string; status: string; recurrence: string; when: string; accountIds: string[]; draftIds: string[]; staggerMinutes: number;
}
export interface OpsQueueItem {
  id: string; accountId: string; accountName: string; platform: string; status: string; scheduledAt: string; renderedTitle: string; renderedBody: string;
  templateId: string | null; warnings?: string[]; character?: { sceneVariation?: { outfit: string; setting: string } } | null;
}
export interface OpsOverview {
  ok: boolean;
  kpis: {
    accounts: number; readyAccounts: number; accountsNeedingAuth: number; pausedAccounts: number; brandGroups: number; campaigns: number;
    campaignsPendingApproval: number; campaignsDue: number; queuePendingApproval: number; releasedToOutbox: number; failedRuns: number; skippedRuns: number;
    draftsInReview: number; personas: number; monitors: number; workers: number; blueprints: number;
  };
  emergencyFreeze: { active: boolean; reason: string | null; at: string | null };
  settings: { activeHoursStart: string; activeHoursEnd: string; timeZone: string; staggerMinutes: number; approvalDefault: boolean; plan: string };
  planLimits: { label: string; maxAccounts: number; maxCampaigns: number; maxMonitors: number };
}

export const operationsApi = {
  overview: () => commandoFetch<OpsOverview>(OPS + '/overview'),
  accounts: () => commandoFetch<{ ok: boolean; accounts: OpsAccount[] }>(OPS + '/accounts'),
  createAccount: (body: Record<string, unknown>) => commandoFetch<{ ok: boolean; account: OpsAccount }>(OPS + '/accounts', { method: 'POST', body: JSON.stringify(body) }),
  updateAccount: (id: string, body: Record<string, unknown>) => commandoFetch<{ ok: boolean; account: OpsAccount }>(OPS + '/accounts/' + opsEnc(id), { method: 'PATCH', body: JSON.stringify(body) }),
  deleteAccount: (id: string) => commandoFetch<{ ok: boolean }>(OPS + '/accounts/' + opsEnc(id) + '?confirmCritical=true', { method: 'DELETE', body: JSON.stringify({ confirmCritical: true }) }),
  importAccounts: (body: { csv?: string; json?: string; dryRun?: boolean }) => commandoFetch<{ ok: boolean; created: number; valid: number; errors: Array<{ row: number; error: string }> }>(OPS + '/accounts/import', { method: 'POST', body: JSON.stringify(body) }),
  exportAccounts: (body: { format: 'csv' | 'json' }) => commandoFetch<{ ok: boolean; mime: string; count: number; fileName: string; content: string }>(OPS + '/accounts/export', { method: 'POST', body: JSON.stringify(body) }),
  groups: () => commandoFetch<{ ok: boolean; groups: Array<Record<string, unknown> & { id: string; name: string; accountCount: number; readyCount: number }> }>(OPS + '/groups'),
  createGroup: (body: Record<string, unknown>) => commandoFetch<{ ok: boolean; group?: Record<string, unknown> }>(OPS + '/groups', { method: 'POST', body: JSON.stringify(body) }),
  updateGroup: (id: string, body: Record<string, unknown>) => commandoFetch<{ ok: boolean; group?: Record<string, unknown> }>(OPS + '/groups/' + opsEnc(id), { method: 'PATCH', body: JSON.stringify(body) }),
  deleteGroup: (id: string) => commandoFetch<{ ok: boolean; deleted?: string }>(OPS + '/groups/' + opsEnc(id) + '?confirmCritical=true', { method: 'DELETE', body: JSON.stringify({ confirmCritical: true }) }),
  drafts: () => commandoFetch<{ ok: boolean; drafts: OpsDraft[] }>(OPS + '/drafts'),
  createDraft: (body: Record<string, unknown>) => commandoFetch<{ ok: boolean; message: string }>(OPS + '/drafts', { method: 'POST', body: JSON.stringify(body) }),
  approveDraft: (id: string) => commandoFetch<{ ok: boolean }>(OPS + '/drafts/' + opsEnc(id) + '/approve', { method: 'POST', body: JSON.stringify({ approved: true }) }),
  campaigns: () => commandoFetch<{ ok: boolean; campaigns: OpsCampaign[] }>(OPS + '/campaigns'),
  createCampaign: (body: Record<string, unknown>) => commandoFetch<{ ok: boolean; message: string }>(OPS + '/campaigns', { method: 'POST', body: JSON.stringify(body) }),
  approveCampaign: (id: string) => commandoFetch<{ ok: boolean }>(OPS + '/campaigns/' + opsEnc(id) + '/approve', { method: 'POST', body: JSON.stringify({ approved: true }) }),
  preflight: (id: string) => commandoFetch<{ ok: boolean; compliant: boolean; issues: Array<{ level: string; message: string }>; skipped: Array<{ message: string }>; plannedItems: Array<Record<string, unknown>> }>(OPS + '/campaigns/' + opsEnc(id) + '/preflight', { method: 'POST', body: JSON.stringify({}) }),
  runCampaign: (id: string) => commandoFetch<{ ok: boolean; queued: number; message: string }>(OPS + '/campaigns/' + opsEnc(id) + '/run', { method: 'POST', body: JSON.stringify({}) }),
  runDue: () => commandoFetch<{ ok: boolean; due: number }>(OPS + '/campaigns/run-due', { method: 'POST', body: JSON.stringify({}) }),
  pauseCampaign: (id: string) => commandoFetch<{ ok: boolean }>(OPS + '/campaigns/' + opsEnc(id) + '/pause', { method: 'POST', body: JSON.stringify({}) }),
  resumeCampaign: (id: string) => commandoFetch<{ ok: boolean; message?: string }>(OPS + '/campaigns/' + opsEnc(id) + '/resume', { method: 'POST', body: JSON.stringify({}) }),
  queue: () => commandoFetch<{ ok: boolean; items: OpsQueueItem[] }>(OPS + '/queue'),
  approveItem: (id: string) => commandoFetch<{ ok: boolean }>(OPS + '/queue/' + opsEnc(id) + '/approve', { method: 'POST', body: JSON.stringify({ approved: true }) }),
  rejectItem: (id: string) => commandoFetch<{ ok: boolean }>(OPS + '/queue/' + opsEnc(id) + '/reject', { method: 'POST', body: JSON.stringify({}) }),
  runs: () => commandoFetch<{ ok: boolean; runs: Array<Record<string, unknown> & { id: string; status: string; message: string; at: string; campaignId: string; accountId: string | null }> }>(OPS + '/runs'),
  retryRun: (id: string) => commandoFetch<{ ok: boolean; retried: boolean }>(OPS + '/runs/' + opsEnc(id) + '/retry', { method: 'POST', body: JSON.stringify({}) }),
  ledger: () => commandoFetch<{ ok: boolean; accounts: Array<Record<string, unknown>>; audit: Array<Record<string, unknown>> }>(OPS + '/ledger'),
  personas: () => commandoFetch<{ ok: boolean; personas: Array<Record<string, unknown> & { id: string; name: string; voice: string }> }>(OPS + '/personas'),
  createPersona: (body: Record<string, unknown>) => commandoFetch<{ ok: boolean }>(OPS + '/personas', { method: 'POST', body: JSON.stringify(body) }),
  blueprints: () => commandoFetch<{ ok: boolean; blueprints: Array<Record<string, unknown> & { id: string; name: string; recurrence: string; staggerMinutes: number }> }>(OPS + '/blueprints'),
  saveBlueprint: (body: Record<string, unknown>) => commandoFetch<{ ok: boolean }>(OPS + '/blueprints', { method: 'POST', body: JSON.stringify(body) }),
  spintax: (body: { text: string; count?: number; accountIds?: string[] }) => commandoFetch<{ ok: boolean; variations: number; samples: string[]; perAccount: Array<{ name: string; text: string }>; validation: { ok: boolean; errors: string[] } }>(OPS + '/spintax/preview', { method: 'POST', body: JSON.stringify(body) }),
  reader: (body: { url?: string; html?: string }) => commandoFetch<{ ok: boolean; message: string; reading: { title: string; words: number; outline: Array<{ level: number; text: string }> } }>(OPS + '/reader', { method: 'POST', body: JSON.stringify(body) }),
  settings: () => commandoFetch<{ ok: boolean; settings: OpsOverview['settings'] }>(OPS + '/settings'),
  updateSettings: (body: Record<string, unknown>) => commandoFetch<{ ok: boolean }>(OPS + '/settings', { method: 'PATCH', body: JSON.stringify(body) }),
  freeze: (body: { reason?: string }) => commandoFetch<{ ok: boolean }>(OPS + '/freeze', { method: 'POST', body: JSON.stringify(body) }),
  unfreeze: (body: { confirmCritical: boolean }) => commandoFetch<{ ok: boolean; message?: string }>(OPS + '/unfreeze', { method: 'POST', body: JSON.stringify(body) }),
};
