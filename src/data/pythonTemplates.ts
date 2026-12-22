export const PYTHON_PIPELINE_SCRIPT = `"""
gold_macro_pipeline.py
End-to-end 10-step Geospatial Macro Gold-Bias Pipeline
Dependencies:
    pip install geopandas pandas matplotlib rasterio rasterstats yfinance requests numpy
QGIS Visual Inspection:
    Open output/gold_macro_latest.geojson (or .gpkg) in QGIS and load
    output/gold_bias_style.qml via Layer Properties -> Symbology -> Style -> Load Style.
"""

from pathlib import Path
import numpy as np
import pandas as pd
import geopandas as gpd
import matplotlib.pyplot as plt
import rasterio
from rasterio.mask import mask
import yfinance as yf

# ---------------------------------------------------------------------------
# Step 1: Set up project folders
# ---------------------------------------------------------------------------
ROOT = Path(".")
DATA_DIR = ROOT / "data"
MAPS_DIR = ROOT / "maps"
OUT_DIR = ROOT / "output"
for folder in (DATA_DIR, MAPS_DIR, OUT_DIR):
    folder.mkdir(parents=True, exist_ok=True)

# ---------------------------------------------------------------------------
# Step 2: Load Natural Earth country boundaries (ISO3 join key)
# ---------------------------------------------------------------------------
ne_path = DATA_DIR / "ne_110m_admin_0_countries.shp"
if not ne_path.exists():
    raise FileNotFoundError(
        f"Download Natural Earth 110m countries from naturalearthdata.com to {ne_path}"
    )

world = gpd.read_file(ne_path)[["ISO_A3", "NAME", "CONTINENT", "geometry"]].copy()
world = world.rename(columns={"ISO_A3": "iso3", "NAME": "country"})
world = world[world["iso3"] != "-99"].to_crs("EPSG:4326")

# ---------------------------------------------------------------------------
# Step 3: Supply layer (USGS Mineral Commodity Summaries + optional MRDS mines)
# ---------------------------------------------------------------------------
usgs_csv = DATA_DIR / "usgs_gold_production.csv"  # columns: iso3, gold_prod_t
if usgs_csv.exists():
    supply = pd.read_csv(usgs_csv)
else:
    # Seed reference rows (tonnes/yr, replace with downloaded USGS MCS CSV)
    supply = pd.DataFrame([
        ("CHN", 380), ("RUS", 310), ("AUS", 290), ("CAN", 200), ("USA", 160),
        ("KAZ", 130), ("MEX", 130), ("GHA", 130), ("UZB", 120), ("IDN", 110),
        ("ZAF", 100), ("PER", 100), ("BRA", 80),  ("MLI", 65),  ("BFA", 60),
        ("COL", 60),  ("TZA", 50),  ("SDN", 50),  ("COD", 45),  ("GIN", 40),
    ], columns=["iso3", "gold_prod_t"])

gdf = world.merge(supply, on="iso3", how="left")
gdf["gold_prod_t"] = gdf["gold_prod_t"].fillna(0.0)

# Optional site-level mine points from USGS MRDS
mrds_csv = DATA_DIR / "usgs_mrds_gold_mines.csv"  # columns: name, lat, lon, annual_moz
if mrds_csv.exists():
    mines_df = pd.read_csv(mrds_csv)
    mines_gdf = gpd.GeoDataFrame(
        mines_df,
        geometry=gpd.points_from_xy(mines_df["lon"], mines_df["lat"]),
        crs="EPSG:4326",
    )
    mines_gdf.to_file(OUT_DIR / "gold_mines_mrds.geojson", driver="GeoJSON")

# ---------------------------------------------------------------------------
# Step 4: Demand layer (World Gold Council quarterly + Central Bank net buying)
# ---------------------------------------------------------------------------
wgc_csv = DATA_DIR / "wgc_quarterly_demand.csv"
# Expected columns: iso3, wgc_demand_q, wgc_demand_prev_q, cb_net_q, cb_prev_q, is_asia_hub
if wgc_csv.exists():
    demand = pd.read_csv(wgc_csv)
else:
    demand = pd.DataFrame([
        ("CHN", 242, 215, 44, 29, 1),
        ("IND", 248, 204, 27, 19, 1),
        ("TUR", 58,  51,  31, 22, 0),
        ("POL", 6,   5,   42, 28, 0),
        ("UZB", 4,   4,   16, 12, 0),
        ("CZE", 4,   3,   14, 9,  0),
        ("KAZ", 6,   5,   11, 6,  0),
        ("GHA", 2,   2,   9,  5,  0),
    ], columns=["iso3", "wgc_demand_q", "wgc_demand_prev_q", "cb_net_q", "cb_prev_q", "is_asia_hub"])

demand["wgc_qoq_pct"] = (
    (demand["wgc_demand_q"] - demand["wgc_demand_prev_q"])
    / demand["wgc_demand_prev_q"].replace(0, np.nan)
) * 100
demand["cb_qoq_delta"] = demand["cb_net_q"] - demand["cb_prev_q"]

gdf = gdf.merge(demand, on="iso3", how="left")
for col in ["wgc_demand_q", "wgc_demand_prev_q", "cb_net_q", "cb_prev_q", "wgc_qoq_pct", "cb_qoq_delta", "is_asia_hub"]:
    gdf[col] = gdf[col].fillna(0.0)

# ---------------------------------------------------------------------------
# Step 5: Risk layer (ACLED / GDELT weekly events vs 8-week average)
# ---------------------------------------------------------------------------
acled_csv = DATA_DIR / "acled_weekly_events.csv"  # columns: iso3, week_start, events
if acled_csv.exists():
    ev = pd.read_csv(acled_csv, parse_dates=["week_start"]).sort_values(["iso3", "week_start"])
    ev["avg_8wk"] = ev.groupby("iso3")["events"].transform(
        lambda s: s.rolling(8, min_periods=1).mean().shift(1)
    )
    latest_risk = ev.groupby("iso3").tail(1)[["iso3", "events", "avg_8wk"]].copy()
else:
    latest_risk = pd.DataFrame([
        ("UKR", 164, 138), ("RUS", 142, 118), ("ISR", 136, 95),
        ("SDN", 128, 84),  ("COD", 112, 79),  ("BFA", 94,  63),
        ("MLI", 86,  57),  ("IRN", 78,  48),  ("MEX", 74,  61),
        ("PER", 34,  21),  ("GHA", 14,  10),
    ], columns=["iso3", "events", "avg_8wk"])

latest_risk["conflict_spike_ratio"] = latest_risk["events"] / latest_risk["avg_8wk"].replace(0, np.nan)
latest_risk["conflict_spike_flag"] = (latest_risk["conflict_spike_ratio"] >= 1.25) & (latest_risk["events"] >= 12)

gdf = gdf.merge(latest_risk, on="iso3", how="left")
gdf["events"] = gdf["events"].fillna(0.0)
gdf["avg_8wk"] = gdf["avg_8wk"].fillna(0.0)
gdf["conflict_spike_ratio"] = gdf["conflict_spike_ratio"].fillna(1.0)
gdf["conflict_spike_flag"] = gdf["conflict_spike_flag"].fillna(False)

# ---------------------------------------------------------------------------
# Step 6: Hazard layer (CHIRPS rainfall/drought GeoTIFF zonal anomaly)
# ---------------------------------------------------------------------------
def compute_raster_zonal_mean(tif_path: Path, polygons_gdf: gpd.GeoDataFrame) -> pd.Series:
    """Compute mean CHIRPS rainfall anomaly inside each mining region polygon."""
    means = []
    with rasterio.open(tif_path) as src:
        nodata = src.nodata
        aligned = polygons_gdf.to_crs(src.crs)
        for geom in aligned.geometry:
            try:
                out_image, _ = mask(src, [geom], crop=True)
                arr = out_image[0].astype("float64")
                if nodata is not None:
                    arr[arr == nodata] = np.nan
                means.append(float(np.nanmean(arr)) if np.isfinite(arr).any() else 0.0)
            except Exception:
                means.append(0.0)
    return pd.Series(means, index=polygons_gdf.index)

chirps_tif = DATA_DIR / "chirps_anomaly_30d.tif"
basins_shp = DATA_DIR / "gold_mining_basins.geojson"
if chirps_tif.exists() and basins_shp.exists():
    basins = gpd.read_file(basins_shp)
    basins["chirps_anom_mm"] = compute_raster_zonal_mean(chirps_tif, basins)
    basin_agg = basins.groupby("iso3")["chirps_anom_mm"].mean().reset_index()
    gdf = gdf.merge(basin_agg, on="iso3", how="left")
    gdf["chirps_anom_mm"] = gdf["chirps_anom_mm"].fillna(0.0)
else:
    gdf["chirps_anom_mm"] = 0.0

# ---------------------------------------------------------------------------
# Step 7: Normalize 0-1 and combine with configurable weights
# ---------------------------------------------------------------------------
def minmax_norm(series: pd.Series) -> pd.Series:
    s_min, s_max = series.min(), series.max()
    if s_max - s_min <= 0:
        return pd.Series(0.0, index=series.index)
    return ((series - s_min) / (s_max - s_min)).clip(0.0, 1.0)

WEIGHTS = {
    "central_bank": 0.30,
    "conflict_risk": 0.30,
    "asian_demand": 0.20,
    "supply_disruption": 0.20,
}

gdf["norm_cb"] = minmax_norm(gdf["cb_net_q"].clip(lower=0))
gdf["norm_risk"] = ((gdf["conflict_spike_ratio"] - 0.85) / 0.80).clip(0.0, 1.0)
gdf["norm_demand"] = minmax_norm(gdf["wgc_demand_q"])
gdf["norm_hazard"] = minmax_norm(gdf["chirps_anom_mm"].abs())
gdf["norm_supply_disrupt"] = np.where(
    gdf["gold_prod_t"] >= 10,
    (0.6 * gdf["norm_hazard"] + 0.4 * gdf["norm_risk"]).clip(0.0, 1.0),
    0.25 * gdf["norm_hazard"],
)

gdf["bias_score"] = (
    WEIGHTS["central_bank"] * gdf["norm_cb"]
    + WEIGHTS["conflict_risk"] * gdf["norm_risk"]
    + WEIGHTS["asian_demand"] * gdf["norm_demand"]
    + WEIGHTS["supply_disruption"] * gdf["norm_supply_disrupt"]
).clip(0.0, 1.0)

def classify_regime(score: float) -> str:
    if score > 0.60:
        return "Bullish"
    if score < 0.40:
        return "Bearish"
    return "Neutral"

gdf["regime"] = gdf["bias_score"].apply(classify_regime)

# Export QGIS-ready layers
gdf.to_file(OUT_DIR / "gold_macro_latest.geojson", driver="GeoJSON")
gdf.to_file(OUT_DIR / "gold_macro_latest.gpkg", layer="gold_bias", driver="GPKG")

# ---------------------------------------------------------------------------
# Step 8: Plot choropleth map and save to maps/
# ---------------------------------------------------------------------------
fig, ax = plt.subplots(1, 1, figsize=(16, 8), dpi=180)
gdf.plot(
    column="bias_score",
    cmap="RdYlGn",
    vmin=0.0,
    vmax=1.0,
    linewidth=0.35,
    edgecolor="#ffffff",
    legend=True,
    legend_kwds={"label": "Weekly Gold Macro-Bias Score (0-1)", "shrink": 0.6},
    ax=ax,
)
ax.set_title("Global Gold Macro-Bias Choropleth (ISO3 Natural Earth Join)", fontsize=14, pad=12)
ax.set_axis_off()
plt.tight_layout()
plt.savefig(MAPS_DIR / "gold_macro_choropleth.png", bbox_inches="tight")
plt.close()

# ---------------------------------------------------------------------------
# Step 9: Download weekly XAU/USD futures (GC=F) and test correlation
# ---------------------------------------------------------------------------
gold = yf.download("GC=F", period="3y", interval="1wk", auto_adjust=True, progress=False)
gold = gold.reset_index()
gold["next_wk_return"] = gold["Close"].pct_change().shift(-1) * 100

weekly_scores_csv = DATA_DIR / "weekly_macro_scores.csv"  # columns: Date, score
if weekly_scores_csv.exists():
    scores = pd.read_csv(weekly_scores_csv, parse_dates=["Date"])
    merged = pd.merge_asof(
        gold.sort_values("Date"),
        scores.sort_values("Date"),
        on="Date",
        direction="backward",
    ).dropna(subset=["score", "next_wk_return"])
    r = merged["score"].corr(merged["next_wk_return"])
    print(f"Pearson r (Score_t vs Return_{{t+1}}): {r:.4f} over {len(merged)} weeks")
    merged.to_csv(OUT_DIR / "backtest_gcf_vs_score.csv", index=False)
else:
    print(f"Downloaded {len(gold)} weekly GC=F bars. Latest close: {float(gold['Close'].iloc[-1]):.2f}")
`;

