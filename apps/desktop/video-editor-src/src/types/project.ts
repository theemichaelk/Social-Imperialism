export type EasingType =
  | 'linear'
  | 'easeIn'
  | 'easeOut'
  | 'easeInOut'
  | 'easeInQuad'
  | 'easeOutQuad'
  | 'easeInOutQuad'
  | 'easeInCubic'
  | 'easeOutCubic'
  | 'easeInOutCubic'
  | 'easeInQuart'
  | 'easeOutQuart'
  | 'easeInOutQuart'
  | 'easeInQuint'
  | 'easeOutQuint'
  | 'easeInOutQuint'
  | 'easeInSine'
  | 'easeOutSine'
  | 'easeInOutSine'
  | 'easeInExpo'
  | 'easeOutExpo'
  | 'easeInOutExpo'
  | 'easeInCirc'
  | 'easeOutCirc'
  | 'easeInOutCirc'
  | 'easeInBack'
  | 'easeOutBack'
  | 'easeInOutBack'
  | 'easeInOutDoubleExpoSigmoid'
  | 'bounce'
  | 'spring'
  | 'smoothStep';

export type BlendMode =
  | 'normal'
  | 'multiply'
  | 'screen'
  | 'overlay'
  | 'darken'
  | 'lighten'
  | 'color-dodge'
  | 'color-burn'
  | 'hard-light'
  | 'soft-light'
  | 'difference'
  | 'exclusion'
  | 'hue'
  | 'saturation'
  | 'color'
  | 'luminosity'
  | 'stencil-alpha'
  | 'silhouette-alpha'
  | 'stencil-luma'
  | 'silhouette-luma'
  | 'dissolve'
  | 'linear-burn'
  | 'darker-color'
  | 'linear-dodge'
  | 'lighter-color'
  | 'vivid-light'
  | 'linear-light'
  | 'pin-light'
  | 'hard-mix'
  | 'subtract'
  | 'divide';

export type ToolMode =
  | 'mediaBin'
  | 'library'
  | 'annotations'
  | 'transitions'
  | 'behaviors'
  | 'animations'
  | 'cursorEffects'
  | 'voiceNarration'
  | 'audioEffects'
  | 'visualEffects'
  | 'captions'
  | 'backgrounds'
  | 'interactivity';

export type ClipKind =
  | 'video'
  | 'audio'
  | 'image'
  | 'screen'
  | 'callout'
  | 'shader'
  | 'group'
  | 'placeholder';

export type CalloutShape =
  | 'rectangle'
  | 'roundedRect'
  | 'ellipse'
  | 'speechBubble'
  | 'arrow'
  | 'line'
  | 'text'
  | 'blurRegion'
  | 'pixelateRegion'
  | 'highlighter'
  | 'spotlight'
  | 'sketchRect'
  | 'sketchCircle'
  | 'sketchArrow'
  | 'keystroke'
  | 'dynamicCaption'
  | 'lowerThird'
  | 'progressBar'
  | 'badge';

export type ShaderKind =
  | 'auroraGradient'
  | 'fourCornerGradient'
  | 'dotGrid'
  | 'dotGridWaves'
  | 'starfield'
  | 'retroGrid'
  | 'waterRipple'
  | 'sunsetBlush'
  | 'oceanDepths'
  | 'holographic';

export type DeviceFrameKind = 'none' | 'desktop' | 'laptop' | 'phone';

export interface Keyframe {
  id: string;
  /** Time in seconds relative to clip start */
  time: number;
  value: number;
  easing: EasingType;
}

export interface AnimatableParam {
  value: number;
  keyframes: Keyframe[];
}

export interface ClipTransform {
  x: AnimatableParam;
  y: AnimatableParam;
  scaleX: AnimatableParam;
  scaleY: AnimatableParam;
  rotation: AnimatableParam; // degrees
  opacity: AnimatableParam; // 0..1
  cropLeft: number; // 0..0.49
  cropRight: number;
  cropTop: number;
  cropBottom: number;
  flipX?: boolean;
  flipY?: boolean;
}

