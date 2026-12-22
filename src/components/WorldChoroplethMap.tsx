import React, { useMemo, useRef, useState } from 'react';
import { geoNaturalEarth1, geoPath, geoGraticule10 } from 'd3-geo';
import { feature } from 'topojson-client';
import type { Topology, GeometryCollection } from 'topojson-specification';
import countriesAtlas from 'world-atlas/countries-110m.json';
import { Download, RotateCcw, ZoomIn, ZoomOut } from 'lucide-react';
import { ISO_NUMERIC_TO_ISO3 } from '../data/isoMap.ts';
import type {
  CountryScored,
  MapLayerKey,
  MineSite,
  MiningBasinHazard,
} from '../types/gold.ts';

interface WorldChoroplethMapProps {
  countries: CountryScored[];
  mines: MineSite[];
  basins: MiningBasinHazard[];
  activeLayer: MapLayerKey;
  onLayerChange: (layer: MapLayerKey) => void;
  selectedIso3: string;
  onSelectIso3: (iso3: string) => void;
  showMines: boolean;
  onToggleMines: () => void;
}

const WIDTH = 960;
const HEIGHT = 480;

const LAYER_META: Record<
  MapLayerKey,
  {
    label: string;
    subtitle: string;
    legendMin: string;
    legendMid: string;
    legendMax: string;
    gradient: string;
  }
> = {
  bias: {
    label: 'Bias Score',
    subtitle: 'Composite weighted gold-bias score per country (0.00–1.00)',
    legendMin: '0.00 Bearish',
    legendMid: '0.40–0.60 Neutral',
    legendMax: '1.00 Bullish',
    gradient: 'linear-gradient(90deg, #be123c 0%, #f59e0b 50%, #047857 100%)',
  },
  supply: {
    label: 'Supply (USGS)',
    subtitle: 'Annual gold mine production (tonnes/year)',
    legendMin: '0 t',
    legendMid: '190 t',
    legendMax: '380 t',
    gradient: 'linear-gradient(90deg, #fef3c7 0%, #d97706 55%, #78350f 100%)',
  },
  demand: {
    label: 'Demand (WGC)',
    subtitle: 'Quarterly consumer & central bank net demand (tonnes)',
    legendMin: '0 t',
    legendMid: '125 t',
    legendMax: '250+ t',
    gradient: 'linear-gradient(90deg, #e0f2fe 0%, #0284c7 55%, #0c4a6e 100%)',
  },
  risk: {
    label: 'Risk (Conflict)',
    subtitle: 'Weekly conflict events ratio vs 8-week moving average',
    legendMin: '0.8x Calm',
    legendMid: '1.25x Watch',
    legendMax: '1.6x+ Spike',
    gradient: 'linear-gradient(90deg, #f1f5f9 0%, #fb923c 50%, #9f1239 100%)',
  },
  hazard: {
    label: 'Hazard (CHIRPS)',
    subtitle: '30-day rainfall anomaly vs 30-year baseline (drought / flood)',
    legendMin: '-55% Drought',
    legendMid: '0% Nominal',
    legendMax: '+45% Flood',
    gradient: 'linear-gradient(90deg, #b45309 0%, #f8fafc 50%, #0369a1 100%)',
  },
};

function interpolateColor(hexA: string, hexB: string, t: number): string {
  const c = Math.max(0, Math.min(1, t));
  const a = parseInt(hexA.slice(1), 16);
  const b = parseInt(hexB.slice(1), 16);
  const ar = (a >> 16) & 255;
  const ag = (a >> 8) & 255;
  const ab = a & 255;
  const br = (b >> 16) & 255;
  const bg = (b >> 8) & 255;
  const bb = b & 255;
  const r = Math.round(ar + (br - ar) * c);
  const g = Math.round(ag + (bg - ag) * c);
  const bl = Math.round(ab + (bb - ab) * c);
  return `rgb(${r}, ${g}, ${bl})`;
}

