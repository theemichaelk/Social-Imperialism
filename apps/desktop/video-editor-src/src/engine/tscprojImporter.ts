import {
  createDefaultProject,
  createDefaultTransform,
  createParam,
  type AnimatableParam,
  type CalloutShape,
  type Clip,
  type ClipEffect,
  type EasingType,
  type SourceAsset,
  type StudioProject,
  type Track,
} from '../types/project';

function mapInterp(interp?: string): EasingType {
  switch (interp) {
    case 'linr':
      return 'linear';
    case 'bnce':
      return 'bounce';
    case 'spng':
      return 'spring';
    case 'eioe':
    default:
      return 'easeInOut';
  }
}

function rgbaArrayToCss(arr?: number[], fallback = '#000000'): string {
  if (!Array.isArray(arr) || arr.length < 3) return fallback;
  const r = Math.round(arr[0] <= 1 && arr[1] <= 1 && arr[2] <= 1 ? arr[0] * 255 : arr[0]);
  const g = Math.round(arr[0] <= 1 && arr[1] <= 1 && arr[2] <= 1 ? arr[1] * 255 : arr[1]);
  const b = Math.round(arr[0] <= 1 && arr[1] <= 1 && arr[2] <= 1 ? arr[2] * 255 : arr[2]);
  const a = arr.length >= 4 ? (arr[3] > 1 ? arr[3] / 255 : arr[3]) : 1;
  if (a >= 0.999) {
    return `#${[r, g, b].map((c) => Math.max(0, Math.min(255, c)).toString(16).padStart(2, '0')).join('')}`;
  }
  return `rgba(${r},${g},${b},${a.toFixed(3)})`;
}

function parseParam(raw: unknown, defaultVal: number, editRate: number, scaleFactor = 1): AnimatableParam {
  if (typeof raw === 'number') {
    return createParam(raw * scaleFactor);
  }
  if (raw && typeof raw === 'object') {
    const obj = raw as { defaultValue?: number; keyframes?: Array<{ time?: number; endTime?: number; value?: number; interp?: string }> };
    const base = typeof obj.defaultValue === 'number' ? obj.defaultValue * scaleFactor : defaultVal;
    const keyframes = Array.isArray(obj.keyframes)
      ? obj.keyframes
          .filter((k) => typeof k.value === 'number')
          .map((k, idx) => ({
            id: `kf_imp_${idx}_${Math.round((k.endTime ?? k.time ?? 0))}`,
            time: Math.max(0, ((k.endTime ?? k.time ?? 0) as number) / editRate),
            value: (k.value as number) * scaleFactor,
            easing: mapInterp(k.interp),
          }))
      : [];
    return { value: base, keyframes };
  }
  return createParam(defaultVal);
}

