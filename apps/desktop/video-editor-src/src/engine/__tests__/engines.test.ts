import { describe, expect, it } from 'vitest';
import { evaluateClipGain, synthesizeSfxWav } from '../audioEngine';
import { evaluateBehaviors } from '../behaviorsEngine';
import { parseCaptions, serializeToSRT, serializeToVTT, splitTextIntoTimedWords } from '../captionParser';
import { CommandStack } from '../commandStack';
import { hitTestCanvasClips } from '../compositor';
import { evaluateCursorAtTime } from '../cursorEngine';
import { ALL_EASINGS, evaluateEasing, evaluateParam, removeKeyframeAt, upsertKeyframe } from '../easing';
import { applyCubeLUTToImageData, createBuiltinLUT, parseCubeLUT } from '../lutParser';
import { importTscproj } from '../tscprojImporter';
import { useEditorStore } from '../../store/editorStore';
import { createDefaultTransform, createParam, type Clip, type CursorSidecar } from '../../types/project';

describe('Easing & Keyframes Engine', () => {
  it('evaluates all 32 easing curves cleanly at 0, 0.5, and 1', () => {
    for (const easing of ALL_EASINGS) {
      expect(evaluateEasing(easing, 0)).toBeCloseTo(0, 3);
      const mid = evaluateEasing(easing, 0.5);
      expect(Number.isFinite(mid)).toBe(true);
      expect(evaluateEasing(easing, 1)).toBeCloseTo(1, 2);
    }
  });

  it('interpolates, upserts, and removes keyframes accurately', () => {
    let p = createParam(10);
    p = upsertKeyframe(p, 0, 0, 'linear');
    p = upsertKeyframe(p, 2, 100, 'linear');
    expect(evaluateParam(p, 0)).toBe(0);
    expect(evaluateParam(p, 1)).toBeCloseTo(50, 2);
    expect(evaluateParam(p, 2)).toBe(100);
    p = removeKeyframeAt(p, 2);
    expect(p.keyframes.length).toBe(1);
  });
});

describe('CommandStack Undo/Redo', () => {
  it('pushes snapshots and restores state on undo/redo', () => {
    const stack = new CommandStack<{ count: number }>(10);
    stack.push('inc 1', { count: 0 });
    stack.push('inc 2', { count: 1 });
    expect(stack.canUndo()).toBe(true);
    const u1 = stack.undo({ count: 2 });
    expect(u1?.state.count).toBe(1);
    const r1 = stack.redo({ count: 1 });
    expect(r1?.state.count).toBe(2);
  });
});

describe('.tscproj Importer', () => {
  it('imports sourceBin, tracks, clips, keyframes, effects, and callouts', () => {
    const sampleTscproj = JSON.stringify({
      title: 'Demo Project',
      width: 1920,
      height: 1080,
      version: '10.0',
      editRate: 30,
      videoFormatFrameRate: 30,
      audioFormatSampleRate: 48000,
      targetLoudness: -18.0,
      shouldApplyLoudnessNormalization: true,
      sourceBin: [
        {
          id: 1,
          src: './capture.mp4',
          rect: [0, 0, 1920, 1080],
          sourceTracks: [{ range: [0, 300], type: 0, editRate: 30, trackRect: [0, 0, 1920, 1080] }],
        },
      ],
      timeline: {
        id: 2,
        backgroundColor: [10, 12, 16, 255],
        trackAttributes: [{ ident: 'Main', audioMuted: false, videoHidden: false, metadata: { IsLocked: 'False', trackHeight: '56' } }],
        sceneTrack: {
          scenes: [
            {
              duration: 10,
              csml: {
                tracks: [
                  {
                    trackIndex: 0,
                    medias: [
                      {
                        id: 3,
                        _type: 'VMFile',
                        src: 1,
                        start: 0,
                        duration: 150,
                        mediaStart: 0,
                        scalar: 1,
                        attributes: { ident: 'capture' },
                        parameters: {
                          translation0: {
                            type: 'double',
                            defaultValue: 0,
                            keyframes: [{ time: 0, endTime: 60, value: 120, interp: 'bnce' }],
                          },
                          scale0: 1.2,
                          scale1: 1.2,
                        },
                        effects: [{ effectName: 'RoundCorners', parameters: { radius: 20 } }],
                      },
                    ],
                  },
                ],
              },
            },
          ],
        },
      },
    });

    const proj = importTscproj(sampleTscproj, 'C:/Projects');
    expect(proj.title).toBe('Demo Project');
    expect(proj.assets.length).toBe(1);
    expect(proj.assets[0].path).toBe('C:/Projects/capture.mp4');
    expect(proj.clips.length).toBe(1);
    expect(proj.clips[0].duration).toBeCloseTo(5, 2);
    expect(proj.clips[0].transform.x.keyframes.length).toBe(1);
    expect(proj.clips[0].transform.x.keyframes[0].easing).toBe('bounce');
    expect(proj.clips[0].effects[0].type).toBe('cornerRounding');
  });
});

