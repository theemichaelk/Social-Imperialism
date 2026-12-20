import React from 'react';
import {
  AudioLines,
  Bookmark,
  Captions,
  Film,
  FolderKanban,
  Mic,
  MousePointerClick,
  Palette,
  Sparkles,
  Spline,
  SquareStack,
  Type,
  Wand2,
} from 'lucide-react';
import { useEditorStore } from '../store/editorStore';
import type { ToolMode } from '../types/project';

const TOOLS: Array<{ id: ToolMode; label: string; icon: React.FC<{ className?: string }> }> = [
  { id: 'mediaBin', label: 'Media', icon: Film },
  { id: 'library', label: 'Library', icon: FolderKanban },
  { id: 'annotations', label: 'Annotate', icon: Type },
  { id: 'transitions', label: 'Transitions', icon: SquareStack },
  { id: 'behaviors', label: 'Behaviors', icon: Sparkles },
  { id: 'animations', label: 'Animate', icon: Spline },
  { id: 'cursorEffects', label: 'Cursor', icon: MousePointerClick },
  { id: 'voiceNarration', label: 'Voice', icon: Mic },
  { id: 'audioEffects', label: 'Audio FX', icon: AudioLines },
  { id: 'visualEffects', label: 'Visual FX', icon: Wand2 },
  { id: 'captions', label: 'Captions', icon: Captions },
  { id: 'backgrounds', label: 'Shaders', icon: Palette },
  { id: 'interactivity', label: 'Markers', icon: Bookmark },
];

export const ToolRail: React.FC = () => {
  const activeTool = useEditorStore((s) => s.activeTool);
  const setActiveTool = useEditorStore((s) => s.setActiveTool);

  return (
    <aside className="w-[70px] bg-[#070d1d] border-r border-[#1b2d52] flex flex-col items-center py-2 gap-0.5 overflow-y-auto shrink-0">
      {TOOLS.map(({ id, label, icon: Icon }) => {
        const active = activeTool === id;
        return (
          <button
            key={id}
            onClick={() => setActiveTool(id)}
            className={`w-[58px] py-2 rounded-md flex flex-col items-center justify-center gap-1 transition-colors ${
              active
                ? 'bg-sky-500/15 text-sky-400 border border-sky-500/40'
                : 'text-gray-400 hover:text-gray-200 hover:bg-[#0f1c3b] border border-transparent'
            }`}
          >
            <Icon className="w-4 h-4" />
            <span className="text-[10px] leading-none font-medium">{label}</span>
          </button>
        );
      })}
    </aside>
  );
};
