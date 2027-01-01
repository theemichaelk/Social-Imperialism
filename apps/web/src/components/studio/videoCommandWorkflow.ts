export type VideoStudioTabId =
  | 'videos'
  | 'editor'
  | 'templates'
  | 'director'
  | 'explainer'
  | 'lab'
  | 'viral-spy'
  | 'analytics'
  | 'pipelines';

export interface VideoModuleMeta {
  id: VideoStudioTabId;
  shortLabel: string;
  fullLabel: string;
  stageId: VideoStageId;
  badge?: string;
  hint: string;
}

export type VideoStageId = 'discover' | 'direct' | 'produce' | 'edit' | 'measure';

export interface VideoStageMeta {
  id: VideoStageId;
  step: string;
  label: string;
  tagline: string;
  tabs: VideoStudioTabId[];
}

export interface VideoGoalRecipe {
  id: string;
  label: string;
  summary: string;
  accent: string;
  path: VideoStudioTabId[];
  firstStepNote: string;
}

export const VIDEO_STAGES: VideoStageMeta[] = [
  {
    id: 'discover',
    step: '01',
    label: 'Discover',
    tagline: 'Spy winning hooks & pick animated formulas',
    tabs: ['viral-spy', 'templates'],
  },
  {
    id: 'direct',
    step: '02',
    label: 'Direct',
    tagline: '5-Agent originality gate & genre blueprints',
    tabs: ['director'],
  },
  {
    id: 'produce',
    step: '03',
    label: 'Produce',
    tagline: 'Animated A-roll, $0 motion, talking-head & 12 pipelines',
    tabs: ['lab', 'explainer', 'pipelines'],
  },
  {
    id: 'edit',
    step: '04',
    label: 'Edit & Ship',
    tagline: 'Timeline NLE & Editing → Ready → Scheduled → Published',
    tabs: ['editor', 'videos'],
  },
  {
    id: 'measure',
    step: '05',
    label: 'Measure',
    tagline: 'Hook-rate & retention loop back to recuts',
    tabs: ['analytics'],
  },
];

export function buildVideoModules(templateCount: number): Record<VideoStudioTabId, VideoModuleMeta> {
  return {
    'viral-spy': {
      id: 'viral-spy',
      shortLabel: 'Viral & Ad Spy',
      fullLabel: 'Live Viral & Ad Spy Feed',
      stageId: 'discover',
      badge: 'LIVE',
      hint: 'Find proven outlier hooks, ads, and formats before writing a script.',
    },
    templates: {
      id: 'templates',
      shortLabel: `Templates (${templateCount}+)`,
      fullLabel: `Templates Studio (${templateCount}+ Animated)`,
      stageId: 'discover',
      badge: 'ANIM',
      hint: 'Mix 3–5 unique animated templates so consecutive videos never repeat.',
    },
    director: {
      id: 'director',
      shortLabel: '5-Agent Director',
      fullLabel: '5-Agent Viral Director & Originality Gate (Manual / Auto)',
      stageId: 'direct',
      badge: 'GATE',
      hint: 'Score originality, pacing, and platform compliance before rendering.',
    },
    lab: {
      id: 'lab',
      shortLabel: 'AI Video Lab',
      fullLabel: 'AI Video Lab (Talking-Head, Avatars, URL-to-Ad, Outliers)',
      stageId: 'produce',
      badge: 'A-ROLL',
      hint: 'Talking-head, avatars, URL-to-ad, and animated A-roll production.',
    },
    explainer: {
      id: 'explainer',
      shortLabel: 'Code-Motion ($0)',
      fullLabel: 'Code-Motion Explainer Studio (24 Styles · $0 60fps)',
      stageId: 'produce',
      badge: '60FPS',
      hint: '24 crisp vector motion styles rendered at $0 with procedural foley.',
    },
    pipelines: {
      id: 'pipelines',
      shortLabel: '12 AI Pipelines',
      fullLabel: '12 AI Production Pipelines',
      stageId: 'produce',
      badge: '12×',
      hint: 'Full multi-stage cinematic, documentary, and 3D story pipelines.',
    },
    editor: {
      id: 'editor',
      shortLabel: 'Timeline NLE',
      fullLabel: 'Video Editor (Timeline NLE)',
      stageId: 'edit',
      hint: 'Frame-accurate cuts, captions, tracks, and final visual polish.',
    },
    videos: {
      id: 'videos',
      shortLabel: 'Videos Pipeline',
      fullLabel: 'Videos Pipeline (Editing → Ready → Scheduled → Published)',
      stageId: 'edit',
      badge: 'QUEUE',
      hint: 'Track every draft through approval, scheduling, and live publishing.',
    },
    analytics: {
      id: 'analytics',
      shortLabel: 'Retention & Hooks',
      fullLabel: 'Video Hook-Rate & Retention Analytics',
      stageId: 'measure',
      badge: 'LOOP',
      hint: 'Spot 3s drop-offs and rewind spikes, then send straight to recut.',
    },
  };
}

