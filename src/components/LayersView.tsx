import React, { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { RefreshCw } from 'lucide-react';
import type {
  CountryScored,
  GdeltRiskResponse,
  MineSite,
  MiningBasinHazard,
} from '../types/gold.ts';

interface LayersViewProps {
  countries: CountryScored[];
  mines: MineSite[];
  basins: MiningBasinHazard[];
  onRefreshGdelt: () => Promise<void>;
  gdeltLoading: boolean;
  gdeltStatus: GdeltRiskResponse | null;
}

type LayerTab = 'supply' | 'demand' | 'risk' | 'hazard';

export const LayersView: React.FC<LayersViewProps> = ({
  countries,
  mines,
  basins,
  onRefreshGdelt,
  gdeltLoading,
  gdeltStatus,
}) => {
  const [tab, setTab] = useState<LayerTab>('supply');
  const [mineQuery, setMineQuery] = useState('');

  const topProducers = useMemo(
    () =>
      [...countries]
        .filter((c) => c.goldProductionTonnes > 0)
        .sort((a, b) => b.goldProductionTonnes - a.goldProductionTonnes)
        .slice(0, 12)
        .map((c) => ({
          iso3: c.iso3,
          name: c.name,
          tonnes: c.goldProductionTonnes,
        })),
    [countries]
  );

  const demandChartData = useMemo(
    () =>
      [...countries]
        .filter((c) => c.wgcDemandTonnesQ >= 10 || c.centralBankNetTonnesQ > 0)
        .sort(
          (a, b) =>
            b.wgcDemandTonnesQ +
            b.centralBankNetTonnesQ -
            (a.wgcDemandTonnesQ + a.centralBankNetTonnesQ)
        )
        .slice(0, 10)
        .map((c) => ({
          iso3: c.iso3,
          name: c.name,
          consumerQ: c.wgcDemandTonnesQ,
          centralBankQ: Math.max(0, c.centralBankNetTonnesQ),
          qoqPct: Number(c.wgcQoQPct.toFixed(1)),
        })),
    [countries]
  );

  const riskRows = useMemo(
    () =>
      [...countries]
        .sort((a, b) => b.conflictSpikeRatio - a.conflictSpikeRatio)
        .slice(0, 16),
    [countries]
  );

  const filteredMines = useMemo(() => {
    const q = mineQuery.trim().toLowerCase();
    if (!q) return mines;
    return mines.filter(
      (m) =>
        m.name.toLowerCase().includes(q) ||
        m.country.toLowerCase().includes(q) ||
        m.iso3.toLowerCase().includes(q) ||
        m.operator.toLowerCase().includes(q)
    );
  }, [mines, mineQuery]);

  return (
    <div className="space-y-6">
      {/* Header & Layer Step Selector */}
      <section className="bg-white border border-slate-200 rounded-lg p-5 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-xl font-display font-semibold text-slate-900">
            Geospatial Input Layers
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Inspect Steps 1–6 joined on Natural Earth ISO3 country codes (`EPSG:4326`) across supply, demand, conflict risk, and CHIRPS rainfall anomalies.
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-md overflow-x-auto max-w-full">
          {(
            [
              { id: 'supply', label: '03. Supply (USGS)' },
              { id: 'demand', label: '04. Demand (WGC)' },
              { id: 'risk', label: '05. Risk (ACLED/GDELT)' },
              { id: 'hazard', label: '06. Hazard (CHIRPS)' },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                tab === item.id
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </section>

      {/* Step 1 & 2 Compact Reference Bar */}
      <section className="bg-white border border-slate-200 rounded-lg px-5 py-3.5 flex flex-wrap items-center justify-between gap-4 text-xs">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-slate-600">
          <span className="font-semibold text-slate-900">Steps 1–2 Base Setup</span>
          <span aria-hidden="true" className="text-slate-300">·</span>
          <span className="font-mono">data/ maps/ output/</span>
          <span aria-hidden="true" className="text-slate-300">·</span>
          <span>Natural Earth 110m Admin 0</span>
          <span aria-hidden="true" className="text-slate-300">·</span>
          <span className="font-mono tabular-nums">Join Key: ISO3 · {countries.length} countries mapped</span>
          <span aria-hidden="true" className="text-slate-300">·</span>
          <span className="font-mono">CRS: EPSG:4326</span>
        </div>
        <span className="font-mono text-slate-500">
          pip install geopandas pandas matplotlib rasterio yfinance
        </span>
      </section>

      {/* Active Layer Content */}
      {tab === 'supply' && (
        <div className="space-y-6">
          <section className="bg-white border border-slate-200 rounded-lg p-5">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h2 className="text-base font-display font-semibold text-slate-900">
                  USGS Gold Mine Production by Country (tonnes/year)
                </h2>
                <p className="text-xs text-slate-500">
                  Top 12 global producers from Mineral Commodity Summaries joined to Natural Earth layer
                </p>
              </div>
              <span className="font-mono text-xs text-slate-500 tabular-nums">
                {mines.length} Tier-1 MRDS sites indexed
              </span>
            </div>
            <div className="h-72 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={topProducers} margin={{ top: 8, right: 12, left: 0, bottom: 8 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                  <XAxis dataKey="iso3" tick={{ fontSize: 11, fill: '#475569' }} axisLine={{ stroke: '#cbd5e1' }} tickLine={false} />
                  <YAxis tick={{ fontSize: 11, fill: '#475569' }} axisLine={false} tickLine={false} unit=" t" />
                  <Tooltip
                    formatter={(val) => [`${val} tonnes/yr`, 'Production']}
                    contentStyle={{
                      fontSize: 12,
                      borderRadius: 6,
                      borderColor: '#e2e8f0',
                      boxShadow: '0 2px 6px rgba(15,23,42,0.06)',
                    }}
                  />
                  <Bar dataKey="tonnes" fill="#b45309" radius={[3, 3, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </section>

          <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="px-5 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-display font-semibold text-slate-900">
                  USGS MRDS Site-Level Gold Mines
                </h2>
                <p className="text-xs text-slate-500">
                  Coordinate points plotted directly on the choropleth stage
                </p>
              </div>
              <input
                type="text"
                value={mineQuery}
                onChange={(e) => setMineQuery(e.target.value)}
                placeholder="Filter mine, operator, ISO3..."
                className="px-3 py-1.5 text-xs border border-slate-200 rounded-md w-56 focus:outline-none focus:border-amber-600"
              />
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-medium">
                    <th className="py-2.5 px-4">Mine Site</th>
                    <th className="py-2.5 px-3">Country</th>
                    <th className="py-2.5 px-3">Operator</th>
                    <th className="py-2.5 px-3">Deposit Type</th>
                    <th className="py-2.5 px-3 text-right">Output (Moz/yr)</th>
                    <th className="py-2.5 px-3 text-right">Grade (g/t)</th>
                    <th className="py-2.5 px-3 text-right">Lat / Lon</th>
                    <th className="py-2.5 px-4 text-right">MRDS ID</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredMines.map((m) => (
                    <tr key={m.id} className="hover:bg-slate-50">
                      <td className="py-2.5 px-4 font-medium text-slate-900">{m.name}</td>
                      <td className="py-2.5 px-3 text-slate-600">
                        {m.country} <span className="font-mono text-slate-400">{m.iso3}</span>
                      </td>
                      <td className="py-2.5 px-3 text-slate-700">{m.operator}</td>
                      <td className="py-2.5 px-3 text-slate-600">{m.depositType}</td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-slate-900">
                        {m.annualMoz.toFixed(2)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700">
                        {m.oreGradeGpt.toFixed(1)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-600">
                        {m.lat.toFixed(2)}, {m.lon.toFixed(2)}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono text-slate-500">{m.mrdsId}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}

      {tab === 'demand' && (
        <div className="space-y-6">
          <section className="bg-white border border-slate-200 rounded-lg p-5">
            <div className="mb-4">
              <h2 className="text-base font-display font-semibold text-slate-900">
                World Gold Council Quarterly Demand & Central Bank Net Purchases
              </h2>
              <p className="text-xs text-slate-500">
                Consumer/bar demand (slate) stacked with central bank net buying (gold amber), tonnes per quarter
              </p>
            </div>
            <div className="h-80 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={demandChartData} margin={{ top: 8, right: 12, left: 0, bottom: 8 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                  <XAxis dataKey="iso3" tick={{ fontSize: 11, fill: '#475569' }} axisLine={{ stroke: '#cbd5e1' }} tickLine={false} />
                  <YAxis tick={{ fontSize: 11, fill: '#475569' }} axisLine={false} tickLine={false} unit=" t" />
                  <Tooltip
                    contentStyle={{
                      fontSize: 12,
                      borderRadius: 6,
                      borderColor: '#e2e8f0',
                    }}
                  />
                  <Bar dataKey="consumerQ" stackId="a" name="WGC Consumer Demand (t)" fill="#334155" />
                  <Bar dataKey="centralBankQ" stackId="a" name="Central Bank Net Buying (t)" fill="#d97706" radius={[3, 3, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </section>

          <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="px-5 py-3 border-b border-slate-200">
              <h2 className="text-base font-display font-semibold text-slate-900">
                Quarter-over-Quarter (QoQ) Change Table
              </h2>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-medium">
                    <th className="py-2.5 px-4">Country</th>
                    <th className="py-2.5 px-3">Hub Type</th>
                    <th className="py-2.5 px-3 text-right">Demand Q (t)</th>
                    <th className="py-2.5 px-3 text-right">Prev Q (t)</th>
                    <th className="py-2.5 px-3 text-right">QoQ Change</th>
                    <th className="py-2.5 px-3 text-right">CB Net Q (t)</th>
                    <th className="py-2.5 px-4 text-right">CB QoQ Δ (t)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {[...countries]
                    .filter((c) => c.wgcDemandTonnesQ >= 6 || c.centralBankNetTonnesQ > 0)
                    .sort((a, b) => b.centralBankNetTonnesQ + b.wgcDemandTonnesQ - (a.centralBankNetTonnesQ + a.wgcDemandTonnesQ))
                    .map((c) => (
                      <tr key={c.iso3} className="hover:bg-slate-50">
                        <td className="py-2.5 px-4 font-medium text-slate-900">
                          {c.name} <span className="font-mono text-slate-400">{c.iso3}</span>
                        </td>
                        <td className="py-2.5 px-3 text-slate-600">
                          {c.isAsianDemandHub ? 'Asian Demand Hub' : c.centralBankNetTonnesQ > 0 ? 'Central Bank Buyer' : 'Regional Market'}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-900">
                          {c.wgcDemandTonnesQ}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-500">
                          {c.wgcDemandPrevQ}
                        </td>
                        <td
                          className={`py-2.5 px-3 text-right font-mono tabular-nums font-medium ${
                            c.wgcQoQPct >= 0 ? 'text-[#047857]' : 'text-[#be123c]'
                          }`}
                        >
                          {c.wgcQoQPct >= 0 ? '+' : ''}
                          {c.wgcQoQPct.toFixed(1)}%
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-amber-800">
                          {c.centralBankNetTonnesQ > 0 ? `+${c.centralBankNetTonnesQ}` : c.centralBankNetTonnesQ}
                        </td>
                        <td
                          className={`py-2.5 px-4 text-right font-mono tabular-nums ${
                            c.cbQoQDelta > 0 ? 'text-[#047857]' : c.cbQoQDelta < 0 ? 'text-[#be123c]' : 'text-slate-400'
                          }`}
                        >
                          {c.cbQoQDelta > 0 ? `+${c.cbQoQDelta}` : c.cbQoQDelta}
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}

      {tab === 'risk' && (
        <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-display font-semibold text-slate-900">
                ACLED / GDELT Conflict Events vs 8-Week Moving Average
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                {gdeltStatus
                  ? `${gdeltStatus.source === 'gdelt-live' ? 'Live GDELT 2.0 feed active' : 'Baseline fallback active'} · ${gdeltStatus.note ?? ''}`
                  : 'Flags countries rising ≥1.25× above their 8-week average with at least 12 weekly events.'}
              </p>
            </div>
            <button
              type="button"
              onClick={onRefreshGdelt}
              disabled={gdeltLoading}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-slate-900 text-white rounded-md hover:bg-slate-800 disabled:opacity-60 cursor-pointer whitespace-nowrap shrink-0"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${gdeltLoading ? 'animate-spin' : ''}`} />
              {gdeltLoading ? 'Querying GDELT...' : 'Fetch Live GDELT'}
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-medium">
                  <th className="py-2.5 px-4">Country</th>
                  <th className="py-2.5 px-3">Region</th>
                  <th className="py-2.5 px-3 text-right">Weekly Events</th>
                  <th className="py-2.5 px-3 text-right">8-Week Avg</th>
                  <th className="py-2.5 px-3 text-right">Spike Ratio</th>
                  <th className="py-2.5 px-3 text-right">USGS Gold (t/yr)</th>
                  <th className="py-2.5 px-4 text-right">Flag</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {riskRows.map((c) => (
                  <tr key={c.iso3} className="hover:bg-slate-50">
                    <td className="py-2.5 px-4 font-medium text-slate-900">
                      {c.name} <span className="font-mono text-slate-400">{c.iso3}</span>
                    </td>
                    <td className="py-2.5 px-3 text-slate-600">{c.region}</td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-900 font-semibold">
                      {c.weeklyConflictEvents}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-500">
                      {c.conflict8WkAvg}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-900">
                      {c.conflictSpikeRatio.toFixed(2)}×
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-600">
                      {c.goldProductionTonnes > 0 ? c.goldProductionTonnes : '—'}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono whitespace-nowrap">
                      {c.isConflictSpike ? (
                        <span className="text-[#be123c] font-semibold">▲ Spike Alert</span>
                      ) : (
                        <span className="text-slate-500">Nominal</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {tab === 'hazard' && (
        <div className="space-y-6">
          <section className="bg-white border border-slate-200 rounded-lg p-5">
            <div className="mb-4">
              <h2 className="text-base font-display font-semibold text-slate-900">
                CHIRPS 30-Day Precipitation Anomaly Inside Major Gold Mining Basins (%)
              </h2>
              <p className="text-xs text-slate-500">
                Negative values indicate drought / water-constraint risk for processing plants; positive extremes indicate flood / pit-dewatering risk.
              </p>
            </div>
            <div className="h-72 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={basins} margin={{ top: 10, right: 16, left: 0, bottom: 20 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                  <XAxis dataKey="iso3" tick={{ fontSize: 11, fill: '#475569' }} axisLine={{ stroke: '#cbd5e1' }} tickLine={false} />
                  <YAxis tick={{ fontSize: 11, fill: '#475569' }} axisLine={false} tickLine={false} unit="%" />
                  <ReferenceLine y={0} stroke="#64748b" />
                  <Tooltip
                    formatter={(val) => [`${Number(val) > 0 ? '+' : ''}${val}%`, 'Rainfall Anomaly']}
                    labelFormatter={(_, payload) => payload?.[0]?.payload?.name ?? ''}
                    contentStyle={{ fontSize: 12, borderRadius: 6, borderColor: '#e2e8f0' }}
                  />
                  <Bar dataKey="anomalyPct" radius={[3, 3, 0, 0]}>
                    {basins.map((b) => (
                      <Cell
                        key={b.id}
                        fill={b.anomalyPct < 0 ? '#b45309' : '#0369a1'}
                      />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </section>

          <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="px-5 py-3 border-b border-slate-200">
              <h2 className="text-base font-display font-semibold text-slate-900">
                Zonal Raster Statistics by Mining Basin
              </h2>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-medium">
                    <th className="py-2.5 px-4">Mining Basin</th>
                    <th className="py-2.5 px-3">Country</th>
                    <th className="py-2.5 px-3 text-right">30d Rain (mm)</th>
                    <th className="py-2.5 px-3 text-right">30yr Mean (mm)</th>
                    <th className="py-2.5 px-3 text-right">Anomaly</th>
                    <th className="py-2.5 px-3 text-right">SPI Index</th>
                    <th className="py-2.5 px-3">Major Mines</th>
                    <th className="py-2.5 px-4 text-right">Severity</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {basins.map((b) => (
                    <tr key={b.id} className="hover:bg-slate-50">
                      <td className="py-2.5 px-4 font-medium text-slate-900">{b.name}</td>
                      <td className="py-2.5 px-3 text-slate-600">
                        {b.country} <span className="font-mono text-slate-400">{b.iso3}</span>
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-800">
                        {b.chirpsRainfallMm30d}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-500">
                        {b.chirpsBaselineMm30d}
                      </td>
                      <td
                        className={`py-2.5 px-3 text-right font-mono tabular-nums font-semibold ${
                          b.anomalyPct < 0 ? 'text-[#b45309]' : 'text-[#0369a1]'
                        }`}
                      >
                        {b.anomalyMm > 0 ? `+${b.anomalyMm}` : b.anomalyMm} mm ({b.anomalyPct > 0 ? '+' : ''}
                        {b.anomalyPct}%)
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700">
                        {b.droughtIndexSPI.toFixed(2)}
                      </td>
                      <td className="py-2.5 px-3 text-slate-600">
                        {b.majorMinesAffected.join(', ')}
                      </td>
                      <td
                        className={`py-2.5 px-4 text-right font-medium whitespace-nowrap ${
                          b.severity === 'Severe Drought'
                            ? 'text-[#be123c]'
                            : b.severity === 'Moderate Drought'
                            ? 'text-[#b45309]'
                            : b.severity === 'Wet / Flood Risk'
                            ? 'text-[#0369a1]'
                            : 'text-[#047857]'
                        }`}
                      >
                        {b.severity}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}
    </div>
  );
};
