'use client';

import { useEffect, useState } from 'react';
import { DataPanel } from '@/components/DashboardViz';
import { FALLBACK_PLUGIN_CATALOG, PLUGIN_INSTALL_GUIDES, type PluginCatalogItem } from '@/lib/pluginCatalog';

type PartnerBits = {
  partnerApiKey?: string;
  inboundWebhookUrl?: string | null;
  inboundWebhookSecret?: string;
  apiBase?: string;
};

async function downloadPackage(item: PluginCatalogItem, apiBase: string) {
  const base = typeof window !== 'undefined' ? '' : apiBase;
  const res = await fetch(`${base}${item.downloadPath}`);
  if (!res.ok) throw new Error('Download failed');
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = item.archiveName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

function copyText(value: string) {
  if (!value) return;
  navigator.clipboard?.writeText(value).catch(() => {});
}

export function PluginsHub({ partner, apiBase }: { partner: PartnerBits; apiBase: string }) {
  const [catalog, setCatalog] = useState<PluginCatalogItem[]>(FALLBACK_PLUGIN_CATALOG);
  const [msg, setMsg] = useState('');
  const [openGuide, setOpenGuide] = useState<string | null>(null);

  useEffect(() => {
    const base = typeof window !== 'undefined' ? '' : apiBase;
    fetch(`${base}/api/plugins/catalog`)
      .then((r) => r.json())
      .then((data) => {
        if (Array.isArray(data?.plugins) && data.plugins.length) setCatalog(data.plugins);
      })
      .catch(() => {});
  }, [apiBase]);

  const snippets = [
    { label: 'API base', value: apiBase || 'https://socialimperialism.com' },
    { label: 'Partner API key', value: partner.partnerApiKey || 'Generate a key on Partner & Webhooks' },
    { label: 'Inbound webhook URL', value: partner.inboundWebhookUrl || 'Generate an inbound URL on Partner & Webhooks' },
    { label: 'Webhook secret header', value: partner.inboundWebhookSecret ? `X-SI-Webhook-Secret: ${partner.inboundWebhookSecret}` : 'X-SI-Webhook-Secret' },
    { label: 'Capture endpoint', value: `${apiBase || ''}/api/plugins/capture` },
  ];

  return (
    <>
      <DataPanel title="Plugins & Extensions" live>
        <p className="settings-panel-desc">
          Download installable packages for browsers, WordPress, Shopify, and automation tools. Each package uses the official Social Imperialism logo.
        </p>
        {msg && <p className="settings-panel-desc">{msg}</p>}
        <div className="plugin-hub-grid">
          {catalog.map((item) => (
            <article key={item.slug} className="plugin-hub-card">
              <header>
                <img src="/logo.png" alt="Social Imperialism" />
                <div>
                  <h3>{item.name}</h3>
                  <div className="plugin-hub-meta">
                    <span className="badge">v{item.version}</span>
                    <span className="api-pill ok">{item.kind}</span>
                  </div>
                </div>
              </header>
              <p>{item.description}</p>
              {item.browsers && <p>{item.browsers.join(' · ')}</p>}
              <div className="plugin-hub-actions">
                <button
                  type="button"
                  className="btn primary"
                  onClick={async () => {
                    try {
                      await downloadPackage(item, apiBase);
                      setMsg(`Downloaded ${item.archiveName}`);
                    } catch {
                      setMsg('Download failed — confirm the API is running.');
                    }
                  }}
                >
                  Download {item.archiveName.endsWith('.zip') ? '.zip' : 'file'}
                </button>
                <button type="button" className="btn" onClick={() => setOpenGuide(openGuide === item.slug ? null : item.slug)}>
                  {openGuide === item.slug ? 'Hide guide' : 'Install guide'}
                </button>
              </div>
              {openGuide === item.slug && (
                <ol className="plugin-hub-steps">
                  {(PLUGIN_INSTALL_GUIDES[item.slug] || []).map((step) => <li key={step}>{step}</li>)}
                </ol>
              )}
            </article>
          ))}
        </div>
      </DataPanel>

      <DataPanel title="Copyable connection snippets" live>
        <p className="settings-panel-desc">Paste these into the extension Options page, WordPress settings, Shopify forwarder, or automation templates.</p>
        {snippets.map((row) => (
          <div key={row.label} className="partner-endpoint-row" style={{ gridTemplateColumns: '160px 1fr auto' }}>
            <span className="partner-method">{row.label}</span>
            <code>{row.value}</code>
            <button type="button" className="btn" style={{ fontSize: '0.72rem' }} onClick={() => { copyText(row.value); setMsg(`Copied ${row.label}`); }}>Copy</button>
          </div>
        ))}
        <pre className="partner-code-sample">{`curl -X POST ${apiBase}/api/plugins/capture \\
  -H "X-SI-API-Key: si_live_..." \\
  -H "Content-Type: application/json" \\
  -d '{"url":"https://x.com/example/status/1","platform":"twitter","caption":"Captured post","destination":"library"}'`}</pre>
      </DataPanel>
    </>
  );
}