export const VIDEO_GOAL_RECIPES: VideoGoalRecipe[] = [
  {
    id: 'viral-short',
    label: 'Viral Short',
    summary: 'Hook spy → 5-Agent gate → Animated template → NLE → Analytics',
    accent: '#38bdf8',
    path: ['viral-spy', 'director', 'templates', 'editor', 'videos', 'analytics'],
    firstStepNote: 'Start with a proven outlier hook, then gate originality before rendering.',
  },
  {
    id: 'zero-cost-explainer',
    label: '$0 Motion Explainer',
    summary: 'Director brief → 60fps Code-Motion → NLE → Publish queue',
    accent: '#34d399',
    path: ['director', 'explainer', 'editor', 'videos'],
    firstStepNote: 'Zero paid video credits needed — 24 code-motion styles with foley.',
  },
  {
    id: 'url-product-ad',
    label: 'URL / Product Ad',
    summary: 'Spy feed → AI Video Lab URL-to-Ad → Director → Analytics',
    accent: '#fbbf24',
    path: ['viral-spy', 'lab', 'director', 'videos', 'analytics'],
    firstStepNote: 'Turn any landing page URL into a compliant ad with animated A-roll.',
  },
  {
    id: 'cinematic-story',
    label: '3D / Documentary Story',
    summary: '5-Agent Director → 12 AI Pipelines → Timeline NLE → Queue',
    accent: '#a78bfa',
    path: ['director', 'pipelines', 'editor', 'videos'],
    firstStepNote: 'Every generated A-roll frame is animated by the 6-mode camera rig.',
  },
  {
    id: 'retention-recut',
    label: 'Fix Drop-Off / Recut',
    summary: 'Retention Analytics → Timeline NLE → Approval Pipeline',
    accent: '#fb7185',
    path: ['analytics', 'editor', 'videos'],
    firstStepNote: 'Find weak 3s holds or rewind spikes and ship a tighter recut draft.',
  },
];

export function recommendGoalForBrief(brief: string): VideoGoalRecipe {
  const q = String(brief || '').toLowerCase();
  if (/\b(url|http|product|landing\s*page|ad|ugc|affiliate|avatar|talking[- ]head)\b/.test(q)) {
    return VIDEO_GOAL_RECIPES.find((r) => r.id === 'url-product-ad')!;
  }
  if (/\b(explainer|motion|\$0|code[- ]motion|diagram|saas|infographic|tutorial)\b/.test(q)) {
    return VIDEO_GOAL_RECIPES.find((r) => r.id === 'zero-cost-explainer')!;
  }
  if (/\b(3d|bible|story|documentary|dossier|painterly|felt\s*tales|clay|cinematic|history)\b/.test(q)) {
    return VIDEO_GOAL_RECIPES.find((r) => r.id === 'cinematic-story')!;
  }
  if (/\b(retention|drop|recut|hook\s*rate|analytics|underperform|fix)\b/.test(q)) {
    return VIDEO_GOAL_RECIPES.find((r) => r.id === 'retention-recut')!;
  }
  return VIDEO_GOAL_RECIPES[0];
}

export function getNextStepTab(
  currentTab: VideoStudioTabId,
  activeGoal: VideoGoalRecipe | null,
): VideoStudioTabId | null {
  const sequence: VideoStudioTabId[] = activeGoal?.path?.length
    ? activeGoal.path
    : ['viral-spy', 'templates', 'director', 'lab', 'editor', 'videos', 'analytics'];
  const idx = sequence.indexOf(currentTab);
  if (idx >= 0 && idx < sequence.length - 1) return sequence[idx + 1];
  if (idx === -1) return sequence[0];
  return null;
}

export const STRICT_VIDEO_GUARDS = [
  'Animated A-Roll (6-Mode Rig)',
  'FFmpeg Pre-Render Guard',
  '-14 LUFS Master',
  '7/7 Platform Gate',
] as const;
