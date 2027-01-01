/**
 * Native Desktop UI for Imperial Document & Vision OCR
 * Mounted cleanly into apps/desktop/content-hub.html so Desktop users can
 * drag-and-drop local batches of PDFs/screenshots/flyers using the Desktop Local Offline
 * OCR bridge (with automatic Cloud Vision fallback) and 1-click inject into the composer.
 */
(function initDesktopDocumentVisionOcr() {
  if (typeof window === 'undefined' || !window.document) return;

  function invokeIpc(channel, payload) {
    if (window.electronAPI && typeof window.electronAPI.invoke === 'function') {
      return window.electronAPI.invoke(channel, payload);
    }
    if (typeof window.require === 'function') {
      try {
        const { ipcRenderer } = window.require('electron');
        return ipcRenderer.invoke(channel, payload);
      } catch { /* ignore */ }
    }
    return Promise.resolve({ success: false, error: 'Desktop IPC bridge unavailable' });
  }

  function mountPanel() {
    const container = document.querySelector('.container') || document.body;
    if (!container || document.getElementById('siDesktopOcrPanel')) return;

    const card = document.createElement('section');
    card.id = 'siDesktopOcrPanel';
    card.style.cssText =
      'margin-top:20px;padding:16px;border-radius:12px;border:1px solid rgba(56,189,248,0.35);background:rgba(7,17,36,0.92);color:#f8fafc;';
    card.innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:10px;">
        <div>
          <div style="font-size:11px;font-weight:700;letter-spacing:.08em;color:#38bdf8;text-transform:uppercase;">
            IMPERIAL DOCUMENT &amp; VISION OCR · DESKTOP LOCAL + CLOUD HYBRID
          </div>
          <h3 style="margin:4px 0 0;font-size:16px;color:#fff;">Drop PDFs, Menus, Flyers &amp; Competitor Screenshots</h3>
        </div>
        <span id="siOcrTierBadge" style="font-size:11px;padding:4px 10px;border-radius:999px;background:rgba(56,189,248,0.16);color:#7dd3fc;">
          Checking Engine…
        </span>
      </div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-bottom:10px;">
        <select id="siOcrMode" style="padding:7px 10px;border-radius:8px;background:#0f172a;color:#f8fafc;border:1px solid #334155;">
          <option value="standard">Document &amp; Tables</option>
          <option value="brand_doc">Brand Knowledge Ingest</option>
          <option value="competitor_teardown">Competitor Ad Teardown</option>
          <option value="thumbnail_audit">Thumbnail Text Audit</option>
        </select>
        <input id="siOcrFiles" type="file" multiple accept="image/png,image/jpeg,image/webp,application/pdf,.txt,.md,.csv" style="font-size:12px;color:#cbd5e1;" />
        <button id="siOcrRunBtn" type="button" style="padding:7px 14px;border-radius:8px;border:none;background:#0ea5e9;color:#031525;font-weight:700;cursor:pointer;">
          Scan Local Batch
        </button>
        <button id="siOcrToComposerBtn" type="button" style="padding:7px 12px;border-radius:8px;border:1px solid #334155;background:#1e293b;color:#e2e8f0;cursor:pointer;">
          Send to Post Composer
        </button>
        <button id="siOcrToBrandBtn" type="button" style="padding:7px 12px;border-radius:8px;border:1px solid rgba(16,185,129,0.45);background:rgba(16,185,129,0.15);color:#a7f3d0;cursor:pointer;">
          Push to Brand Brain
        </button>
      </div>
      <div id="siOcrStatus" style="font-size:12px;color:#94a3b8;margin-bottom:8px;">Ready for offline or cloud-hybrid OCR scanning.</div>
      <textarea id="siOcrOutput" rows="5" placeholder="Extracted Markdown, tables, and teardown angles appear here…" style="width:100%;box-sizing:border-box;padding:10px;border-radius:8px;background:#020617;border:1px solid #334155;color:#e2e8f0;font-family:monospace;font-size:12px;"></textarea>
    `;
    container.appendChild(card);

    let lastScanId = null;

    invokeIpc('ocr-engine-status').then((st) => {
      const badge = document.getElementById('siOcrTierBadge');
      if (badge && st && st.success) {
        badge.textContent = st.desktopLocalBridgeReady
          ? 'Desktop Local Offline Ready ($0)'
          : 'Cloud Vision Hybrid Ready';
      }
    }).catch(() => {});

    document.getElementById('siOcrRunBtn').addEventListener('click', async () => {
      const files = Array.from(document.getElementById('siOcrFiles').files || []).slice(0, 12);
      const mode = document.getElementById('siOcrMode').value;
      const statusEl = document.getElementById('siOcrStatus');
      const outEl = document.getElementById('siOcrOutput');
      if (!files.length) {
        statusEl.textContent = 'Select 1–12 image, PDF, or CSV files first.';
        return;
      }
      statusEl.textContent = `Scanning ${files.length} file(s)…`;
      try {
        const items = await Promise.all(
          files.map(
            (f) =>
              new Promise((resolve) => {
                const r = new FileReader();
                r.onload = () => resolve({ fileName: f.name, mimeType: f.type || 'application/octet-stream', fileBase64: String(r.result || '') });
                r.readAsDataURL(f);
              }),
          ),
        );
        const res = await invokeIpc('ocr-batch-scan', { items, mode, preferLocal: true });
        if (!res || !res.success) throw new Error((res && res.error) || 'Batch OCR scan failed');
        const combined = (res.results || [])
          .filter((r) => r.success && r.scan)
          .map((r) => {
            lastScanId = r.scan.id;
            return `=== ${r.scan.fileName} (${r.scan.engineLabel}) ===\n${r.scan.markdown}`;
          })
          .join('\n\n');
        outEl.value = combined;
        statusEl.textContent = `Completed ${res.succeeded}/${res.batchCount} scan(s).`;
      } catch (err) {
        statusEl.textContent = `Error: ${err.message}`;
      }
    });

    document.getElementById('siOcrToComposerBtn').addEventListener('click', () => {
      const text = document.getElementById('siOcrOutput').value.trim();
      const postBox = document.getElementById('postContent');
      if (postBox && text) {
        postBox.value = text.slice(0, 2200);
        document.getElementById('siOcrStatus').textContent = 'Inserted extracted OCR text into Post Composer.';
      }
    });

    document.getElementById('siOcrToBrandBtn').addEventListener('click', async () => {
      const statusEl = document.getElementById('siOcrStatus');
      if (!lastScanId) {
        statusEl.textContent = 'Run a scan first before pushing to Brand Brain.';
        return;
      }
      const res = await invokeIpc('ocr-send-to-brand', { scanId: lastScanId });
      statusEl.textContent = (res && res.message) || (res && res.error) || 'Pushed to Brand Brain.';
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', mountPanel);
  } else {
    mountPanel();
  }
})();
