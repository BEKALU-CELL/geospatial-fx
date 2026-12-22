/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Download } from 'lucide-react';
import { AtlasView } from './components/AtlasView.tsx';
import { LayersView } from './components/LayersView.tsx';
import { BacktestView } from './components/BacktestView.tsx';
import { StrategyView } from './components/StrategyView.tsx';
import { ApiCodeView } from './components/ApiCodeView.tsx';
import {
  CHIRPS_BASIN_HAZARDS,
  COUNTRY_GOLD_DATA,
  DEFAULT_WEIGHTS,
  USGS_MRDS_MINES,
} from './data/goldData.ts';
import {
  computeBacktestStats,
  computeMacroSummary,
  scoreCountries,
  scoreWeeklySeries,
} from './utils/scoring.ts';
import type {
  CountryGoldData,
  GdeltRiskResponse,
  MarketApiResponse,
  ScoreWeights,
  TradeLogEntry,
} from './types/gold.ts';

type NavView = 'atlas' | 'layers' | 'backtest' | 'strategy' | 'api';

const STORAGE_WEIGHTS_KEY = 'aurumgis_weights_v1';
const STORAGE_OVERRIDES_KEY = 'aurumgis_country_overrides_v1';
const STORAGE_TRADES_KEY = 'aurumgis_trades_v1';

function readJsonStorage<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

