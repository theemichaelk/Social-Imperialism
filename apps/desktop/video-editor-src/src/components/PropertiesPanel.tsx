import React, { useState } from 'react';
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  Copy,
  Crop,
  Diamond,
  Eye,
  EyeOff,
  FlipHorizontal,
  FlipVertical,
  Lock,
  RotateCcw,
  Trash2,
  Unlock,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { evaluateParam } from '../engine/easing';
import { useEditorStore } from '../store/editorStore';
import type { BehaviorPreset, BlendMode, ShaderKind, TransitionKind } from '../types/project';

const BLEND_MODES: BlendMode[] = [
  'normal', 'multiply', 'screen', 'overlay', 'darken', 'lighten', 'color-dodge', 'color-burn',
  'hard-light', 'soft-light', 'difference', 'exclusion', 'hue', 'saturation', 'color', 'luminosity',
  'stencil-alpha', 'silhouette-alpha', 'linear-dodge', 'linear-burn', 'vivid-light', 'subtract', 'divide',
];

const FONT_FAMILIES = [
  { label: 'Inter / Modern Sans', value: 'Inter, Segoe UI, sans-serif' },
  { label: 'Impact / Bold Display', value: 'Impact, Haettenschweiler, sans-serif' },
  { label: 'Georgia / Editorial Serif', value: 'Georgia, serif' },
  { label: 'Trebuchet / Clean', value: 'Trebuchet MS, Segoe UI, sans-serif' },
  { label: 'JetBrains / Mono', value: 'JetBrains Mono, Consolas, monospace' },
];

const SHADER_KINDS: Array<{ id: ShaderKind; label: string }> = [
  { id: 'auroraGradient', label: 'Aurora Gradient' },
  { id: 'sunsetBlush', label: 'Sunset Blush' },
  { id: 'oceanDepths', label: 'Ocean Depths' },
  { id: 'fourCornerGradient', label: 'Four-Corner Mesh' },
  { id: 'holographic', label: 'Holographic' },
  { id: 'dotGridWaves', label: 'Dot Grid Waves' },
  { id: 'dotGrid', label: 'Static Dot Grid' },
  { id: 'starfield', label: 'Starfield' },
  { id: 'retroGrid', label: 'Retro Synth Grid' },
  { id: 'waterRipple', label: 'Water Ripple' },
];

const TRANSITION_OPTIONS: Array<{ kind: TransitionKind; label: string }> = [
  { kind: 'crossfade', label: 'Crossfade' },
  { kind: 'dipBlack', label: 'Dip to Black' },
  { kind: 'dipWhite', label: 'Dip to White' },
  { kind: 'wipeLeft', label: 'Wipe Left' },
  { kind: 'wipeRight', label: 'Wipe Right' },
  { kind: 'wipeUp', label: 'Wipe Up' },
  { kind: 'wipeDown', label: 'Wipe Down' },
  { kind: 'slideLeft', label: 'Slide Left' },
  { kind: 'slideRight', label: 'Slide Right' },
  { kind: 'zoomIn', label: 'Zoom In' },
  { kind: 'blur', label: 'Blur Dissolve' },
  { kind: 'radialWipe', label: 'Radial Reveal' },
  { kind: 'splitHorizontal', label: 'Horizontal Split' },
];

const BEHAVIOR_PRESETS: BehaviorPreset[] = [
  'none', 'fadeIn', 'fadeOut', 'popUp', 'reveal', 'sliding', 'flyIn', 'flyOut',
  'grow', 'shrink', 'jump', 'pulsate', 'bounceIn', 'hinge', 'explode', 'drifting', 'tremble', 'wiggle', 'drop',
];

const PARAM_RANGES: Record<string, { min: number; max: number; step: number }> = {
  brightness: { min: -0.8, max: 0.8, step: 0.02 },
  contrast: { min: -0.8, max: 1, step: 0.02 },
  saturation: { min: -1, max: 1.5, step: 0.05 },
  radius: { min: 0, max: 160, step: 1 },
  blur: { min: 0, max: 60, step: 1 },
  offset: { min: 0, max: 80, step: 1 },
  angle: { min: 0, max: 360, step: 5 },
  intensity: { min: 0, max: 2, step: 0.05 },
  amount: { min: 0, max: 1, step: 0.02 },
  tolerance: { min: 0.02, max: 0.7, step: 0.01 },
  softness: { min: 0.01, max: 0.5, step: 0.01 },
  width: { min: 1, max: 40, step: 1 },
  opacity: { min: 0, max: 1, step: 0.02 },
  duration: { min: 0.05, max: 2, step: 0.05 },
  fadeIn: { min: 0, max: 5, step: 0.1 },
  fadeOut: { min: 0, max: 5, step: 0.1 },
  low: { min: -12, max: 12, step: 0.5 },
  mid: { min: -12, max: 12, step: 0.5 },
  high: { min: -12, max: 12, step: 0.5 },
  threshold: { min: -50, max: 0, step: 1 },
  ratio: { min: 1, max: 20, step: 0.5 },
  volume: { min: 0, max: 1.5, step: 0.05 },
  targetLufs: { min: -28, max: -8, step: 1 },
};

