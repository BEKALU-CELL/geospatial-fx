import type {
  BacktestStats,
  BiasRegime,
  CountryGoldData,
  CountryScored,
  MacroBiasSummary,
  ScoreWeights,
  WeeklyMarketPoint,
} from '../types/gold.ts';

function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(1, value));
}

export function classifyRegime(score: number): BiasRegime {
  if (score > 0.6) return 'Bullish';
  if (score < 0.4) return 'Bearish';
  return 'Neutral';
}

export function normalizeWeights(weights: ScoreWeights): ScoreWeights {
  const sum =
    Math.max(0, weights.centralBank) +
    Math.max(0, weights.conflictRisk) +
    Math.max(0, weights.asianDemand) +
    Math.max(0, weights.supplyDisruption);
  if (sum <= 0) {
    return { centralBank: 0.3, conflictRisk: 0.3, asianDemand: 0.2, supplyDisruption: 0.2 };
  }
  return {
    centralBank: Math.max(0, weights.centralBank) / sum,
    conflictRisk: Math.max(0, weights.conflictRisk) / sum,
    asianDemand: Math.max(0, weights.asianDemand) / sum,
    supplyDisruption: Math.max(0, weights.supplyDisruption) / sum,
  };
}

export function scoreCountries(
  countries: CountryGoldData[],
  weights: ScoreWeights
): CountryScored[] {
  const w = normalizeWeights(weights);
  const maxProd = Math.max(...countries.map((c) => c.goldProductionTonnes), 1);
  const maxDemand = Math.max(...countries.map((c) => c.wgcDemandTonnesQ), 1);
  const maxCb = Math.max(...countries.map((c) => Math.max(0, c.centralBankNetTonnesQ)), 1);
  const maxAnomaly = Math.max(...countries.map((c) => Math.abs(c.chirpsAnomalyPct)), 1);

  return countries.map((c) => {
    const wgcQoQPct =
      c.wgcDemandPrevQ > 0
        ? ((c.wgcDemandTonnesQ - c.wgcDemandPrevQ) / c.wgcDemandPrevQ) * 100
        : 0;
    const cbQoQDelta = c.centralBankNetTonnesQ - c.centralBankPrevQ;
    const conflictSpikeRatio =
      c.conflict8WkAvg > 0 ? c.weeklyConflictEvents / c.conflict8WkAvg : 1;
    const isConflictSpike = conflictSpikeRatio >= 1.25 && c.weeklyConflictEvents >= 12;

    const normSupply = clamp01(c.goldProductionTonnes / maxProd);
    const normDemand = clamp01(
      (c.wgcDemandTonnesQ / maxDemand) * 0.65 +
        clamp01((wgcQoQPct + 10) / 35) * 0.35
    );
    const normCbBuying = clamp01(
      Math.max(0, c.centralBankNetTonnesQ) / maxCb * 0.75 +
        clamp01((cbQoQDelta + 5) / 25) * 0.25
    );
    // Risk combines spike ratio vs 8-week average and absolute intensity
    const normRisk = clamp01(
      clamp01((conflictSpikeRatio - 0.85) / 0.8) * 0.65 +
        clamp01(Math.log10(Math.max(1, c.weeklyConflictEvents)) / 2.3) * 0.35
    );
    // Hazard is driven by absolute rainfall anomaly (drought OR extreme flood) weighted by mine share
    const normHazard = clamp01(Math.abs(c.chirpsAnomalyPct) / maxAnomaly);

    // Supply disruption at country level blends physical hazard and conflict on producing nations
    const countrySupplyDisruption =
      c.goldProductionTonnes >= 10
        ? clamp01(normHazard * 0.6 + normRisk * 0.4)
        : clamp01(normHazard * 0.25);

    const countryBiasScore = clamp01(
      normCbBuying * w.centralBank +
        normRisk * w.conflictRisk +
        normDemand * w.asianDemand +
        countrySupplyDisruption * w.supplyDisruption
    );

    return {
      ...c,
      wgcQoQPct,
      cbQoQDelta,
      conflictSpikeRatio,
      isConflictSpike,
      normSupply,
      normDemand,
      normRisk,
      normHazard,
      normCbBuying,
      countryBiasScore,
      regime: classifyRegime(countryBiasScore),
    };
  });
}

