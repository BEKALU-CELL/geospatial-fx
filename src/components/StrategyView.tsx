import React, { useMemo, useState } from 'react';
import { Check, Trash2 } from 'lucide-react';
import type { MacroBiasSummary, TradeLogEntry } from '../types/gold.ts';

interface StrategyViewProps {
  summary: MacroBiasSummary;
  latestGcfPrice: number | null;
  trades: TradeLogEntry[];
  onAddTrade: (trade: TradeLogEntry) => void;
  onUpdateOutcome: (id: string, outcome: TradeLogEntry['outcome']) => void;
  onDeleteTrade: (id: string) => void;
}

const CHECKLIST_ITEMS = [
  { id: 'macro', label: 'Weekly macro gold-bias score verified before chart session', autoFromBias: true },
  { id: 'toi', label: 'Active Time of Interest (TOI) window (London / NY Killzone)' },
  { id: 'poi', label: '1H Point of Interest (POI) mitigated cleanly' },
  { id: 'htf', label: '1H market structure remains intact with macro direction' },
  { id: 'sweep', label: '5M liquidity sweep & CHoCH confirmation printed' },
  { id: 'risk', label: 'Fixed risk defined and R:R ratio at least 1:2.0' },
];

export const StrategyView: React.FC<StrategyViewProps> = ({
  summary,
  latestGcfPrice,
  trades,
  onAddTrade,
  onUpdateOutcome,
  onDeleteTrade,
}) => {
  const [checked, setChecked] = useState<Record<string, boolean>>({
    macro: true,
    toi: false,
    poi: false,
    htf: false,
    sweep: false,
    risk: false,
  });

  const defaultDirection: 'Long' | 'Short' =
    summary.regime === 'Bearish' ? 'Short' : 'Long';

  const baseEntry = latestGcfPrice ? Number(latestGcfPrice.toFixed(2)) : 2920;
  const [pair, setPair] = useState('XAU/USD');
  const [direction, setDirection] = useState<'Long' | 'Short'>(defaultDirection);
  const [session, setSession] = useState<TradeLogEntry['session']>('New York AM');
  const [entry, setEntry] = useState<string>(String(baseEntry));
  const [stop, setStop] = useState<string>(
    String(Number((defaultDirection === 'Long' ? baseEntry - 12 : baseEntry + 12).toFixed(2)))
  );
  const [target, setTarget] = useState<string>(
    String(Number((defaultDirection === 'Long' ? baseEntry + 30 : baseEntry - 30).toFixed(2)))
  );
  const [poiNotes, setPoiNotes] = useState('');

  const numericEntry = Number(entry) || 0;
  const numericStop = Number(stop) || 0;
  const numericTarget = Number(target) || 0;

  const calculatedRr = useMemo(() => {
    const risk = Math.abs(numericEntry - numericStop);
    const reward = Math.abs(numericTarget - numericEntry);
    if (risk <= 0 || reward <= 0) return 0;
    return reward / risk;
  }, [numericEntry, numericStop, numericTarget]);

  const alignedWithMacro =
    summary.regime === 'Neutral'
      ? true
      : (summary.regime === 'Bullish' && direction === 'Long') ||
        (summary.regime === 'Bearish' && direction === 'Short');

  const readyCount = Object.values(checked).filter(Boolean).length;

  const handleLogTrade = (e: React.FormEvent) => {
    e.preventDefault();
    if (numericEntry <= 0 || calculatedRr <= 0) return;
    const newTrade: TradeLogEntry = {
      id: `t_${Date.now()}`,
      timestamp: new Date().toISOString().slice(0, 16).replace('T', ' '),
      pair: pair.trim() || 'XAU/USD',
      direction,
      macroScoreAtEntry: Number(summary.compositeScore.toFixed(3)),
      macroRegimeAtEntry: summary.regime,
      alignedWithMacro,
      session,
      timeframe: '1H/5M',
      entry: numericEntry,
      stop: numericStop,
      target: numericTarget,
      rr: Number(calculatedRr.toFixed(2)),
      poiNotes: poiNotes.trim() || '1H POI + 5M CHoCH confirmation',
      outcome: 'Open',
    };
    onAddTrade(newTrade);
    setPoiNotes('');
  };

  const stats = useMemo(() => {
    const closed = trades.filter((t) => t.outcome === 'Win' || t.outcome === 'Loss');
    const wins = closed.filter((t) => t.outcome === 'Win').length;
    const aligned = trades.filter((t) => t.alignedWithMacro).length;
    return {
      total: trades.length,
      winRate: closed.length > 0 ? (wins / closed.length) * 100 : 0,
      alignedPct: trades.length > 0 ? (aligned / trades.length) * 100 : 0,
    };
  }, [trades]);

  const regimeColor =
    summary.regime === 'Bullish'
      ? 'text-[#047857]'
      : summary.regime === 'Bearish'
      ? 'text-[#be123c]'
      : 'text-[#b45309]';

  return (
    <div className="space-y-6">
      {/* Macro Bias Execution Directive Banner */}
      <section className="bg-white border border-slate-200 rounded-lg p-5 flex flex-wrap items-center justify-between gap-6">
        <div>
          <div className="text-xs text-slate-500 font-medium">Active Macro Bias Gate (Step 10)</div>
          <div className="mt-1 flex items-baseline gap-3">
            <h1 className="text-2xl font-display font-semibold text-slate-900">
              {summary.allowedDirection}
            </h1>
            <span className={`font-mono text-sm font-semibold tabular-nums ${regimeColor}`}>
              {summary.compositeScore.toFixed(3)} · {summary.regime}
            </span>
          </div>
          <p className="text-xs text-slate-600 mt-1.5 max-w-2xl">
            {summary.regime === 'Bullish'
              ? 'Weekly composite score exceeds 0.60. Filter out counter-trend shorts and execute longs exclusively at validated 1H Points of Interest with 5M confirmation.'
              : summary.regime === 'Bearish'
              ? 'Weekly composite score is below 0.40. Filter out longs and prioritize shorts at validated 1H supply Points of Interest during your TOI session.'
              : 'Weekly composite score sits inside the 0.40–0.60 neutral band. Cut position size or wait for a decisive break above 0.60 or below 0.40 before scaling in.'}
          </p>
        </div>

        <div className="grid grid-cols-3 gap-6 text-right font-mono tabular-nums shrink-0">
          <div>
            <div className="text-[11px] font-sans text-slate-500">Logged Setups</div>
            <div className="text-xl font-semibold text-slate-900">{stats.total}</div>
          </div>
          <div>
            <div className="text-[11px] font-sans text-slate-500">Win Rate</div>
            <div className="text-xl font-semibold text-slate-900">{stats.winRate.toFixed(0)}%</div>
          </div>
          <div>
            <div className="text-[11px] font-sans text-slate-500">Macro Aligned</div>
            <div className="text-xl font-semibold text-slate-900">{stats.alignedPct.toFixed(0)}%</div>
          </div>
        </div>
      </section>

      {/* Split: Checklist + Setup Logger */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* TOI / 1H / 5M Execution Checklist */}
        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-lg p-5">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-base font-display font-semibold text-slate-900">
                1H / 5M TOI Alignment Checklist
              </h2>
              <p className="text-xs text-slate-500">Entry mechanics stay unchanged</p>
            </div>
            <span className="font-mono text-xs font-semibold text-slate-700 tabular-nums">
              {readyCount} / {CHECKLIST_ITEMS.length}
            </span>
          </div>

          <div className="divide-y divide-slate-100">
            {CHECKLIST_ITEMS.map((item) => {
              const isChecked = !!checked[item.id];
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setChecked((prev) => ({ ...prev, [item.id]: !prev[item.id] }))}
                  className="w-full py-3 flex items-start gap-3 text-left cursor-pointer hover:bg-slate-50 px-1 rounded transition-colors"
                >
                  <span
                    className={`mt-0.5 w-4 h-4 rounded-[3px] border flex items-center justify-center shrink-0 transition-colors ${
                      isChecked
                        ? 'bg-slate-900 border-slate-900 text-white'
                        : 'border-slate-300 bg-white'
                    }`}
                  >
                    {isChecked && <Check className="w-3 h-3" />}
                  </span>
                  <span className={`text-xs leading-relaxed ${isChecked ? 'text-slate-900 font-medium' : 'text-slate-600'}`}>
                    {item.label}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Log Setup Form */}
        <form
          onSubmit={handleLogTrade}
          className="lg:col-span-7 bg-white border border-slate-200 rounded-lg p-5 space-y-4"
        >
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-display font-semibold text-slate-900">
                Log Trade Setup (Local Journal)
              </h2>
              <p className="text-xs text-slate-500">Saved automatically in browser storage with macro score snapshot</p>
            </div>
            <span
              className={`text-xs font-medium ${
                alignedWithMacro ? 'text-[#047857]' : 'text-[#be123c]'
              }`}
            >
              {alignedWithMacro ? '✓ Aligned with bias' : '▲ Counter-bias warning'}
            </span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
            <label className="space-y-1">
              <span className="text-slate-500 block">Instrument</span>
              <input
                type="text"
                value={pair}
                onChange={(e) => setPair(e.target.value)}
                className="w-full px-2.5 py-2 border border-slate-200 rounded-md font-mono text-slate-900 focus:outline-none focus:border-amber-600"
              />
            </label>
            <label className="space-y-1">
              <span className="text-slate-500 block">Direction</span>
              <select
                value={direction}
                onChange={(e) => setDirection(e.target.value as 'Long' | 'Short')}
                className="w-full px-2.5 py-2 border border-slate-200 rounded-md bg-white text-slate-900 focus:outline-none focus:border-amber-600"
              >
                <option value="Long">Long</option>
                <option value="Short">Short</option>
              </select>
            </label>
            <label className="space-y-1 col-span-2">
              <span className="text-slate-500 block">TOI Session</span>
              <select
                value={session}
                onChange={(e) => setSession(e.target.value as TradeLogEntry['session'])}
                className="w-full px-2.5 py-2 border border-slate-200 rounded-md bg-white text-slate-900 focus:outline-none focus:border-amber-600"
              >
                <option>London Killzone</option>
                <option>New York AM</option>
                <option>New York PM</option>
                <option>Asia Range</option>
              </select>
            </label>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
            <label className="space-y-1">
              <span className="text-slate-500 block">Entry Price</span>
              <input
                type="number"
                step="0.01"
                value={entry}
                onChange={(e) => setEntry(e.target.value)}
                className="w-full px-2.5 py-2 border border-slate-200 rounded-md font-mono tabular-nums text-slate-900 focus:outline-none focus:border-amber-600"
              />
            </label>
            <label className="space-y-1">
              <span className="text-slate-500 block">Stop Loss</span>
              <input
                type="number"
                step="0.01"
                value={stop}
                onChange={(e) => setStop(e.target.value)}
                className="w-full px-2.5 py-2 border border-slate-200 rounded-md font-mono tabular-nums text-slate-900 focus:outline-none focus:border-amber-600"
              />
            </label>
            <label className="space-y-1">
              <span className="text-slate-500 block">Take Profit</span>
              <input
                type="number"
                step="0.01"
                value={target}
                onChange={(e) => setTarget(e.target.value)}
                className="w-full px-2.5 py-2 border border-slate-200 rounded-md font-mono tabular-nums text-slate-900 focus:outline-none focus:border-amber-600"
              />
            </label>
            <div className="space-y-1">
              <span className="text-slate-500 block">Planned R:R</span>
              <div className="px-2.5 py-2 border border-slate-200 rounded-md bg-slate-50 font-mono tabular-nums font-semibold text-slate-900">
                1 : {calculatedRr.toFixed(2)}
              </div>
            </div>
          </div>

          <label className="block space-y-1 text-xs">
            <span className="text-slate-500 block">POI &amp; 5M Trigger Notes</span>
            <input
              type="text"
              value={poiNotes}
              onChange={(e) => setPoiNotes(e.target.value)}
              placeholder="e.g., 1H demand zone retest, Asian low sweep, 5M BOS"
              className="w-full px-2.5 py-2 border border-slate-200 rounded-md text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-amber-600"
            />
          </label>

          <div className="flex items-center justify-end gap-3 pt-1">
            <button
              type="submit"
              className="px-4 py-2 text-xs font-medium bg-slate-900 text-white rounded-md hover:bg-slate-800 cursor-pointer"
            >
              Log Setup
            </button>
          </div>
        </form>
      </section>

      {/* Trade Journal Table */}
      <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-5 py-3 border-b border-slate-200">
          <h2 className="text-base font-display font-semibold text-slate-900">
            Execution Journal
          </h2>
        </div>
        {trades.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-medium">
                  <th className="py-2.5 px-4">Timestamp</th>
                  <th className="py-2.5 px-3">Pair</th>
                  <th className="py-2.5 px-3">Direction</th>
                  <th className="py-2.5 px-3">Macro Score</th>
                  <th className="py-2.5 px-3">Session</th>
                  <th className="py-2.5 px-3 text-right">Entry / SL / TP</th>
                  <th className="py-2.5 px-3 text-right">R:R</th>
                  <th className="py-2.5 px-3">Outcome</th>
                  <th className="py-2.5 px-4 text-right">Remove</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {trades.map((t) => (
                  <tr key={t.id} className="hover:bg-slate-50">
                    <td className="py-2.5 px-4 font-mono text-slate-500 whitespace-nowrap">
                      {t.timestamp}
                    </td>
                    <td className="py-2.5 px-3 font-mono font-medium text-slate-900">{t.pair}</td>
                    <td
                      className={`py-2.5 px-3 font-medium ${
                        t.direction === 'Long' ? 'text-[#047857]' : 'text-[#be123c]'
                      }`}
                    >
                      {t.direction}
                      {!t.alignedWithMacro && (
                        <span className="ml-1.5 text-[10px] text-[#be123c]">(counter)</span>
                      )}
                    </td>
                    <td className="py-2.5 px-3 font-mono tabular-nums text-slate-700">
                      {t.macroScoreAtEntry.toFixed(3)} · {t.macroRegimeAtEntry}
                    </td>
                    <td className="py-2.5 px-3 text-slate-600 whitespace-nowrap">{t.session}</td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700 whitespace-nowrap">
                      {t.entry} / {t.stop} / {t.target}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-900">
                      1:{t.rr.toFixed(2)}
                    </td>
                    <td className="py-2.5 px-3">
                      <select
                        value={t.outcome}
                        onChange={(e) =>
                          onUpdateOutcome(t.id, e.target.value as TradeLogEntry['outcome'])
                        }
                        className="px-2 py-1 text-xs border border-slate-200 rounded bg-white text-slate-800"
                      >
                        <option value="Open">Open</option>
                        <option value="Win">Win</option>
                        <option value="Loss">Loss</option>
                        <option value="BE">BE</option>
                      </select>
                    </td>
                    <td className="py-2.5 px-4 text-right">
                      <button
                        type="button"
                        onClick={() => onDeleteTrade(t.id)}
                        className="p-1 text-slate-400 hover:text-[#be123c] cursor-pointer"
                        title="Delete trade entry"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="py-10 px-6 text-center text-xs text-slate-500">
            No setups logged yet. Use the form above to record your next macro-aligned 1H/5M gold setup.
          </div>
        )}
      </section>
    </div>
  );
};
