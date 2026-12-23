import type { Clip, SourceAsset, StudioProject } from '../types/project';
import { evaluateParam } from './easing';

/**
 * Compute linear gain from clip volume keyframes, fade-in/out effects,
 * compression/emphasize settings, and track mute state.
 */
export function evaluateClipGain(clip: Clip, localTime: number, trackMuted: boolean): number {
  if (trackMuted || clip.muted) return 0;
  let gain = Math.max(0, evaluateParam(clip.volume, localTime));

  const fadeFx = clip.effects.find((e) => e.type === 'audioFade' && e.enabled);
  if (fadeFx) {
    const fadeIn = Math.max(0, Number(fadeFx.params.fadeIn ?? 0.5));
    const fadeOut = Math.max(0, Number(fadeFx.params.fadeOut ?? 0.5));
    if (fadeIn > 0 && localTime < fadeIn) {
      gain *= localTime / fadeIn;
    }
    if (fadeOut > 0 && localTime > clip.duration - fadeOut) {
      gain *= Math.max(0, (clip.duration - localTime) / fadeOut);
    }
  }

  return gain;
}

/**
 * Synthesize a crisp mouse click sound into an AudioBuffer for non-destructive
 * cursor click sound effects.
 */
export function synthesizeClickSound(
  ctx: BaseAudioContext,
  style: 'mouse' | 'laptop' = 'mouse'
): AudioBuffer {
  const sr = ctx.sampleRate;
  const len = Math.floor(sr * 0.045);
  const buf = ctx.createBuffer(1, len, sr);
  const data = buf.getChannelData(0);
  const freq = style === 'laptop' ? 1650 : 2400;
  for (let i = 0; i < len; i++) {
    const t = i / sr;
    const env = Math.exp(-t * 140);
    const tone = Math.sin(2 * Math.PI * freq * t) * 0.5 + (Math.random() * 2 - 1) * 0.35;
    data[i] = tone * env * 0.7;
  }
  return buf;
}

export type BuiltinSfxKind = 'whoosh' | 'pop' | 'ding' | 'boom' | 'riser';

/**
 * Synthesize a ready-to-use sound effect WAV Blob for instant timeline audio clips.
 */
export function synthesizeSfxWav(kind: BuiltinSfxKind, sampleRate = 44100): { blob: Blob; duration: number; label: string } {
  const specs: Record<BuiltinSfxKind, { duration: number; label: string }> = {
    whoosh: { duration: 0.65, label: 'SFX: Whoosh Transition' },
    pop: { duration: 0.22, label: 'SFX: UI Pop' },
    ding: { duration: 0.85, label: 'SFX: Bright Ding' },
    boom: { duration: 1.15, label: 'SFX: Cinematic Boom' },
    riser: { duration: 1.5, label: 'SFX: Tension Riser' },
  };
  const { duration, label } = specs[kind];
  const frames = Math.floor(duration * sampleRate);
  const data = new Float32Array(frames);

  for (let i = 0; i < frames; i++) {
    const t = i / sampleRate;
    const p = t / duration;
    let s = 0;
    if (kind === 'whoosh') {
      const env = Math.sin(Math.PI * p) * Math.pow(1 - Math.abs(p - 0.5) * 2, 0.5);
      const sweep = Math.sin(2 * Math.PI * (140 + 520 * Math.sin(Math.PI * p)) * t) * 0.25;
      const noise = (Math.random() * 2 - 1) * 0.65;
      s = (noise + sweep) * env * 0.7;
    } else if (kind === 'pop') {
      const env = Math.exp(-t * 28);
      const freq = 520 * Math.exp(-t * 14) + 140;
      s = Math.sin(2 * Math.PI * freq * t) * env * 0.85;
    } else if (kind === 'ding') {
      const env = Math.exp(-t * 4.5);
      s = (Math.sin(2 * Math.PI * 1046.5 * t) * 0.6 + Math.sin(2 * Math.PI * 1568 * t) * 0.35 + Math.sin(2 * Math.PI * 2093 * t) * 0.15) * env * 0.75;
    } else if (kind === 'boom') {
      const env = Math.exp(-t * 3.1);
      const freq = 95 * Math.exp(-t * 2.2) + 32;
      const punch = Math.exp(-t * 24) * (Math.random() * 2 - 1) * 0.35;
      s = (Math.sin(2 * Math.PI * freq * t) * 0.85 + punch) * env * 0.9;
    } else if (kind === 'riser') {
      const env = Math.pow(p, 1.8) * (p > 0.92 ? (1 - p) / 0.08 : 1);
      const freq = 110 + 980 * Math.pow(p, 2.2);
      s = (Math.sin(2 * Math.PI * freq * t) * 0.55 + Math.sin(2 * Math.PI * freq * 1.5 * t) * 0.2 + (Math.random() * 2 - 1) * 0.2) * env * 0.75;
    }
    data[i] = Math.max(-1, Math.min(1, s));
  }

  const fakeBuffer = {
    numberOfChannels: 1,
    sampleRate,
    length: frames,
    getChannelData: () => data,
  } as unknown as AudioBuffer;
  const wav = encodeAudioBufferToWav(fakeBuffer);
  return { blob: new Blob([wav], { type: 'audio/wav' }), duration, label };
}

