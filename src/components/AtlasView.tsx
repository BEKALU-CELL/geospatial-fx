import React, { useMemo, useState } from 'react';
import { ArrowUpDown, RotateCcw, Search } from 'lucide-react';
import { WorldChoroplethMap } from './WorldChoroplethMap.tsx';
import type {
  BacktestStats,
  CountryGoldData,
  CountryScored,
  MacroBiasSummary,
  MapLayerKey,
  MineSite,
  MiningBasinHazard,
  ScoreWeights,
} from '../types/gold.ts';

interface AtlasViewProps {
  scoredCountries: CountryScored[];
  summary: MacroBiasSummary;
  mines: MineSite[];
  basins: MiningBasinHazard[];
  weights: ScoreWeights;
  onWeightsChange: (next: ScoreWeights) => void;
  onResetWeights: () => void;
  latestGcfPrice: number | null;
  latestGcfWeeklyPct: number | null;
  gcfSource: 'yahoo-live' | 'reference-fallback' | null;
  backtestStats: BacktestStats;
  onUpdateCountryOverride: (iso3: string, patch: Partial<CountryGoldData>) => void;
  onClearCountryOverrides: () => void;
  hasOverrides: boolean;
}

type TableFilter = 'all' | 'producers' | 'cb' | 'spike' | 'hazard';
type SortKey =
  | 'countryBiasScore'
  | 'goldProductionTonnes'
  | 'wgcDemandTonnesQ'
  | 'centralBankNetTonnesQ'
  | 'conflictSpikeRatio'
  | 'chirpsAnomalyPct';

