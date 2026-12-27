export type BiasRegime = 'Bullish' | 'Neutral' | 'Bearish';

export type MapLayerKey = 'bias' | 'supply' | 'demand' | 'risk' | 'hazard';

export interface ScoreWeights {
  centralBank: number; // Default 30
  conflictRisk: number; // Default 30
  asianDemand: number; // Default 20
  supplyDisruption: number; // Default 20
}

export interface CountryGoldData {
  iso3: string;
  name: string;
  region: string;
  // Step 3: Supply layer (USGS Mineral Commodity Summaries)
  goldProductionTonnes: number; // Annual tonnes mined
  globalSharePct: number;
  // Step 4: Demand layer (World Gold Council quarterly)
  wgcDemandTonnesQ: number; // Consumer/total quarterly demand (tonnes)
  wgcDemandPrevQ: number; // Previous quarter (tonnes)
  centralBankNetTonnesQ: number; // Quarterly central bank net purchases (tonnes, negative = net seller)
  centralBankPrevQ: number;
  isAsianDemandHub: boolean;
  // Step 5: Risk layer (ACLED / GDELT)
  weeklyConflictEvents: number;
  conflict8WkAvg: number;
  conflictSource: 'baseline' | 'gdelt-live';
  // Step 6: Hazard layer (CHIRPS rainfall/drought anomaly inside mining regions)
  chirpsAnomalyMm: number; // mm vs 30-year baseline (negative = drought, positive = flood)
  chirpsAnomalyPct: number; // % vs 30-year baseline
  miningBasinName: string;
  hazardType: 'Drought' | 'Flood' | 'Nominal';
}

export interface MineSite {
  id: string;
  name: string;
  iso3: string;
  country: string;
  operator: string;
  lat: number;
  lon: number;
  annualMoz: number; // Million troy oz / yr
  depositType: string;
  oreGradeGpt: number; // grams per tonne
  basin: string;
  mrdsId: string;
}

export interface MiningBasinHazard {
  id: string;
  name: string;
  iso3: string;
  country: string;
  lat: number;
  lon: number;
  radiusKm: number;
  chirpsRainfallMm30d: number;
  chirpsBaselineMm30d: number;
  anomalyMm: number;
  anomalyPct: number;
  droughtIndexSPI: number; // Standardized Precipitation Index (-3 to +3)
  severity: 'Severe Drought' | 'Moderate Drought' | 'Nominal' | 'Wet / Flood Risk';
  majorMinesAffected: string[];
  disruptionImpactScore: number; // 0 to 1
}

export interface CountryScored extends CountryGoldData {
  wgcQoQPct: number;
  cbQoQDelta: number;
  conflictSpikeRatio: number;
  isConflictSpike: boolean;
  // Normalized 0-1 indicators for country-level choropleth
  normSupply: number;
  normDemand: number;
  normRisk: number;
  normHazard: number;
  normCbBuying: number;
  countryBiasScore: number; // 0-1
  regime: BiasRegime;
}

export interface MacroBiasSummary {
  compositeScore: number;
  regime: BiasRegime;
  allowedDirection: 'Longs Only at POI' | 'Selective / Reduced Size' | 'Shorts Only at POI';
  indicators: {
    centralBank: number;
    conflictRisk: number;
    asianDemand: number;
    supplyDisruption: number;
  };
  normalizedWeights: {
    centralBank: number;
    conflictRisk: number;
    asianDemand: number;
    supplyDisruption: number;
  };
  conflictSpikesCount: number;
  droughtBasinsCount: number;
  totalProductionSampleTonnes: number;
  totalCentralBankNetQ: number;
  totalAsianDemandQ: number;
}

export interface WeeklyMarketPoint {
  date: string; // YYYY-MM-DD (Monday of week)
  close: number; // GC=F close $/oz
  open: number;
  high: number;
  low: number;
  volume: number;
  weeklyReturnPct: number;
  nextWeekReturnPct: number | null;
  // Underlying weekly macro indicator series (0-1)
  centralBankScore: number;
  conflictRiskScore: number;
  asianDemandScore: number;
  supplyDisruptionScore: number;
}

export interface MarketApiResponse {
  symbol: string;
  currency: string;
  source: 'yahoo-live' | 'reference-fallback';
  fetchedAt: string;
  note?: string;
  weeks: WeeklyMarketPoint[];
}

export interface FxSession {
  id: 'sydney' | 'tokyo' | 'london' | 'new-york';
  name: string;
  timeZone: string;
  localTime: string;
  localHours: string;
}

export interface FxMarketContext {
  status: 'open' | 'closed';
  activeSessions: FxSession[];
}

export interface FundamentalTimelineItem {
  id: string;
  observedAt: string;
  timestampBasis: 'gdelt-first-seen';
  title: string;
  url: string;
  source: {
    name: string;
    url: string;
    provider: 'GDELT DOC 2.0';
  };
  sourceCountry?: string;
  market: FxMarketContext;
}

export interface FundamentalTimelineResponse {
  instrument: { symbol: 'XAU/USD'; name: string };
  fetchedAt: string;
  windowHours: number;
  query: string;
  timestampBasis: string;
  calendar: {
    id: string;
    description: string;
    week: string;
    sessions: Array<{
      id: string;
      name: string;
      timeZone: string;
      localHours: string;
    }>;
  };
  sources: string[];
  items: FundamentalTimelineItem[];
}

export interface BacktestStats {
  count: number;
  pearsonR: number;
  slope: number;
  intercept: number;
  bullishWeeks: number;
  neutralWeeks: number;
  bearishWeeks: number;
  bullishAvgNextWkPct: number;
  neutralAvgNextWkPct: number;
  bearishAvgNextWkPct: number;
  bullishHitRatePct: number;
  bearishHitRatePct: number;
  combinedDirectionalHitPct: number;
  filteredCumReturnPct: number;
  buyHoldCumReturnPct: number;
  filteredMaxDrawdownPct: number;
  buyHoldMaxDrawdownPct: number;
}

export interface TradeLogEntry {
  id: string;
  timestamp: string;
  pair: string;
  direction: 'Long' | 'Short';
  macroScoreAtEntry: number;
  macroRegimeAtEntry: BiasRegime;
  alignedWithMacro: boolean;
  session: 'London Killzone' | 'New York AM' | 'New York PM' | 'Asia Range';
  timeframe: '1H/5M';
  entry: number;
  stop: number;
  target: number;
  rr: number;
  poiNotes: string;
  outcome: 'Open' | 'Win' | 'Loss' | 'BE';
}

export interface GdeltRiskResponse {
  source: 'gdelt-live' | 'baseline-fallback';
  fetchedAt: string;
  note?: string;
  countries: Array<{
    iso3: string;
    query: string;
    weeklyEvents: number;
    conflict8WkAvg: number;
    spikeRatio: number;
  }>;
}