function mapEffect(raw: Record<string, unknown>, idx: number): ClipEffect | null {
  const name = String(raw.effectName || '');
  const params = (raw.parameters as Record<string, unknown>) || {};
  const enabled = raw.bypassed !== true;
  const id = `fx_imp_${idx}_${name}`;

  switch (name) {
    case 'DropShadow':
      return {
        id,
        type: 'dropShadow',
        enabled,
        label: 'Drop Shadow',
        params: {
          offset: Number(params.offset ?? 10),
          angle: Number(params.angle ?? 135),
          blur: Number(params.blur ?? 12),
          opacity: Number(params.opacity ?? 0.5),
          color: '#000000',
        },
      };
    case 'RoundCorners':
      return {
        id,
        type: 'cornerRounding',
        enabled,
        label: 'Corner Rounding',
        params: { radius: Number(params.radius ?? 16) },
      };
    case 'ColorAdjustment':
      return {
        id,
        type: 'colorAdjustment',
        enabled,
        label: 'Color Adjustment',
        params: {
          brightness: Number(params.brightness ?? 0),
          contrast: Number(params.contrast ?? 0),
          saturation: Number(params.saturation ?? 0),
        },
      };
    case 'Colorize':
      return {
        id,
        type: 'colorize',
        enabled,
        label: 'Colorize',
        params: { amount: Number(params.amount ?? 0.5), color: '#38bdf8' },
      };
    case 'Glow':
      return {
        id,
        type: 'glow',
        enabled,
        label: 'Glow',
        params: { intensity: Number(params.intensity ?? 0.5), radius: Number(params.radius ?? 16) },
      };
    case 'MotionBlur':
      return {
        id,
        type: 'motionBlur',
        enabled,
        label: 'Motion Blur',
        params: { intensity: Number(params.intensity ?? 0.5) },
      };
    case 'BlurRegion':
      return {
        id,
        type: 'blurRegion',
        enabled,
        label: 'Blur Region',
        params: { sigma: Number(params.sigma ?? 15) },
      };
    case 'Vignette':
      return {
        id,
        type: 'vignette',
        enabled,
        label: 'Vignette',
        params: { intensity: Number(params.intensity ?? 0.5) },
      };
    case 'ChromaKey':
      return {
        id,
        type: 'chromaKey',
        enabled,
        label: 'Chroma Key',
        params: { color: '#00ff00', tolerance: 0.25, softness: 0.1 },
      };
    case 'BlendModeEffect':
      return {
        id,
        type: 'blendMode',
        enabled,
        label: 'Blend Mode',
        params: { mode: String(params.mode ?? 'normal'), intensity: Number(params.intensity ?? 1) },
      };
    case 'MediaMatte':
      return {
        id,
        type: 'mediaMatte',
        enabled,
        label: 'Media Matte',
        params: { mode: String(params.matteMode ?? 'alpha'), intensity: Number(params.intensity ?? 1) },
      };
    default:
      return null;
  }
}

function mapCalloutShape(def: Record<string, unknown>): CalloutShape {
  const kind = String(def.kind || '').toLowerCase();
  const shape = String(def.shape || '').toLowerCase();
  if (kind.includes('blur')) return 'blurRegion';
  if (kind.includes('pixel')) return 'pixelateRegion';
  if (kind.includes('highlight')) return 'highlighter';
  if (kind.includes('spot')) return 'spotlight';
  if (kind.includes('keystroke')) return 'keystroke';
  if (kind.includes('dynamic')) return 'dynamicCaption';
  if (shape.includes('ellipse') || shape.includes('circle')) return 'ellipse';
  if (shape.includes('arrow')) return 'arrow';
  if (shape.includes('line')) return 'line';
  if (shape.includes('speech') || shape.includes('bubble')) return 'speechBubble';
  if (shape.includes('text') || kind === 'remix-text') return 'text';
  return 'roundedRect';
}

