'use strict';

/**
 * Social Imperialism Desktop Native Offline OCR Bridge
 *
 * - Runs completely locally when an offline OCR worker CLI is configured via
 *   IMPERIAL_LOCAL_OCR_CMD (or detects local tesseract binary on PATH) with $0 API cost
 *   and zero cloud uploads for sensitive documents.
 * - Falls back automatically to Cloud Vision OCR when no local worker is installed.
 * - Saves per-account isolated OCR exports inside accounts/<profileId>/ocr/ so tasks
 *   never bleed across isolated Desktop profiles.
 */

const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

function getAppDataRoot() {
  try {
    const { app } = require('electron');
    if (app && typeof app.getPath === 'function') {
      return app.getPath('userData');
    }
  } catch {
    /* non-electron test mode */
  }
  return path.join(os.tmpdir(), 'social-imperialism-desktop');
}

function detectLocalWorker() {
  const customCmd = String(process.env.IMPERIAL_LOCAL_OCR_CMD || '').trim();
  if (customCmd) {
    return { available: true, kind: 'custom_worker', command: customCmd };
  }
  // Check if tesseract CLI is installed locally on PATH (optional zero-dependency local OCR)
  try {
    const probe = spawnSync('tesseract', ['--version'], { encoding: 'utf8', timeout: 2500 });
    if (probe.status === 0) {
      return { available: true, kind: 'tesseract_cli', command: 'tesseract' };
    }
  } catch {
    /* not installed */
  }
  return { available: false, kind: 'cloud_fallback', command: null };
}

function getLocalOcrBridgeStatus() {
  const detected = detectLocalWorker();
  return {
    available: detected.available,
    kind: detected.kind,
    mode: detected.available ? 'desktop_local_offline' : 'cloud_vision_hybrid',
    workerCommand: detected.command,
    exportsRoot: path.join(getAppDataRoot(), 'accounts'),
  };
}

async function runLocalOcr({ base64, mimeType, fileName, mode, languageHint }) {
  const detected = detectLocalWorker();
  if (!detected.available || !base64) return null;

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'si-ocr-'));
  const ext =
    mimeType === 'application/pdf'
      ? '.pdf'
      : mimeType === 'image/png'
        ? '.png'
        : mimeType === 'image/webp'
          ? '.webp'
          : '.jpg';
  const inputPath = path.join(tmpDir, `input${ext}`);
  try {
    fs.writeFileSync(inputPath, Buffer.from(base64, 'base64'));

    if (detected.kind === 'custom_worker') {
      const parts = detected.command.split(/\s+/).filter(Boolean);
      const bin = parts[0];
      const baseArgs = parts.slice(1);
      const res = spawnSync(
        bin,
        [...baseArgs, '--input', inputPath, '--mode', mode || 'standard', '--lang', languageHint || 'auto'],
        { encoding: 'utf8', timeout: 45000 },
      );
      if (res.status === 0 && res.stdout && res.stdout.trim()) {
        try {
          const parsed = JSON.parse(res.stdout.trim());
          if (parsed && (parsed.markdown || parsed.plainText)) return parsed;
        } catch {
          return {
            markdown: res.stdout.trim(),
            plainText: res.stdout.trim(),
            detectedLanguage: languageHint && languageHint !== 'auto' ? languageHint : 'en',
            qualityScore: 90,
            documentType: 'general',
          };
        }
      }
      return null;
    }

    if (detected.kind === 'tesseract_cli' && mimeType.startsWith('image/')) {
      const res = spawnSync('tesseract', [inputPath, 'stdout', '--psm', '3'], {
        encoding: 'utf8',
        timeout: 30000,
      });
      if (res.status === 0 && res.stdout && res.stdout.trim()) {
        const text = res.stdout.trim();
        return {
          markdown: `# ${fileName || 'Local OCR Scan'}\n\n${text}`,
          plainText: text,
          detectedLanguage: languageHint && languageHint !== 'auto' ? languageHint : 'en',
          qualityScore: 88,
          documentType: 'general',
        };
      }
    }
    return null;
  } finally {
    try {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    } catch {
      /* ignore cleanup */
    }
  }
}

function saveIsolatedOcrExport(profileId, scanRecord) {
  const safeProfile = String(profileId || 'default').replace(/[^a-zA-Z0-9_-]/g, '_');
  const dir = path.join(getAppDataRoot(), 'accounts', safeProfile, 'ocr');
  fs.mkdirSync(dir, { recursive: true });
  const mdPath = path.join(dir, `${scanRecord.id}.md`);
  const jsonPath = path.join(dir, `${scanRecord.id}.json`);
  fs.writeFileSync(mdPath, String(scanRecord.markdown || ''), 'utf8');
  fs.writeFileSync(jsonPath, JSON.stringify(scanRecord, null, 2), 'utf8');
  return mdPath;
}

module.exports = {
  getLocalOcrBridgeStatus,
  runLocalOcr,
  saveIsolatedOcrExport,
};
