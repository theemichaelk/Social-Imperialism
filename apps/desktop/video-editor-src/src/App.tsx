import React, { useEffect, useRef } from 'react';
import { CanvasViewport } from './components/CanvasViewport';
import { ExportModal } from './components/ExportModal';
import { PropertiesPanel } from './components/PropertiesPanel';
import { RecorderModal } from './components/RecorderModal';
import { Timeline } from './components/Timeline';
import { ToolDrawer } from './components/ToolDrawer';
import { ToolRail } from './components/ToolRail';
import { TopBar } from './components/TopBar';
import type { MediaSourceElementMap } from './engine/compositor';
import { useEditorStore } from './store/editorStore';

export const App: React.FC = () => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const mediaMapRef = useRef<MediaSourceElementMap>({
    videos: new Map(),
    images: new Map(),
  });

  // Global NLE keyboard shortcuts (Space, S, Del, Shift+Del, Ctrl+Z/Y/D, J/K/L, , / .)
  useEffect(() => {
    if (new URLSearchParams(window.location.search).has('e2e')) {
      (window as unknown as { __siEditorMedia?: MediaSourceElementMap }).__siEditorMedia = mediaMapRef.current;
    }
  }, []);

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
      } else if (e.key === 'Delete' || e.key === 'Backspace') {
        if (st.selectedClipId) {
          e.preventDefault();
          st.deleteClip(st.selectedClipId, e.shiftKey);
        }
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

  return (
    <div className="h-screen w-screen flex flex-col bg-[#050a14] text-gray-100 overflow-hidden">
      <TopBar onExportFramePng={handleExportFramePng} />

      <div className="flex-1 flex min-h-0 overflow-hidden">
        <ToolRail />
        <ToolDrawer />
        <CanvasViewport canvasRef={canvasRef} mediaMapRef={mediaMapRef} />
        <PropertiesPanel />
      </div>

      <Timeline />

      <RecorderModal />
      <ExportModal mediaMapRef={mediaMapRef} />
    </div>
  );
};

export default App;
