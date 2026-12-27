import React, { useMemo, useState } from 'react';
import { Check, Copy, Download, Play } from 'lucide-react';
import { FASTAPI_SERVER_TEMPLATE, PYTHON_PIPELINE_SCRIPT } from '../data/pythonTemplates.ts';
import type { ScoreWeights } from '../types/gold.ts';

interface ApiCodeViewProps {
  weights: ScoreWeights;
}

interface EndpointDef {
  id: string;
  method: 'GET' | 'POST';
  path: string;
  summary: string;
  body?: string;
}

export const ApiCodeView: React.FC<ApiCodeViewProps> = ({ weights }) => {
  const [subTab, setSubTab] = useState<'tester' | 'python' | 'fastapi' | 'qgis'>('tester');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [responseText, setResponseText] = useState<string>('');
  const [responseMeta, setResponseMeta] = useState<{ status: number; ms: number; path: string } | null>(null);
  const [runningId, setRunningId] = useState<string | null>(null);

  const endpoints = useMemo<EndpointDef[]>(
    () => [
      {
        id: 'score',
        method: 'POST',
        path: '/api/score/compute',
        summary: 'Compute weighted macro gold-bias score, allowed POI direction, and GC=F backtest stats.',
        body: JSON.stringify(
          {
            weights: {
              centralBank: weights.centralBank,
              conflictRisk: weights.conflictRisk,
              asianDemand: weights.asianDemand,
              supplyDisruption: weights.supplyDisruption,
            },
            includeBacktest: true,
          },
          null,
          2
        ),
      },
      {
        id: 'gcf',
        method: 'GET',
        path: '/api/market/gcf',
        summary: 'Fetch 3-year weekly XAU/USD gold futures (GC=F) OHLCV + aligned macro factors.',
      },
      {
        id: 'countries',
        method: 'GET',
        path: `/api/countries?cb=${weights.centralBank}&risk=${weights.conflictRisk}&demand=${weights.asianDemand}&supply=${weights.supplyDisruption}`,
        summary: 'Return full ISO3 joined country layer, USGS MRDS mine points, and CHIRPS basins.',
      },
      {
        id: 'gdelt',
        method: 'GET',
        path: '/api/risk/gdelt',
        summary: 'Query GDELT 2.0 timeline volume for conflict spike ratios vs 8-week average.',
      },
      {
        id: 'fundamentals',
        method: 'GET',
        path: '/api/fundamentals/timeline?hours=24&limit=25',
        summary: 'Source-attributed XAU/USD articles with UTC first-seen timestamps and DST-aware FX session context.',
      },
      {
        id: 'health',
        method: 'GET',
        path: '/api/health',
        summary: 'API status and route index.',
      },
    ],
    [weights]
  );

  const [selectedEndpointId, setSelectedEndpointId] = useState('score');
  const selectedEndpoint = endpoints.find((e) => e.id === selectedEndpointId) || endpoints[0];

  const handleCopy = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 1600);
    } catch {
      // Ignore clipboard permission errors in restricted iframes
    }
  };

  const runEndpoint = async (ep: EndpointDef) => {
    setSelectedEndpointId(ep.id);
    setRunningId(ep.id);
    const t0 = performance.now();
    try {
      const resp = await fetch(ep.path, {
        method: ep.method,
        headers: ep.method === 'POST' ? { 'Content-Type': 'application/json' } : undefined,
        body: ep.method === 'POST' ? ep.body : undefined,
      });
      const json = await resp.json();
      const ms = Math.round(performance.now() - t0);
      setResponseMeta({ status: resp.status, ms, path: ep.path });
      setResponseText(JSON.stringify(json, null, 2));
    } catch (err) {
      setResponseMeta({ status: 0, ms: Math.round(performance.now() - t0), path: ep.path });
      setResponseText(JSON.stringify({ error: err instanceof Error ? err.message : 'Request failed' }, null, 2));
    } finally {
      setRunningId(null);
    }
  };

  const weightQuery = `cb=${weights.centralBank}&risk=${weights.conflictRisk}&demand=${weights.asianDemand}&supply=${weights.supplyDisruption}`;

  const curlSnippet =
    selectedEndpoint.method === 'POST'
      ? `curl -X POST "${window.location.origin}${selectedEndpoint.path}" \\\n  -H "Content-Type: application/json" \\\n  -d '${(selectedEndpoint.body ?? '{}').replace(/\n\s*/g, ' ')}'`
      : `curl "${window.location.origin}${selectedEndpoint.path}"`;

  return (
    <div className="space-y-6">
      {/* Header */}
      <section className="bg-white border border-slate-200 rounded-lg p-5 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-xl font-display font-semibold text-slate-900">
            REST API, Python Pipeline &amp; QGIS Exports
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Test live JSON endpoints, download the GeoPandas / rasterio / yfinance script, and export QGIS-ready geospatial files.
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-md overflow-x-auto max-w-full">
          {(
            [
              { id: 'tester', label: 'Live API Tester' },
              { id: 'python', label: 'Python Pipeline' },
              { id: 'fastapi', label: 'FastAPI Server' },
              { id: 'qgis', label: 'QGIS Exports' },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setSubTab(item.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                subTab === item.id
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </section>

      {subTab === 'tester' && (
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Endpoint list */}
          <div className="lg:col-span-5 bg-white border border-slate-200 rounded-lg divide-y divide-slate-100 overflow-hidden">
            {endpoints.map((ep) => {
              const active = ep.id === selectedEndpointId;
              return (
                <div
                  key={ep.id}
                  onClick={() => setSelectedEndpointId(ep.id)}
                  className={`p-4 cursor-pointer transition-colors ${
                    active ? 'bg-amber-50/60' : 'hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="font-mono text-xs font-semibold text-slate-900 truncate">
                      <span
                        className={`mr-2 ${
                          ep.method === 'POST' ? 'text-[#b45309]' : 'text-[#047857]'
                        }`}
                      >
                        {ep.method}
                      </span>
                      {ep.path.split('?')[0]}
                    </div>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        void runEndpoint(ep);
                      }}
                      disabled={runningId === ep.id}
                      className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium bg-slate-900 text-white rounded hover:bg-slate-800 disabled:opacity-60 cursor-pointer shrink-0"
                    >
                      <Play className="w-3 h-3" />
                      {runningId === ep.id ? 'Running' : 'Send'}
                    </button>
                  </div>
                  <p className="text-xs text-slate-500 mt-1.5 leading-relaxed">{ep.summary}</p>
                </div>
              );
            })}
          </div>

          {/* Request & Response inspector */}
          <div className="lg:col-span-7 space-y-4">
            <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
              <div className="px-4 py-2.5 border-b border-slate-200 flex items-center justify-between">
                <span className="text-xs font-medium text-slate-700">cURL Example</span>
                <button
                  type="button"
                  onClick={() => handleCopy('curl', curlSnippet)}
                  className="inline-flex items-center gap-1 text-xs text-slate-600 hover:text-slate-900 cursor-pointer"
                >
                  {copiedId === 'curl' ? <Check className="w-3.5 h-3.5 text-[#047857]" /> : <Copy className="w-3.5 h-3.5" />}
                  {copiedId === 'curl' ? 'Copied' : 'Copy'}
                </button>
              </div>
              <pre className="p-4 text-[11px] font-mono text-slate-800 bg-slate-50 overflow-x-auto leading-relaxed">
                {curlSnippet}
              </pre>
            </div>

            <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
              <div className="px-4 py-2.5 border-b border-slate-200 flex items-center justify-between">
                <div className="text-xs font-medium text-slate-700">
                  Response Payload
                  {responseMeta && (
                    <span className="ml-2 font-mono text-[11px] text-slate-500 tabular-nums">
                      HTTP {responseMeta.status} · {responseMeta.ms} ms
                    </span>
                  )}
                </div>
                {responseText && (
                  <button
                    type="button"
                    onClick={() => handleCopy('resp', responseText)}
                    className="inline-flex items-center gap-1 text-xs text-slate-600 hover:text-slate-900 cursor-pointer"
                  >
                    {copiedId === 'resp' ? <Check className="w-3.5 h-3.5 text-[#047857]" /> : <Copy className="w-3.5 h-3.5" />}
                    {copiedId === 'resp' ? 'Copied' : 'Copy JSON'}
                  </button>
                )}
              </div>
              <pre className="p-4 text-[11px] font-mono text-slate-800 bg-slate-50 max-h-[420px] overflow-auto leading-relaxed">
                {responseText || 'Click "Send" on any endpoint on the left to inspect its live JSON response.'}
              </pre>
            </div>
          </div>
        </section>
      )}

      {subTab === 'python' && (
        <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-display font-semibold text-slate-900">
                gold_macro_pipeline.py
              </h2>
              <p className="text-xs text-slate-500">
                Complete Steps 1–9 script using geopandas, pandas, matplotlib, rasterio, and yfinance
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => handleCopy('py', PYTHON_PIPELINE_SCRIPT)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-slate-200 rounded-md bg-white text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                {copiedId === 'py' ? <Check className="w-3.5 h-3.5 text-[#047857]" /> : <Copy className="w-3.5 h-3.5" />}
                {copiedId === 'py' ? 'Copied' : 'Copy Script'}
              </button>
              <a
                href="/api/export/python-pipeline"
                download="gold_macro_pipeline.py"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-slate-900 text-white rounded-md hover:bg-slate-800"
              >
                <Download className="w-3.5 h-3.5" />
                Download .py
              </a>
            </div>
          </div>
          <pre className="p-5 text-[11.5px] font-mono text-slate-800 bg-slate-50 max-h-[600px] overflow-auto leading-relaxed">
            {PYTHON_PIPELINE_SCRIPT}
          </pre>
        </section>
      )}

      {subTab === 'fastapi' && (
        <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-display font-semibold text-slate-900">
                api_server.py (Local FastAPI Service)
              </h2>
              <p className="text-xs text-slate-500">
                Self-host your Python scoring &amp; yfinance pipeline as a local REST API matching these endpoints
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => handleCopy('fastapi', FASTAPI_SERVER_TEMPLATE)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-slate-200 rounded-md bg-white text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                {copiedId === 'fastapi' ? <Check className="w-3.5 h-3.5 text-[#047857]" /> : <Copy className="w-3.5 h-3.5" />}
                {copiedId === 'fastapi' ? 'Copied' : 'Copy Code'}
              </button>
              <a
                href="/api/export/fastapi-template"
                download="api_server.py"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-slate-900 text-white rounded-md hover:bg-slate-800"
              >
                <Download className="w-3.5 h-3.5" />
                Download .py
              </a>
            </div>
          </div>
          <pre className="p-5 text-[11.5px] font-mono text-slate-800 bg-slate-50 max-h-[600px] overflow-auto leading-relaxed">
            {FASTAPI_SERVER_TEMPLATE}
          </pre>
        </section>
      )}

      {subTab === 'qgis' && (
        <section className="grid grid-cols-1 md:grid-cols-3 gap-6">
          <div className="bg-white border border-slate-200 rounded-lg p-5 flex flex-col justify-between gap-4">
            <div>
              <h2 className="text-base font-display font-semibold text-slate-900">
                Joined World GeoJSON
              </h2>
              <p className="text-xs text-slate-600 mt-1.5 leading-relaxed">
                Natural Earth 110m country polygons joined on ISO3 with your current weight settings (`bias_score`, `regime`, USGS, WGC, risk ratio, CHIRPS anomaly). Open directly in QGIS.
              </p>
            </div>
            <a
              href={`/api/export/geojson?${weightQuery}`}
              download="gold_macro_latest.geojson"
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-medium bg-slate-900 text-white rounded-md hover:bg-slate-800"
            >
              <Download className="w-3.5 h-3.5" />
              Download .geojson
            </a>
          </div>

          <div className="bg-white border border-slate-200 rounded-lg p-5 flex flex-col justify-between gap-4">
            <div>
              <h2 className="text-base font-display font-semibold text-slate-900">
                QGIS Symbology (.qml)
              </h2>
              <p className="text-xs text-slate-600 mt-1.5 leading-relaxed">
                Pre-configured graduated color renderer matching the strategy thresholds: Crimson (&lt;0.40 Bearish), Amber (0.40–0.60 Neutral), Emerald (&gt;0.60 Bullish).
              </p>
            </div>
            <a
              href="/api/export/qgis-qml"
              download="gold_bias_style.qml"
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-medium border border-slate-300 text-slate-900 rounded-md hover:bg-slate-50"
            >
              <Download className="w-3.5 h-3.5" />
              Download .qml
            </a>
          </div>

          <div className="bg-white border border-slate-200 rounded-lg p-5 flex flex-col justify-between gap-4">
            <div>
              <h2 className="text-base font-display font-semibold text-slate-900">
                ISO3 Attribute CSV
              </h2>
              <p className="text-xs text-slate-600 mt-1.5 leading-relaxed">
                Flat attribute table of all joined countries, QoQ demand changes, 8-week conflict spike flags, and CHIRPS basin anomalies for pandas or Excel inspection.
              </p>
            </div>
            <a
              href={`/api/export/csv?${weightQuery}`}
              download="gold_macro_iso3_table.csv"
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-medium border border-slate-300 text-slate-900 rounded-md hover:bg-slate-50"
            >
              <Download className="w-3.5 h-3.5" />
              Download .csv
            </a>
          </div>

          <div className="md:col-span-3 bg-white border border-slate-200 rounded-lg p-5">
            <h3 className="text-sm font-display font-semibold text-slate-900">
              Quick QGIS Visual Sanity Check
            </h3>
            <ol className="mt-2 space-y-1.5 text-xs text-slate-600 list-decimal list-inside leading-relaxed">
              <li>Download both <span className="font-mono text-slate-800">gold_macro_latest.geojson</span> and <span className="font-mono text-slate-800">gold_bias_style.qml</span> above.</li>
              <li>Drag <span className="font-mono text-slate-800">gold_macro_latest.geojson</span> into QGIS Desktop (<span className="font-mono">EPSG:4326</span>).</li>
              <li>Open <span className="font-medium text-slate-800">Layer Properties → Symbology → Style → Load Style</span> and pick <span className="font-mono text-slate-800">gold_bias_style.qml</span>.</li>
              <li>Inspect the Attribute Table to verify zero unmatched ISO3 nulls across major gold producers and central bank buyers.</li>
            </ol>
          </div>
        </section>
      )}
    </div>
  );
};
