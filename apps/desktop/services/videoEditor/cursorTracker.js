/**
 * 60 Hz cursor + click sidecar recorder (non-destructive cursor effects are rendered later from this data).
 * Positions are normalised against the captured display so they remain valid at any export resolution.
 */
const { screen } = require('electron');
const { spawn } = require('child_process');

const POLL_SCRIPT = `
Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
public class SiClickPoll {
  [DllImport("user32.dll")] public static extern short GetAsyncKeyState(int vKey);
}
"@
$prevL = $false; $prevR = $false; $prevM = $false
while ($true) {
  $l = ([SiClickPoll]::GetAsyncKeyState(0x01) -band 0x8000) -ne 0
  $r = ([SiClickPoll]::GetAsyncKeyState(0x02) -band 0x8000) -ne 0
  $m = ([SiClickPoll]::GetAsyncKeyState(0x04) -band 0x8000) -ne 0
  if ($l -and -not $prevL) { [Console]::Out.WriteLine("L"); [Console]::Out.Flush() }
  if ($r -and -not $prevR) { [Console]::Out.WriteLine("R"); [Console]::Out.Flush() }
  if ($m -and -not $prevM) { [Console]::Out.WriteLine("M"); [Console]::Out.Flush() }
  $prevL = $l; $prevR = $r; $prevM = $m
  Start-Sleep -Milliseconds 12
}
`;

class CursorTracker {
  constructor() {
    this.timer = null;
    this.clickProc = null;
    this.startMs = 0;
    this.bounds = null;
    this.points = [];
    this.clicks = [];
    this.active = false;
  }

  findDisplay(displayId) {
    const displays = screen.getAllDisplays();
    if (displayId) {
      const hit = displays.find((d) => String(d.id) === String(displayId));
      if (hit) return hit;
    }
    return screen.getPrimaryDisplay();
  }

  normalise(pt) {
    const b = this.bounds;
    return {
      x: Math.max(0, Math.min(1, (pt.x - b.x) / Math.max(1, b.width))),
      y: Math.max(0, Math.min(1, (pt.y - b.y) / Math.max(1, b.height))),
    };
  }

  start(displayId) {
    this.stop();
    const display = this.findDisplay(displayId);
    this.bounds = display.bounds; // DIP coordinates — same space as screen.getCursorScreenPoint()
    this.captureSize = {
      width: Math.round(display.bounds.width * (display.scaleFactor || 1)),
      height: Math.round(display.bounds.height * (display.scaleFactor || 1)),
    };
    this.startMs = Date.now();
    this.points = [];
    this.clicks = [];
    this.active = true;

    this.timer = setInterval(() => {
      const pt = screen.getCursorScreenPoint();
      const { x, y } = this.normalise(pt);
      this.points.push({ t: (Date.now() - this.startMs) / 1000, x, y, visible: true });
    }, 16);

    if (process.platform === 'win32') {
      try {
        this.clickProc = spawn(
          'powershell.exe',
          ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', POLL_SCRIPT],
          { windowsHide: true },
        );
        this.clickProc.stdout.setEncoding('utf8');
        this.clickProc.stdout.on('data', (chunk) => {
          const now = (Date.now() - this.startMs) / 1000;
          const { x, y } = this.normalise(screen.getCursorScreenPoint());
          for (const line of String(chunk).split(/\r?\n/)) {
            const k = line.trim();
            if (k === 'L') this.clicks.push({ t: now, x, y, button: 'left' });
            else if (k === 'R') this.clicks.push({ t: now, x, y, button: 'right' });
            else if (k === 'M') this.clicks.push({ t: now, x, y, button: 'middle' });
          }
        });
        this.clickProc.on('error', () => {
          this.clickProc = null;
        });
      } catch {
        this.clickProc = null;
      }
    }
    return { ok: true };
  }

  stop() {
    if (!this.active) return null;
    this.active = false;
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    if (this.clickProc) {
      try { this.clickProc.kill(); } catch { /* ignore */ }
      this.clickProc = null;
    }
    return {
      captureWidth: this.captureSize?.width || 1920,
      captureHeight: this.captureSize?.height || 1080,
      sampleRateHz: 60,
      points: this.points,
      clicks: this.clicks,
      keystrokes: [],
    };
  }
}

module.exports = { CursorTracker };