export const AtlasView: React.FC<AtlasViewProps> = ({
  scoredCountries,
  summary,
  mines,
  basins,
  weights,
  onWeightsChange,
  onResetWeights,
  latestGcfPrice,
  latestGcfWeeklyPct,
  gcfSource,
  backtestStats,
  onUpdateCountryOverride,
  onClearCountryOverrides,
  hasOverrides,
}) => {
  const [activeLayer, setActiveLayer] = useState<MapLayerKey>('bias');
  const [showMines, setShowMines] = useState(true);
  const [selectedIso3, setSelectedIso3] = useState('CHN');
  const [railTab, setRailTab] = useState<'weights' | 'country'>('weights');
  const [tableSearch, setTableSearch] = useState('');
  const [tableFilter, setTableFilter] = useState<TableFilter>('all');
  const [sortKey, setSortKey] = useState<SortKey>('countryBiasScore');
  const [sortDir, setSortDir] = useState<'desc' | 'asc'>('desc');

  const selectedCountry = useMemo(
    () => scoredCountries.find((c) => c.iso3 === selectedIso3) || scoredCountries[0],
    [scoredCountries, selectedIso3]
  );

  const selectedMines = useMemo(
    () => mines.filter((m) => m.iso3 === selectedCountry?.iso3),
    [mines, selectedCountry]
  );

  const handleSelectIso3 = (iso3: string) => {
    setSelectedIso3(iso3);
    setRailTab('country');
  };

  const handleSort = (key: SortKey) => {
    if (sortKey === key) {
      setSortDir((d) => (d === 'desc' ? 'asc' : 'desc'));
    } else {
      setSortKey(key);
      setSortDir('desc');
    }
  };

  const filteredRows = useMemo(() => {
    const q = tableSearch.trim().toLowerCase();
    const list = scoredCountries.filter((c) => {
      if (q && !c.name.toLowerCase().includes(q) && !c.iso3.toLowerCase().includes(q) && !c.region.toLowerCase().includes(q)) {
        return false;
      }
      if (tableFilter === 'producers') return c.goldProductionTonnes >= 30;
      if (tableFilter === 'cb') return c.centralBankNetTonnesQ > 0;
      if (tableFilter === 'spike') return c.isConflictSpike;
      if (tableFilter === 'hazard') return Math.abs(c.chirpsAnomalyPct) >= 25;
      return true;
    });

    return [...list].sort((a, b) => {
      const av = sortKey === 'chirpsAnomalyPct' ? Math.abs(a[sortKey]) : a[sortKey];
      const bv = sortKey === 'chirpsAnomalyPct' ? Math.abs(b[sortKey]) : b[sortKey];
      return sortDir === 'desc' ? bv - av : av - bv;
    });
  }, [scoredCountries, tableSearch, tableFilter, sortKey, sortDir]);

  const regimeTextColor =
    summary.regime === 'Bullish'
      ? 'text-[#047857]'
      : summary.regime === 'Bearish'
      ? 'text-[#be123c]'
      : 'text-[#b45309]';
  const regimeGlyph =
    summary.regime === 'Bullish' ? '▲' : summary.regime === 'Bearish' ? '▼' : '◆';

  const totalWeightInput =
    weights.centralBank + weights.conflictRisk + weights.asianDemand + weights.supplyDisruption;

  return (
    <div className="space-y-6">
      {/* KPI Readout Strip (Single-Elevation, hairline dividers, zero nested cards) */}
      <section className="bg-white border border-slate-200 rounded-lg grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-200">
        <div className="px-5 py-4">
          <div className="text-xs text-slate-500 font-medium">Weekly Gold-Bias Score</div>
          <div className="mt-1.5 flex items-baseline gap-2.5">
            <span className="text-2xl font-mono font-semibold tabular-nums text-slate-900">
              {summary.compositeScore.toFixed(3)}
            </span>
            <span className={`text-xs font-semibold ${regimeTextColor}`}>
              {regimeGlyph} {summary.regime}
            </span>
          </div>
          <div className="mt-1 text-xs text-slate-500 tabular-nums">
            Threshold: &gt;0.60 Bull · &lt;0.40 Bear
          </div>
        </div>

        <div className="px-5 py-4">
          <div className="text-xs text-slate-500 font-medium">XAU/USD Futures (GC=F)</div>
          <div className="mt-1.5 flex items-baseline gap-2.5">
            <span className="text-2xl font-mono font-semibold tabular-nums text-slate-900">
              {latestGcfPrice !== null ? `$${latestGcfPrice.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : '—'}
            </span>
            {latestGcfWeeklyPct !== null && (
              <span
                className={`text-xs font-mono font-medium tabular-nums ${
                  latestGcfWeeklyPct >= 0 ? 'text-[#047857]' : 'text-[#be123c]'
                }`}
              >
                {latestGcfWeeklyPct >= 0 ? '+' : ''}
                {latestGcfWeeklyPct.toFixed(2)}% wk
              </span>
            )}
          </div>
          <div className="mt-1 text-xs text-slate-500">
            {gcfSource === 'yahoo-live'
              ? 'Live Yahoo Finance weekly close'
              : gcfSource === 'reference-fallback'
              ? 'Reference 3-year weekly series'
              : 'Loading weekly series'}
          </div>
        </div>

        <div className="px-5 py-4">
          <div className="text-xs text-slate-500 font-medium">Next-Week Correlation (r)</div>
          <div className="mt-1.5 flex items-baseline gap-2.5">
            <span className="text-2xl font-mono font-semibold tabular-nums text-slate-900">
              {backtestStats.pearsonR >= 0 ? '+' : ''}
              {backtestStats.pearsonR.toFixed(3)}
            </span>
            <span className="text-xs font-mono text-slate-600 tabular-nums">
              {backtestStats.combinedDirectionalHitPct.toFixed(1)}% hit
            </span>
          </div>
          <div className="mt-1 text-xs text-slate-500 tabular-nums">
            {backtestStats.count} weekly observations tested
          </div>
        </div>

        <div className="px-5 py-4">
          <div className="text-xs text-slate-500 font-medium">Strategy Filter (Step 10)</div>
          <div className="mt-1.5 text-lg font-display font-semibold text-slate-900 leading-tight">
            {summary.allowedDirection}
          </div>
          <div className="mt-1 text-xs text-slate-500 tabular-nums">
            {summary.conflictSpikesCount} risk spikes · {summary.droughtBasinsCount} hazard zones
          </div>
        </div>
      </section>

      {/* Main Asymmetric Split Console: Map Stage + Right Inspector Rail */}
      <section className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <div className="xl:col-span-8 min-w-0">
          <WorldChoroplethMap
            countries={scoredCountries}
            mines={mines}
            basins={basins}
            activeLayer={activeLayer}
            onLayerChange={setActiveLayer}
            selectedIso3={selectedIso3}
            onSelectIso3={handleSelectIso3}
            showMines={showMines}
            onToggleMines={() => setShowMines((v) => !v)}
          />
        </div>

        {/* Right Rail: Score Weights & Country Inspector */}
        <aside className="xl:col-span-4 bg-white border border-slate-200 rounded-lg overflow-hidden flex flex-col">
          <div className="px-4 pt-3 pb-2 border-b border-slate-200 flex items-center justify-between gap-2">
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-md">
              <button
                type="button"
                onClick={() => setRailTab('weights')}
                className={`px-3 py-1 text-xs font-medium rounded whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                  railTab === 'weights'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Score Weights
              </button>
              <button
                type="button"
                onClick={() => setRailTab('country')}
                className={`px-3 py-1 text-xs font-medium rounded whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                  railTab === 'country'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Country ({selectedCountry?.iso3})
              </button>
            </div>

            {railTab === 'weights' ? (
              <button
                type="button"
                onClick={onResetWeights}
                className="inline-flex items-center gap-1 text-xs text-slate-500 hover:text-slate-900 cursor-pointer whitespace-nowrap shrink-0"
              >
                <RotateCcw className="w-3 h-3" />
                Reset
              </button>
            ) : (
              hasOverrides && (
                <button
                  type="button"
                  onClick={onClearCountryOverrides}
                  className="text-xs text-amber-700 hover:text-amber-900 cursor-pointer whitespace-nowrap shrink-0"
                >
                  Reset edits
                </button>
              )
            )}
          </div>

          {railTab === 'weights' ? (
            <div className="p-4 space-y-5">
              {/* Visual Gauge Bar */}
              <div>
                <div className="flex items-center justify-between text-xs mb-1.5">
                  <span className="font-medium text-slate-700">Composite Score Scale (0–1)</span>
                  <span className={`font-mono font-semibold tabular-nums ${regimeTextColor}`}>
                    {summary.compositeScore.toFixed(3)} · {summary.regime}
                  </span>
                </div>
                <div className="relative h-3 rounded-sm bg-gradient-to-r from-[#be123c] via-[#f59e0b] to-[#047857] overflow-visible">
                  <div
                    className="absolute top-0 bottom-0 w-px bg-white/90"
                    style={{ left: '40%' }}
                    title="0.40 Neutral lower bound"
                  />
                  <div
                    className="absolute top-0 bottom-0 w-px bg-white/90"
                    style={{ left: '60%' }}
                    title="0.60 Bullish threshold"
                  />
                  <div
                    className="absolute -top-1 w-1.5 h-5 bg-slate-900 rounded-[1px] border border-white transition-all duration-150"
                    style={{ left: `calc(${summary.compositeScore * 100}% - 3px)` }}
                  />
                </div>
                <div className="mt-1 flex justify-between font-mono text-[10px] text-slate-500 tabular-nums">
                  <span>0.00 Bear</span>
                  <span>0.40</span>
                  <span>0.60</span>
                  <span>1.00 Bull</span>
                </div>
              </div>

              <div className="h-px bg-slate-200" />

              {/* Weight Sliders */}
              <div className="space-y-4">
                {(
                  [
                    {
                      key: 'centralBank',
                      label: 'Central Bank Buying',
                      indicatorValue: summary.indicators.centralBank,
                      sub: `${summary.totalCentralBankNetQ >= 0 ? '+' : ''}${summary.totalCentralBankNetQ}t net Q`,
                    },
                    {
                      key: 'conflictRisk',
                      label: 'Conflict Risk (ACLED/GDELT)',
                      indicatorValue: summary.indicators.conflictRisk,
                      sub: `${summary.conflictSpikesCount} countries spiking`,
                    },
                    {
                      key: 'asianDemand',
                      label: 'Asian Physical Demand (WGC)',
                      indicatorValue: summary.indicators.asianDemand,
                      sub: `${summary.totalAsianDemandQ}t Q across Asia hubs`,
                    },
                    {
                      key: 'supplyDisruption',
                      label: 'Supply Disruption (CHIRPS)',
                      indicatorValue: summary.indicators.supplyDisruption,
                      sub: `${summary.droughtBasinsCount} stressed mining belts`,
                    },
                  ] as const
                ).map((item) => {
                  const pct = summary.normalizedWeights[item.key] * 100;
                  return (
                    <div key={item.key} className="space-y-1.5">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-medium text-slate-900">{item.label}</span>
                        <span className="font-mono font-semibold text-slate-900 tabular-nums">
                          {pct.toFixed(0)}%
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={60}
                        step={1}
                        value={weights[item.key]}
                        onChange={(e) =>
                          onWeightsChange({
                            ...weights,
                            [item.key]: Number(e.target.value),
                          })
                        }
                        className="precision-slider"
                      />
                      <div className="flex items-center justify-between text-[11px] text-slate-500 font-mono tabular-nums">
                        <span>{item.sub}</span>
                        <span>Score {item.indicatorValue.toFixed(2)}</span>
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="pt-2 border-t border-slate-200 flex items-center justify-between text-xs text-slate-500">
                <span>Raw weight sum</span>
                <span className="font-mono tabular-nums text-slate-700">
                  {totalWeightInput} (auto-normalized to 100%)
                </span>
              </div>
            </div>
          ) : (
            selectedCountry && (
              <div className="p-4 space-y-4">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="text-lg font-display font-semibold text-slate-900 leading-tight">
                      {selectedCountry.name}
                    </h3>
                    <div className="text-xs text-slate-500 mt-0.5">
                      {selectedCountry.iso3} · {selectedCountry.region} · {selectedCountry.miningBasinName}
                    </div>
                  </div>
                  <div className="text-right font-mono tabular-nums">
                    <div className="text-lg font-semibold text-slate-900">
                      {selectedCountry.countryBiasScore.toFixed(3)}
                    </div>
                    <div
                      className={`text-[11px] font-medium ${
                        selectedCountry.regime === 'Bullish'
                          ? 'text-[#047857]'
                          : selectedCountry.regime === 'Bearish'
                          ? 'text-[#be123c]'
                          : 'text-[#b45309]'
                      }`}
                    >
                      {selectedCountry.regime}
                    </div>
                  </div>
                </div>

                {/* Editable Sensitivity Inputs */}
                <div className="border-t border-slate-200 pt-3 grid grid-cols-2 gap-3 text-xs">
                  <label className="space-y-1">
                    <span className="text-slate-500 block">USGS Production (t/yr)</span>
                    <input
                      type="number"
                      min={0}
                      max={600}
                      value={selectedCountry.goldProductionTonnes}
                      onChange={(e) =>
                        onUpdateCountryOverride(selectedCountry.iso3, {
                          goldProductionTonnes: Math.max(0, Number(e.target.value) || 0),
                        })
                      }
                      className="w-full px-2.5 py-1.5 border border-slate-200 rounded-md font-mono tabular-nums text-slate-900 focus:outline-none focus:border-amber-600"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-slate-500 block">CB Net Purchases (t/Q)</span>
                    <input
                      type="number"
                      min={-50}
                      max={150}
                      value={selectedCountry.centralBankNetTonnesQ}
                      onChange={(e) =>
                        onUpdateCountryOverride(selectedCountry.iso3, {
                          centralBankNetTonnesQ: Number(e.target.value) || 0,
                        })
                      }
                      className="w-full px-2.5 py-1.5 border border-slate-200 rounded-md font-mono tabular-nums text-slate-900 focus:outline-none focus:border-amber-600"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-slate-500 block">Weekly Conflict Events</span>
                    <input
                      type="number"
                      min={0}
                      max={400}
                      value={selectedCountry.weeklyConflictEvents}
                      onChange={(e) =>
                        onUpdateCountryOverride(selectedCountry.iso3, {
                          weeklyConflictEvents: Math.max(0, Number(e.target.value) || 0),
                        })
                      }
                      className="w-full px-2.5 py-1.5 border border-slate-200 rounded-md font-mono tabular-nums text-slate-900 focus:outline-none focus:border-amber-600"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-slate-500 block">CHIRPS Anomaly (%)</span>
                    <input
                      type="number"
                      min={-80}
                      max={80}
                      value={selectedCountry.chirpsAnomalyPct}
                      onChange={(e) => {
                        const val = Number(e.target.value) || 0;
                        onUpdateCountryOverride(selectedCountry.iso3, {
                          chirpsAnomalyPct: val,
                          hazardType: val <= -20 ? 'Drought' : val >= 20 ? 'Flood' : 'Nominal',
                        });
                      }}
                      className="w-full px-2.5 py-1.5 border border-slate-200 rounded-md font-mono tabular-nums text-slate-900 focus:outline-none focus:border-amber-600"
                    />
                  </label>
                </div>

                {/* Normalized Factor Bars */}
                <div className="border-t border-slate-200 pt-3 space-y-2.5">
                  <div className="text-xs font-medium text-slate-700">Normalized Indicators (0–1)</div>
                  {[
                    { label: 'Central Bank Buying', val: selectedCountry.normCbBuying },
                    { label: 'WGC Demand Momentum', val: selectedCountry.normDemand },
                    { label: 'Conflict Risk Spike', val: selectedCountry.normRisk },
                    { label: 'CHIRPS Rainfall Hazard', val: selectedCountry.normHazard },
                    { label: 'USGS Mine Supply Share', val: selectedCountry.normSupply },
                  ].map((bar) => (
                    <div key={bar.label} className="space-y-1">
                      <div className="flex justify-between text-[11px] font-mono tabular-nums text-slate-600">
                        <span className="font-sans text-slate-700">{bar.label}</span>
                        <span>{bar.val.toFixed(2)}</span>
                      </div>
                      <div className="h-1.5 bg-slate-100 rounded-full overflow-hidden">
                        <div
                          className="h-full bg-amber-600 rounded-full transition-all duration-150"
                          style={{ width: `${Math.round(bar.val * 100)}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>

                {/* Site-level Mines in Selected Country */}
                <div className="border-t border-slate-200 pt-3">
                  <div className="text-xs font-medium text-slate-700 mb-2">
                    USGS MRDS Mine Sites ({selectedMines.length})
                  </div>
                  {selectedMines.length > 0 ? (
                    <div className="space-y-1.5">
                      {selectedMines.map((m) => (
                        <div
                          key={m.id}
                          className="flex items-center justify-between text-xs py-1 border-b border-slate-100 last:border-b-0"
                        >
                          <div>
                            <div className="font-medium text-slate-900">{m.name}</div>
                            <div className="text-[11px] text-slate-500">
                              {m.operator} · {m.depositType}
                            </div>
                          </div>
                          <div className="text-right font-mono tabular-nums text-[11px] text-slate-700">
                            <div>{m.annualMoz.toFixed(2)} Moz</div>
                            <div className="text-slate-500">{m.oreGradeGpt} g/t</div>
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="text-xs text-slate-500">
                      No Tier-1 MRDS gold mine markers mapped in {selectedCountry.name}.
                    </p>
                  )}
                </div>
              </div>
            )
          )}
        </aside>
      </section>

      {/* Joined ISO3 Country Table */}
      <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-display font-semibold text-slate-900">
              ISO3 Joined Geospatial Layer
            </h2>
            <p className="text-xs text-slate-500">
              Natural Earth join across USGS supply, WGC demand, ACLED/GDELT risk, and CHIRPS basin anomaly
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="Search country or ISO3"
                value={tableSearch}
                onChange={(e) => setTableSearch(e.target.value)}
                className="pl-8 pr-3 py-1.5 text-xs border border-slate-200 rounded-md bg-white text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-amber-600 w-48"
              />
            </div>

            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-md">
              {(
                [
                  { id: 'all', label: 'All' },
                  { id: 'producers', label: 'Producers' },
                  { id: 'cb', label: 'CB Buyers' },
                  { id: 'spike', label: 'Risk Spike' },
                  { id: 'hazard', label: 'Hazard' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setTableFilter(tab.id)}
                  className={`px-2.5 py-1 text-xs font-medium rounded whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                    tableFilter === tab.id
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-slate-600 font-medium">
                <th className="py-2.5 px-4 whitespace-nowrap">Country</th>
                <th className="py-2.5 px-3 whitespace-nowrap">ISO3</th>
                <th className="py-2.5 px-3 text-right whitespace-nowrap">
                  <button
                    type="button"
                    onClick={() => handleSort('goldProductionTonnes')}
                    className="inline-flex items-center gap-1 hover:text-slate-900 cursor-pointer"
                  >
                    USGS (t/yr)
                    <ArrowUpDown className="w-3 h-3" />
                  </button>
                </th>
                <th className="py-2.5 px-3 text-right whitespace-nowrap">
                  <button
                    type="button"
                    onClick={() => handleSort('wgcDemandTonnesQ')}
                    className="inline-flex items-center gap-1 hover:text-slate-900 cursor-pointer"
                  >
                    WGC Q (t)
                    <ArrowUpDown className="w-3 h-3" />
                  </button>
                </th>
                <th className="py-2.5 px-3 text-right whitespace-nowrap">
                  <button
                    type="button"
                    onClick={() => handleSort('centralBankNetTonnesQ')}
                    className="inline-flex items-center gap-1 hover:text-slate-900 cursor-pointer"
                  >
                    CB Net (t)
                    <ArrowUpDown className="w-3 h-3" />
                  </button>
                </th>
                <th className="py-2.5 px-3 text-right whitespace-nowrap">
                  <button
                    type="button"
                    onClick={() => handleSort('conflictSpikeRatio')}
                    className="inline-flex items-center gap-1 hover:text-slate-900 cursor-pointer"
                  >
                    Risk vs 8wk
                    <ArrowUpDown className="w-3 h-3" />
                  </button>
                </th>
                <th className="py-2.5 px-3 text-right whitespace-nowrap">
                  <button
                    type="button"
                    onClick={() => handleSort('chirpsAnomalyPct')}
                    className="inline-flex items-center gap-1 hover:text-slate-900 cursor-pointer"
                  >
                    CHIRPS Anom
                    <ArrowUpDown className="w-3 h-3" />
                  </button>
                </th>
                <th className="py-2.5 px-4 text-right whitespace-nowrap">
                  <button
                    type="button"
                    onClick={() => handleSort('countryBiasScore')}
                    className="inline-flex items-center gap-1 hover:text-slate-900 cursor-pointer"
                  >
                    Bias Score
                    <ArrowUpDown className="w-3 h-3" />
                  </button>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredRows.map((row) => {
                const isSelected = row.iso3 === selectedIso3;
                return (
                  <tr
                    key={row.iso3}
                    onClick={() => handleSelectIso3(row.iso3)}
                    className={`cursor-pointer transition-colors ${
                      isSelected ? 'bg-amber-50/70' : 'hover:bg-slate-50'
                    }`}
                  >
                    <td className="py-2.5 px-4 font-medium text-slate-900 whitespace-nowrap">
                      {row.name}
                      <span className="ml-2 text-[11px] font-normal text-slate-400">
                        {row.region}
                      </span>
                    </td>
                    <td className="py-2.5 px-3 font-mono text-slate-600">{row.iso3}</td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-800">
                      {row.goldProductionTonnes > 0 ? row.goldProductionTonnes : '—'}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-800">
                      {row.wgcDemandTonnesQ}
                      <span
                        className={`ml-1.5 text-[10px] ${
                          row.wgcQoQPct >= 0 ? 'text-[#047857]' : 'text-[#be123c]'
                        }`}
                      >
                        {row.wgcQoQPct >= 0 ? '+' : ''}
                        {row.wgcQoQPct.toFixed(0)}%
                      </span>
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-800">
                      {row.centralBankNetTonnesQ !== 0 ? (
                        <span className={row.centralBankNetTonnesQ > 0 ? 'text-[#047857] font-medium' : 'text-[#be123c]'}>
                          {row.centralBankNetTonnesQ > 0 ? '+' : ''}
                          {row.centralBankNetTonnesQ}
                        </span>
                      ) : (
                        '—'
                      )}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                      <span className={row.isConflictSpike ? 'text-[#be123c] font-semibold' : 'text-slate-700'}>
                        {row.conflictSpikeRatio.toFixed(2)}x
                        {row.isConflictSpike ? ' ▲' : ''}
                      </span>
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                      <span
                        className={
                          row.hazardType === 'Drought'
                            ? 'text-[#b45309]'
                            : row.hazardType === 'Flood'
                            ? 'text-[#0369a1]'
                            : 'text-slate-600'
                        }
                      >
                        {row.chirpsAnomalyPct > 0 ? '+' : ''}
                        {row.chirpsAnomalyPct}% · {row.hazardType}
                      </span>
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums whitespace-nowrap">
                      <span className="font-semibold text-slate-900 mr-2">
                        {row.countryBiasScore.toFixed(3)}
                      </span>
                      <span
                        className={
                          row.regime === 'Bullish'
                            ? 'text-[#047857]'
                            : row.regime === 'Bearish'
                            ? 'text-[#be123c]'
                            : 'text-[#b45309]'
                        }
                      >
                        {row.regime}
                      </span>
                    </td>
                  </tr>
                );
              })}
              {filteredRows.length === 0 && (
                <tr>
                  <td colSpan={8} className="py-8 text-center text-slate-500">
                    No countries match your current search or filter.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};