export type EffectType =
  | 'dropShadow'
  | 'cornerRounding'
  | 'border'
  | 'glow'
  | 'colorAdjustment'
  | 'colorize'
  | 'colorTint'
  | 'colorLut'
  | 'chromaKey'
  | 'backgroundRemoval'
  | 'blurRegion'
  | 'freezeRegion'
  | 'vignette'
  | 'sepia'
  | 'sharpen'
  | 'motionBlur'
  | 'reflection'
  | 'outline'
  | 'tiling'
  | 'deviceFrame'
  | 'blendMode'
  | 'mediaMatte'
  | 'cursorHighlight'
  | 'cursorSpotlight'
  | 'cursorMagnify'
  | 'cursorSmoothing'
  | 'cursorClickRings'
  | 'cursorClickRipple'
  | 'cursorClickSound'
  | 'audioNoiseReduction'
  | 'audioCompression'
  | 'audioEmphasize'
  | 'audioLoudness'
  | 'audioEqualizer'
  | 'audioFade';

export interface ClipEffect {
  id: string;
  type: EffectType;
  enabled: boolean;
  label: string;
  params: Record<string, number | string | boolean>;
}

export type BehaviorPreset =
  | 'none'
  | 'fadeIn'
  | 'fadeOut'
  | 'popUp'
  | 'reveal'
  | 'sliding'
  | 'flyIn'
  | 'flyOut'
  | 'grow'
  | 'shrink'
  | 'jump'
  | 'pulsate'
  | 'bounceIn'
  | 'hinge'
  | 'explode'
  | 'drifting'
  | 'tremble'
  | 'wiggle'
  | 'drop';

export interface ClipBehavior {
  id: string;
  name: string;
  enabled: boolean;
  inStyle: BehaviorPreset;
  duringStyle: BehaviorPreset;
  outStyle: BehaviorPreset;
  inDuration: number; // seconds
  outDuration: number; // seconds
  easing: EasingType;
  direction: 'left' | 'right' | 'top' | 'bottom';
  scope: 'object' | 'word' | 'character';
}

export type TransitionKind =
  | 'crossfade'
  | 'dipBlack'
  | 'dipWhite'
  | 'wipeLeft'
  | 'wipeRight'
  | 'wipeUp'
  | 'wipeDown'
  | 'slideLeft'
  | 'slideRight'
  | 'zoomIn'
  | 'blur'
  | 'radialWipe'
  | 'splitHorizontal';

export interface ClipTransition {
  kind: TransitionKind;
  duration: number; // seconds
}

export interface CalloutDef {
  shape: CalloutShape;
  text: string;
  fontFamily: string;
  fontSize: number;
  fontWeight: 'normal' | 'bold';
  textColor: string;
  fillColor: string;
  strokeColor: string;
  strokeWidth: number;
  cornerRadius: number;
  width: number;
  height: number;
  blurStrength?: number;
  pixelSize?: number;
  keystrokeCombo?: string;
  /** Dynamic caption styling */
  highlightColor?: string;
  highlightScale?: number;
  pillColor?: string;
  drawTime?: number; // for sketch motion
  subtitle?: string;
  textAlign?: 'left' | 'center' | 'right';
}

export interface ShaderDef {
  kind: ShaderKind;
  color1: string;
  color2: string;
  color3: string;
  speed: number;
}

export interface CursorPoint {
  t: number; // seconds from recording start
  x: number; // normalized 0..1 relative to capture rect
  y: number; // normalized 0..1 relative to capture rect
  visible?: boolean;
}

export interface CursorClick {
  t: number;
  x: number;
  y: number;
  button: 'left' | 'right' | 'middle';
}

export interface KeystrokeEvent {
  t: number;
  key: string;
  duration: number;
}

export interface CursorSidecar {
  captureWidth: number;
  captureHeight: number;
  sampleRateHz: number;
  points: CursorPoint[];
  clicks: CursorClick[];
  keystrokes: KeystrokeEvent[];
}

export interface SourceAsset {
  id: string;
  name: string;
  kind: 'video' | 'audio' | 'image' | 'screen';
  path: string; // local file path or object URL
  proxyPath?: string;
  width: number;
  height: number;
  duration: number; // seconds
  fps: number;
  sampleRate?: number;
  channels?: number;
  waveformPeaks?: number[];
  cursorSidecar?: CursorSidecar;
  thumbnailUrl?: string;
}

export interface Clip {
  id: string;
  name: string;
  kind: ClipKind;
  sourceId?: string;
  trackId: string;
  /** Start time on the timeline (seconds) */
  start: number;
  /** Duration on the timeline (seconds) */
  duration: number;
  /** Offset into source media (seconds) */
  mediaStart: number;
  /** Playback speed multiplier (e.g., 1.0, 2.0, 0.5) */
  speed: number;
  volume: AnimatableParam;
  muted: boolean;
  locked: boolean;
  transform: ClipTransform;
  blendMode: BlendMode;
  effects: ClipEffect[];
  behaviors: ClipBehavior[];
  transitionIn?: ClipTransition;
  transitionOut?: ClipTransition;
  callout?: CalloutDef;
  shader?: ShaderDef;
  cursorScale?: number;
  cursorOpacity?: number;
  /** For nested groups */
  children?: Clip[];
  /** For freeze frame / extended frame */
  freezeAt?: number;
  colorTag?: string;
}

