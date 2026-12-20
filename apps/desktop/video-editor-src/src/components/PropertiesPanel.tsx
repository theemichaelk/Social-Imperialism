import React from 'react';
import { Diamond, Eye, EyeOff, Trash2 } from 'lucide-react';
import { evaluateParam } from '../engine/easing';
import { useEditorStore } from '../store/editorStore';
import type { BlendMode } from '../types/project';

const BLEND_MODES: BlendMode[] = [
  'normal', 'multiply', 'screen', 'overlay', 'darken', 'lighten', 'color-dodge', 'color-burn',
  'hard-light', 'soft-light', 'difference', 'exclusion', 'hue', 'saturation', 'color', 'luminosity',
  'stencil-alpha', 'silhouette-alpha', 'linear-dodge', 'linear-burn', 'vivid-light', 'subtract', 'divide',
];

export const PropertiesPanel: React.FC = () => {
  const project = useEditorStore((s) => s.project);
  const currentTime = useEditorStore((s) => s.currentTime);
  const selectedClipId = useEditorStore((s) => s.selectedClipId);
  const updateClip = useEditorStore((s) => s.updateClip);
  const setTransformParam = useEditorStore((s) => s.setTransformParam);
  const toggleKeyframeAtPlayhead = useEditorStore((s) => s.toggleKeyframeAtPlayhead);
  const updateEffect = useEditorStore((s) => s.updateEffect);
  const removeEffect = useEditorStore((s) => s.removeEffect);
  const removeBehavior = useEditorStore((s) => s.removeBehavior);
  const updateProjectMeta = useEditorStore((s) => s.updateProjectMeta);
  const checkpoint = useEditorStore((s) => s.checkpoint);

  const clip = project.clips.find((c) => c.id === selectedClipId) || null;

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
              <option value="1920x1080">1920 × 1080 (1080p HD)</option>
              <option value="2560x1440">2560 × 1440 (1440p QHD)</option>
              <option value="3840x2160">3840 × 2160 (4K UHD)</option>
              <option value="1280x720">1280 × 720 (720p)</option>
              <option value="1080x1920">1080 × 1920 (Vertical 9:16)</option>
              <option value="1080x1080">1080 × 1080 (Square 1:1)</option>
            </select>
          </div>
          <div>
            <label className="text-gray-400 block mb-1">Frame Rate (FPS)</label>
            <select
              value={project.fps}
              onChange={(e) => updateProjectMeta({ fps: Number(e.target.value) })}
              className="w-full bg-[#050a14] border border-[#20365f] rounded px-2 py-1.5 text-gray-200"
            >
              <option value={24}>24 fps</option>
              <option value={30}>30 fps</option>
              <option value={60}>60 fps</option>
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
          <p className="text-[11px] text-gray-500 pt-2">
            Select any clip on the timeline to inspect transforms, keyframes, callouts, cursor effects, and visual/audio FX.
          </p>
        </div>
      </aside>
    );
  }

  const localTime = Math.max(0, currentTime - clip.start);
  const valX = evaluateParam(clip.transform.x, localTime);
  const valY = evaluateParam(clip.transform.y, localTime);
  const valScale = evaluateParam(clip.transform.scaleX, localTime);
  const valRot = evaluateParam(clip.transform.rotation, localTime);
  const valOp = evaluateParam(clip.transform.opacity, localTime);

  const hasKf = (k: 'x' | 'y' | 'scaleX' | 'rotation' | 'opacity') =>
    clip.transform[k].keyframes.some((kf) => Math.abs(kf.time - localTime) < 0.03);

  return (
    <aside className="w-72 bg-[#0a1530] border-l border-[#1b2d52] flex flex-col shrink-0 overflow-hidden">
      <div className="h-9 px-3 border-b border-[#1b2d52] flex items-center justify-between text-xs font-semibold uppercase tracking-wider text-gray-400">
        <span className="truncate">{clip.name}</span>
        <span className="text-[10px] text-sky-400">{clip.kind}</span>
      </div>

      <div className="flex-1 overflow-y-auto p-3 space-y-4 text-xs">
        {/* Transform & Keyframes */}
        <section className="space-y-2">
          <div className="text-[11px] font-semibold text-gray-300 uppercase tracking-wide">Transform & Keyframes</div>

          {(
            [
              ['x', 'Position X', valX, -1200, 1200, 1],
              ['y', 'Position Y', valY, -800, 800, 1],
              ['scaleX', 'Scale', valScale, 0.1, 4, 0.05],
              ['rotation', 'Rotation °', valRot, -360, 360, 1],
              ['opacity', 'Opacity', valOp, 0, 1, 0.02],
            ] as const
          ).map(([key, label, val, min, max, step]) => (
            <div key={key} className="space-y-0.5">
              <div className="flex items-center justify-between">
                <span className="text-gray-400">{label}</span>
                <div className="flex items-center gap-1.5">
                  <span className="font-mono text-[11px] text-gray-200">{val.toFixed(key === 'scaleX' || key === 'opacity' ? 2 : 0)}</span>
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
                  if (key === 'scaleX') {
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

          {/* Blend Mode & Clip Speed */}
          <div className="grid grid-cols-2 gap-2 pt-1">
            <div>
              <label className="text-gray-400 block mb-0.5 text-[11px]">Blend Mode</label>
              <select
                value={clip.blendMode}
                onChange={(e) => updateClip(clip.id, { blendMode: e.target.value as BlendMode })}
                className="w-full bg-[#050a14] border border-[#20365f] rounded px-1.5 py-1 text-[11px] text-gray-200"
              >
                {BLEND_MODES.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="text-gray-400 block mb-0.5 text-[11px]">Clip Speed</label>
              <input
                type="number"
                min={0.25}
                max={4}
                step={0.25}
                value={clip.speed}
                onChange={(e) => updateClip(clip.id, { speed: Math.max(0.25, Number(e.target.value) || 1) })}
                className="w-full bg-[#050a14] border border-[#20365f] rounded px-1.5 py-1 text-[11px] text-gray-200"
              />
            </div>
          </div>

          {/* Volume */}
          <div>
            <div className="flex justify-between text-gray-400 text-[11px]">
              <span>Volume</span>
              <span className="font-mono">{Math.round(clip.volume.value * 100)}%</span>
            </div>
            <input
              type="range"
              onPointerDown={() => checkpoint('Adjust property')}
              min={0}
              max={2}
              step={0.05}
              value={clip.volume.value}
              onChange={(e) =>
                updateClip(clip.id, { volume: { ...clip.volume, value: Number(e.target.value) } }, false)
              }
              className="w-full accent-sky-500"
            />
          </div>
        </section>

        {/* Callout Editor */}
        {clip.callout && (
          <section className="space-y-2 border-t border-[#1b2d52] pt-3" onFocus={() => checkpoint('Edit properties')}>
            <div className="text-[11px] font-semibold text-gray-300 uppercase tracking-wide">Annotation</div>
            <textarea
              value={clip.callout.text}
              onChange={(e) =>
                updateClip(clip.id, { callout: { ...clip.callout!, text: e.target.value, keystrokeCombo: e.target.value } }, false)
              }
              rows={2}
              className="w-full bg-[#050a14] border border-[#20365f] rounded p-1.5 text-gray-200 outline-none"
            />
            <div className="grid grid-cols-3 gap-2">
              <label className="text-[10px] text-gray-400">
                Text
                <input
                  type="color"
                  value={clip.callout.textColor}
                  onChange={(e) => updateClip(clip.id, { callout: { ...clip.callout!, textColor: e.target.value } }, false)}
                  className="w-full h-6 mt-0.5 rounded bg-transparent"
                />
              </label>
              <label className="text-[10px] text-gray-400">
                Fill
                <input
                  type="color"
                  value={clip.callout.fillColor.startsWith('#') ? clip.callout.fillColor : '#1e293b'}
                  onChange={(e) => updateClip(clip.id, { callout: { ...clip.callout!, fillColor: e.target.value } }, false)}
                  className="w-full h-6 mt-0.5 rounded bg-transparent"
                />
              </label>
              <label className="text-[10px] text-gray-400">
                Stroke
                <input
                  type="color"
                  value={clip.callout.strokeColor.startsWith('#') ? clip.callout.strokeColor : '#38bdf8'}
                  onChange={(e) => updateClip(clip.id, { callout: { ...clip.callout!, strokeColor: e.target.value } }, false)}
                  className="w-full h-6 mt-0.5 rounded bg-transparent"
                />
              </label>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <label className="text-[10px] text-gray-400">
                Font Size
                <input
                  type="number"
                  value={clip.callout.fontSize}
                  onChange={(e) => updateClip(clip.id, { callout: { ...clip.callout!, fontSize: Number(e.target.value) || 24 } }, false)}
                  className="w-full bg-[#050a14] border border-[#20365f] rounded px-1.5 py-1 text-gray-200 mt-0.5"
                />
              </label>
              <label className="text-[10px] text-gray-400">
                Width
                <input
                  type="number"
                  value={clip.callout.width}
                  onChange={(e) => updateClip(clip.id, { callout: { ...clip.callout!, width: Number(e.target.value) || 300 } }, false)}
                  className="w-full bg-[#050a14] border border-[#20365f] rounded px-1.5 py-1 text-gray-200 mt-0.5"
                />
              </label>
            </div>
          </section>
        )}

        {/* Cursor Controls for Screen Recordings */}
        {clip.kind === 'screen' && (
          <section className="space-y-2 border-t border-[#1b2d52] pt-3" onFocus={() => checkpoint('Edit properties')}>
            <div className="text-[11px] font-semibold text-gray-300 uppercase tracking-wide">Cursor</div>
            <div>
              <div className="flex justify-between text-gray-400 text-[11px]">
                <span>Cursor Scale</span>
                <span>{(clip.cursorScale ?? 1).toFixed(1)}x</span>
              </div>
              <input
                type="range"
                onPointerDown={() => checkpoint('Adjust property')}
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
                onPointerDown={() => checkpoint('Adjust property')}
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
          <section className="space-y-2 border-t border-[#1b2d52] pt-3" onFocus={() => checkpoint('Edit properties')}>
            <div className="text-[11px] font-semibold text-gray-300 uppercase tracking-wide">
              Effects ({clip.effects.length})
            </div>
            {clip.effects.map((fx) => (
              <div key={fx.id} className="p-2 rounded bg-[#0e1a38] border border-[#20365f] space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="font-medium text-gray-200">{fx.label}</span>
                  <div className="flex items-center gap-1">
                    <button
                      onClick={() => updateEffect(clip.id, fx.id, { enabled: !fx.enabled })}
                      className="text-gray-400 hover:text-sky-400"
                    >
                      {fx.enabled ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                    </button>
                    <button
                      onClick={() => removeEffect(clip.id, fx.id)}
                      className="text-gray-400 hover:text-red-400"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
                {Object.entries(fx.params).map(([pk, pv]) => (
                  <div key={pk} className="flex items-center justify-between gap-2 text-[11px]">
                    <span className="text-gray-400 capitalize">{pk}</span>
                    {typeof pv === 'number' ? (
                      <input
                        type="number"
                        step={0.05}
                        value={pv}
                        onChange={(e) =>
                          updateEffect(clip.id, fx.id, {
                            params: { ...fx.params, [pk]: Number(e.target.value) },
                          })
                        }
                        className="w-20 bg-[#050a14] border border-[#20365f] rounded px-1.5 py-0.5 text-gray-200 text-right"
                      />
                    ) : typeof pv === 'string' && pv.startsWith('#') ? (
                      <input
                        type="color"
                        value={pv}
                        onChange={(e) =>
                          updateEffect(clip.id, fx.id, {
                            params: { ...fx.params, [pk]: e.target.value },
                          })
                        }
                        className="w-10 h-5 rounded bg-transparent"
                      />
                    ) : (
                      <span className="text-gray-300 truncate max-w-[110px]">{String(pv)}</span>
                    )}
                  </div>
                ))}
              </div>
            ))}
          </section>
        )}

        {/* Applied Behaviors */}
        {clip.behaviors.length > 0 && (
          <section className="space-y-2 border-t border-[#1b2d52] pt-3" onFocus={() => checkpoint('Edit properties')}>
            <div className="text-[11px] font-semibold text-gray-300 uppercase tracking-wide">
              Behaviors ({clip.behaviors.length})
            </div>
            {clip.behaviors.map((b) => (
              <div
                key={b.id}
                className="p-2 rounded bg-[#0e1a38] border border-[#20365f] flex items-center justify-between"
              >
                <div>
                  <div className="font-medium text-gray-200">{b.name}</div>
                  <div className="text-[10px] text-gray-400">
                    {b.inStyle} / {b.duringStyle} / {b.outStyle}
                  </div>
                </div>
                <button onClick={() => removeBehavior(clip.id, b.id)} className="text-gray-400 hover:text-red-400">
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </section>
        )}
      </div>
    </aside>
  );
};