function getCountryFill(data: CountryScored | undefined, layer: MapLayerKey): string {
  if (!data) return '#e9edf2';
  switch (layer) {
    case 'bias': {
      const s = data.countryBiasScore;
      if (s <= 0.4) return interpolateColor('#be123c', '#f59e0b', s / 0.4);
      if (s <= 0.6) return interpolateColor('#f59e0b', '#fbbf24', (s - 0.4) / 0.2);
      return interpolateColor('#34d399', '#065f46', (s - 0.6) / 0.4);
    }
    case 'supply': {
      if (data.goldProductionTonnes <= 0) return '#e9edf2';
      const t = Math.pow(data.normSupply, 0.72);
      return t < 0.55
        ? interpolateColor('#fef3c7', '#d97706', t / 0.55)
        : interpolateColor('#d97706', '#78350f', (t - 0.55) / 0.45);
    }
    case 'demand': {
      const total = data.wgcDemandTonnesQ + Math.max(0, data.centralBankNetTonnesQ);
      if (total <= 0) return '#e9edf2';
      const t = Math.min(1, Math.pow(total / 290, 0.68));
      return t < 0.55
        ? interpolateColor('#e0f2fe', '#0284c7', t / 0.55)
        : interpolateColor('#0284c7', '#0c4a6e', (t - 0.55) / 0.45);
    }
    case 'risk': {
      const r = data.conflictSpikeRatio;
      const t = Math.max(0, Math.min(1, (r - 0.85) / 0.75));
      return t < 0.5
        ? interpolateColor('#e2e8f0', '#fb923c', t / 0.5)
        : interpolateColor('#fb923c', '#9f1239', (t - 0.5) / 0.5);
    }
    case 'hazard': {
      const pct = Math.max(-55, Math.min(55, data.chirpsAnomalyPct));
      if (pct < 0) return interpolateColor('#f1f5f9', '#b45309', Math.abs(pct) / 55);
      return interpolateColor('#f1f5f9', '#0369a1', pct / 55);
    }
  }
}