export interface Track {
  id: string;
  name: string;
  index: number;
  muted: boolean;
  hidden: boolean;
  locked: boolean;
  height: number;
  matteMode?: 'none' | 'alpha' | 'alphaInverted' | 'luma' | 'lumaInverted';
}

export interface CaptionWord {
  word: string;
  start: number; // seconds (timeline)
  end: number;
}

export interface CaptionCue {
  id: string;
  start: number; // seconds
  end: number;
  text: string;
  words: CaptionWord[];
}

export interface CaptionSettings {
  enabled: boolean;
  mode: 'classic' | 'dynamic' | 'disabled';
  fontFamily: string;
  fontSize: number;
  textColor: string;
  backgroundColor: string;
  highlightColor: string;
  positionY: number; // 0..1 (0.85 = bottom)
  maxCharsPerLine: number;
}

export interface TimelineMarker {
  id: string;
  time: number;
  label: string;
  kind: 'marker' | 'toc' | 'quiz' | 'hotspot';
  color: string;
  notes?: string;
}

export interface StudioProject {
  id: string;
  version: string;
  title: string;
  width: number;
  height: number;
  fps: number;
  sampleRate: number;
  backgroundColor: string;
  targetLoudnessLufs: number;
  normalizeLoudness: boolean;
  assets: SourceAsset[];
  tracks: Track[];
  clips: Clip[];
  captions: CaptionCue[];
  captionSettings: CaptionSettings;
  markers: TimelineMarker[];
  /** Custom imported .cube LUTs by name */
  luts: Record<string, string>;
}

export type ExportFormat = 'mp4' | 'webm' | 'gif' | 'm4a' | 'mp3' | 'wav' | 'pngFrame';

export interface ExportSettings {
  format: ExportFormat;
  outputPath: string;
  width: number;
  height: number;
  fps: number;
  videoBitrateKbps: number;
  audioBitrateKbps: number;
  crf: number;
  burnCaptions: boolean;
  normalizeLoudness: boolean;
  targetLoudnessLufs: number;
  rangeStart?: number;
  rangeEnd?: number;
}

export interface BatchExportJob {
  id: string;
  name: string;
  settings: ExportSettings;
  status: 'queued' | 'rendering' | 'done' | 'failed';
  progress: number;
  error?: string;
}

export function createParam(value: number): AnimatableParam {
  return { value, keyframes: [] };
}

export function createDefaultTransform(): ClipTransform {
  return {
    x: createParam(0),
    y: createParam(0),
    scaleX: createParam(1),
    scaleY: createParam(1),
    rotation: createParam(0),
    opacity: createParam(1),
    cropLeft: 0,
    cropRight: 0,
    cropTop: 0,
    cropBottom: 0,
    flipX: false,
    flipY: false,
  };
}

export function createDefaultProject(): StudioProject {
  return {
    id: `proj_${Date.now()}`,
    version: '1.0',
    title: 'Untitled Project',
    width: 1920,
    height: 1080,
    fps: 30,
    sampleRate: 48000,
    backgroundColor: '#050a14',
    targetLoudnessLufs: -18,
    normalizeLoudness: false,
    assets: [],
    tracks: [
      { id: 'track-1', name: 'Track 1', index: 0, muted: false, hidden: false, locked: false, height: 56, matteMode: 'none' },
      { id: 'track-2', name: 'Track 2', index: 1, muted: false, hidden: false, locked: false, height: 56, matteMode: 'none' },
      { id: 'track-3', name: 'Track 3', index: 2, muted: false, hidden: false, locked: false, height: 56, matteMode: 'none' },
    ],
    clips: [],
    captions: [],
    captionSettings: {
      enabled: true,
      mode: 'dynamic',
      fontFamily: 'Inter, Segoe UI, sans-serif',
      fontSize: 44,
      textColor: '#ffffff',
      backgroundColor: 'rgba(0,0,0,0.68)',
      highlightColor: '#f5c04a',
      positionY: 0.86,
      maxCharsPerLine: 42,
    },
    markers: [],
    luts: {},
  };
}