export default function App() {
  const [view, setView] = useState<NavView>('atlas');
  const [weights, setWeights] = useState<ScoreWeights>(() =>
    readJsonStorage<ScoreWeights>(STORAGE_WEIGHTS_KEY, DEFAULT_WEIGHTS)
  );
  const [overrides, setOverrides] = useState<Record<string, Partial<CountryGoldData>>>(() =>
    readJsonStorage<Record<string, Partial<CountryGoldData>>>(STORAGE_OVERRIDES_KEY, {})
  );
  const [trades, setTrades] = useState<TradeLogEntry[]>(() =>
    readJsonStorage<TradeLogEntry[]>(STORAGE_TRADES_KEY, [])
  );

  const [market, setMarket] = useState<MarketApiResponse | null>(null);
  const [marketLoading, setMarketLoading] = useState(false);
  const [gdeltStatus, setGdeltStatus] = useState<GdeltRiskResponse | null>(null);
  const [gdeltLoading, setGdeltLoading] = useState(false);

  // Persist user configurations locally
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_WEIGHTS_KEY, JSON.stringify(weights));
    } catch {
      // Ignore quota errors
    }
  }, [weights]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_OVERRIDES_KEY, JSON.stringify(overrides));
    } catch {
      // Ignore quota errors
    }
  }, [overrides]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_TRADES_KEY, JSON.stringify(trades));
    } catch {
      // Ignore quota errors
    }
  }, [trades]);

  const fetchMarket = useCallback(async (forceRefresh = false) => {
    setMarketLoading(true);
    try {
      const resp = await fetch(`/api/market/gcf${forceRefresh ? '?refresh=1' : ''}`);
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      const data = (await resp.json()) as MarketApiResponse;
      setMarket(data);
    } catch (err) {
      console.error('Failed to fetch GC=F market data:', err);
    } finally {
      setMarketLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchMarket(false);
  }, [fetchMarket]);

  const handleRefreshGdelt = useCallback(async () => {
    setGdeltLoading(true);
    try {
      const resp = await fetch('/api/risk/gdelt');
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      const data = (await resp.json()) as GdeltRiskResponse;
      setGdeltStatus(data);
      setOverrides((prev) => {
        const next = { ...prev };
        for (const row of data.countries) {
          next[row.iso3] = {
            ...next[row.iso3],
            weeklyConflictEvents: row.weeklyEvents,
            conflict8WkAvg: row.conflict8WkAvg,
            conflictSource: data.source === 'gdelt-live' ? 'gdelt-live' : 'baseline',
          };
        }
        return next;
      });
    } catch (err) {
      console.error('GDELT refresh error:', err);
    } finally {
      setGdeltLoading(false);
    }
  }, []);

  const effectiveCountries = useMemo<CountryGoldData[]>(
    () =>
      COUNTRY_GOLD_DATA.map((c) => {
        const patch = overrides[c.iso3];
        return patch ? { ...c, ...patch, iso3: c.iso3 } : c;
      }),
    [overrides]
  );

  const scoredCountries = useMemo(
    () => scoreCountries(effectiveCountries, weights),
    [effectiveCountries, weights]
  );

  const summary = useMemo(
    () => computeMacroSummary(scoredCountries, weights),
    [scoredCountries, weights]
  );

  const scoredWeeklySeries = useMemo(
    () => scoreWeeklySeries(market?.weeks ?? [], weights),
    [market, weights]
  );

  const backtestStats = useMemo(
    () => computeBacktestStats(scoredWeeklySeries),
    [scoredWeeklySeries]
  );

  const latestBar = market?.weeks?.length ? market.weeks[market.weeks.length - 1] : null;

  const handleUpdateCountryOverride = (iso3: string, patch: Partial<CountryGoldData>) => {
    setOverrides((prev) => ({
      ...prev,
      [iso3]: {
        ...prev[iso3],
        ...patch,
      },
    }));
  };

  const exportGeoJsonHref = `/api/export/geojson?cb=${weights.centralBank}&risk=${weights.conflictRisk}&demand=${weights.asianDemand}&supply=${weights.supplyDisruption}`;

  const navItems: Array<{ id: NavView; label: string }> = [
    { id: 'atlas', label: 'Atlas' },
    { id: 'layers', label: 'Layers' },
    { id: 'backtest', label: 'Backtest' },
    { id: 'strategy', label: 'Strategy' },
    { id: 'api', label: 'API & Code' },
  ];

  return (
    <div className="min-h-screen flex flex-col bg-[#F6F7F8] text-[#0F172A]">
      {/* Strictly 1-row, 3-zone Top Bar Contract */}
      <header className="sticky top-0 z-30 h-14 bg-white border-b border-slate-200">
        <div className="max-w-[1440px] mx-auto h-full px-4 sm:px-6 flex items-center justify-between gap-8">
          {/* Zone 1: Single text element wordmark */}
          <button
            type="button"
            onClick={() => setView('atlas')}
            className="font-display text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 cursor-pointer"
          >
            AurumGIS
          </button>

          {/* Zone 2: 5 concise single-line text navigation links */}
          <nav className="hidden md:flex items-center gap-6 text-sm font-medium h-full">
            {navItems.map((item) => {
              const active = view === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setView(item.id)}
                  className={`h-full inline-flex items-center border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? 'border-amber-700 text-slate-900'
                      : 'border-transparent text-slate-500 hover:text-slate-900'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: 1 primary action */}
          <div className="flex items-center gap-3 shrink-0">
            <a
              href={exportGeoJsonHref}
              download="gold_macro_latest.geojson"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5" />
              Export GeoJSON
            </a>
          </div>
        </div>
      </header>

      {/* Mobile Nav Strip */}
      <nav className="md:hidden bg-white border-b border-slate-200 px-3 py-2 flex items-center gap-2 overflow-x-auto">
        {navItems.map((item) => {
          const active = view === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setView(item.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded whitespace-nowrap shrink-0 cursor-pointer ${
                active ? 'bg-slate-900 text-white' : 'text-slate-600 bg-slate-100'
              }`}
            >
              {item.label}
            </button>
          );
        })}
      </nav>

      {/* Main Content */}
      <main className="flex-1 w-full max-w-[1440px] mx-auto px-4 sm:px-6 py-6">
        {view === 'atlas' && (
          <AtlasView
            scoredCountries={scoredCountries}
            summary={summary}
            mines={USGS_MRDS_MINES}
            basins={CHIRPS_BASIN_HAZARDS}
            weights={weights}
            onWeightsChange={setWeights}
            onResetWeights={() => setWeights(DEFAULT_WEIGHTS)}
            latestGcfPrice={latestBar?.close ?? null}
            latestGcfWeeklyPct={latestBar?.weeklyReturnPct ?? null}
            gcfSource={market?.source ?? null}
            backtestStats={backtestStats}
            onUpdateCountryOverride={handleUpdateCountryOverride}
            onClearCountryOverrides={() => setOverrides({})}
            hasOverrides={Object.keys(overrides).length > 0}
          />
        )}

        {view === 'layers' && (
          <LayersView
            countries={scoredCountries}
            mines={USGS_MRDS_MINES}
            basins={CHIRPS_BASIN_HAZARDS}
            onRefreshGdelt={handleRefreshGdelt}
            gdeltLoading={gdeltLoading}
            gdeltStatus={gdeltStatus}
          />
        )}

        {view === 'backtest' && (
          <BacktestView
            market={market}
            loading={marketLoading}
            weights={weights}
            onRefreshMarket={() => fetchMarket(true)}
          />
        )}

        {view === 'strategy' && (
          <StrategyView
            summary={summary}
            latestGcfPrice={latestBar?.close ?? null}
            trades={trades}
            onAddTrade={(t) => setTrades((prev) => [t, ...prev])}
            onUpdateOutcome={(id, outcome) =>
              setTrades((prev) => prev.map((t) => (t.id === id ? { ...t, outcome } : t)))
            }
            onDeleteTrade={(id) => setTrades((prev) => prev.filter((t) => t.id !== id))}
          />
        )}

        {view === 'api' && <ApiCodeView weights={weights} />}
      </main>

      {/* Quiet Footer */}
      <footer className="border-t border-slate-200 bg-white mt-8">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 py-4 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
          <span>AurumGIS · 10-Step Geospatial Macro Gold-Bias Workbench</span>
          <span>Natural Earth · USGS · World Gold Council · ACLED / GDELT · CHIRPS · GC=F</span>
        </div>
      </footer>
    </div>
  );
}