export function computeMacroSummary(
  scored: CountryScored[],
  weights: ScoreWeights
): MacroBiasSummary {
  const w = normalizeWeights(weights);

  // 1. Central bank buying intensity (sum net Q purchases vs 180t historical benchmark + QoQ acceleration)
  const totalCbQ = scored.reduce((acc, c) => acc + c.centralBankNetTonnesQ, 0);
  const totalCbPrevQ = scored.reduce((acc, c) => acc + c.centralBankPrevQ, 0);
  const cbMomentum = totalCbPrevQ > 0 ? (totalCbQ - totalCbPrevQ) / totalCbPrevQ : 0;
  const centralBank = clamp01((totalCbQ / 280) * 0.72 + clamp01((cbMomentum + 0.1) / 0.6) * 0.28);

  // 2. Conflict risk intensity (weighted by spike ratio across monitored nations)
  const weightedRisk =
    scored.reduce((acc, c) => acc + c.normRisk * (1 + c.weeklyConflictEvents / 40), 0) /
    Math.max(1, scored.reduce((acc, c) => acc + (1 + c.weeklyConflictEvents / 40), 0));
  const conflictSpikesCount = scored.filter((c) => c.isConflictSpike).length;
  const conflictRisk = clamp01(weightedRisk * 0.75 + Math.min(1, conflictSpikesCount / 14) * 0.25);

  // 3. Asian demand hub momentum (China, India, IDN, THA, VNM, JPN, KOR)
  const asianHubs = scored.filter((c) => c.isAsianDemandHub);
  const totalAsianQ = asianHubs.reduce((acc, c) => acc + c.wgcDemandTonnesQ, 0);
  const totalAsianPrevQ = asianHubs.reduce((acc, c) => acc + c.wgcDemandPrevQ, 0);
  const asianQoQ = totalAsianPrevQ > 0 ? (totalAsianQ - totalAsianPrevQ) / totalAsianPrevQ : 0;
  const asianDemand = clamp01((totalAsianQ / 780) * 0.55 + clamp01((asianQoQ + 0.1) / 0.35) * 0.45);

  // 4. Supply disruption weighted by USGS gold production tonnes
  const producers = scored.filter((c) => c.goldProductionTonnes > 0);
  const totalProd = producers.reduce((acc, c) => acc + c.goldProductionTonnes, 0);
  const weightedHazard =
    producers.reduce((acc, c) => acc + c.normHazard * c.goldProductionTonnes, 0) /
    Math.max(1, totalProd);
  const droughtBasinsCount = scored.filter(
    (c) => c.goldProductionTonnes >= 20 && Math.abs(c.chirpsAnomalyPct) >= 30
  ).length;
  const supplyDisruption = clamp01(
    weightedHazard * 0.75 + Math.min(1, droughtBasinsCount / 12) * 0.25
  );

  const compositeScore = clamp01(
    centralBank * w.centralBank +
      conflictRisk * w.conflictRisk +
      asianDemand * w.asianDemand +
      supplyDisruption * w.supplyDisruption
  );
  const regime = classifyRegime(compositeScore);
  const allowedDirection =
    regime === 'Bullish'
      ? 'Longs Only at POI'
      : regime === 'Bearish'
      ? 'Shorts Only at POI'
      : 'Selective / Reduced Size';

  return {
    compositeScore,
    regime,
    allowedDirection,
    indicators: {
      centralBank,
      conflictRisk,
      asianDemand,
      supplyDisruption,
    },
    normalizedWeights: w,
    conflictSpikesCount,
    droughtBasinsCount,
    totalProductionSampleTonnes: totalProd,
    totalCentralBankNetQ: totalCbQ,
    totalAsianDemandQ: totalAsianQ,
  };
}

export function scoreWeeklySeries(
  weeks: WeeklyMarketPoint[],
  weights: ScoreWeights
): Array<WeeklyMarketPoint & { score: number; regime: BiasRegime }> {
  const w = normalizeWeights(weights);
  return weeks.map((wk) => {
    const score = clamp01(
      wk.centralBankScore * w.centralBank +
        wk.conflictRiskScore * w.conflictRisk +
        wk.asianDemandScore * w.asianDemand +
        wk.supplyDisruptionScore * w.supplyDisruption
    );
    return {
      ...wk,
      score: Number(score.toFixed(4)),
      regime: classifyRegime(score),
    };
  });
}

