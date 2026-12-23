import { create } from 'zustand';
import { CommandStack } from '../engine/commandStack';
import { removeKeyframeAt, upsertKeyframe } from '../engine/easing';
import { splitTextIntoTimedWords } from '../engine/captionParser';
import {
  createDefaultProject,
  createDefaultTransform,
  createParam,
  type BatchExportJob,
  type BehaviorPreset,
  type CalloutDef,
  type CaptionCue,
  type CaptionSettings,
  type Clip,
  type ClipBehavior,
  type ClipEffect,
  type ClipTransition,
  type EasingType,
  type EffectType,
  type ShaderDef,
  type SourceAsset,
  type StudioProject,
  type TimelineMarker,
  type ToolMode,
  type Track,
} from '../types/project';

const history = new CommandStack<StudioProject>(100);

function uid(prefix: string): string {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
}

export interface EditorState {
  project: StudioProject;
  currentTime: number;
  isPlaying: boolean;
  playbackRate: number;
  selectedClipId: string | null;
  selectedCaptionId: string | null;
  selectedTrackId: string | null;
  activeTool: ToolMode;
  timelineZoom: number; // pixels per second
  snapEnabled: boolean;
  razorMode: boolean;
  canvasZoom: number; // 0 = fit, or 0.25..4
  showGuides: boolean;
  showSafeZones: boolean;
  showRecorderModal: boolean;
  showExportModal: boolean;
  useProxies: boolean;
  copiedStyle: { effects: ClipEffect[]; blendMode: Clip['blendMode']; transform?: Partial<Clip['transform']> } | null;
  statusMessage: string;
  batchJobs: BatchExportJob[];
  canUndo: boolean;
  canRedo: boolean;

  // Navigation & transport
  setCurrentTime: (t: number) => void;
  setPlaying: (playing: boolean) => void;
  togglePlay: () => void;
  setPlaybackRate: (rate: number) => void;
  stepFrame: (dir: 1 | -1) => void;
  setActiveTool: (tool: ToolMode) => void;
  setTimelineZoom: (pxPerSec: number) => void;
  toggleSnap: () => void;
  toggleRazorMode: () => void;
  setCanvasZoom: (z: number) => void;
  toggleGuides: () => void;
  toggleSafeZones: () => void;
  setShowRecorderModal: (open: boolean) => void;
  setShowExportModal: (open: boolean) => void;
  toggleProxies: () => void;
  setStatusMessage: (msg: string) => void;

  // History
  undo: () => void;
  redo: () => void;
  /** Snapshot the current project as one undo step — call once at the start of a drag / slider gesture. */
  checkpoint: (label: string) => void;

  // Project
  newProject: () => void;
  loadProject: (proj: StudioProject, label?: string) => void;
  updateProjectMeta: (patch: Partial<StudioProject>) => void;
  addLut: (name: string, content: string) => void;

  // Assets
  addAsset: (asset: SourceAsset) => void;
  updateAsset: (assetId: string, patch: Partial<SourceAsset>) => void;
  removeAsset: (assetId: string) => void;

  // Tracks
  addTrack: () => void;
  updateTrack: (trackId: string, patch: Partial<Track>) => void;
  removeTrack: (trackId: string) => void;

  // Clips
  selectClip: (clipId: string | null) => void;
  selectCaption: (captionId: string | null) => void;
  addClipFromAsset: (assetId: string, trackId?: string, start?: number) => Clip | null;
  addCalloutClip: (callout: CalloutDef, name?: string) => Clip;
  addShaderClip: (shader: ShaderDef, name?: string) => Clip;
  addPlaceholderClip: () => Clip;
  updateClip: (clipId: string, patch: Partial<Clip>, recordHistory?: boolean, label?: string) => void;
  deleteClip: (clipId: string, ripple?: boolean) => void;
  duplicateClip: (clipId: string) => void;
  splitClipAtPlayhead: (clipId?: string | null) => void;
  splitClipAtTime: (clipId: string, time: number) => void;
  extendFrameAtPlayhead: (clipId: string, extendSec?: number) => void;
  groupSelectedClipWithTrack: (clipId: string) => void;
  resetClipTransform: (clipId: string) => void;
  clearClipKeyframes: (clipId: string) => void;
  copyClipStyle: (clipId: string) => void;
  pasteClipStyle: (clipId: string) => void;