/**
 * Encode an AudioBuffer as a 16-bit PCM WAV ArrayBuffer for muxing.
 */
export function encodeAudioBufferToWav(buffer: AudioBuffer): ArrayBuffer {
  const numChannels = Math.min(2, buffer.numberOfChannels);
  const sampleRate = buffer.sampleRate;
  const numFrames = buffer.length;
  const bytesPerSample = 2;
  const blockAlign = numChannels * bytesPerSample;
  const dataSize = numFrames * blockAlign;
  const wav = new ArrayBuffer(44 + dataSize);
  const view = new DataView(wav);

  const writeStr = (off: number, str: string) => {
    for (let i = 0; i < str.length; i++) view.setUint8(off + i, str.charCodeAt(i));
  };

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * blockAlign, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, dataSize, true);

  const channels: Float32Array[] = [];
  for (let ch = 0; ch < numChannels; ch++) {
    channels.push(buffer.getChannelData(ch));
  }

  let offset = 44;
  for (let i = 0; i < numFrames; i++) {
    for (let ch = 0; ch < numChannels; ch++) {
      const s = Math.max(-1, Math.min(1, channels[ch][i]));
      view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7fff, true);
      offset += 2;
    }
  }
  return wav;
}

/**
 * Deterministically render the entire project's mixed audio timeline into a WAV ArrayBuffer
 * using OfflineAudioContext, applying per-clip volume, fades, EQ, compression, noise gate,
 * and cursor click sounds.
 */