export function computeBacktestStats(
  scoredWeeks: Array<WeeklyMarketPoint & { score: number; regime: BiasRegime }>
): BacktestStats {
  const pairs = scoredWeeks.filter((w) => w.nextWeekReturnPct !== null);
  const n = pairs.length;
  if (n < 3) {
    return {
      count: n,
      pearsonR: 0,
      slope: 0,
      intercept: 0,
      bullishWeeks: 0,
      neutralWeeks: 0,
      bearishWeeks: 0,
      bullishAvgNextWkPct: 0,
      neutralAvgNextWkPct: 0,
      bearishAvgNextWkPct: 0,
      bullishHitRatePct: 0,
      bearishHitRatePct: 0,
      combinedDirectionalHitPct: 0,
      filteredCumReturnPct: 0,
      buyHoldCumReturnPct: 0,
      filteredMaxDrawdownPct: 0,
      buyHoldMaxDrawdownPct: 0,
    };
  }

  const xs = pairs.map((p) => p.score);
  const ys = pairs.map((p) => p.nextWeekReturnPct as number);
  const meanX = xs.reduce((a, b) => a + b, 0) / n;
  const meanY = ys.reduce((a, b) => a + b, 0) / n;

  let cov = 0;
  let varX = 0;
  let varY = 0;
  for (let i = 0; i < n; i++) {
    const dx = xs[i] - meanX;
    const dy = ys[i] - meanY;
    cov += dx * dy;
    varX += dx * dx;
    varY += dy * dy;
  }

  const pearsonR = varX > 0 && varY > 0 ? cov / Math.sqrt(varX * varY) : 0;
  const slope = varX > 0 ? cov / varX : 0;
  const intercept = meanY - slope * meanX;

  const bull = pairs.filter((p) => p.regime === 'Bullish');
  const neut = pairs.filter((p) => p.regime === 'Neutral');
  const bear = pairs.filter((p) => p.regime === 'Bearish');

  const avg = (arr: typeof pairs) =>
    arr.length > 0
      ? arr.reduce((a, p) => a + (p.nextWeekReturnPct as number), 0) / arr.length
      : 0;

  const bullHits = bull.filter((p) => (p.nextWeekReturnPct as number) > 0).length;
  const bearHits = bear.filter((p) => (p.nextWeekReturnPct as number) < 0).length;
  const directionalTotal = bull.length + bear.length;

  // Simulated equity curve: Buy-and-Hold vs Macro-Bias Filtered (Long on Bull, Flat on Neutral, Short on Bear)
  let eqBh = 1;
  let peakBh = 1;
  let maxDdBh = 0;

  let eqFilt = 1;
  let peakFilt = 1;
  let maxDdFilt = 0;

  for (const p of pairs) {
    const r = (p.nextWeekReturnPct as number) / 100;
    eqBh *= 1 + r;
    if (eqBh > peakBh) peakBh = eqBh;
    const ddBh = (peakBh - eqBh) / peakBh;
    if (ddBh > maxDdBh) maxDdBh = ddBh;

    const dir = p.regime === 'Bullish' ? 1 : p.regime === 'Bearish' ? -1 : 0.25;
    eqFilt *= 1 + r * dir;
    if (eqFilt > peakFilt) peakFilt = eqFilt;
    const ddFilt = (peakFilt - eqFilt) / peakFilt;
    if (ddFilt > maxDdFilt) maxDdFilt = ddFilt;
  }

  return {
    count: n,
    pearsonR,
    slope,
    intercept,
    bullishWeeks: bull.length,
    neutralWeeks: neut.length,
    bearishWeeks: bear.length,
    bullishAvgNextWkPct: avg(bull),
    neutralAvgNextWkPct: avg(neut),
    bearishAvgNextWkPct: avg(bear),
    bullishHitRatePct: bull.length > 0 ? (bullHits / bull.length) * 100 : 0,
    bearishHitRatePct: bear.length > 0 ? (bearHits / bear.length) * 100 : 0,
    combinedDirectionalHitPct:
      directionalTotal > 0 ? ((bullHits + bearHits) / directionalTotal) * 100 : 0,
    filteredCumReturnPct: (eqFilt - 1) * 100,
    buyHoldCumReturnPct: (eqBh - 1) * 100,
    filteredMaxDrawdownPct: -maxDdFilt * 100,
    buyHoldMaxDrawdownPct: -maxDdBh * 100,
  };
}

export function buildQgisStyleQml(): string {
  return `<!DOCTYPE qgis PUBLIC 'http://mrcc.com/qgis.dtd' 'SYSTEM'>
<qgis version="3.34" styleCategories="Symbology">
  <renderer-v2 type="graduatedSymbol" attr="bias_score" symbollevels="0" graduatedMethod="GraduatedColor">
    <ranges>
      <range lower="0.0000" upper="0.4000" symbol="0" label="Bearish (&lt; 0.40)" render="true"/>
      <range lower="0.4000" upper="0.6000" symbol="1" label="Neutral (0.40 - 0.60)" render="true"/>
      <range lower="0.6000" upper="1.0000" symbol="2" label="Bullish (&gt; 0.60)" render="true"/>
    </ranges>
    <symbols>
      <symbol name="0" type="fill" alpha="0.9">
        <layer class="SimpleFill">
          <prop k="color" v="190,18,60,255"/>
          <prop k="outline_color" v="255,255,255,255"/>
          <prop k="outline_width" v="0.25"/>
        </layer>
      </symbol>
      <symbol name="1" type="fill" alpha="0.9">
        <layer class="SimpleFill">
          <prop k="color" v="217,119,6,255"/>
          <prop k="outline_color" v="255,255,255,255"/>
          <prop k="outline_width" v="0.25"/>
        </layer>
      </symbol>
      <symbol name="2" type="fill" alpha="0.9">
        <layer class="SimpleFill">
          <prop k="color" v="4,120,87,255"/>
          <prop k="outline_color" v="255,255,255,255"/>
          <prop k="outline_width" v="0.25"/>
        </layer>
      </symbol>
    </symbols>
  </renderer-v2>
</qgis>`;
}
