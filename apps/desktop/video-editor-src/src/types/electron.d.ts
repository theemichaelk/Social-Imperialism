import type { CursorSidecar, ExportSettings } from './project';

export interface DesktopSourceInfo {
  id: string;
  name: string;
  thumbnailDataUrl: string;
  displayId: string;
  isScreen: boolean;
}

export interface MediaProbeResult {
  path: string;
  name: string;
  kind?: 'video' | 'audio' | 'image';
  width: number;
  height: number;
  duration: number;
  fps: number;
  hasAudio: boolean;
  hasVideo: boolean;
  sampleRate?: number;
  channels?: number;
  thumbnailUrl?: string;
}

export interface ExportSessionStartResult {
  jobId: string;
}

export interface LibraryAssetInfo {
  id: string;
  name: string;
  type: string;
  url: string;
  tags: string[];
}

export interface EngineInfo {
  available: boolean;
  version: string;
}

/**
 * API exposed to the editor renderer. In the desktop app it is provided by the
 * postMessage bridge (see `src/bridge/imperialBridge.ts`) which forwards to the
 * main-process `video-editor-*` IPC handlers.
 */
export interface ImperialEditorAPI {
  isElectron: boolean;
  openMediaFiles: () => Promise<string[]>;
  openProjectFile: () => Promise<{ path: string; content: string } | null>;
  openTscprojFile: () => Promise<{ path: string; content: string } | null>;
  openLutFile: () => Promise<{ name: string; content: string } | null>;
  openSrtFile: () => Promise<{ path: string; content: string } | null>;
  saveProjectFile: (content: string, defaultName?: string) => Promise<string | null>;
  saveExportDialog: (defaultName: string, extension: string) => Promise<string | null>;
  probeMedia: (filePath: string) => Promise<MediaProbeResult>;
  generateProxy: (filePath: string) => Promise<string>;
  getDesktopSources: () => Promise<DesktopSourceInfo[]>;
  /** Selects which screen/window the next getDisplayMedia() call captures. */
  setCaptureSource: (sourceId: string, withSystemAudio: boolean) => Promise<boolean>;
  startCursorTracker: (displayId: string | null) => Promise<{ ok: boolean; reason?: string }>;
  stopCursorTracker: () => Promise<CursorSidecar | null>;
  saveRecordingBlob: (arrayBuffer: ArrayBuffer, extension: string) => Promise<string>;
  transmuteWebmToMp4: (webmPath: string) => Promise<string>;
  startExportSession: (settings: ExportSettings, audioWavBuffer?: ArrayBuffer | null) => Promise<ExportSessionStartResult>;
  pushExportFrame: (jobId: string, rgbaBuffer: ArrayBuffer) => Promise<void>;
  finishExportSession: (jobId: string) => Promise<{ outputPath: string; bytes: number }>;
  cancelExportSession: (jobId: string) => Promise<void>;
  savePngFrame: (dataUrl: string, defaultName?: string) => Promise<string | null>;
  checkEngine: () => Promise<EngineInfo>;
  getFileUrl: (filePath: string) => string;
  /** Social Imperialism Content Library integration */
  listLibraryAssets: () => Promise<LibraryAssetInfo[]>;
  saveToLibrary: (asset: { name: string; url: string; type: 'video' | 'audio' | 'image'; tags?: string[] }) => Promise<boolean>;
  revealInFolder: (filePath: string) => Promise<boolean>;
}

declare global {
  interface Window {
    imperialEditor?: ImperialEditorAPI;
  }
}

export {};