  // Keyframes & Animations
  setTransformParam: (
    clipId: string,
    key: 'x' | 'y' | 'scaleX' | 'scaleY' | 'rotation' | 'opacity',
    value: number,
    addKeyframe?: boolean,
    easing?: EasingType
  ) => void;
  toggleKeyframeAtPlayhead: (
    clipId: string,
    key: 'x' | 'y' | 'scaleX' | 'scaleY' | 'rotation' | 'opacity'
  ) => void;
  applyCannedAnimation: (
    clipId: string,
    preset: 'zoomIn' | 'zoomOut' | 'restore' | 'fadeIn' | 'fadeOut' | 'tiltLeft' | 'tiltRight' | 'smartFocus'
  ) => void;

  // Effects, Behaviors, Transitions
  addEffect: (clipId: string, type: EffectType, label: string, params: Record<string, number | string | boolean>) => void;
  updateEffect: (clipId: string, effectId: string, patch: Partial<ClipEffect>) => void;
  removeEffect: (clipId: string, effectId: string) => void;
  addBehavior: (clipId: string, name: string, inStyle: BehaviorPreset, duringStyle: BehaviorPreset, outStyle: BehaviorPreset) => void;
  updateBehavior: (clipId: string, behaviorId: string, patch: Partial<ClipBehavior>) => void;
  removeBehavior: (clipId: string, behaviorId: string) => void;
  setTransition: (clipId: string, edge: 'in' | 'out', transition?: ClipTransition) => void;

  // Captions & Markers
  setCaptions: (cues: CaptionCue[]) => void;
  addCaptionAtPlayhead: (text?: string) => void;
  updateCaption: (id: string, patch: Partial<CaptionCue>) => void;
  deleteCaption: (id: string) => void;
  updateCaptionSettings: (patch: Partial<CaptionSettings>) => void;
  addMarkerAtPlayhead: (label?: string, kind?: TimelineMarker['kind']) => void;
  deleteMarker: (id: string) => void;

  // Batch export queue
  addBatchJob: (job: BatchExportJob) => void;
  updateBatchJob: (id: string, patch: Partial<BatchExportJob>) => void;
  clearBatchJobs: () => void;

  // Helpers
  getProjectDuration: () => number;
}

