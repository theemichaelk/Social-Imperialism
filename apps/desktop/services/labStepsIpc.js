/**
 * Desktop file tools that call the same Video Lab engine as the website.
 * Outputs stay in the temp folder. A missing file is reported and not replaced.
 */
const { ipcMain } = require('electron');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { loadCoreModule } = require('../coreRequire');

function existingFile(filePath) {
  if (typeof filePath !== 'string' || !filePath.trim()) return null;
  const full = path.resolve(filePath);
  if (!fs.existsSync(full) || !fs.statSync(full).isFile()) return null;
  return full;
}

function outFile(name) {
  const dir = path.join(os.tmpdir(), 'si-desktop-lab');
  fs.mkdirSync(dir, { recursive: true });
  const safe = String(name || 'lab.bin').replace(/[^a-zA-Z0-9._-]/g, '_');
  return path.join(dir, safe);
}

function registerLabStepsHandlers() {
  const steps = () => loadCoreModule('imperialVideoLabSteps');

  ipcMain.handle('lab-cut-silence', async (_event, payload = {}) => {
    const input = existingFile(payload.inputPath);
    if (!input) return { ok: false, note: 'Upload was not found. Nothing was cut.' };
    const output = outFile(`silence-${Date.now()}.mp4`);
    return steps().cutSilence({ inputPath: input, outputPath: output, pace: payload.pace || 'tight' });
  });

  ipcMain.handle('lab-audiogram', async (_event, payload = {}) => {
    const audio = existingFile(payload.audioPath);
    if (!audio) return { ok: false, note: 'Audio upload was not found.' };
    const output = outFile(`audiogram-${Date.now()}.mp4`);
    return steps().renderAudiogram({
      audioPath: audio,
      outputPath: output,
      title: payload.title || 'Weekly growth story',
      scriptText: payload.scriptText || '',
    });
  });

  ipcMain.handle('lab-clip-range', async (_event, payload = {}) => {
    const input = existingFile(payload.inputPath);
    if (!input) return { ok: false, note: 'Upload was not found. Nothing was cut.' };
    const output = outFile(`clip-${Date.now()}.mp4`);
    return steps().clipRange({
      inputPath: input,
      outputPath: output,
      startSec: payload.startSec,
      endSec: payload.endSec,
    });
  });

  ipcMain.handle('lab-freeform-png', async (_event, payload = {}) => {
    const image = payload.imagePath ? existingFile(payload.imagePath) : null;
    const output = outFile(`freeform-${Date.now()}.png`);
    return steps().renderFreeformPng({
      outputPath: output,
      text: payload.text,
      x: payload.x,
      y: payload.y,
      imagePath: image,
    });
  });

  ipcMain.handle('lab-freeform-motion', async (_event, payload = {}) => {
    const image = payload.imagePath ? existingFile(payload.imagePath) : null;
    const output = outFile(`freeform-motion-${Date.now()}.mp4`);
    return steps().renderFreeformMotion({
      outputPath: output,
      text: payload.text,
      x: payload.x,
      y: payload.y,
      imagePath: image,
    });
  });
}

module.exports = { registerLabStepsHandlers };
