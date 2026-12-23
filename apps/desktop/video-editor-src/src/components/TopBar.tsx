import React, { useRef, useState } from 'react';
import {
  Camera,
  Download,
  FileCode2,
  FilePlus2,
  FolderOpen,
  HelpCircle,
  Layers,
  Redo2,
  Save,
  Undo2,
} from 'lucide-react';
import { importTscproj } from '../engine/tscprojImporter';
import { useEditorStore } from '../store/editorStore';
import type { StudioProject } from '../types/project';

interface TopBarProps {
  onExportFramePng: () => void;
}

export const TopBar: React.FC<TopBarProps> = ({ onExportFramePng }) => {
  const project = useEditorStore((s) => s.project);
  const canUndo = useEditorStore((s) => s.canUndo);
  const canRedo = useEditorStore((s) => s.canRedo);
  const useProxies = useEditorStore((s) => s.useProxies);
  const undo = useEditorStore((s) => s.undo);
  const redo = useEditorStore((s) => s.redo);
  const newProject = useEditorStore((s) => s.newProject);
  const loadProject = useEditorStore((s) => s.loadProject);
  const updateProjectMeta = useEditorStore((s) => s.updateProjectMeta);
  const setShowRecorderModal = useEditorStore((s) => s.setShowRecorderModal);
  const setShowExportModal = useEditorStore((s) => s.setShowExportModal);
  const toggleProxies = useEditorStore((s) => s.toggleProxies);
  const setStatusMessage = useEditorStore((s) => s.setStatusMessage);

  const tscInputRef = useRef<HTMLInputElement>(null);
  const projInputRef = useRef<HTMLInputElement>(null);
  const [showShortcuts, setShowShortcuts] = useState(false);

  const handleSave = async () => {
    const json = JSON.stringify(project, null, 2);
    if (window.imperialEditor?.saveProjectFile) {
      const saved = await window.imperialEditor.saveProjectFile(json, `${project.title || 'project'}.siproj`);
      if (saved) setStatusMessage(`Saved project to ${saved}`);
    } else {
      const blob = new Blob([json], { type: 'application/json' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `${project.title || 'project'}.siproj`;
      a.click();
      setStatusMessage('Downloaded project JSON');
    }
  };

  const handleOpenProject = async () => {
    if (window.imperialEditor?.openProjectFile) {
      const res = await window.imperialEditor.openProjectFile();
      if (!res) return;
      try {
        const parsed = JSON.parse(res.content) as StudioProject;
        loadProject(parsed, `Opened ${res.path}`);
      } catch (err) {
        setStatusMessage(`Failed to open project: ${(err as Error).message}`);
      }
    } else {
      projInputRef.current?.click();
    }
  };

  const handleImportTscproj = async () => {
    if (window.imperialEditor?.openTscprojFile) {
      const res = await window.imperialEditor.openTscprojFile();
      if (!res) return;
      try {
        const baseDir = res.path.replace(/[/\\][^/\\]+$/, '');
        const imported = importTscproj(res.content, baseDir);
        loadProject(imported, `Imported .tscproj (${imported.clips.length} clips)`);
      } catch (err) {
        setStatusMessage(`Failed to import .tscproj: ${(err as Error).message}`);
      }
    } else {
      tscInputRef.current?.click();
    }
  };

  return (
    <header className="h-12 bg-[#0a132c] border-b border-[#1b2d52] px-3 flex items-center justify-between gap-2 shrink-0">
      {/* Brand + Project Title */}
      <div className="flex items-center gap-3 min-w-0">
        <div className="flex items-center gap-2 font-bold tracking-tight text-sm">
          <img
            src="./si-logo.png"
            alt="Social Imperialism"
            className="w-8 h-8 rounded-lg shadow-[0_0_14px_rgba(245,192,74,0.35)]"
            onError={(e) => {
              (e.currentTarget as HTMLImageElement).style.display = 'none';
            }}
          />
          <span className="bg-gradient-to-r from-[#f5c04a] to-sky-300 bg-clip-text text-transparent">
            Imperial Video Editor
          </span>
        </div>

        <input
          value={project.title}
          onChange={(e) => updateProjectMeta({ title: e.target.value })}
          className="bg-[#050a14] border border-[#1b2d52] focus:border-sky-500 rounded px-2 py-1 text-xs text-gray-200 w-44 outline-none"
          title="Project Title"
        />

        <button
          onClick={() => setShowRecorderModal(true)}
          className="flex items-center gap-1.5 bg-red-600 hover:bg-red-500 text-white text-xs font-semibold px-3 py-1.5 rounded-md transition-colors shadow-sm"
          title="Record Screen, Webcam & Audio (F9)"
        >
          <span className="w-2 h-2 rounded-full bg-white animate-pulse" />
          Record
        </button>
      </div>

      {/* File & History Actions */}
      <div className="flex items-center gap-1">
        <button
          onClick={newProject}
          className="p-1.5 rounded hover:bg-[#132648] text-gray-300 text-xs flex items-center gap-1"
          title="New Project"
        >
          <FilePlus2 className="w-4 h-4" />
        </button>
        <button
          onClick={handleOpenProject}
          className="p-1.5 rounded hover:bg-[#132648] text-gray-300 text-xs flex items-center gap-1"
          title="Open .siproj"
        >
          <FolderOpen className="w-4 h-4" />
        </button>
        <button
          onClick={handleSave}
          className="p-1.5 rounded hover:bg-[#132648] text-gray-300 text-xs flex items-center gap-1"
          title="Save Project (Ctrl+S)"
        >
          <Save className="w-4 h-4" />
        </button>
        <button
          onClick={handleImportTscproj}
          className="px-2 py-1.5 rounded hover:bg-[#132648] text-gray-300 text-xs flex items-center gap-1.5"
          title="Import external timeline project"
        >
          <FileCode2 className="w-3.5 h-3.5 text-sky-400" />
          <span>Import Timeline</span>
        </button>

        <div className="w-px h-5 bg-[#1b2d52] mx-1" />

        <button
          onClick={undo}
          disabled={!canUndo}
          className="p-1.5 rounded hover:bg-[#132648] disabled:opacity-35 text-gray-300"
          title="Undo (Ctrl+Z)"
        >
          <Undo2 className="w-4 h-4" />
        </button>
        <button
          onClick={redo}
          disabled={!canRedo}
          className="p-1.5 rounded hover:bg-[#132648] disabled:opacity-35 text-gray-300"
          title="Redo (Ctrl+Y)"
        >
          <Redo2 className="w-4 h-4" />
        </button>

        <div className="w-px h-5 bg-[#1b2d52] mx-1" />

        <button
          onClick={toggleProxies}
          className={`px-2 py-1 rounded text-xs flex items-center gap-1 border ${
            useProxies
              ? 'bg-sky-500/20 border-sky-500/50 text-sky-300'
              : 'border-transparent hover:bg-[#132648] text-gray-400'
          }`}
          title="Toggle 720p proxy playback"
        >
          <Layers className="w-3.5 h-3.5" />
          Proxy
        </button>
      </div>

      {/* Export Controls */}
      <div className="flex items-center gap-2 relative">
        <button
          onClick={() => setShowShortcuts((v) => !v)}
          className={`p-1.5 rounded border text-xs ${
            showShortcuts
              ? 'bg-sky-500/20 border-sky-400/60 text-sky-300'
              : 'border-transparent hover:bg-[#132648] text-gray-400 hover:text-gray-200'
          }`}
          title="Keyboard Shortcuts"
        >
          <HelpCircle className="w-4 h-4" />
        </button>
        {showShortcuts && (
          <div className="absolute right-0 top-10 z-50 w-72 rounded-xl border border-[#233a66] bg-[#0a1530] p-3 shadow-2xl text-[11px] space-y-1.5">
            <div className="font-semibold text-sky-300 flex items-center justify-between pb-1 border-b border-[#1b2d52]">
              <span>Editing Shortcuts</span>
              <button onClick={() => setShowShortcuts(false)} className="text-gray-400 hover:text-white">✕</button>
            </div>
            {[
              ['Space', 'Play / Pause'],
              ['S', 'Split clip at playhead'],
              ['B', 'Toggle Razor split tool'],
              ['Del / Shift+Del', 'Delete / Ripple delete'],
              ['Ctrl + Z / Y', 'Undo / Redo'],
              ['Ctrl + D', 'Duplicate selected clip'],
              ['J / K / L', 'Slower / Stop / Faster'],
              [', / .', 'Step back / forward 1 frame'],
              ['Home / End', 'Jump to start / end'],
              ['Double-click text', 'Edit text right on screen'],
              ['Drag corners / gold dot', 'Resize & rotate on screen'],
            ].map(([k, desc]) => (
              <div key={k} className="flex items-center justify-between gap-2 text-gray-300">
                <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-[#050a14] border border-[#20365f] text-amber-300">{k}</span>
                <span className="text-right text-gray-400">{desc}</span>
              </div>
            ))}
          </div>
        )}
        <button
          onClick={onExportFramePng}
          className="px-2.5 py-1.5 rounded bg-[#10203f] hover:bg-[#1d3158] border border-[#27406e] text-xs text-gray-200 flex items-center gap-1.5"
          title="Export current frame as PNG"
        >
          <Camera className="w-3.5 h-3.5" />
          Frame PNG
        </button>
        <button
          onClick={() => setShowExportModal(true)}
          className="px-3.5 py-1.5 rounded-md bg-sky-600 hover:bg-sky-500 text-white text-xs font-semibold flex items-center gap-1.5 shadow-sm"
        >
          <Download className="w-3.5 h-3.5" />
          Export
        </button>
      </div>

      {/* Hidden browser fallbacks */}
      <input
        ref={projInputRef}
        type="file"
        accept=".siproj,.json"
        className="hidden"
        onChange={async (e) => {
          const f = e.target.files?.[0];
          if (!f) return;
          const text = await f.text();
          loadProject(JSON.parse(text) as StudioProject, `Opened ${f.name}`);
          e.target.value = '';
        }}
      />
      <input
        ref={tscInputRef}
        type="file"
        accept=".tscproj,.json"
        className="hidden"
        onChange={async (e) => {
          const f = e.target.files?.[0];
          if (!f) return;
          const text = await f.text();
          const imported = importTscproj(text);
          loadProject(imported, `Imported ${f.name}`);
          e.target.value = '';
        }}
      />
    </header>
  );
};