export async function renderProjectAudioToWav(
  project: StudioProject,
  durationSec: number,
  getAssetUrl: (asset: SourceAsset) => string
): Promise<ArrayBuffer | null> {
  const safeDuration = Math.max(0.1, durationSec);
  const sampleRate = project.sampleRate || 48000;
  const totalSamples = Math.ceil(safeDuration * sampleRate);
  if (totalSamples <= 0) return null;

  const offline = new OfflineAudioContext(2, totalSamples, sampleRate);
  const trackMap = new Map(project.tracks.map((t) => [t.id, t]));
  const assetMap = new Map(project.assets.map((a) => [a.id, a]));
  const decodedCache = new Map<string, AudioBuffer | null>();

  let hasAnyAudio = false;

  for (const clip of project.clips) {
    const track = trackMap.get(clip.trackId);
    if (!track || track.muted || clip.muted) continue;

    // Schedule cursor click sounds if enabled
    const asset = clip.sourceId ? assetMap.get(clip.sourceId) : undefined;
    const clickSoundFx = clip.effects.find((e) => e.type === 'cursorClickSound' && e.enabled);
    if (clickSoundFx && asset?.cursorSidecar?.clicks?.length) {
      const style = String(clickSoundFx.params.style ?? 'mouse') === 'laptop' ? 'laptop' : 'mouse';
      const clickBuf = synthesizeClickSound(offline, style);
      const clickVol = Number(clickSoundFx.params.volume ?? 0.6);
      for (const click of asset.cursorSidecar.clicks) {
        const timelineT = clip.start + (click.t - clip.mediaStart) / Math.max(0.1, clip.speed);
        if (timelineT >= clip.start && timelineT <= clip.start + clip.duration && timelineT < safeDuration) {
          const src = offline.createBufferSource();
          src.buffer = clickBuf;
          const g = offline.createGain();
          g.gain.value = clickVol;
          src.connect(g).connect(offline.destination);
          src.start(timelineT);
          hasAnyAudio = true;
        }
      }
    }

    if (!asset || (asset.kind !== 'audio' && asset.kind !== 'video' && asset.kind !== 'screen')) continue;

    let decoded = decodedCache.get(asset.id);
    if (decoded === undefined) {
      try {
        const resp = await fetch(getAssetUrl(asset));
        const arr = await resp.arrayBuffer();
        decoded = await offline.decodeAudioData(arr);
      } catch {
        decoded = null;
      }
      decodedCache.set(asset.id, decoded);
    }
    if (!decoded) continue;

    const srcNode = offline.createBufferSource();
    srcNode.buffer = decoded;
    srcNode.playbackRate.value = Math.max(0.1, clip.speed);

    let tail: AudioNode = srcNode;

    // Optional Audio Compression
    const compFx = clip.effects.find((e) => e.type === 'audioCompression' && e.enabled);
    if (compFx) {
      const comp = offline.createDynamicsCompressor();
      comp.threshold.value = Number(compFx.params.threshold ?? -24);
      comp.ratio.value = Number(compFx.params.ratio ?? 4);
      tail.connect(comp);
      tail = comp;
    }

    // Optional Noise Reduction (high-pass + gentle low-pass cleanup filter)
    const nrFx = clip.effects.find((e) => e.type === 'audioNoiseReduction' && e.enabled);
    if (nrFx) {
      const hp = offline.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 90 + Number(nrFx.params.amount ?? 0.5) * 90;
      tail.connect(hp);
      tail = hp;
    }

    // Optional 3-band EQ
    const eqFx = clip.effects.find((e) => e.type === 'audioEqualizer' && e.enabled);
    if (eqFx) {
      const low = offline.createBiquadFilter();
      low.type = 'lowshelf';
      low.frequency.value = 220;
      low.gain.value = Number(eqFx.params.low ?? 0);
      const mid = offline.createBiquadFilter();
      mid.type = 'peaking';
      mid.frequency.value = 1200;
      mid.gain.value = Number(eqFx.params.mid ?? 0);
      const high = offline.createBiquadFilter();
      high.type = 'highshelf';
      high.frequency.value = 5000;
      high.gain.value = Number(eqFx.params.high ?? 0);
      tail.connect(low).connect(mid).connect(high);
      tail = high;
    }

    // Volume & Fade automation
    const gainNode = offline.createGain();
    const startGain = evaluateClipGain(clip, 0, false);
    gainNode.gain.setValueAtTime(startGain, Math.max(0, clip.start));
    const steps = Math.max(4, Math.min(40, Math.ceil(clip.duration * 4)));
    for (let s = 1; s <= steps; s++) {
      const lt = (s / steps) * clip.duration;
      gainNode.gain.linearRampToValueAtTime(
        evaluateClipGain(clip, lt, false),
        Math.min(safeDuration, clip.start + lt)
      );
    }

    tail.connect(gainNode).connect(offline.destination);
    const offset = Math.max(0, Math.min(decoded.duration - 0.01, clip.mediaStart));
    const dur = Math.min(clip.duration * clip.speed, decoded.duration - offset);
    if (dur > 0.01) {
      srcNode.start(Math.max(0, clip.start), offset, dur);
      hasAnyAudio = true;
    }
  }

  if (!hasAnyAudio) return null;

  const rendered = await offline.startRendering();
  return encodeAudioBufferToWav(rendered);
}