export const WorldChoroplethMap: React.FC<WorldChoroplethMapProps> = ({
  countries,
  mines,
  basins,
  activeLayer,
  onLayerChange,
  selectedIso3,
  onSelectIso3,
  showMines,
  onToggleMines,
}) => {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [dragging, setDragging] = useState(false);
  const dragStartRef = useRef<{ x: number; y: number; px: number; py: number } | null>(null);
  const [hovered, setHovered] = useState<{
    iso3: string;
    name: string;
    x: number;
    y: number;
    data?: CountryScored;
  } | null>(null);
  const [hoveredMine, setHoveredMine] = useState<{
    mine: MineSite;
    x: number;
    y: number;
  } | null>(null);

  const byIso3 = useMemo(() => new Map(countries.map((c) => [c.iso3, c])), [countries]);

  const { features, projection, pathGen, graticulePath } = useMemo(() => {
    const topo = countriesAtlas as unknown as Topology<{
      countries: GeometryCollection<{ name?: string }>;
    }>;
    const fc = feature(topo, topo.objects.countries);
    // Exclude Antarctica (010) for balanced cartographic viewport
    const filtered = fc.features.filter((f) => String(f.id ?? '').padStart(3, '0') !== '010');
    const proj = geoNaturalEarth1().fitExtent(
      [
        [14, 14],
        [WIDTH - 14, HEIGHT - 14],
      ],
      { type: 'FeatureCollection', features: filtered }
    );
    const pg = geoPath(proj);
    const grat = pg(geoGraticule10()) || '';
    return { features: filtered, projection: proj, pathGen: pg, graticulePath: grat };
  }, []);

  const layerInfo = LAYER_META[activeLayer];

  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    if (e.ctrlKey || e.metaKey) {
      e.preventDefault();
      const delta = e.deltaY > 0 ? -0.25 : 0.25;
      setZoom((z) => Math.max(1, Math.min(4.5, Number((z + delta).toFixed(2)))));
    }
  };

  const handlePointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if (zoom <= 1) return;
    setDragging(true);
    dragStartRef.current = { x: e.clientX, y: e.clientY, px: pan.x, py: pan.y };
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!dragging || !dragStartRef.current) return;
    const dx = e.clientX - dragStartRef.current.x;
    const dy = e.clientY - dragStartRef.current.y;
    setPan({ x: dragStartRef.current.px + dx, y: dragStartRef.current.py + dy });
  };

  const handlePointerUp = () => {
    setDragging(false);
    dragStartRef.current = null;
  };

  const resetView = () => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
  };

  const downloadSvg = () => {
    if (!svgRef.current) return;
    const clone = svgRef.current.cloneNode(true) as SVGSVGElement;
    clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
    const serialized = new XMLSerializer().serializeToString(clone);
    const blob = new Blob([serialized], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `aurumgis_${activeLayer}_choropleth.svg`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="bg-white border border-slate-200 rounded-lg overflow-hidden flex flex-col">
      {/* Toolbar */}
      <div className="px-4 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-md overflow-x-auto max-w-full">
          {(Object.keys(LAYER_META) as MapLayerKey[]).map((key) => {
            const active = activeLayer === key;
            return (
              <button
                key={key}
                type="button"
                onClick={() => onLayerChange(key)}
                className={`px-2.5 py-1 text-xs font-medium rounded whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  active
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {LAYER_META[key].label}
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onToggleMines}
            className={`px-2.5 py-1.5 text-xs font-medium border rounded-md whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
              showMines
                ? 'bg-amber-50 border-amber-300 text-amber-900'
                : 'bg-white border-slate-200 text-slate-600 hover:text-slate-900'
            }`}
          >
            {showMines ? 'Hide MRDS Mines' : 'Show MRDS Mines'}
          </button>

          <button
            type="button"
            onClick={downloadSvg}
            title="Save choropleth SVG (Step 8)"
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium border border-slate-200 rounded-md bg-white text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Save SVG
          </button>
        </div>
      </div>

      {/* Interactive Vector Stage */}
      <div
        className="relative bg-[#f8fafc] select-none overflow-hidden"
        onWheel={handleWheel}
        onMouseLeave={() => {
          setHovered(null);
          setHoveredMine(null);
        }}
      >
        <svg
          ref={svgRef}
          viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
          className={`w-full h-auto block ${zoom > 1 ? (dragging ? 'cursor-grabbing' : 'cursor-grab') : 'cursor-crosshair'}`}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          role="img"
          aria-label={`World choropleth map showing ${layerInfo.label}`}
        >
          <rect x={0} y={0} width={WIDTH} height={HEIGHT} fill="#f1f5f9" />
          <g
            transform={`translate(${pan.x}, ${pan.y}) translate(${WIDTH / 2}, ${HEIGHT / 2}) scale(${zoom}) translate(${-WIDTH / 2}, ${-HEIGHT / 2})`}
          >
            {/* Graticule */}
            <path d={graticulePath} fill="none" stroke="#dbe3ec" strokeWidth={0.55 / zoom} />

            {/* Natural Earth 110m Countries joined by ISO3 */}
            {features.map((feat, idx) => {
              const numericId = String(feat.id ?? '').padStart(3, '0');
              const rawName = (feat.properties as { name?: string } | undefined)?.name || `Territory ${idx + 1}`;
              const hasValidId = feat.id !== undefined && feat.id !== null && String(feat.id).trim() !== '';
              const iso3 = hasValidId ? ISO_NUMERIC_TO_ISO3[numericId] || numericId : `UNK-${idx}`;
              const name = rawName;
              const data = hasValidId ? byIso3.get(iso3) : undefined;
              const isSelected = Boolean(data && selectedIso3 === iso3);
              const isHovered = hovered?.iso3 === iso3;
              const d = pathGen(feat);
              if (!d) return null;

              return (
                <path
                  key={`${iso3}-${numericId}-${idx}`}
                  d={d}
                  fill={getCountryFill(data, activeLayer)}
                  stroke={isSelected ? '#0f172a' : isHovered ? '#334155' : '#ffffff'}
                  strokeWidth={(isSelected ? 1.5 : isHovered ? 1.0 : 0.45) / zoom}
                  className="transition-colors duration-150"
                  onClick={() => {
                    if (data) onSelectIso3(iso3);
                  }}
                  onMouseMove={(e) => {
                    const rect = e.currentTarget.ownerSVGElement?.getBoundingClientRect();
                    if (!rect) return;
                    setHoveredMine(null);
                    setHovered({
                      iso3: hasValidId ? iso3 : 'N/A',
                      name: data?.name || name,
                      x: e.clientX - rect.left,
                      y: e.clientY - rect.top,
                      data,
                    });
                  }}
                />
              );
            })}

            {/* CHIRPS Basin Rings when hazard layer is active */}
            {activeLayer === 'hazard' &&
              basins.map((b) => {
                const pt = projection([b.lon, b.lat]);
                if (!pt) return null;
                const isFlood = b.anomalyMm > 0;
                const r = Math.max(6, Math.min(20, Math.abs(b.anomalyPct) * 0.34)) / Math.sqrt(zoom);
                return (
                  <circle
                    key={b.id}
                    cx={pt[0]}
                    cy={pt[1]}
                    r={r}
                    fill={isFlood ? 'rgba(3,105,161,0.22)' : 'rgba(180,83,9,0.24)'}
                    stroke={isFlood ? '#0369a1' : '#b45309'}
                    strokeWidth={1.1 / zoom}
                    className="pointer-events-none"
                  />
                );
              })}

            {/* Step 3: USGS MRDS Site-Level Gold Mines */}
            {showMines &&
              mines.map((mine) => {
                const pt = projection([mine.lon, mine.lat]);
                if (!pt) return null;
                const r = (2.6 + mine.annualMoz * 2.1) / Math.sqrt(zoom);
                return (
                  <circle
                    key={mine.id}
                    cx={pt[0]}
                    cy={pt[1]}
                    r={r}
                    fill="#f59e0b"
                    stroke="#0f172a"
                    strokeWidth={0.85 / zoom}
                    className="cursor-pointer"
                    onClick={(e) => {
                      e.stopPropagation();
                      onSelectIso3(mine.iso3);
                    }}
                    onMouseMove={(e) => {
                      e.stopPropagation();
                      const rect = e.currentTarget.ownerSVGElement?.getBoundingClientRect();
                      if (!rect) return;
                      setHovered(null);
                      setHoveredMine({
                        mine,
                        x: e.clientX - rect.left,
                        y: e.clientY - rect.top,
                      });
                    }}
                  />
                );
              })}
          </g>
        </svg>

        {/* Map Zoom Controls */}
        <div className="absolute right-3 bottom-3 flex items-center gap-1 bg-white/95 border border-slate-200 rounded-md p-1">
          <button
            type="button"
            onClick={() => setZoom((z) => Math.min(4.5, Number((z + 0.5).toFixed(2))))}
            className="p-1 text-slate-600 hover:text-slate-900 cursor-pointer"
            title="Zoom in"
          >
            <ZoomIn className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setZoom((z) => Math.max(1, Number((z - 0.5).toFixed(2))))}
            className="p-1 text-slate-600 hover:text-slate-900 cursor-pointer"
            title="Zoom out"
          >
            <ZoomOut className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={resetView}
            className="p-1 text-slate-600 hover:text-slate-900 cursor-pointer"
            title="Reset map view"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Country Hover Tooltip */}
        {hovered && (
          <div
            className="pointer-events-none absolute z-20 bg-white border border-slate-200 rounded-md px-3 py-2 text-xs shadow-sm max-w-[240px]"
            style={{
              left: Math.min(hovered.x + 14, 680),
              top: Math.max(8, hovered.y - 12),
            }}
          >
            <div className="flex items-center justify-between gap-3 font-medium text-slate-900">
              <span>{hovered.name}</span>
              <span className="font-mono text-[11px] text-slate-500">{hovered.iso3}</span>
            </div>
            {hovered.data ? (
              <div className="mt-1.5 space-y-0.5 text-[11px] font-mono tabular-nums text-slate-600">
                <div className="flex justify-between gap-4">
                  <span>Bias Score</span>
                  <span className="font-semibold text-slate-900">
                    {hovered.data.countryBiasScore.toFixed(3)} · {hovered.data.regime}
                  </span>
                </div>
                <div className="flex justify-between gap-4">
                  <span>USGS Prod</span>
                  <span>{hovered.data.goldProductionTonnes} t/yr</span>
                </div>
                <div className="flex justify-between gap-4">
                  <span>WGC / CB Net</span>
                  <span>
                    {hovered.data.wgcDemandTonnesQ}t / {hovered.data.centralBankNetTonnesQ >= 0 ? '+' : ''}
                    {hovered.data.centralBankNetTonnesQ}t
                  </span>
                </div>
                <div className="flex justify-between gap-4">
                  <span>Risk Ratio</span>
                  <span>
                    {hovered.data.conflictSpikeRatio.toFixed(2)}x{' '}
                    {hovered.data.isConflictSpike ? '▲ Spike' : ''}
                  </span>
                </div>
                <div className="flex justify-between gap-4">
                  <span>CHIRPS Anom</span>
                  <span>
                    {hovered.data.chirpsAnomalyPct > 0 ? '+' : ''}
                    {hovered.data.chirpsAnomalyPct}% ({hovered.data.hazardType})
                  </span>
                </div>
              </div>
            ) : (
              <div className="mt-1 text-[11px] text-slate-500">
                No active gold-factor record joined
              </div>
            )}
          </div>
        )}

        {/* Mine Hover Tooltip */}
        {hoveredMine && (
          <div
            className="pointer-events-none absolute z-20 bg-white border border-amber-300 rounded-md px-3 py-2 text-xs shadow-sm"
            style={{
              left: Math.min(hoveredMine.x + 14, 680),
              top: Math.max(8, hoveredMine.y - 12),
            }}
          >
            <div className="font-semibold text-slate-900">{hoveredMine.mine.name}</div>
            <div className="text-[11px] text-slate-500">
              {hoveredMine.mine.operator} · {hoveredMine.mine.iso3} · MRDS {hoveredMine.mine.mrdsId}
            </div>
            <div className="mt-1 font-mono text-[11px] tabular-nums text-slate-700">
              {hoveredMine.mine.annualMoz.toFixed(2)} Moz/yr · {hoveredMine.mine.oreGradeGpt} g/t ·{' '}
              {hoveredMine.mine.lat.toFixed(2)}, {hoveredMine.mine.lon.toFixed(2)}
            </div>
          </div>
        )}
      </div>

      {/* Legend Bar */}
      <div className="px-4 py-2.5 border-t border-slate-200 flex flex-wrap items-center justify-between gap-4 text-xs text-slate-600">
        <div className="min-w-0">
          <span className="font-medium text-slate-900">{layerInfo.label}</span>
          <span className="mx-2 text-slate-300" aria-hidden="true">·</span>
          <span>{layerInfo.subtitle}</span>
        </div>

        <div className="flex items-center gap-2 shrink-0 font-mono text-[11px] tabular-nums">
          <span>{layerInfo.legendMin}</span>
          <div
            className="w-36 h-2 rounded-sm border border-slate-200"
            style={{ background: layerInfo.gradient }}
          />
          <span>{layerInfo.legendMax}</span>
          <span className="text-slate-300 mx-1" aria-hidden="true">|</span>
          <span className="text-slate-500">Natural Earth 110m · EPSG:4326</span>
        </div>
      </div>
    </div>
  );
};
