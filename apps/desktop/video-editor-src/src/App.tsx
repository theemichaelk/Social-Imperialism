import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Upload } from 'lucide-react';
import { CanvasViewport } from './components/CanvasViewport';
import { ExportModal } from './components/ExportModal';
import { PropertiesPanel } from './components/PropertiesPanel';
import { RecorderModal } from './components/RecorderModal';
import { Timeline } from './components/Timeline';
import { ToolDrawer } from './components/ToolDrawer';
import { ToolRail } from './components/ToolRail';
import { TopBar } from './components/TopBar';
import { registerLocalFiles } from './bridge/imperialBridge';
import type { MediaSourceElementMap } from './engine/compositor';
import { parseCaptions } from './engine/captionParser';
import { extractWaveformPeaks } from './engine/waveform';
import { useEditorStore } from './store/editorStore';
import type { SourceAsset, StudioProject } from './types/project';

function resolveMediaUrl(filePath: string): string {
  if (window.imperialEditor?.getFileUrl) return window.imperialEditor.getFileUrl(filePath);
  return filePath;
}

export const App: React.FC = () => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const mediaMapRef = useRef<MediaSourceElementMap>({
    videos: new Map(),
    images: new Map(),
  });
  const [dragOver, setDragOver] = useState(false);

  const importAndRegisterPaths = useCallback(
    async (items: Array<{ path: string; name?: string; kind?: SourceAsset['kind'] }>, placeOnTimeline = true) => {
      const api = window.imperialEditor;
      const st = useEditorStore.getState();
      let placed = 0;
      for (const item of items) {
        try {
          const info = api?.probeMedia ? await api.probeMedia(item.path) : null;
          let kind: SourceAsset['kind'] = item.kind || info?.kind || 'video';
          if (!item.kind && !info?.kind) {
            if (/\.(png|jpe?g|webp|gif|bmp|avif|svg)(\?.*)?$/i.test(item.path)) kind = 'image';
            else if (info && !info.hasVideo && info.hasAudio) kind = 'audio';
          }
          const id = `asset_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
          const duration = kind === 'image' ? 5 : info?.duration && Number.isFinite(info.duration) && info.duration > 0 ? info.duration : 8;
          useEditorStore.getState().addAsset({
            id,
            name: info?.name || item.name || item.path.split(/[\\/]/).pop() || 'Media',
            kind,
            path: item.path,
            width: info?.width || (kind === 'audio' ? 0 : 1920),
            height: info?.height || (kind === 'audio' ? 0 : 1080),
            duration,
            fps: info?.fps || 30,
            sampleRate: info?.sampleRate,
            channels: info?.channels,
            thumbnailUrl: info?.thumbnailUrl,
          });
          if (info?.hasAudio && kind !== 'image') {
            extractWaveformPeaks(resolveMediaUrl(item.path), 120).then((peaks) => {
              if (peaks.length > 0) useEditorStore.getState().updateAsset(id, { waveformPeaks: peaks });
            });
          }
          if (placeOnTimeline) {
            useEditorStore.getState().addClipFromAsset(id);
            placed += 1;
          }
        } catch (err) {
          st.setStatusMessage(`Could not import ${item.name || item.path}: ${(err as Error).message}`);
        }
      }
      if (placed > 0) {
        useEditorStore.getState().setStatusMessage(`Imported and added ${placed} file(s) to timeline`);
      }
    },
    []
  );

  const handleQuickImport = useCallback(async () => {
    if (window.imperialEditor?.openMediaFiles) {
      const paths = await window.imperialEditor.openMediaFiles();
      if (paths.length) {
        await importAndRegisterPaths(
          paths.map((p) => ({ path: p })),
          true
        );
      }
    } else {
      useEditorStore.getState().setActiveTool('mediaBin');
    }
  }, [importAndRegisterPaths]);

  // E2E hook
  useEffect(() => {
    if (new URLSearchParams(window.location.search).has('e2e')) {
      (window as unknown as { __siEditorMedia?: MediaSourceElementMap }).__siEditorMedia = mediaMapRef.current;
    }
  }, []);

  // Global NLE keyboard shortcuts (Space, S, B, Del, Shift+Del, Ctrl+Z/Y/D, J/K/L, , / ., Home/End, Esc)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT')) {
        return;
      }
      const st = useEditorStore.getState();
      if (e.code === 'Space') {
        e.preventDefault();
        st.togglePlay();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) st.redo();
        else st.undo();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        st.redo();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'd') {
        e.preventDefault();
        if (st.selectedClipId) st.duplicateClip(st.selectedClipId);
      } else if (e.key.toLowerCase() === 's' && !e.ctrlKey && !e.metaKey) {
        e.preventDefault();
        st.splitClipAtPlayhead();
      } else if (e.key.toLowerCase() === 'b' && !e.ctrlKey && !e.metaKey) {
        e.preventDefault();
        st.toggleRazorMode();
      } else if (e.key === 'Escape') {
        if (st.razorMode) st.toggleRazorMode();
        else st.selectClip(null);
      } else if (e.key === 'Delete' || e.key === 'Backspace') {
        if (st.selectedClipId) {
          e.preventDefault();
          st.deleteClip(st.selectedClipId, e.shiftKey);
        } else if (st.selectedCaptionId) {
          e.preventDefault();
          st.deleteCaption(st.selectedCaptionId);
          st.selectCaption(null);
        }
      } else if (e.key === 'Home') {
        e.preventDefault();
        st.setCurrentTime(0);
      } else if (e.key === 'End') {
        e.preventDefault();
        st.setCurrentTime(st.getProjectDuration());
      } else if (e.key === ',') {
        st.stepFrame(-1);
      } else if (e.key === '.') {
        st.stepFrame(1);
      } else if (e.key.toLowerCase() === 'j') {
        st.setPlaybackRate(Math.max(0.5, st.playbackRate - 0.5));
      } else if (e.key.toLowerCase() === 'k') {
        st.setPlaying(false);
        st.setPlaybackRate(1);
      } else if (e.key.toLowerCase() === 'l') {
        st.setPlaybackRate(Math.min(4, st.playbackRate + 0.5));
        st.setPlaying(true);
      } else if (e.key === 'F9') {
        e.preventDefault();
        st.setShowRecorderModal(true);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  // Cloud Videos handoff: the Video Studio host page posts hydrated local media paths, captions and settings.
  useEffect(() => {
    if (!window.parent || window.parent === window) return;
    const onMessage = async (ev: MessageEvent) => {
      if (ev.source !== window.parent) return;
      const d = ev.data as {
        __si?: string;
        id?: number;
        payload?: {
          projectId?: string;
          title?: string;
          aspectRatio?: string;
          media?: Array<{ path: string; kind?: SourceAsset['kind']; name?: string; placeOnTimeline?: boolean }>;
          subtitleText?: string | null;
          transcript?: Array<{ word: string; start: number; end: number; deleted?: boolean }>;
          captionColor?: string;
        };
      } | null;
      if (d && d.__si === 've-cloud-snapshot') {
        try {
          const proj = useEditorStore.getState().project;
          window.parent.postMessage({ __si: 've-cloud-snapshot-result', id: d.id, ok: true, project: proj }, '*');
        } catch (err) {
          window.parent.postMessage({ __si: 've-cloud-snapshot-result', id: d.id, ok: false, error: (err as Error).message }, '*');
        }
        return;
      }
      if (d && (d as { __si?: string }).__si === 've-cloud-restore') {
        const rd = d as unknown as { id?: number; payload?: { project?: StudioProject; media?: Array<{ path: string; kind?: string; name?: string }>; title?: string } };
        const rp = rd.payload;
        const replyRestore = (ok: boolean, detail: Record<string, unknown>) => {
          try { window.parent.postMessage({ __si: 've-cloud-loaded', id: rd.id, ok, ...detail }, '*'); } catch { /* host gone */ }
        };
        try {
          const saved = rp && rp.project;
          if (!saved || !Array.isArray(saved.assets) || !Array.isArray(saved.clips) || !Array.isArray(saved.tracks)) {
            throw new Error('Saved timeline is not a valid editor project');
          }
          const restored: StudioProject = JSON.parse(JSON.stringify(saved));
          const pool = (rp && rp.media) || [];
          const missing: string[] = [];
          let remapped = 0;
          const isDurable = (u: string) => /^(https?:|\/)/i.test(u);
          for (const a of restored.assets) {
            if (!a || typeof a.path !== 'string') continue;
            a.proxyPath = undefined;
            if (isDurable(a.path)) continue;
            const wantAudio = a.kind === 'audio';
            const wantImage = a.kind === 'image';
            const match =
              pool.find((m) => m && m.name && m.name === a.name) ||
              pool.find((m) => m && (wantAudio ? m.kind === 'audio' : wantImage ? m.kind === 'image' : m.kind !== 'audio' && m.kind !== 'image'));
            if (match && match.path) {
              a.path = match.path;
              remapped += 1;
            } else {
              missing.push(a.name || a.id);
            }
          }
          if (rp && rp.title) restored.title = rp.title;
          useEditorStore.getState().loadProject(restored, 'Restored saved timeline');
          if (missing.length) {
            useEditorStore.getState().setStatusMessage(
              'Restored saved timeline — re-import ' + missing.length + ' local file(s): ' + missing.slice(0, 3).join(', '),
            );
          }
          replyRestore(true, { restored: true, remapped, missing });
        } catch (err) {
          replyRestore(false, { error: (err as Error).message });
        }
        return;
      }
      if (!d || d.__si !== 've-cloud-load' || !d.payload) return;
      const p = d.payload;
      const reply = (ok: boolean, detail: Record<string, unknown>) => {
        try { window.parent.postMessage({ __si: 've-cloud-loaded', id: d.id, ok, ...detail }, '*'); } catch { /* host gone */ }
      };
      const api = window.imperialEditor;
      const st = useEditorStore.getState();
      try {
        st.newProject();
        const ratio = p.aspectRatio === '16:9' ? [1920, 1080] : p.aspectRatio === '1:1' ? [1080, 1080] : [1080, 1920];
        st.updateProjectMeta({ title: p.title || 'Cloud Video', width: ratio[0], height: ratio[1] });
        let imported = 0;
        const errors: string[] = [];
        for (const m of p.media || []) {
          if (!m || typeof m.path !== 'string' || !m.path) continue;
          try {
            const info = api?.probeMedia ? await api.probeMedia(m.path) : null;
            let kind: SourceAsset['kind'] = m.kind || info?.kind || 'video';
            if (!m.kind && info && !info.hasVideo && info.hasAudio) kind = 'audio';
            const id = `asset_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
            useEditorStore.getState().addAsset({
              id,
              name: m.name || info?.name || m.path.split(/[\\/]/).pop() || 'Cloud media',
              kind,
              path: m.path,
              width: info?.width || ratio[0],
              height: info?.height || ratio[1],
              duration: kind === 'image' ? 5 : info?.duration || 5,
              fps: info?.fps || 30,
              sampleRate: info?.sampleRate,
              channels: info?.channels,
              thumbnailUrl: info?.thumbnailUrl,
            });
            if (m.placeOnTimeline !== false) useEditorStore.getState().addClipFromAsset(id);
            imported += 1;
          } catch (err) {
            errors.push(`${m.name || m.path}: ${(err as Error).message}`);
          }
        }
        let captionCount = 0;
        if (p.subtitleText && p.subtitleText.trim()) {
          const cues = parseCaptions(p.subtitleText);
          if (cues.length) {
            useEditorStore.getState().setCaptions(cues);
            captionCount = cues.length;
          }
        } else if (Array.isArray(p.transcript) && p.transcript.length) {
          const words = p.transcript.filter((w) => w && !w.deleted && typeof w.start === 'number');
          const cues = [];
          for (let i = 0; i < words.length; i += 5) {
            const chunk = words.slice(i, i + 5);
            cues.push({
              id: `cue_${i}`,
              start: chunk[0].start,
              end: chunk[chunk.length - 1].end,
              text: chunk.map((w) => w.word).join(' '),
              words: chunk.map((w) => ({ word: w.word, start: w.start, end: w.end })),
            });
          }
          if (cues.length) {
            useEditorStore.getState().setCaptions(cues);
            captionCount = cues.length;
          }
        }
        if (p.captionColor && /^#[0-9a-f]{6}$/i.test(p.captionColor)) {
          useEditorStore.getState().updateCaptionSettings({ textColor: p.captionColor });
        }
        useEditorStore.getState().setStatusMessage(
          `Loaded cloud video "${p.title || p.projectId || ''}" — ${imported} media file(s), ${captionCount} caption cue(s)`,
        );
        reply(true, { imported, captionCount, errors });
      } catch (err) {
        reply(false, { error: (err as Error).message });
      }
    };
    window.addEventListener('message', onMessage);
    try { window.parent.postMessage({ __si: 've-cloud-ready' }, '*'); } catch { /* ignore */ }
    return () => window.removeEventListener('message', onMessage);
  }, []);

  const handleExportFramePng = async () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dataUrl = canvas.toDataURL('image/png');
    if (window.imperialEditor?.savePngFrame) {
      const saved = await window.imperialEditor.savePngFrame(dataUrl, 'frame.png');
      if (saved) useEditorStore.getState().setStatusMessage(`Saved frame to ${saved}`);
    } else {
      const a = document.createElement('a');
      a.href = dataUrl;
      a.download = 'frame.png';
      a.click();
    }
  };

  const handleDragOver = (e: React.DragEvent) => {
    if (e.dataTransfer.types.includes('Files')) {
      e.preventDefault();
      if (!dragOver) setDragOver(true);
    }
  };

  const handleDragLeave = (e: React.DragEvent) => {
    if (e.currentTarget === e.target) setDragOver(false);
  };

  const handleDrop = async (e: React.DragEvent) => {
    setDragOver(false);
    const files = Array.from(e.dataTransfer.files || []).filter(
      (f) => f.type.startsWith('video/') || f.type.startsWith('image/') || f.type.startsWith('audio/') || /\.(mp4|mov|webm|mkv|avi|mp3|wav|m4a|ogg|png|jpe?g|webp|gif|bmp)$/i.test(f.name)
    );
    if (!files.length) return;
    e.preventDefault();
    const registered = registerLocalFiles(files);
    await importAndRegisterPaths(registered, true);
  };

  return (
    <div
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      className="h-screen w-screen flex flex-col bg-[#050a14] text-gray-100 overflow-hidden relative"
    >
      <TopBar onExportFramePng={handleExportFramePng} />

      <div className="flex-1 flex min-h-0 overflow-hidden">
        <ToolRail />
        <ToolDrawer />
        <CanvasViewport canvasRef={canvasRef} mediaMapRef={mediaMapRef} onQuickImport={handleQuickImport} />
        <PropertiesPanel />
      </div>

      <Timeline />

      <RecorderModal />
      <ExportModal mediaMapRef={mediaMapRef} />

      {dragOver && (
        <div
          onDragLeave={() => setDragOver(false)}
          className="fixed inset-0 z-50 bg-sky-950/75 backdrop-blur-sm border-4 border-dashed border-sky-400 flex items-center justify-center pointer-events-none"
        >
          <div className="rounded-2xl bg-[#071124] border border-sky-400/60 px-8 py-6 text-center space-y-2 shadow-2xl">
            <Upload className="w-8 h-8 text-sky-400 mx-auto" />
            <div className="text-base font-bold text-white">Drop Videos, Photos, or Audio Here</div>
            <div className="text-xs text-sky-200">Files are automatically added to your timeline</div>
          </div>
        </div>
      )}
    </div>
  );
};

export default App;