export const FASTAPI_SERVER_TEMPLATE = `"""
api_server.py — Optional local FastAPI wrapper around gold_macro_pipeline.py
Run locally:
    pip install fastapi uvicorn geopandas pandas yfinance
    uvicorn api_server:app --reload --port 8000
"""

from fastapi import FastAPI, Query
from pydantic import BaseModel
import yfinance as yf
import geopandas as gpd
from pathlib import Path

app = FastAPI(title="AurumGIS Macro Gold-Bias API", version="1.0.0")
OUT_GEOJSON = Path("output/gold_macro_latest.geojson")


class WeightPayload(BaseModel):
    central_bank: float = 30.0
    conflict_risk: float = 30.0
    asian_demand: float = 20.0
    supply_disruption: float = 20.0


@app.get("/api/health")
def health():
    return {"status": "ok", "geojson_ready": OUT_GEOJSON.exists()}


@app.get("/api/market/gcf")
def get_gcf_weekly(period: str = Query(default="3y")):
    df = yf.download("GC=F", period=period, interval="1wk", auto_adjust=True, progress=False)
    df = df.reset_index()
    df["next_wk_return_pct"] = df["Close"].pct_change().shift(-1) * 100
    rows = []
    for _, row in df.dropna(subset=["Close"]).iterrows():
        rows.append({
            "date": row["Date"].strftime("%Y-%m-%d"),
            "close": round(float(row["Close"]), 2),
            "nextWeekReturnPct": None if str(row["next_wk_return_pct"]) == "nan" else round(float(row["next_wk_return_pct"]), 3),
        })
    return {"symbol": "GC=F", "weeks": rows}


@app.post("/api/score/compute")
def compute_score(weights: WeightPayload):
    total = max(1e-9, weights.central_bank + weights.conflict_risk + weights.asian_demand + weights.supply_disruption)
    nw = {
        "central_bank": weights.central_bank / total,
        "conflict_risk": weights.conflict_risk / total,
        "asian_demand": weights.asian_demand / total,
        "supply_disruption": weights.supply_disruption / total,
    }
    if not OUT_GEOJSON.exists():
        return {"error": "Run gold_macro_pipeline.py first to generate output/gold_macro_latest.geojson"}
    gdf = gpd.read_file(OUT_GEOJSON)
    gdf["bias_score"] = (
        nw["central_bank"] * gdf["norm_cb"]
        + nw["conflict_risk"] * gdf["norm_risk"]
        + nw["asian_demand"] * gdf["norm_demand"]
        + nw["supply_disruption"] * gdf["norm_supply_disrupt"]
    ).clip(0.0, 1.0)
    composite = float(gdf["bias_score"].mean())
    regime = "Bullish" if composite > 0.60 else ("Bearish" if composite < 0.40 else "Neutral")
    return {
        "composite_score": round(composite, 4),
        "regime": regime,
        "allowed_direction": "Longs Only at POI" if regime == "Bullish" else ("Shorts Only at POI" if regime == "Bearish" else "Selective"),
        "normalized_weights": nw,
    }
`;