export const PropertiesPanel: React.FC = () => {
  const project = useEditorStore((s) => s.project);
  const currentTime = useEditorStore((s) => s.currentTime);
  const selectedClipId = useEditorStore((s) => s.selectedClipId);
  const selectedCaptionId = useEditorStore((s) => s.selectedCaptionId);
  const copiedStyle = useEditorStore((s) => s.copiedStyle);

  const updateClip = useEditorStore((s) => s.updateClip);
  const setTransformParam = useEditorStore((s) => s.setTransformParam);
  const toggleKeyframeAtPlayhead = useEditorStore((s) => s.toggleKeyframeAtPlayhead);
  const clearClipKeyframes = useEditorStore((s) => s.clearClipKeyframes);
  const resetClipTransform = useEditorStore((s) => s.resetClipTransform);
  const copyClipStyle = useEditorStore((s) => s.copyClipStyle);
  const pasteClipStyle = useEditorStore((s) => s.pasteClipStyle);
  const setTransition = useEditorStore((s) => s.setTransition);
  const updateEffect = useEditorStore((s) => s.updateEffect);
  const removeEffect = useEditorStore((s) => s.removeEffect);
  const updateBehavior = useEditorStore((s) => s.updateBehavior);
  const removeBehavior = useEditorStore((s) => s.removeBehavior);
  const updateProjectMeta = useEditorStore((s) => s.updateProjectMeta);
  const updateCaption = useEditorStore((s) => s.updateCaption);
  const deleteCaption = useEditorStore((s) => s.deleteCaption);
  const selectCaption = useEditorStore((s) => s.selectCaption);
  const updateCaptionSettings = useEditorStore((s) => s.updateCaptionSettings);
  const setCurrentTime = useEditorStore((s) => s.setCurrentTime);
  const checkpoint = useEditorStore((s) => s.checkpoint);

  const [lockScale, setLockScale] = useState(true);

  const clip = project.clips.find((c) => c.id === selectedClipId) || null;
  const selectedCaption = !clip && selectedCaptionId ? project.captions.find((c) => c.id === selectedCaptionId) || null : null;

  // Caption Inspector when a caption is selected on timeline
  if (selectedCaption) {
    const cs = project.captionSettings;
    return (
      <aside className="w-72 bg-[#0a1530] border-l border-[#1b2d52] flex flex-col shrink-0 overflow-hidden">
        <div className="h-9 px-3 border-b border-[#1b2d52] flex items-center justify-between text-xs font-semibold uppercase tracking-wider text-amber-300">
          <span>Caption Properties</span>
          <button
            onClick={() => {
              deleteCaption(selectedCaption.id);
              selectCaption(null);
            }}
            className="text-gray-400 hover:text-red-400"
            title="Delete Caption"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto p-3 space-y-4 text-xs">
          <section className="space-y-2">
            <label className="text-[11px] font-semibold text-gray-300 block">Caption Text</label>
            <textarea
              rows={3}
              value={selectedCaption.text}
              onChange={(e) => updateCaption(selectedCaption.id, { text: e.target.value })}
              className="w-full bg-[#050a14] border border-[#20365f] rounded p-2 text-gray-100 outline-none focus:border-sky-400"
            />
            <div className="grid grid-cols-2 gap-2">
              <label className="text-[10px] text-gray-400">
                Start (s)
                <input
                  type="number"
                  min={0}
                  step={0.1}
                  value={Number(selectedCaption.start.toFixed(2))}
                  onChange={(e) => {
                    const start = Math.max(0, Number(e.target.value) || 0);
                    updateCaption(selectedCaption.id, { start, end: Math.max(start + 0.3, selectedCaption.end) });
                  }}
                  className="w-full bg-[#050a14] border border-[#20365f] rounded px-2 py-1 text-gray-200 mt-0.5"
                />
              </label>
              <label className="text-[10px] text-gray-400">
                End (s)
                <input
                  type="number"
                  min={0.3}
                  step={0.1}
                  value={Number(selectedCaption.end.toFixed(2))}
                  onChange={(e) => {
                    const end = Math.max(selectedCaption.start + 0.3, Number(e.target.value) || selectedCaption.start + 1);
                    updateCaption(selectedCaption.id, { end });
                  }}
                  className="w-full bg-[#050a14] border border-[#20365f] rounded px-2 py-1 text-gray-200 mt-0.5"
                />
              </label>
            </div>
            <button
              type="button"
              onClick={() => setCurrentTime(selectedCaption.start)}
              className="w-full py-1.5 rounded bg-[#132648] hover:bg-[#1c3562] text-sky-300 font-medium"
            >
              Jump Playhead to Caption
            </button>
          </section>

          <section className="space-y-2.5 border-t border-[#1b2d52] pt-3">
            <div className="text-[11px] font-semibold text-gray-300 uppercase tracking-wide">Caption Style (All)</div>
            <div>
              <label className="text-[10px] text-gray-400 block mb-0.5">Display Style</label>
              <select
                value={cs.mode}
                onChange={(e) => updateCaptionSettings({ mode: e.target.value as 'classic' | 'dynamic' | 'disabled' })}
                className="w-full bg-[#050a14] border border-[#20365f] rounded px-2 py-1 text-gray-200"
              >
                <option value="dynamic">Dynamic Word Highlight</option>
                <option value="classic">Classic Subtitle Box</option>
                <option value="disabled">Hidden</option>
              </select>
            </div>
            <div>
              <label className="text-[10px] text-gray-400 block mb-0.5">Font</label>
              <select
                value={cs.fontFamily}
                onChange={(e) => updateCaptionSettings({ fontFamily: e.target.value })}
                className="w-full bg-[#050a14] border border-[#20365f] rounded px-2 py-1 text-gray-200"
              >
                {FONT_FAMILIES.map((f) => (
                  <option key={f.value} value={f.value}>{f.label}</option>
                ))}
              </select>
            </div>
            <div>
              <div className="flex justify-between text-[10px] text-gray-400">
                <span>Font Size</span>
                <span className="font-mono text-gray-200">{cs.fontSize}px</span>
              </div>
              <input
                type="range"
                min={20}
                max={96}
                step={2}
                value={cs.fontSize}
                onChange={(e) => updateCaptionSettings({ fontSize: Number(e.target.value) })}
                className="w-full accent-amber-400"
              />
            </div>
            <div>
              <div className="flex justify-between text-[10px] text-gray-400">
                <span>Vertical Position</span>
                <span className="font-mono text-gray-200">{Math.round(cs.positionY * 100)}%</span>
              </div>
              <input
                type="range"
                min={0.1}
                max={0.95}
                step={0.01}
                value={cs.positionY}
                onChange={(e) => updateCaptionSettings({ positionY: Number(e.target.value) })}
                className="w-full accent-amber-400"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <label className="text-[10px] text-gray-400">
                Text Color
                <input
                  type="color"
                  value={cs.textColor.startsWith('#') ? cs.textColor : '#ffffff'}
                  onChange={(e) => updateCaptionSettings({ textColor: e.target.value })}
                  className="w-full h-7 mt-0.5 rounded bg-transparent cursor-pointer"
                />
              </label>
              <label className="text-[10px] text-gray-400">
                Highlight Color
                <input
                  type="color"
                  value={cs.highlightColor.startsWith('#') ? cs.highlightColor : '#f5c04a'}
                  onChange={(e) => updateCaptionSettings({ highlightColor: e.target.value })}
                  className="w-full h-7 mt-0.5 rounded bg-transparent cursor-pointer"
                />
              </label>
            </div>
          </section>
        </div>
      </aside>
    );
  }

  // Project Properties when nothing is selected
  if (!clip) {
    return (
      <aside className="w-72 bg-[#0a1530] border-l border-[#1b2d52] flex flex-col shrink-0 overflow-y-auto">
        <div className="h-9 px-3 border-b border-[#1b2d52] flex items-center text-xs font-semibold uppercase tracking-wider text-gray-400">
          Project Properties
        </div>
        <div className="p-3 space-y-3 text-xs">
          <div>
            <label className="text-gray-400 block mb-1">Canvas Resolution</label>
            <select
              value={`${project.width}x${project.height}`}
              onChange={(e) => {
                const [w, h] = e.target.value.split('x').map(Number);
                updateProjectMeta({ width: w, height: h });
              }}
              className="w-full bg-[#050a14] border border-[#20365f] rounded px-2 py-1.5 text-gray-200"
            >
              <option value="1920x1080">1920 × 1080 (16:9 YouTube HD)</option>
              <option value="1080x1920">1080 × 1920 (9:16 TikTok / Reels)</option>
              <option value="1080x1080">1080 × 1080 (1:1 Square)</option>
              <option value="1080x1350">1080 × 1350 (4:5 Portrait)</option>
              <option value="2560x1440">2560 × 1440 (1440p QHD)</option>
              <option value="3840x2160">3840 × 2160 (4K UHD)</option>
              <option value="1280x720">1280 × 720 (720p)</option>
            </select>
          </div>
          <div>
            <label className="text-gray-400 block mb-1">Frame Rate (FPS)</label>
            <select
              value={project.fps}
              onChange={(e) => updateProjectMeta({ fps: Number(e.target.value) })}
              className="w-full bg-[#050a14] border border-[#20365f] rounded px-2 py-1.5 text-gray-200"
            >
              <option value={24}>24 fps (Cinematic)</option>
              <option value={30}>30 fps (Standard)</option>
              <option value={60}>60 fps (Smooth)</option>
            </select>
          </div>
          <div>
            <label className="text-gray-400 block mb-1">Canvas Background</label>
            <input
              type="color"
              value={project.backgroundColor}
              onChange={(e) => updateProjectMeta({ backgroundColor: e.target.value })}
              className="w-full h-8 bg-[#050a14] border border-[#20365f] rounded cursor-pointer"
            />
          </div>
          <label className="flex items-center gap-2 text-gray-300 pt-1">
            <input
              type="checkbox"
              checked={project.normalizeLoudness}
              onChange={(e) => updateProjectMeta({ normalizeLoudness: e.target.checked })}
            />
            Normalize Export Audio ({project.targetLoudnessLufs} LUFS)
          </label>
          <div className="rounded-lg border border-[#1b2d52] bg-[#071124] p-2.5 text-[11px] text-gray-400 space-y-1">
            <div className="font-semibold text-sky-300">Quick Editing Tips</div>
            <p>• Click any element on the preview screen to select, drag, resize, or rotate it.</p>
            <p>• Double-click text on the screen to type directly.</p>
            <p>• Right-click any timeline clip for quick actions.</p>
          </div>
        </div>
      </aside>
    );
  }

  const localTime = Math.max(0, currentTime - clip.start);
  const valX = evaluateParam(clip.transform.x, localTime);
  const valY = evaluateParam(clip.transform.y, localTime);
  const valScaleX = evaluateParam(clip.transform.scaleX, localTime);
  const valScaleY = evaluateParam(clip.transform.scaleY, localTime);
  const valRot = evaluateParam(clip.transform.rotation, localTime);
  const valOp = evaluateParam(clip.transform.opacity, localTime);

  const hasKf = (k: 'x' | 'y' | 'scaleX' | 'scaleY' | 'rotation' | 'opacity') =>
    clip.transform[k].keyframes.some((kf) => Math.abs(kf.time - localTime) < 0.03);
  const totalKeyframes =
    clip.transform.x.keyframes.length +
    clip.transform.y.keyframes.length +
    clip.transform.scaleX.keyframes.length +
    clip.transform.scaleY.keyframes.length +
    clip.transform.rotation.keyframes.length +
    clip.transform.opacity.keyframes.length;

  return (
    <aside className="w-72 bg-[#0a1530] border-l border-[#1b2d52] flex flex-col shrink-0 overflow-hidden">
      <div className="h-9 px-3 border-b border-[#1b2d52] flex items-center justify-between gap-2 text-xs font-semibold uppercase tracking-wider text-gray-400">
        <span className="truncate text-gray-200">{clip.name}</span>
        <span className="text-[10px] px-1.5 py-0.5 rounded bg-sky-500/15 text-sky-300 shrink-0">{clip.kind}</span>
      </div>

      <div className="flex-1 overflow-y-auto p-3 space-y-4 text-xs">
        {/* Clip Basics & Quick Actions */}
        <section className="space-y-2">
          <div className="flex items-center gap-1.5">
            <input
              value={clip.name}
              onFocus={() => checkpoint('Rename clip')}
              onChange={(e) => updateClip(clip.id, { name: e.target.value }, false)}
              className="flex-1 bg-[#050a14] border border-[#20365f] rounded px-2 py-1 text-gray-100 outline-none focus:border-sky-400"
              title="Clip Name"
            />
            <button
              type="button"
              onClick={() => updateClip(clip.id, { muted: !clip.muted })}
              className={`p-1.5 rounded border ${clip.muted ? 'border-red-500/50 bg-red-500/15 text-red-300' : 'border-[#20365f] bg-[#050a14] text-gray-300 hover:border-sky-400'}`}
              title={clip.muted ? 'Unmute Clip' : 'Mute Clip'}
            >
              {clip.muted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
            </button>
            <button
              type="button"
              onClick={() => updateClip(clip.id, { locked: !clip.locked })}
              className={`p-1.5 rounded border ${clip.locked ? 'border-blue-500/50 bg-blue-500/15 text-blue-300' : 'border-[#20365f] bg-[#050a14] text-gray-300 hover:border-sky-400'}`}
              title={clip.locked ? 'Unlock Clip' : 'Lock Clip'}
            >
              {clip.locked ? <Lock className="w-3.5 h-3.5" /> : <Unlock className="w-3.5 h-3.5" />}
            </button>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <label className="text-[10px] text-gray-400">
              Start (s)
              <input
                type="number"
                min={0}
                step={0.1}
                value={Number(clip.start.toFixed(2))}
                onChange={(e) => updateClip(clip.id, { start: Math.max(0, Number(e.target.value) || 0) })}
                className="w-full bg-[#050a14] border border-[#20365f] rounded px-1.5 py-1 text-[11px] text-gray-200 mt-0.5"
              />
            </label>
            <label className="text-[10px] text-gray-400">
              Duration (s)
              <input
                type="number"
                min={0.2}
                step={0.1}
                value={Number(clip.duration.toFixed(2))}
                onChange={(e) => updateClip(clip.id, { duration: Math.max(0.2, Number(e.target.value) || 1) })}
                className="w-full bg-[#050a14] border border-[#20365f] rounded px-1.5 py-1 text-[11px] text-gray-200 mt-0.5"
              />
            </label>
          </div>

          <div className="flex flex-wrap gap-1 pt-0.5">
            <button
              type="button"
              onClick={() => resetClipTransform(clip.id)}
              className="px-2 py-1 rounded bg-[#0e1a38] hover:bg-[#1a2c52] border border-[#20365f] text-[10px] text-gray-200 flex items-center gap-1"
              title="Reset position, scale, rotation & crop"
            >
              <RotateCcw className="w-3 h-3" /> Reset
            </button>
            <button
              type="button"
              onClick={() => updateClip(clip.id, { transform: { ...clip.transform, flipX: !clip.transform.flipX } })}
              className={`px-2 py-1 rounded border text-[10px] flex items-center gap-1 ${clip.transform.flipX ? 'bg-sky-500/20 border-sky-400 text-sky-300' : 'bg-[#0e1a38] border-[#20365f] text-gray-300'}`}
              title="Flip Horizontal"
            >
              <FlipHorizontal className="w-3 h-3" /> Flip H
            </button>
            <button
              type="button"
              onClick={() => updateClip(clip.id, { transform: { ...clip.transform, flipY: !clip.transform.flipY } })}
              className={`px-2 py-1 rounded border text-[10px] flex items-center gap-1 ${clip.transform.flipY ? 'bg-sky-500/20 border-sky-400 text-sky-300' : 'bg-[#0e1a38] border-[#20365f] text-gray-300'}`}
              title="Flip Vertical"
            >
              <FlipVertical className="w-3 h-3" /> Flip V
            </button>
            <button
              type="button"
              onClick={() => copyClipStyle(clip.id)}
              className="px-2 py-1 rounded bg-[#0e1a38] hover:bg-[#1a2c52] border border-[#20365f] text-[10px] text-gray-300 flex items-center gap-1"
              title="Copy effects & blend mode"
            >
              <Copy className="w-3 h-3" /> Copy FX
            </button>
            {copiedStyle && (
              <button
                type="button"
                onClick={() => pasteClipStyle(clip.id)}
                className="px-2 py-1 rounded bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/50 text-[10px] text-amber-200 font-semibold"
              >
                Paste FX
              </button>
            )}
          </div>
        </section>

        {/* Callout / Text Editor (put near top when a text/annotation clip is selected!) */}
        {clip.callout && (
          <section className="space-y-2 border-t border-[#1b2d52] pt-3" onFocus={() => checkpoint('Edit annotation')}>
            <div className="text-[11px] font-semibold text-sky-300 uppercase tracking-wide">Text &amp; Annotation</div>
            {!['blurRegion', 'pixelateRegion', 'highlighter', 'spotlight', 'arrow', 'sketchArrow', 'line', 'sketchRect', 'sketchCircle', 'progressBar'].includes(clip.callout.shape) && (
              <>
                <textarea
                  value={clip.callout.text}
                  onChange={(e) =>
                    updateClip(clip.id, { callout: { ...clip.callout!, text: e.target.value, keystrokeCombo: e.target.value } }, false)
                  }
                  rows={2}
                  placeholder="Enter text..."
                  className="w-full bg-[#050a14] border border-[#20365f] rounded p-1.5 text-gray-100 outline-none focus:border-sky-400"
                />
                {clip.callout.shape === 'lowerThird' && (
                  <input
                    value={clip.callout.subtitle || ''}
                    onChange={(e) => updateClip(clip.id, { callout: { ...clip.callout!, subtitle: e.target.value } }, false)}
                    placeholder="Role / Subtitle"
                    className="w-full bg-[#050a14] border border-[#20365f] rounded px-2 py-1 text-gray-200 outline-none"
                  />
                )}
                <div className="grid grid-cols-2 gap-2">
                  <select
                    value={clip.callout.fontFamily}
                    onChange={(e) => updateClip(clip.id, { callout: { ...clip.callout!, fontFamily: e.target.value } }, false)}
                    className="col-span-2 bg-[#050a14] border border-[#20365f] rounded px-2 py-1 text-[11px] text-gray-200"
                  >
                    {FONT_FAMILIES.map((f) => (
                      <option key={f.value} value={f.value}>{f.label}</option>
                    ))}
                  </select>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => updateClip(clip.id, { callout: { ...clip.callout!, fontWeight: clip.callout!.fontWeight === 'bold' ? 'normal' : 'bold' } }, false)}
                    className={`px-2 py-1 rounded border text-[11px] font-bold ${clip.callout.fontWeight === 'bold' ? 'bg-sky-500/20 border-sky-400 text-sky-300' : 'bg-[#050a14] border-[#20365f] text-gray-400'}`}
                  >
                    B
                  </button>
                  {(['left', 'center', 'right'] as const).map((al) => (
                    <button
                      key={al}
                      type="button"
                      onClick={() => updateClip(clip.id, { callout: { ...clip.callout!, textAlign: al } }, false)}
                      className={`p-1 rounded border ${(clip.callout?.textAlign || 'center') === al ? 'bg-sky-500/20 border-sky-400 text-sky-300' : 'bg-[#050a14] border-[#20365f] text-gray-400'}`}
                    >
                      {al === 'left' ? <AlignLeft className="w-3.5 h-3.5" /> : al === 'right' ? <AlignRight className="w-3.5 h-3.5" /> : <AlignCenter className="w-3.5 h-3.5" />}
                    </button>
                  ))}
                  <div className="flex-1 flex items-center gap-1 ml-1">
                    <span className="text-[10px] text-gray-400">Size</span>
                    <input
                      type="number"
                      min={12}
                      max={180}
                      value={clip.callout.fontSize}
                      onChange={(e) => updateClip(clip.id, { callout: { ...clip.callout!, fontSize: Math.max(12, Number(e.target.value) || 24) } }, false)}
                      className="w-full bg-[#050a14] border border-[#20365f] rounded px-1.5 py-0.5 text-gray-200"
                    />
                  </div>
                </div>
              </>
            )}

            <div className="grid grid-cols-3 gap-2">
              <label className="text-[10px] text-gray-400">
                Text
                <input
                  type="color"
                  value={clip.callout.textColor.startsWith('#') ? clip.callout.textColor : '#ffffff'}
                  onChange={(e) => updateClip(clip.id, { callout: { ...clip.callout!, textColor: e.target.value } }, false)}
                  className="w-full h-6 mt-0.5 rounded bg-transparent cursor-pointer"
                />
              </label>
              <label className="text-[10px] text-gray-400">
                Fill
                <input
                  type="color"
                  value={clip.callout.fillColor.startsWith('#') ? clip.callout.fillColor : '#1e293b'}
                  onChange={(e) => updateClip(clip.id, { callout: { ...clip.callout!, fillColor: e.target.value } }, false)}
                  className="w-full h-6 mt-0.5 rounded bg-transparent cursor-pointer"
                />
              </label>
              <label className="text-[10px] text-gray-400">
                Border
                <input
                  type="color"
                  value={clip.callout.strokeColor.startsWith('#') ? clip.callout.strokeColor : '#38bdf8'}
                  onChange={(e) => updateClip(clip.id, { callout: { ...clip.callout!, strokeColor: e.target.value } }, false)}
                  className="w-full h-6 mt-0.5 rounded bg-transparent cursor-pointer"
                />
              </label>
            </div>
            <label className="flex items-center gap-1.5 text-[10px] text-gray-400">
              <input
                type="checkbox"
                checked={clip.callout.fillColor === 'transparent'}
                onChange={(e) =>
                  updateClip(clip.id, { callout: { ...clip.callout!, fillColor: e.target.checked ? 'transparent' : '#1e293b' } }, false)
                }
              />
              Transparent background
            </label>
            <div className="grid grid-cols-2 gap-2">
              <label className="text-[10px] text-gray-400">
                Width ({clip.callout.width})
                <input
                  type="range"
                  min={80}
                  max={1800}
                  step={10}
                  value={clip.callout.width}
                  onChange={(e) => updateClip(clip.id, { callout: { ...clip.callout!, width: Number(e.target.value) } }, false)}
                  className="w-full accent-sky-500"
                />
              </label>
              <label className="text-[10px] text-gray-400">
                Height ({clip.callout.height})
                <input
                  type="range"
                  min={20}
                  max={1000}
                  step={5}
                  value={clip.callout.height}
                  onChange={(e) => updateClip(clip.id, { callout: { ...clip.callout!, height: Number(e.target.value) } }, false)}
                  className="w-full accent-sky-500"
                />
              </label>
              <label className="text-[10px] text-gray-400">
                Corners ({clip.callout.cornerRadius})
                <input
                  type="range"
                  min={0}
                  max={80}
                  value={clip.callout.cornerRadius}
                  onChange={(e) => updateClip(clip.id, { callout: { ...clip.callout!, cornerRadius: Number(e.target.value) } }, false)}
                  className="w-full accent-sky-500"
                />
              </label>
              <label className="text-[10px] text-gray-400">
                Border ({clip.callout.strokeWidth}px)
                <input
                  type="range"
                  min={0}
                  max={24}
                  value={clip.callout.strokeWidth}
                  onChange={(e) => updateClip(clip.id, { callout: { ...clip.callout!, strokeWidth: Number(e.target.value) } }, false)}
                  className="w-full accent-sky-500"
                />
              </label>
            </div>
            {clip.callout.shape === 'blurRegion' && (
              <label className="text-[10px] text-gray-400 block">
                Blur Strength ({clip.callout.blurStrength ?? 18}px)
                <input
                  type="range"
                  min={4}
                  max={50}
                  value={clip.callout.blurStrength ?? 18}
                  onChange={(e) => updateClip(clip.id, { callout: { ...clip.callout!, blurStrength: Number(e.target.value) } }, false)}
                  className="w-full accent-sky-500"
                />
              </label>
            )}
            {clip.callout.shape === 'pixelateRegion' && (
              <label className="text-[10px] text-gray-400 block">
                Mosaic Block Size ({clip.callout.pixelSize ?? 18}px)
                <input
                  type="range"
                  min={4}
                  max={48}
                  value={clip.callout.pixelSize ?? 18}
                  onChange={(e) => updateClip(clip.id, { callout: { ...clip.callout!, pixelSize: Number(e.target.value) } }, false)}
                  className="w-full accent-sky-500"
                />
              </label>
            )}
          </section>
        )}

        {/* Animated Background / Shader Editor */}
        {clip.shader && (
          <section className="space-y-2 border-t border-[#1b2d52] pt-3" onFocus={() => checkpoint('Edit background')}>
            <div className="text-[11px] font-semibold text-pink-300 uppercase tracking-wide">Animated Background</div>
            <select
              value={clip.shader.kind}
              onChange={(e) => updateClip(clip.id, { shader: { ...clip.shader!, kind: e.target.value as ShaderKind } }, false)}
              className="w-full bg-[#050a14] border border-[#20365f] rounded px-2 py-1 text-gray-200"
            >
              {SHADER_KINDS.map((sk) => (
                <option key={sk.id} value={sk.id}>{sk.label}</option>
              ))}
            </select>
            <div className="grid grid-cols-3 gap-2">
              {(['color1', 'color2', 'color3'] as const).map((ck, idx) => (
                <label key={ck} className="text-[10px] text-gray-400">
                  Color {idx + 1}
                  <input
                    type="color"
                    value={clip.shader![ck]}
                    onChange={(e) => updateClip(clip.id, { shader: { ...clip.shader!, [ck]: e.target.value } }, false)}
                    className="w-full h-7 mt-0.5 rounded bg-transparent cursor-pointer"
                  />
                </label>
              ))}
            </div>
            <div>
              <div className="flex justify-between text-[10px] text-gray-400">
                <span>Motion Speed</span>
                <span className="font-mono text-gray-200">{clip.shader.speed.toFixed(1)}x</span>
              </div>
              <input
                type="range"
                min={0}
                max={3}
                step={0.1}
                value={clip.shader.speed}
                onChange={(e) => updateClip(clip.id, { shader: { ...clip.shader!, speed: Number(e.target.value) } }, false)}
                className="w-full accent-pink-500"
              />
            </div>
          </section>
        )}

        {/* Transform & Keyframes */}
        {clip.kind !== 'audio' && (
          <section className="space-y-2 border-t border-[#1b2d52] pt-3">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold text-gray-300 uppercase tracking-wide">Transform &amp; Keyframes</span>
              {totalKeyframes > 0 && (
                <button
                  type="button"
                  onClick={() => clearClipKeyframes(clip.id)}
                  className="text-[10px] text-amber-300 hover:underline"
                >
                  Clear ({totalKeyframes})
                </button>
              )}
            </div>

            {(
              [
                ['x', 'Position X', valX, -1200, 1200, 1],
                ['y', 'Position Y', valY, -1000, 1000, 1],
                ['scaleX', lockScale ? 'Scale' : 'Scale X', valScaleX, 0.1, 4, 0.02],
                ...(!lockScale ? ([['scaleY', 'Scale Y', valScaleY, 0.1, 4, 0.02]] as const) : []),
                ['rotation', 'Rotation °', valRot, -360, 360, 1],
                ['opacity', 'Opacity', valOp, 0, 1, 0.02],
              ] as const
            ).map(([key, label, val, min, max, step]) => (
              <div key={key} className="space-y-0.5">
                <div className="flex items-center justify-between">
                  <span className="text-gray-400">{label}</span>
                  <div className="flex items-center gap-1.5">
                    <span className="font-mono text-[11px] text-gray-200">{val.toFixed(key === 'scaleX' || key === 'scaleY' || key === 'opacity' ? 2 : 0)}</span>
                    <button
                      onClick={() => toggleKeyframeAtPlayhead(clip.id, key)}
                      className={`p-0.5 rounded ${hasKf(key) ? 'text-amber-400' : 'text-gray-500 hover:text-gray-300'}`}
                      title="Toggle Keyframe at Playhead"
                    >
                      <Diamond className="w-3 h-3 fill-current" />
                    </button>
                  </div>
                </div>
                <input
                  type="range"
                  onPointerDown={() => checkpoint('Adjust property')}
                  min={min}
                  max={max}
                  step={step}
                  value={val}
                  onChange={(e) => {
                    const num = Number(e.target.value);
                    if (key === 'scaleX' && lockScale) {
                      setTransformParam(clip.id, 'scaleX', num);
                      setTransformParam(clip.id, 'scaleY', num);
                    } else {
                      setTransformParam(clip.id, key, num);
                    }
                  }}
                  className="w-full accent-sky-500"
                />
              </div>
            ))}

            <label className="flex items-center gap-1.5 text-[10px] text-gray-400">
              <input type="checkbox" checked={lockScale} onChange={(e) => setLockScale(e.target.checked)} />
              Keep width &amp; height locked together
            </label>

            {/* Blend Mode */}
            <div className="pt-1">
              <label className="text-gray-400 block mb-0.5 text-[11px]">Blend Mode</label>
              <select
                value={clip.blendMode}
                onChange={(e) => updateClip(clip.id, { blendMode: e.target.value as BlendMode })}
                className="w-full bg-[#050a14] border border-[#20365f] rounded px-1.5 py-1 text-[11px] text-gray-200"
              >
                {BLEND_MODES.map((m) => (
                  <option key={m} value={m}>{m}</option>
                ))}
              </select>
            </div>
          </section>
        )}

        {/* Crop Section for Videos / Images / Screen */}
        {(clip.kind === 'video' || clip.kind === 'image' || clip.kind === 'screen') && (
          <section className="space-y-1.5 border-t border-[#1b2d52] pt-3">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold text-gray-300 uppercase tracking-wide flex items-center gap-1">
                <Crop className="w-3 h-3 text-sky-400" /> Crop
              </span>
              {(clip.transform.cropLeft > 0 || clip.transform.cropRight > 0 || clip.transform.cropTop > 0 || clip.transform.cropBottom > 0) && (
                <button
                  type="button"
                  onClick={() =>
                    updateClip(clip.id, {
                      transform: { ...clip.transform, cropLeft: 0, cropRight: 0, cropTop: 0, cropBottom: 0 },
                    })
                  }
                  className="text-[10px] text-sky-300 hover:underline"
                >
                  Reset Crop
                </button>
              )}
            </div>
            <div className="grid grid-cols-2 gap-x-2 gap-y-1">
              {(
                [
                  ['cropTop', 'Top'],
                  ['cropBottom', 'Bottom'],
                  ['cropLeft', 'Left'],
                  ['cropRight', 'Right'],
                ] as const
              ).map(([ck, label]) => (
                <label key={ck} className="text-[10px] text-gray-400">
                  <div className="flex justify-between">
                    <span>{label}</span>
                    <span className="font-mono text-gray-300">{Math.round((clip.transform[ck] || 0) * 100)}%</span>
                  </div>
                  <input
                    type="range"
                    onPointerDown={() => checkpoint('Crop clip')}
                    min={0}
                    max={0.48}
                    step={0.01}
                    value={clip.transform[ck] || 0}
                    onChange={(e) =>
                      updateClip(clip.id, { transform: { ...clip.transform, [ck]: Number(e.target.value) } }, false)
                    }
                    className="w-full accent-sky-500"
                  />
                </label>
              ))}
            </div>
          </section>
        )}

        {/* Speed & Audio */}
        <section className="space-y-2 border-t border-[#1b2d52] pt-3">
          <div className="text-[11px] font-semibold text-gray-300 uppercase tracking-wide">Speed &amp; Audio</div>
          <div>
            <div className="flex justify-between text-gray-400 text-[11px]">
              <span>Playback Speed</span>
              <span className="font-mono text-gray-200">{clip.speed.toFixed(2)}x</span>
            </div>
            <input
              type="range"
              onPointerDown={() => checkpoint('Change speed')}
              min={0.25}
              max={4}
              step={0.05}
              value={clip.speed}
              onChange={(e) => updateClip(clip.id, { speed: Math.max(0.25, Number(e.target.value) || 1) }, false)}
              className="w-full accent-sky-500"
            />
            <div className="grid grid-cols-4 gap-1 mt-1">
              {[0.5, 1, 1.5, 2].map((sp) => (
                <button
                  key={sp}
                  type="button"
                  onClick={() => updateClip(clip.id, { speed: sp })}
                  className={`py-0.5 rounded text-[10px] border ${
                    Math.abs(clip.speed - sp) < 0.01
                      ? 'bg-sky-500 text-slate-950 border-sky-400 font-bold'
                      : 'bg-[#050a14] border-[#20365f] text-gray-300 hover:border-sky-400'
                  }`}
                >
                  {sp}x
                </button>
              ))}
            </div>
          </div>

          <div>
            <div className="flex justify-between text-gray-400 text-[11px]">
              <span>Volume</span>
              <span className="font-mono text-gray-200">{Math.round(clip.volume.value * 100)}%</span>
            </div>
            <input
              type="range"
              onPointerDown={() => checkpoint('Adjust volume')}
              min={0}
              max={2}
              step={0.05}
              value={clip.volume.value}
              onChange={(e) =>
                updateClip(clip.id, { volume: { ...clip.volume, value: Number(e.target.value) } }, false)
              }
              className="w-full accent-emerald-400"
            />
          </div>
        </section>

        {/* Transitions */}
        {clip.kind !== 'audio' && (
          <section className="space-y-2 border-t border-[#1b2d52] pt-3">
            <div className="text-[11px] font-semibold text-gray-300 uppercase tracking-wide">Transitions</div>
            {(['in', 'out'] as const).map((edge) => {
              const tr = edge === 'in' ? clip.transitionIn : clip.transitionOut;
              return (
                <div key={edge} className="space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[10px] text-gray-400 uppercase w-8">{edge}</span>
                    <select
                      value={tr?.kind || ''}
                      onChange={(e) => {
                        const v = e.target.value as TransitionKind | '';
                        setTransition(clip.id, edge, v ? { kind: v, duration: tr?.duration || 0.6 } : undefined);
                      }}
                      className="flex-1 bg-[#050a14] border border-[#20365f] rounded px-1.5 py-1 text-[11px] text-gray-200"
                    >
                      <option value="">None</option>
                      {TRANSITION_OPTIONS.map((o) => (
                        <option key={o.kind} value={o.kind}>{o.label}</option>
                      ))}
                    </select>
                  </div>
                  {tr && (
                    <div className="flex items-center gap-2 pl-10">
                      <input
                        type="range"
                        min={0.1}
                        max={3}
                        step={0.05}
                        value={tr.duration}
                        onChange={(e) => setTransition(clip.id, edge, { ...tr, duration: Number(e.target.value) })}
                        className="flex-1 accent-amber-400"
                      />
                      <span className="font-mono text-[10px] text-gray-300 w-9 text-right">{tr.duration.toFixed(2)}s</span>
                    </div>
                  )}
                </div>
              );
            })}
          </section>
        )}

        {/* Cursor Controls for Screen Recordings */}
        {clip.kind === 'screen' && (
          <section className="space-y-2 border-t border-[#1b2d52] pt-3">
            <div className="text-[11px] font-semibold text-gray-300 uppercase tracking-wide">Cursor</div>
            <div>
              <div className="flex justify-between text-gray-400 text-[11px]">
                <span>Cursor Scale</span>
                <span>{(clip.cursorScale ?? 1).toFixed(1)}x</span>
              </div>
              <input
                type="range"
                onPointerDown={() => checkpoint('Adjust cursor')}
                min={0.5}
                max={4}
                step={0.1}
                value={clip.cursorScale ?? 1}
                onChange={(e) => updateClip(clip.id, { cursorScale: Number(e.target.value) }, false)}
                className="w-full accent-sky-500"
              />
            </div>
            <div>
              <div className="flex justify-between text-gray-400 text-[11px]">
                <span>Cursor Opacity</span>
                <span>{Math.round((clip.cursorOpacity ?? 1) * 100)}%</span>
              </div>
              <input
                type="range"
                onPointerDown={() => checkpoint('Adjust cursor')}
                min={0}
                max={1}
                step={0.05}
                value={clip.cursorOpacity ?? 1}
                onChange={(e) => updateClip(clip.id, { cursorOpacity: Number(e.target.value) }, false)}
                className="w-full accent-sky-500"
              />
            </div>
          </section>
        )}

        {/* Applied Effects Stack */}
        {clip.effects.length > 0 && (
          <section className="space-y-2 border-t border-[#1b2d52] pt-3">
            <div className="text-[11px] font-semibold text-gray-300 uppercase tracking-wide">
              Effects ({clip.effects.length})
            </div>
            {clip.effects.map((fx) => (
              <div key={fx.id} className="p-2 rounded bg-[#0e1a38] border border-[#20365f] space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-medium text-gray-200">{fx.label}</span>
                  <div className="flex items-center gap-1">
                    <button
                      onClick={() => updateEffect(clip.id, fx.id, { enabled: !fx.enabled })}
                      className="text-gray-400 hover:text-sky-400"
                      title={fx.enabled ? 'Hide Effect' : 'Show Effect'}
                    >
                      {fx.enabled ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                    </button>
                    <button
                      onClick={() => removeEffect(clip.id, fx.id)}
                      className="text-gray-400 hover:text-red-400"
                      title="Remove Effect"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
                {Object.entries(fx.params).map(([pk, pv]) => {
                  const range = PARAM_RANGES[pk];
                  return (
                    <div key={pk} className="space-y-0.5 text-[11px]">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-gray-400 capitalize">{pk}</span>
                        {typeof pv === 'number' ? (
                          <span className="font-mono text-[10px] text-gray-200">{Number(pv.toFixed(2))}</span>
                        ) : typeof pv === 'string' && pv.startsWith('#') ? (
                          <input
                            type="color"
                            value={pv}
                            onChange={(e) =>
                              updateEffect(clip.id, fx.id, { params: { ...fx.params, [pk]: e.target.value } })
                            }
                            className="w-10 h-5 rounded bg-transparent cursor-pointer"
                          />
                        ) : typeof pv === 'boolean' ? (
                          <input
                            type="checkbox"
                            checked={pv}
                            onChange={(e) =>
                              updateEffect(clip.id, fx.id, { params: { ...fx.params, [pk]: e.target.checked } })
                            }
                          />
                        ) : (
                          <span className="text-gray-300 truncate max-w-[110px]">{String(pv)}</span>
                        )}
                      </div>
                      {typeof pv === 'number' && (
                        range ? (
                          <input
                            type="range"
                            onPointerDown={() => checkpoint('Adjust effect')}
                            min={range.min}
                            max={range.max}
                            step={range.step}
                            value={pv}
                            onChange={(e) =>
                              updateEffect(clip.id, fx.id, { params: { ...fx.params, [pk]: Number(e.target.value) } })
                            }
                            className="w-full accent-sky-500"
                          />
                        ) : (
                          <input
                            type="number"
                            step={0.05}
                            value={pv}
                            onChange={(e) =>
                              updateEffect(clip.id, fx.id, { params: { ...fx.params, [pk]: Number(e.target.value) } })
                            }
                            className="w-full bg-[#050a14] border border-[#20365f] rounded px-1.5 py-0.5 text-gray-200 text-right"
                          />
                        )
                      )}
                    </div>
                  );
                })}
              </div>
            ))}
          </section>
        )}

        {/* Applied Behaviors */}
        {clip.behaviors.length > 0 && (
          <section className="space-y-2 border-t border-[#1b2d52] pt-3">
            <div className="text-[11px] font-semibold text-gray-300 uppercase tracking-wide">
              Behaviors ({clip.behaviors.length})
            </div>
            {clip.behaviors.map((b) => (
              <div
                key={b.id}
                className="p-2 rounded bg-[#0e1a38] border border-[#20365f] space-y-1.5"
              >
                <div className="flex items-center justify-between">
                  <div className="font-medium text-gray-200">{b.name}</div>
                  <button onClick={() => removeBehavior(clip.id, b.id)} className="text-gray-400 hover:text-red-400">
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
                <div className="grid grid-cols-3 gap-1 text-[10px]">
                  {(['inStyle', 'duringStyle', 'outStyle'] as const).map((field) => (
                    <label key={field} className="text-gray-400">
                      {field.replace('Style', '')}
                      <select
                        value={b[field]}
                        onChange={(e) => updateBehavior(clip.id, b.id, { [field]: e.target.value as BehaviorPreset })}
                        className="w-full bg-[#050a14] border border-[#20365f] rounded px-1 py-0.5 text-gray-200 mt-0.5"
                      >
                        {BEHAVIOR_PRESETS.map((pr) => (
                          <option key={pr} value={pr}>{pr}</option>
                        ))}
                      </select>
                    </label>
                  ))}
                </div>
              </div>
            ))}
          </section>
        )}
      </div>
    </aside>
  );
};