export function importTscproj(jsonText: string, baseDir = ''): StudioProject {
  const clean = jsonText.replace(/^\uFEFF/, '');
  const doc = JSON.parse(clean) as Record<string, unknown>;
  const project = createDefaultProject();

  const editRate = Math.max(1, Number(doc.editRate || 30));
  project.title = String(doc.title || 'Imported .tscproj');
  project.width = Number(doc.width || 1920);
  project.height = Number(doc.height || 1080);
  project.fps = Number(doc.videoFormatFrameRate || Math.min(60, editRate));
  project.sampleRate = Number(doc.audioFormatSampleRate || 48000);
  project.targetLoudnessLufs = Number(doc.targetLoudness ?? -18);
  project.normalizeLoudness = Boolean(doc.shouldApplyLoudnessNormalization);

  const sourceIdMap = new Map<number, string>();
  const rawBin = Array.isArray(doc.sourceBin) ? (doc.sourceBin as Array<Record<string, unknown>>) : [];
  project.assets = rawBin.map((item) => {
    const rawId = Number(item.id);
    const id = `asset_${rawId}`;
    sourceIdMap.set(rawId, id);
    const srcPath = String(item.src || '');
    const resolvedPath = baseDir && srcPath.startsWith('.') ? `${baseDir}/${srcPath.replace(/^\.\//, '')}` : srcPath;
    const rect = Array.isArray(item.rect) ? (item.rect as number[]) : [0, 0, project.width, project.height];
    const tracks = Array.isArray(item.sourceTracks) ? (item.sourceTracks as Array<Record<string, unknown>>) : [];
    const firstTrack = tracks[0] || {};
    const trackType = Number(firstTrack.type ?? 0);
    const trackEditRate = Math.max(1, Number(firstTrack.editRate || editRate));
    const range = Array.isArray(firstTrack.range) ? (firstTrack.range as number[]) : [0, trackEditRate * 5];
    const duration = Math.max(0.1, (range[1] - range[0]) / trackEditRate);

    let kind: SourceAsset['kind'] = 'video';
    if (trackType === 1 || /\.(png|jpg|jpeg|webp|gif|svg|pdf)$/i.test(srcPath)) kind = 'image';
    else if (trackType === 2 || /\.(mp3|wav|m4a|ogg|aac)$/i.test(srcPath)) kind = 'audio';
    else if (/\.trec$/i.test(srcPath)) kind = 'screen';

    return {
      id,
      name: srcPath.split(/[/\\]/).pop() || `Media ${rawId}`,
      kind,
      path: resolvedPath,
      width: rect[2] || project.width,
      height: rect[3] || project.height,
      duration,
      fps: project.fps,
      sampleRate: Number(firstTrack.sampleRate || 0) || undefined,
      channels: Number(firstTrack.numChannels || 0) || undefined,
    };
  });

  const timeline = (doc.timeline as Record<string, unknown>) || {};
  if (Array.isArray(timeline.backgroundColor)) {
    project.backgroundColor = rgbaArrayToCss(timeline.backgroundColor as number[], '#050a14');
  }

  const capAttrs = timeline.captionAttributes as Record<string, unknown> | undefined;
  if (capAttrs) {
    project.captionSettings.enabled = capAttrs.enabled !== false;
    if (typeof capAttrs.fontName === 'string') project.captionSettings.fontFamily = capAttrs.fontName;
    if (typeof capAttrs.fontSize === 'number') project.captionSettings.fontSize = capAttrs.fontSize;
    if (Array.isArray(capAttrs.foregroundColor)) {
      project.captionSettings.textColor = rgbaArrayToCss(capAttrs.foregroundColor as number[], '#ffffff');
    }
    if (Array.isArray(capAttrs.backgroundColor)) {
      project.captionSettings.backgroundColor = rgbaArrayToCss(capAttrs.backgroundColor as number[], 'rgba(0,0,0,0.7)');
    }
  }

  const trackAttrs = Array.isArray(timeline.trackAttributes)
    ? (timeline.trackAttributes as Array<Record<string, unknown>>)
    : [];
  const sceneTrack = (timeline.sceneTrack as Record<string, unknown>) || {};
  const scenes = Array.isArray(sceneTrack.scenes) ? (sceneTrack.scenes as Array<Record<string, unknown>>) : [];
  const csml = (scenes[0]?.csml as Record<string, unknown>) || {};
  const rawTracks = Array.isArray(csml.tracks) ? (csml.tracks as Array<Record<string, unknown>>) : [];

  const tracks: Track[] = [];
  const clips: Clip[] = [];

  const convertMedia = (m: Record<string, unknown>, trackId: string): Clip => {
    const rawType = String(m._type || 'VMFile');
    const attrs = (m.attributes as Record<string, unknown>) || {};
    const params = (m.parameters as Record<string, unknown>) || {};
    const start = Number(m.start || 0) / editRate;
    const duration = Math.max(0.1, Number(m.duration || editRate) / editRate);
    const mediaStart = Number(m.mediaStart || 0) / editRate;
    const speed = Number(m.scalar || 1) || 1;
    const srcNum = typeof m.src === 'number' ? m.src : undefined;

    let kind: Clip['kind'] = 'video';
    if (rawType === 'AMFile') kind = 'audio';
    else if (rawType === 'IMFile') kind = 'image';
    else if (rawType === 'ScreenVMFile') kind = 'screen';
    else if (rawType === 'Callout') kind = 'callout';
    else if (rawType === 'Group') kind = 'group';
    else if (rawType === 'PlaceholderMedia') kind = 'placeholder';
    else if (rawType === 'UnifiedMedia' && m.video) kind = 'video';

    const transform = createDefaultTransform();
    transform.x = parseParam(params.translation0, 0, editRate);
    transform.y = parseParam(params.translation1, 0, editRate);
    transform.scaleX = parseParam(params.scale0, 1, editRate);
    transform.scaleY = parseParam(params.scale1, 1, editRate);
    // .tscproj stores rotation2 in radians
    transform.rotation = parseParam(params.rotation2, 0, editRate, 180 / Math.PI);
    transform.opacity = parseParam(params.opacity, 1, editRate);
    transform.cropLeft = Number(params.geometryCrop0 || 0);
    transform.cropTop = Number(params.geometryCrop1 || 0);
    transform.cropRight = Number(params.geometryCrop2 || 0);
    transform.cropBottom = Number(params.geometryCrop3 || 0);

    const rawEffects = Array.isArray(m.effects) ? (m.effects as Array<Record<string, unknown>>) : [];
    const effects = rawEffects.map((e, i) => mapEffect(e, i)).filter((e): e is ClipEffect => e !== null);

    const clip: Clip = {
      id: `clip_${m.id ?? Math.random().toString(36).slice(2, 8)}`,
      name: String(attrs.ident || rawType),
      kind,
      sourceId: srcNum !== undefined ? sourceIdMap.get(srcNum) : undefined,
      trackId,
      start,
      duration,
      mediaStart,
      speed,
      volume: parseParam(params.volume, 1, editRate),
      muted: false,
      locked: false,
      transform,
      blendMode: 'normal',
      effects,
      behaviors: [],
      cursorScale: typeof params.cursorScale === 'number' ? params.cursorScale : 1,
      cursorOpacity: typeof params.cursorOpacity === 'number' ? params.cursorOpacity : 1,
    };

    if (kind === 'callout' && m.def && typeof m.def === 'object') {
      const def = m.def as Record<string, unknown>;
      clip.callout = {
        shape: mapCalloutShape(def),
        text: String(def.text || 'Callout'),
        fontFamily: String(def['font-name'] || 'Inter, sans-serif'),
        fontSize: Number(def['font-size'] || 36),
        fontWeight: 'bold',
        textColor: '#ffffff',
        fillColor: '#1f2937',
        strokeColor: '#38bdf8',
        strokeWidth: Number(def['stroke-width'] || 3),
        cornerRadius: Number(def['corner-radius'] || 12),
        width: Number(def.width || 420),
        height: Number(def.height || 140),
      };
    }

    if (kind === 'group' && Array.isArray(m.tracks)) {
      const nested: Clip[] = [];
      for (const gt of m.tracks as Array<Record<string, unknown>>) {
        const gMedias = Array.isArray(gt.medias) ? (gt.medias as Array<Record<string, unknown>>) : [];
        for (const gm of gMedias) {
          nested.push(convertMedia(gm, trackId));
        }
      }
      clip.children = nested;
    }

    return clip;
  };

  rawTracks.forEach((rt, idx) => {
    const trackIndex = Number(rt.trackIndex ?? idx);
    const attr = trackAttrs[trackIndex] || {};
    const meta = (attr.metadata as Record<string, string>) || {};
    const trackId = `track-${trackIndex + 1}`;
    tracks.push({
      id: trackId,
      name: String(attr.ident || `Track ${trackIndex + 1}`),
      index: trackIndex,
      muted: Boolean(attr.audioMuted),
      hidden: Boolean(attr.videoHidden),
      locked: meta.IsLocked === 'True',
      height: Math.max(40, Number(meta.trackHeight || 56)),
      matteMode: 'none',
    });

    const medias = Array.isArray(rt.medias) ? (rt.medias as Array<Record<string, unknown>>) : [];
    for (const m of medias) {
      clips.push(convertMedia(m, trackId));
    }
  });

  if (tracks.length > 0) {
    project.tracks = tracks;
  }
  project.clips = clips;

  return project;
}