export const useEditorStore = create<EditorState>((set, get) => {
  const mutateProject = (label: string, mutator: (draft: StudioProject) => void, recordHistory = true) => {
    const prev = get().project;
    if (recordHistory) {
      history.push(label, prev);
    }
    const next = structuredClone(prev);
    mutator(next);
    set({
      project: next,
      canUndo: history.canUndo(),
      canRedo: history.canRedo(),
      statusMessage: label,
    });
  };

  return {
    project: createDefaultProject(),
    currentTime: 0,
    isPlaying: false,
    playbackRate: 1,
    selectedClipId: null,
    selectedCaptionId: null,
    selectedTrackId: 'track-1',
    activeTool: 'mediaBin',
    timelineZoom: 60,
    snapEnabled: true,
    razorMode: false,
    canvasZoom: 0,
    showGuides: false,
    showSafeZones: false,
    showRecorderModal: false,
    showExportModal: false,
    useProxies: false,
    copiedStyle: null,
    statusMessage: 'Ready — Drop files, record screen, or pick a tool on the left',
    batchJobs: [],
    canUndo: false,
    canRedo: false,

    setCurrentTime: (t) => set({ currentTime: Math.max(0, t) }),
    setPlaying: (playing) => set({ isPlaying: playing }),
    togglePlay: () => set((s) => ({ isPlaying: !s.isPlaying })),
    setPlaybackRate: (rate) => set({ playbackRate: rate }),
    stepFrame: (dir) => {
      const fps = get().project.fps || 30;
      set((s) => ({ isPlaying: false, currentTime: Math.max(0, s.currentTime + dir / fps) }));
    },
    setActiveTool: (tool) => set({ activeTool: tool }),
    setTimelineZoom: (pxPerSec) => set({ timelineZoom: Math.max(10, Math.min(300, pxPerSec)) }),
    toggleSnap: () => set((s) => ({ snapEnabled: !s.snapEnabled })),
    toggleRazorMode: () => set((s) => ({ razorMode: !s.razorMode, statusMessage: !s.razorMode ? 'Razor Split Tool active — click any clip to split' : 'Select Tool active' })),
    setCanvasZoom: (z) => set({ canvasZoom: z }),
    toggleGuides: () => set((s) => ({ showGuides: !s.showGuides })),
    toggleSafeZones: () => set((s) => ({ showSafeZones: !s.showSafeZones })),
    setShowRecorderModal: (open) => set({ showRecorderModal: open }),
    setShowExportModal: (open) => set({ showExportModal: open }),
    toggleProxies: () => set((s) => ({ useProxies: !s.useProxies })),
    setStatusMessage: (msg) => set({ statusMessage: msg }),

    undo: () => {
      const res = history.undo(get().project);
      if (!res) return;
      set({
        project: res.state,
        canUndo: history.canUndo(),
        canRedo: history.canRedo(),
        statusMessage: `Undo: ${res.label}`,
      });
    },
    redo: () => {
      const res = history.redo(get().project);
      if (!res) return;
      set({
        project: res.state,
        canUndo: history.canUndo(),
        canRedo: history.canRedo(),
        statusMessage: `Redo: ${res.label}`,
      });
    },

    checkpoint: (label) => {
      history.push(label, get().project);
      set({ canUndo: history.canUndo(), canRedo: history.canRedo() });
    },

    newProject: () => {
      history.clear();
      set({
        project: createDefaultProject(),
        currentTime: 0,
        isPlaying: false,
        selectedClipId: null,
        canUndo: false,
        canRedo: false,
        statusMessage: 'Created new project',
      });
    },

    loadProject: (proj, label = 'Loaded project') => {
      history.clear();
      set({
        project: proj,
        currentTime: 0,
        isPlaying: false,
        selectedClipId: proj.clips[0]?.id ?? null,
        canUndo: false,
        canRedo: false,
        statusMessage: label,
      });
    },

    updateProjectMeta: (patch) => {
      mutateProject('Update project settings', (d) => {
        Object.assign(d, patch);
      });
    },

    addLut: (name, content) => {
      mutateProject(`Import LUT: ${name}`, (d) => {
        d.luts[name] = content;
      });
    },

    addAsset: (asset) => {
      mutateProject(`Import ${asset.name}`, (d) => {
        d.assets.push(asset);
      });
    },

    updateAsset: (assetId, patch) => {
      mutateProject(
        'Update media asset',
        (d) => {
          const a = d.assets.find((x) => x.id === assetId);
          if (a) Object.assign(a, patch);
        },
        false
      );
    },

    removeAsset: (assetId) => {
      mutateProject('Remove media asset', (d) => {
        d.assets = d.assets.filter((a) => a.id !== assetId);
        d.clips = d.clips.filter((c) => c.sourceId !== assetId);
      });
    },

    addTrack: () => {
      mutateProject('Add track', (d) => {
        const nextIdx = d.tracks.length;
        d.tracks.push({
          id: uid('track'),
          name: `Track ${nextIdx + 1}`,
          index: nextIdx,
          muted: false,
          hidden: false,
          locked: false,
          height: 56,
          matteMode: 'none',
        });
      });
    },

    updateTrack: (trackId, patch) => {
      mutateProject('Update track', (d) => {
        const t = d.tracks.find((x) => x.id === trackId);
        if (t) Object.assign(t, patch);
      });
    },

    removeTrack: (trackId) => {
      mutateProject('Remove track', (d) => {
        if (d.tracks.length <= 1) return;
        d.tracks = d.tracks.filter((t) => t.id !== trackId).map((t, i) => ({ ...t, index: i }));
        d.clips = d.clips.filter((c) => c.trackId !== trackId);
      });
    },

    selectClip: (clipId) => set({ selectedClipId: clipId, ...(clipId ? { selectedCaptionId: null } : {}) }),
    selectCaption: (captionId) => set({ selectedCaptionId: captionId, ...(captionId ? { selectedClipId: null } : {}) }),

    addClipFromAsset: (assetId, trackId, start) => {
      const asset = get().project.assets.find((a) => a.id === assetId);
      if (!asset) return null;
      const targetTrack = trackId || get().project.tracks[0]?.id || 'track-1';
      const clip: Clip = {
        id: uid('clip'),
        name: asset.name,
        kind: asset.kind,
        sourceId: asset.id,
        trackId: targetTrack,
        start: start ?? get().currentTime,
        duration: Math.max(0.5, asset.duration || 5),
        mediaStart: 0,
        speed: 1,
        volume: createParam(1),
        muted: false,
        locked: false,
        transform: createDefaultTransform(),
        blendMode: 'normal',
        effects: [],
        behaviors: [],
        cursorScale: 1,
        cursorOpacity: 1,
      };
      mutateProject(`Add ${asset.name} to timeline`, (d) => {
        d.clips.push(clip);
      });
      set({ selectedClipId: clip.id });
      return clip;
    },

    addCalloutClip: (callout, name = 'Callout') => {
      const topTrack = get().project.tracks[get().project.tracks.length - 1]?.id || 'track-1';
      const clip: Clip = {
        id: uid('callout'),
        name,
        kind: 'callout',
        trackId: topTrack,
        start: get().currentTime,
        duration: 4,
        mediaStart: 0,
        speed: 1,
        volume: createParam(1),
        muted: false,
        locked: false,
        transform: createDefaultTransform(),
        blendMode: 'normal',
        effects: [],
        behaviors: [],
        callout,
      };
      mutateProject(`Add ${name}`, (d) => {
        d.clips.push(clip);
      });
      set({ selectedClipId: clip.id });
      return clip;
    },

    addShaderClip: (shader, name = 'Animated Background') => {
      const bottomTrack = get().project.tracks[0]?.id || 'track-1';
      const clip: Clip = {
        id: uid('shader'),
        name,
        kind: 'shader',
        trackId: bottomTrack,
        start: get().currentTime,
        duration: 8,
        mediaStart: 0,
        speed: 1,
        volume: createParam(1),
        muted: false,
        locked: false,
        transform: createDefaultTransform(),
        blendMode: 'normal',
        effects: [],
        behaviors: [],
        shader,
      };
      mutateProject(`Add ${name}`, (d) => {
        d.clips.push(clip);
      });
      set({ selectedClipId: clip.id });
      return clip;
    },

    addPlaceholderClip: () => {
      const trackId = get().project.tracks[0]?.id || 'track-1';
      const clip: Clip = {
        id: uid('ph'),
        name: 'Placeholder',
        kind: 'placeholder',
        trackId,
        start: get().currentTime,
        duration: 5,
        mediaStart: 0,
        speed: 1,
        volume: createParam(1),
        muted: false,
        locked: false,
        transform: createDefaultTransform(),
        blendMode: 'normal',
        effects: [],
        behaviors: [],
      };
      mutateProject('Add placeholder', (d) => {
        d.clips.push(clip);
      });
      set({ selectedClipId: clip.id });
      return clip;
    },

    updateClip: (clipId, patch, recordHistory = true, label = 'Update clip') => {
      mutateProject(
        label,
        (d) => {
          const c = d.clips.find((x) => x.id === clipId);
          if (c) Object.assign(c, patch);
        },
        recordHistory
      );
    },

    deleteClip: (clipId, ripple = false) => {
      mutateProject(ripple ? 'Ripple delete clip' : 'Delete clip', (d) => {
        const target = d.clips.find((c) => c.id === clipId);
        if (!target) return;
        d.clips = d.clips.filter((c) => c.id !== clipId);
        if (ripple) {
          for (const c of d.clips) {
            if (c.trackId === target.trackId && c.start >= target.start + target.duration - 0.001) {
              c.start = Math.max(0, c.start - target.duration);
            }
          }
        }
      });
      if (get().selectedClipId === clipId) set({ selectedClipId: null });
    },

    duplicateClip: (clipId) => {
      const orig = get().project.clips.find((c) => c.id === clipId);
      if (!orig) return;
      const clone: Clip = {
        ...structuredClone(orig),
        id: uid('clip'),
        name: `${orig.name} (Copy)`,
        start: orig.start + orig.duration,
      };
      mutateProject('Duplicate clip', (d) => {
        d.clips.push(clone);
      });
      set({ selectedClipId: clone.id });
    },

    splitClipAtPlayhead: (clipId) => {
      const t = get().currentTime;
      const targetId = clipId ?? get().selectedClipId;
      mutateProject('Split clip', (d) => {
        const targets = targetId
          ? d.clips.filter((c) => c.id === targetId)
          : d.clips.filter((c) => t > c.start + 0.05 && t < c.start + c.duration - 0.05);

        for (const clip of targets) {
          if (t <= clip.start + 0.05 || t >= clip.start + clip.duration - 0.05) continue;
          const leftDur = t - clip.start;
          const rightDur = clip.duration - leftDur;
          const rightClip: Clip = {
            ...structuredClone(clip),
            id: uid('clip'),
            start: t,
            duration: rightDur,
            mediaStart: clip.mediaStart + leftDur * clip.speed,
          };
          clip.duration = leftDur;
          d.clips.push(rightClip);
        }
      });
    },

    splitClipAtTime: (clipId, t) => {
      mutateProject('Split clip', (d) => {
        const clip = d.clips.find((c) => c.id === clipId);
        if (!clip) return;
        if (t <= clip.start + 0.05 || t >= clip.start + clip.duration - 0.05) return;
        const leftDur = t - clip.start;
        const rightDur = clip.duration - leftDur;
        const rightClip: Clip = {
          ...structuredClone(clip),
          id: uid('clip'),
          start: t,
          duration: rightDur,
          mediaStart: clip.mediaStart + leftDur * clip.speed,
        };
        clip.duration = leftDur;
        d.clips.push(rightClip);
      });
    },

    resetClipTransform: (clipId) => {
      mutateProject('Reset transform', (d) => {
        const c = d.clips.find((x) => x.id === clipId);
        if (c) c.transform = createDefaultTransform();
      });
    },

    clearClipKeyframes: (clipId) => {
      mutateProject('Clear keyframes', (d) => {
        const c = d.clips.find((x) => x.id === clipId);
        if (!c) return;
        c.transform.x.keyframes = [];
        c.transform.y.keyframes = [];
        c.transform.scaleX.keyframes = [];
        c.transform.scaleY.keyframes = [];
        c.transform.rotation.keyframes = [];
        c.transform.opacity.keyframes = [];
      });
    },

    copyClipStyle: (clipId) => {
      const c = get().project.clips.find((x) => x.id === clipId);
      if (!c) return;
      set({
        copiedStyle: {
          effects: structuredClone(c.effects),
          blendMode: c.blendMode,
        },
        statusMessage: `Copied style & ${c.effects.length} effect(s) from ${c.name}`,
      });
    },

    pasteClipStyle: (clipId) => {
      const copied = get().copiedStyle;
      if (!copied) {
        set({ statusMessage: 'Copy a clip style first' });
        return;
      }
      mutateProject('Paste clip style', (d) => {
        const c = d.clips.find((x) => x.id === clipId);
        if (!c) return;
        c.blendMode = copied.blendMode;
        c.effects = copied.effects.map((e) => ({ ...structuredClone(e), id: uid('fx') }));
      });
    },

    extendFrameAtPlayhead: (clipId, extendSec = 2) => {
      mutateProject('Extend frame', (d) => {
        const c = d.clips.find((x) => x.id === clipId);
        if (!c) return;
        c.duration += extendSec;
        c.freezeAt = Math.max(0, get().currentTime - c.start);
      });
    },

    groupSelectedClipWithTrack: (clipId) => {
      mutateProject('Group track clips', (d) => {
        const target = d.clips.find((c) => c.id === clipId);
        if (!target) return;
        const siblings = d.clips.filter((c) => c.trackId === target.trackId);
        if (siblings.length < 2) return;
        const minStart = Math.min(...siblings.map((c) => c.start));
        const maxEnd = Math.max(...siblings.map((c) => c.start + c.duration));
        const children = siblings.map((c) => ({ ...structuredClone(c), start: c.start - minStart }));
        const group: Clip = {
          id: uid('group'),
          name: `Group (${siblings.length} clips)`,
          kind: 'group',
          trackId: target.trackId,
          start: minStart,
          duration: maxEnd - minStart,
          mediaStart: 0,
          speed: 1,
          volume: createParam(1),
          muted: false,
          locked: false,
          transform: createDefaultTransform(),
          blendMode: 'normal',
          effects: [],
          behaviors: [],
          children,
        };
        const ids = new Set(siblings.map((s) => s.id));
        d.clips = d.clips.filter((c) => !ids.has(c.id));
        d.clips.push(group);
      });
    },

    setTransformParam: (clipId, key, value, addKf = false, easing = 'easeInOut') => {
      const t = get().currentTime;
      mutateProject(
        `Update ${key}`,
        (d) => {
          const c = d.clips.find((x) => x.id === clipId);
          if (!c) return;
          const localTime = Math.max(0, t - c.start);
          if (addKf || c.transform[key].keyframes.length > 0) {
            c.transform[key] = upsertKeyframe(c.transform[key], localTime, value, easing);
          } else {
            c.transform[key] = { ...c.transform[key], value };
          }
        },
        false
      );
    },

    toggleKeyframeAtPlayhead: (clipId, key) => {
      const t = get().currentTime;
      mutateProject(`Toggle ${key} keyframe`, (d) => {
        const c = d.clips.find((x) => x.id === clipId);
        if (!c) return;
        const localTime = Math.max(0, t - c.start);
        const exists = c.transform[key].keyframes.some((k) => Math.abs(k.time - localTime) < 0.02);
        if (exists) {
          c.transform[key] = removeKeyframeAt(c.transform[key], localTime);
        } else {
          c.transform[key] = upsertKeyframe(c.transform[key], localTime, c.transform[key].value, 'easeInOut');
        }
      });
    },

    applyCannedAnimation: (clipId, preset) => {
      const t = get().currentTime;
      mutateProject(`Apply animation: ${preset}`, (d) => {
        const c = d.clips.find((x) => x.id === clipId);
        if (!c) return;
        const local = Math.max(0, Math.min(c.duration - 0.8, t - c.start));
        const end = Math.min(c.duration, local + 0.8);
        if (preset === 'zoomIn' || preset === 'smartFocus') {
          c.transform.scaleX = upsertKeyframe(upsertKeyframe(c.transform.scaleX, local, 1, 'easeInOut'), end, 1.5, 'easeInOut');
          c.transform.scaleY = upsertKeyframe(upsertKeyframe(c.transform.scaleY, local, 1, 'easeInOut'), end, 1.5, 'easeInOut');
        } else if (preset === 'zoomOut' || preset === 'restore') {
          c.transform.scaleX = upsertKeyframe(upsertKeyframe(c.transform.scaleX, local, c.transform.scaleX.value, 'easeInOut'), end, 1, 'easeInOut');
          c.transform.scaleY = upsertKeyframe(upsertKeyframe(c.transform.scaleY, local, c.transform.scaleY.value, 'easeInOut'), end, 1, 'easeInOut');
          c.transform.x = upsertKeyframe(upsertKeyframe(c.transform.x, local, c.transform.x.value, 'easeInOut'), end, 0, 'easeInOut');
          c.transform.y = upsertKeyframe(upsertKeyframe(c.transform.y, local, c.transform.y.value, 'easeInOut'), end, 0, 'easeInOut');
          c.transform.rotation = upsertKeyframe(upsertKeyframe(c.transform.rotation, local, c.transform.rotation.value, 'easeInOut'), end, 0, 'easeInOut');
        } else if (preset === 'fadeIn') {
          c.transform.opacity = upsertKeyframe(upsertKeyframe(c.transform.opacity, local, 0, 'easeInOut'), end, 1, 'easeInOut');
        } else if (preset === 'fadeOut') {
          c.transform.opacity = upsertKeyframe(upsertKeyframe(c.transform.opacity, local, 1, 'easeInOut'), end, 0, 'easeInOut');
        } else if (preset === 'tiltLeft') {
          c.transform.rotation = upsertKeyframe(upsertKeyframe(c.transform.rotation, local, 0, 'spring'), end, -12, 'spring');
        } else if (preset === 'tiltRight') {
          c.transform.rotation = upsertKeyframe(upsertKeyframe(c.transform.rotation, local, 0, 'spring'), end, 12, 'spring');
        }
      });
    },

    addEffect: (clipId, type, label, params) => {
      mutateProject(`Add effect: ${label}`, (d) => {
        const c = d.clips.find((x) => x.id === clipId);
        if (!c) return;
        c.effects.push({ id: uid('fx'), type, enabled: true, label, params });
      });
    },

    updateEffect: (clipId, effectId, patch) => {
      mutateProject(
        'Update effect',
        (d) => {
          const c = d.clips.find((x) => x.id === clipId);
          const fx = c?.effects.find((e) => e.id === effectId);
          if (fx) Object.assign(fx, patch);
        },
        false
      );
    },

    removeEffect: (clipId, effectId) => {
      mutateProject('Remove effect', (d) => {
        const c = d.clips.find((x) => x.id === clipId);
        if (c) c.effects = c.effects.filter((e) => e.id !== effectId);
      });
    },

    addBehavior: (clipId, name, inStyle, duringStyle, outStyle) => {
      mutateProject(`Add behavior: ${name}`, (d) => {
        const c = d.clips.find((x) => x.id === clipId);
        if (!c) return;
        const beh: ClipBehavior = {
          id: uid('beh'),
          name,
          enabled: true,
          inStyle,
          duringStyle,
          outStyle,
          inDuration: 0.7,
          outDuration: 0.7,
          easing: 'easeOutBack',
          direction: 'left',
          scope: 'object',
        };
        c.behaviors.push(beh);
      });
    },

    updateBehavior: (clipId, behaviorId, patch) => {
      mutateProject('Update behavior', (d) => {
        const c = d.clips.find((x) => x.id === clipId);
        const b = c?.behaviors.find((x) => x.id === behaviorId);
        if (b) Object.assign(b, patch);
      });
    },

    removeBehavior: (clipId, behaviorId) => {
      mutateProject('Remove behavior', (d) => {
        const c = d.clips.find((x) => x.id === clipId);
        if (c) c.behaviors = c.behaviors.filter((b) => b.id !== behaviorId);
      });
    },

    setTransition: (clipId, edge, transition) => {
      mutateProject(`Set ${edge} transition`, (d) => {
        const c = d.clips.find((x) => x.id === clipId);
        if (!c) return;
        if (edge === 'in') c.transitionIn = transition;
        else c.transitionOut = transition;
      });
    },

    setCaptions: (cues) => {
      mutateProject('Update captions', (d) => {
        d.captions = cues;
      });
    },

    addCaptionAtPlayhead: (text = 'New dynamic caption here') => {
      const start = get().currentTime;
      const end = start + 3.0;
      mutateProject('Add caption', (d) => {
        d.captions.push({
          id: uid('cap'),
          start,
          end,
          text,
          words: splitTextIntoTimedWords(text, start, end),
        });
        d.captions.sort((a, b) => a.start - b.start);
      });
    },

    updateCaption: (id, patch) => {
      mutateProject('Edit caption', (d) => {
        const cap = d.captions.find((c) => c.id === id);
        if (!cap) return;
        Object.assign(cap, patch);
        cap.words = splitTextIntoTimedWords(cap.text, cap.start, cap.end);
      });
    },

    deleteCaption: (id) => {
      mutateProject('Delete caption', (d) => {
        d.captions = d.captions.filter((c) => c.id !== id);
      });
    },

    updateCaptionSettings: (patch) => {
      mutateProject('Update caption style', (d) => {
        Object.assign(d.captionSettings, patch);
      });
    },

    addMarkerAtPlayhead: (label = 'Marker', kind = 'marker') => {
      const t = get().currentTime;
      mutateProject(`Add ${kind}`, (d) => {
        d.markers.push({
          id: uid('mk'),
          time: t,
          label,
          kind,
          color: kind === 'quiz' ? '#8b5cf6' : kind === 'toc' ? '#3b82f6' : '#f59e0b',
        });
        d.markers.sort((a, b) => a.time - b.time);
      });
    },

    deleteMarker: (id) => {
      mutateProject('Delete marker', (d) => {
        d.markers = d.markers.filter((m) => m.id !== id);
      });
    },

    addBatchJob: (job) => set((s) => ({ batchJobs: [...s.batchJobs, job] })),
    updateBatchJob: (id, patch) =>
      set((s) => ({
        batchJobs: s.batchJobs.map((j) => (j.id === id ? { ...j, ...patch } : j)),
      })),
    clearBatchJobs: () => set({ batchJobs: [] }),

    getProjectDuration: () => {
      const { clips, captions } = get().project;
      let max = 0;
      for (const c of clips) max = Math.max(max, c.start + c.duration);
      for (const cap of captions) max = Math.max(max, cap.end);
      // An empty project previews a 5s stage; otherwise the project ends exactly where its last clip/caption ends
      // (exports must not be padded with blank frames).
      return max > 0 ? Math.max(0.5, max) : 5;
    },
  };
});
