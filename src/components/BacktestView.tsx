import React, { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Scatter,
  ScatterChart,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Download, RefreshCw } from 'lucide-react';
import type {
  BiasRegime,
  MarketApiResponse,
  ScoreWeights,
  WeeklyMarketPoint,
} from '../types/gold.ts';
import { computeBacktestStats, scoreWeeklySeries } from '../utils/scoring.ts';

interface BacktestViewProps {
  market: MarketApiResponse | null;
  loading: boolean;
  weights: ScoreWeights;
  onRefreshMarket: () => Promise<void>;
}

type RangeKey = '1Y' | '2Y' | '3Y';

export const BacktestView: React.FC<BacktestViewProps> = ({
  market,
  loading,
  weights,
  onRefreshMarket,
}) => {
  const [range, setRange] = useState<RangeKey>('3Y');

  const slicedWeeks = useMemo<WeeklyMarketPoint[]>(() => {
    const all = market?.weeks ?? [];
    if (range === '1Y') return all.slice(-52);
    if (range === '2Y') return all.slice(-104);
    return all;
  }, [market, range]);

  const scoredSeries = useMemo(
    () => scoreWeeklySeries(slicedWeeks, weights),
    [slicedWeeks, weights]
  );

  const stats = useMemo(() => computeBacktestStats(scoredSeries), [scoredSeries]);

  const scatterData = useMemo(
    () =>
      scoredSeries
        .filter((w) => w.nextWeekReturnPct !== null)
        .map((w) => ({
          date: w.date,
          score: w.score,
          nextRet: Number((w.nextWeekReturnPct ?? 0).toFixed(2)),
          regime: w.regime,
        })),
    [scoredSeries]
  );

  const regimeBars = useMemo(
    () => [
      {
        regime: 'Bullish (>0.60)',
        avgRet: Number(stats.bullishAvgNextWkPct.toFixed(3)),
        count: stats.bullishWeeks,
        color: '#047857',
      },
      {
        regime: 'Neutral (0.40–0.60)',
        avgRet: Number(stats.neutralAvgNextWkPct.toFixed(3)),
        count: stats.neutralWeeks,
        color: '#b45309',
      },
      {
        regime: 'Bearish (<0.40)',
        avgRet: Number(stats.bearishAvgNextWkPct.toFixed(3)),
        count: stats.bearishWeeks,
        color: '#be123c',
      },
    ],
    [stats]
  );

  const downloadBacktestCsv = () => {
    const headers = [
      'date',
      'gcf_close',
      'weekly_return_pct',
      'next_week_return_pct',
      'bias_score',
      'regime',
      'cb_factor',
      'risk_factor',
      'demand_factor',
      'supply_factor',
    ];
    const rows = scoredSeries.map((r) =>
      [
        r.date,
        r.close,
        r.weeklyReturnPct,
        r.nextWeekReturnPct ?? '',
        r.score,
        r.regime,
        r.centralBankScore,
        r.conflictRiskScore,
        r.asianDemandScore,
        r.supplyDisruptionScore,
      ].join(',')
    );
    const blob = new Blob([[headers.join(','), ...rows].join('\n')], {
      type: 'text/csv;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `aurumgis_gcf_backtest_${range}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const getRegimeColor = (regime: BiasRegime) =>
    regime === 'Bullish' ? '#047857' : regime === 'Bearish' ? '#be123c' : '#d97706';

  return (
    <div className="space-y-6">
      {/* Header Toolbar */}
      <section className="bg-white border border-slate-200 rounded-lg p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-display font-semibold text-slate-900">
            GC=F Correlation & Regime Backtest (Step 9)
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            {market?.source === 'yahoo-live'
              ? `Live weekly XAU/USD futures (GC=F) via Yahoo Finance · fetched ${new Date(market.fetchedAt).toLocaleString()}`
              : market?.note || 'Loading weekly GC=F price history...'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-md">
            {(['1Y', '2Y', '3Y'] as const).map((r) => (
              <button
                key={r}
                type="button"
                onClick={() => setRange(r)}
                className={`px-3 py-1 text-xs font-medium rounded whitespace-nowrap cursor-pointer ${
                  range === r
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {r}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={onRefreshMarket}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-slate-200 rounded-md bg-white text-slate-700 hover:bg-slate-50 disabled:opacity-60 cursor-pointer whitespace-nowrap"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh GC=F
          </button>

          <button
            type="button"
            onClick={downloadBacktestCsv}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-slate-900 text-white rounded-md hover:bg-slate-800 cursor-pointer whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            Export CSV
          </button>
        </div>
      </section>

      {/* Stats Strip */}
      <section className="bg-white border border-slate-200 rounded-lg grid grid-cols-2 lg:grid-cols-5 divide-y lg:divide-y-0 lg:divide-x divide-slate-200">
        <div className="px-4 py-4">
          <div className="text-xs text-slate-500">Pearson r (t → t+1)</div>
          <div className="mt-1 text-xl font-mono font-semibold tabular-nums text-slate-900">
            {stats.pearsonR >= 0 ? '+' : ''}
            {stats.pearsonR.toFixed(3)}
          </div>
          <div className="text-[11px] text-slate-500 font-mono tabular-nums">
            n = {stats.count} weeks
          </div>
        </div>
        <div className="px-4 py-4">
          <div className="text-xs text-slate-500">Directional Hit Rate</div>
          <div className="mt-1 text-xl font-mono font-semibold tabular-nums text-slate-900">
            {stats.combinedDirectionalHitPct.toFixed(1)}%
          </div>
          <div className="text-[11px] text-slate-500 font-mono tabular-nums">
            Bull {stats.bullishHitRatePct.toFixed(0)}% · Bear {stats.bearishHitRatePct.toFixed(0)}%
          </div>
        </div>
        <div className="px-4 py-4">
          <div className="text-xs text-slate-500">Avg Next Wk (Bullish)</div>
          <div
            className={`mt-1 text-xl font-mono font-semibold tabular-nums ${
              stats.bullishAvgNextWkPct >= 0 ? 'text-[#047857]' : 'text-[#be123c]'
            }`}
          >
            {stats.bullishAvgNextWkPct >= 0 ? '+' : ''}
            {stats.bullishAvgNextWkPct.toFixed(2)}%
          </div>
          <div className="text-[11px] text-slate-500 font-mono tabular-nums">
            {stats.bullishWeeks} weeks
          </div>
        </div>
        <div className="px-4 py-4">
          <div className="text-xs text-slate-500">Filtered Return</div>
          <div className="mt-1 text-xl font-mono font-semibold tabular-nums text-slate-900">
            {stats.filteredCumReturnPct >= 0 ? '+' : ''}
            {stats.filteredCumReturnPct.toFixed(1)}%
          </div>
          <div className="text-[11px] text-slate-500 font-mono tabular-nums">
            Max DD {stats.filteredMaxDrawdownPct.toFixed(1)}%
          </div>
        </div>
        <div className="px-4 py-4">
          <div className="text-xs text-slate-500">Buy &amp; Hold GC=F</div>
          <div className="mt-1 text-xl font-mono font-semibold tabular-nums text-slate-900">
            {stats.buyHoldCumReturnPct >= 0 ? '+' : ''}
            {stats.buyHoldCumReturnPct.toFixed(1)}%
          </div>
          <div className="text-[11px] text-slate-500 font-mono tabular-nums">
            Max DD {stats.buyHoldMaxDrawdownPct.toFixed(1)}%
          </div>
        </div>
      </section>

      {/* Dual-Axis Price vs Score Chart */}
      <section className="bg-white border border-slate-200 rounded-lg p-5">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
          <div>
            <h2 className="text-base font-display font-semibold text-slate-900">
              Weekly Gold Futures (GC=F) vs Macro Bias Score
            </h2>
            <p className="text-xs text-slate-500">
              Dashed reference lines mark the 0.60 bullish and 0.40 bearish thresholds
            </p>
          </div>
          <div className="flex items-center gap-4 text-xs text-slate-600">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-3 h-0.5 bg-[#0f172a] inline-block" /> GC=F Close ($/oz)
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-3 h-0.5 bg-[#d97706] inline-block" /> Bias Score (0–1)
            </span>
          </div>
        </div>
        <div className="h-80 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={scoredSeries} margin={{ top: 8, right: 12, left: 0, bottom: 8 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
              <XAxis
                dataKey="date"
                tick={{ fontSize: 10, fill: '#64748b' }}
                minTickGap={28}
                axisLine={{ stroke: '#cbd5e1' }}
                tickLine={false}
              />
              <YAxis
                yAxisId="price"
                orientation="left"
                domain={['auto', 'auto']}
                tick={{ fontSize: 11, fill: '#334155' }}
                axisLine={false}
                tickLine={false}
                tickFormatter={(v) => `$${v}`}
              />
              <YAxis
                yAxisId="score"
                orientation="right"
                domain={[0, 1]}
                tick={{ fontSize: 11, fill: '#b45309' }}
                axisLine={false}
                tickLine={false}
              />
              <ReferenceLine yAxisId="score" y={0.6} stroke="#047857" strokeDasharray="4 4" />
              <ReferenceLine yAxisId="score" y={0.4} stroke="#be123c" strokeDasharray="4 4" />
              <Tooltip
                contentStyle={{ fontSize: 12, borderRadius: 6, borderColor: '#e2e8f0' }}
              />
              <Line
                yAxisId="price"
                type="monotone"
                dataKey="close"
                name="GC=F Close ($)"
                stroke="#0f172a"
                strokeWidth={2}
                dot={false}
              />
              <Line
                yAxisId="score"
                type="monotone"
                dataKey="score"
                name="Gold-Bias Score"
                stroke="#d97706"
                strokeWidth={1.6}
                dot={false}
              />
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      </section>

      {/* Scatter + Regime Return Distribution */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-lg p-5">
          <h2 className="text-base font-display font-semibold text-slate-900">
            Score (Week t) vs Next-Week Return (Week t+1)
          </h2>
          <p className="text-xs text-slate-500 mb-4">
            Slope {stats.slope.toFixed(2)}% per +1.00 score · Intercept {stats.intercept.toFixed(2)}%
          </p>
          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <ScatterChart margin={{ top: 8, right: 16, left: 0, bottom: 10 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis
                  type="number"
                  dataKey="score"
                  name="Bias Score"
                  domain={[0.2, 0.9]}
                  tick={{ fontSize: 11, fill: '#475569' }}
                />
                <YAxis
                  type="number"
                  dataKey="nextRet"
                  name="Next Wk Return"
                  unit="%"
                  tick={{ fontSize: 11, fill: '#475569' }}
                />
                <ReferenceLine x={0.6} stroke="#047857" strokeDasharray="3 3" />
                <ReferenceLine x={0.4} stroke="#be123c" strokeDasharray="3 3" />
                <ReferenceLine y={0} stroke="#64748b" />
                <Tooltip
                  cursor={{ strokeDasharray: '3 3' }}
                  formatter={(v, name) => [name === 'Next Wk Return' ? `${v}%` : v, name]}
                  contentStyle={{ fontSize: 12, borderRadius: 6, borderColor: '#e2e8f0' }}
                />
                <Scatter name="Weekly Observations" data={scatterData}>
                  {scatterData.map((entry, idx) => (
                    <Cell key={idx} fill={getRegimeColor(entry.regime)} fillOpacity={0.78} />
                  ))}
                </Scatter>
              </ScatterChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-lg p-5">
          <h2 className="text-base font-display font-semibold text-slate-900">
            Average Next-Week Return by Regime
          </h2>
          <p className="text-xs text-slate-500 mb-4">
            Empirical expectancy before applying 1H/5M TOI entry confirmation
          </p>
          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={regimeBars} margin={{ top: 10, right: 12, left: 0, bottom: 16 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                <XAxis dataKey="regime" tick={{ fontSize: 11, fill: '#475569' }} axisLine={{ stroke: '#cbd5e1' }} tickLine={false} />
                <YAxis tick={{ fontSize: 11, fill: '#475569' }} axisLine={false} tickLine={false} unit="%" />
                <ReferenceLine y={0} stroke="#64748b" />
                <Tooltip
                  formatter={(val) => [`${Number(val) > 0 ? '+' : ''}${val}%`, 'Avg Next-Wk Return']}
                  contentStyle={{ fontSize: 12, borderRadius: 6, borderColor: '#e2e8f0' }}
                />
                <Bar dataKey="avgRet" radius={[3, 3, 0, 0]}>
                  {regimeBars.map((b) => (
                    <Cell key={b.regime} fill={b.color} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </section>
    </div>
  );
};