describe('3D .cube LUT Parser & Applier', () => {
  it('parses a .cube file and applies trilinear color mapping', () => {
    const cubeText = `
TITLE "Invert Test"
LUT_3D_SIZE 2
1.0 1.0 1.0
0.0 1.0 1.0
1.0 0.0 1.0
0.0 0.0 1.0
1.0 1.0 0.0
0.0 1.0 0.0
1.0 0.0 0.0
0.0 0.0 0.0
`;
    const lut = parseCubeLUT(cubeText);
    expect(lut.title).toBe('Invert Test');
    expect(lut.size).toBe(2);
    const img = { width: 1, height: 1, data: new Uint8ClampedArray([0, 0, 0, 255]) } as ImageData;
    applyCubeLUTToImageData(img, lut, 1.0);
    expect(img.data[0]).toBe(255);
    expect(img.data[1]).toBe(255);
    expect(img.data[2]).toBe(255);

    const builtin = createBuiltinLUT('tealOrange');
    expect(builtin.size).toBe(9);
  });
});

describe('Captions Parser & Dynamic Word Timing', () => {
  it('parses SRT, splits words proportionally, and round-trips to SRT/VTT', () => {
    const srt = `1
00:00:01,000 --> 00:00:03,000
Hello Imperial world

2
00:00:04,500 --> 00:00:06,000
Dynamic captions work
`;
    const cues = parseCaptions(srt);
    expect(cues.length).toBe(2);
    expect(cues[0].words.length).toBe(3);
    expect(cues[0].words[0].word).toBe('Hello');
    expect(cues[0].words[2].end).toBeCloseTo(3.0, 2);

    const outSrt = serializeToSRT(cues);
    expect(outSrt).toContain('00:00:01,000 --> 00:00:03,000');
    const outVtt = serializeToVTT(cues);
    expect(outVtt.startsWith('WEBVTT')).toBe(true);
    expect(splitTextIntoTimedWords('One two', 0, 2).length).toBe(2);
  });
});

describe('Cursor Smoothing, Behaviors & Audio Gain', () => {
  it('smooths cursor positions and detects active click rings', () => {
    const sidecar: CursorSidecar = {
      captureWidth: 1920,
      captureHeight: 1080,
      sampleRateHz: 60,
      points: [
        { t: 0, x: 0.1, y: 0.1 },
        { t: 0.5, x: 0.5, y: 0.5 },
        { t: 1.0, x: 0.9, y: 0.9 },
      ],
      clicks: [{ t: 0.4, x: 0.45, y: 0.45, button: 'left' }],
      keystrokes: [],
    };
    const clip: Clip = {
      id: 'c1',
      name: 'Screen',
      kind: 'screen',
      trackId: 'track-1',
      start: 0,
      duration: 2,
      mediaStart: 0,
      speed: 1,
      volume: createParam(1),
      muted: false,
      locked: false,
      transform: createDefaultTransform(),
      blendMode: 'normal',
      effects: [
        { id: 'f1', type: 'cursorSmoothing', enabled: true, label: 'Smooth', params: { duration: 0.3 } },
        { id: 'f2', type: 'audioFade', enabled: true, label: 'Fade', params: { fadeIn: 0.5, fadeOut: 0.5 } },
      ],
      behaviors: [
        {
          id: 'b1',
          name: 'Pop',
          enabled: true,
          inStyle: 'popUp',
          duringStyle: 'pulsate',
          outStyle: 'fadeOut',
          inDuration: 0.5,
          outDuration: 0.5,
          easing: 'easeOut',
          direction: 'left',
          scope: 'object',
        },
      ],
      cursorScale: 1.5,
      cursorOpacity: 1,
    };

    const cur = evaluateCursorAtTime(sidecar, 0.5, clip);
    expect(cur.x).toBeCloseTo(0.5, 1);
    expect(cur.activeClicks.length).toBe(1);
    expect(cur.activeClicks[0].button).toBe('left');

    const beh = evaluateBehaviors(clip.behaviors, 0.25, 2.0);
    expect(beh.scaleX).toBeGreaterThan(0);
    expect(beh.scaleX).toBeLessThanOrEqual(1);

    expect(evaluateClipGain(clip, 0.25, false)).toBeCloseTo(0.5, 2);
    expect(evaluateClipGain(clip, 1.0, true)).toBe(0);
  });
});

describe('Editor Store Workflow (Split, Ripple Delete, Undo/Redo)', () => {
  it('supports adding, splitting, ripple deleting, and undoing clips', () => {
    const st = useEditorStore.getState();
    st.newProject();
    const clip = st.addPlaceholderClip();
    expect(useEditorStore.getState().project.clips.length).toBe(1);

    st.setCurrentTime(2.5);
    st.splitClipAtPlayhead(clip.id);
    expect(useEditorStore.getState().project.clips.length).toBe(2);

    const firstId = useEditorStore.getState().project.clips[0].id;
    st.deleteClip(firstId, true);
    expect(useEditorStore.getState().project.clips.length).toBe(1);
    expect(useEditorStore.getState().project.clips[0].start).toBeCloseTo(0, 2);

    st.undo();
    expect(useEditorStore.getState().project.clips.length).toBe(2);
    st.redo();
    expect(useEditorStore.getState().project.clips.length).toBe(1);
  });

  it('supports razor split, style copy/paste, transform reset, caption selection, and canvas hit-testing', () => {
    const st = useEditorStore.getState();
    st.newProject();
    const bg = st.addShaderClip(
      { kind: 'auroraGradient', color1: '#0f172a', color2: '#38bdf8', color3: '#6366f1', speed: 1 },
      'BG'
    );
    const title = st.addCalloutClip(
      {
        shape: 'lowerThird',
        text: 'Host Name',
        subtitle: 'Strategy Lead',
        fontFamily: 'Inter, sans-serif',
        fontSize: 38,
        fontWeight: 'bold',
        textColor: '#ffffff',
        fillColor: '#0a1530',
        strokeColor: '#f5c04a',
        strokeWidth: 0,
        cornerRadius: 12,
        width: 600,
        height: 120,
      },
      'Lower Third'
    );

    // Hit-testing center of stage returns top-most clip (Lower Third above BG)
    const proj = useEditorStore.getState().project;
    const hit = hitTestCanvasClips(proj, 1.0, proj.width / 2, proj.height / 2);
    expect(hit?.id).toBe(title.id);

    // Razor split at exact time
    st.splitClipAtTime(bg.id, 3.0);
    expect(useEditorStore.getState().project.clips.filter((c) => c.kind === 'shader').length).toBe(2);

    // Copy & paste FX
    st.addEffect(title.id, 'dropShadow', 'Drop Shadow', { offset: 10, angle: 135, blur: 12, color: 'rgba(0,0,0,0.6)' });
    st.copyClipStyle(title.id);
    st.pasteClipStyle(bg.id);
    const updatedBg = useEditorStore.getState().project.clips.find((c) => c.id === bg.id);
    expect(updatedBg?.effects.length).toBe(1);

    // Transform reset
    st.setTransformParam(title.id, 'x', 240);
    st.resetClipTransform(title.id);
    const resetTitle = useEditorStore.getState().project.clips.find((c) => c.id === title.id);
    expect(resetTitle?.transform.x.value).toBe(0);

    // Caption selection clears clip selection
    st.addCaptionAtPlayhead('Hello world');
    const capId = useEditorStore.getState().project.captions[0].id;
    st.selectCaption(capId);
    expect(useEditorStore.getState().selectedCaptionId).toBe(capId);
    expect(useEditorStore.getState().selectedClipId).toBeNull();

    // Built-in SFX generator returns non-empty WAV blob
    const sfx = synthesizeSfxWav('whoosh');
    expect(sfx.blob.size).toBeGreaterThan(1000);
    expect(sfx.duration).toBeGreaterThan(0.2);
  });
});
