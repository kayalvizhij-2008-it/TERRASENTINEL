# TerraSentinel backend

FastAPI service that turns public Earth-observation data into environmental indicators. Read the
project [README](../README.md) first; this file covers internals and operations.

## Layout

```
backend/
├── app/
│   ├── api/            locations, imagery, comparison, indicators, insights, reports, projects
│   ├── database/       engine + session (SQLite by default, PostGIS via DATABASE_URL)
│   ├── models/         SQLAlchemy entities
│   ├── schemas/        Pydantic request validation
│   ├── services/       STAC, COG reads, imagery, AI, reporting, orchestration
│   ├── utils/          geo maths, index maths, imaging (PNG/JPEG encoding)
│   ├── config.py       settings from environment / .env
│   └── main.py         app, middleware, error handlers
├── database/migrations/001_init.sql
├── storage/            SQLite file, generated PDFs, scratch space
├── tests/
├── Dockerfile
├── requirements.txt
└── .env.example
```

## Processing path

`app/services/environmental_analysis.py` is the orchestrator. `compare()` resolves one scene per
window, loads both periods concurrently, and assembles one payload containing statistics, imagery,
change classes, observations, data quality and provenance. `single_index()` and `timeseries()` reuse
the same period loader, so a monthly point is computed exactly like a comparison date.

`app/services/imagery_processor.py` reads bands. It prefers `rasterio` when the native library
imports, and otherwise falls back to `app/services/cog_reader.py`: a pure-Python COG reader that
issues HTTP range requests, inflates zlib/deflate tiles, undoes horizontal predictors, and
georeferences the UTM window with `lonlat_to_utm`. That fallback keeps the service working on hosts
where GDAL cannot load (for example, an application-control policy blocking the DLL).

Bands requested per index:

| Index | Bands |
| --- | --- |
| NDVI | B08 NIR, B04 red |
| NDWI | B03 green, B08 NIR |
| MNDWI | B03 green, B11 SWIR1 |
| mask | SCL (Sentinel-2) / QA_PIXEL (Landsat) |

## Providers

- **Earth Search STAC** (`earth-search.aws.element84.com/v1`) — keyless, default catalogue.
- **CDSE STAC** — optional; used when `source: "cdse"` is requested.
- **Landsat C2 L2 via Earth Search** — automatic fallback when no Sentinel-2 scene qualifies.
- **NASA GIBS** — map tiles and date-based visual fallback; never used for index statistics.
- **Sentinel Hub Process API** — optional true-colour rendering with OAuth client credentials.
- **Nominatim** — place search, with an offline gazetteer fallback.

## Errors

| Status | Meaning |
| --- | --- |
| 400 | AOI geometry could not be normalised |
| 422 | validation failure, no usable imagery, or change detection without an NDVI pair |
| 429 | client rate limit reached |
| 502 | upstream catalogue or raster read failed |
| 500 | unexpected error (logged with a traceback) |

All errors return `{detail, type, hint?}` so the interface can explain the failure rather than
showing a dead card.

## Operational notes

- Analyses are cached in memory for 30 minutes keyed by bbox, windows, indices, cloud and thresholds.
- `MAX_RASTER_PIXELS` bounds the grid; a 120 km AOI at 10 m is downsampled rather than streamed raw.
- Band reads run in threads (`asyncio.to_thread`) and share a keep-alive HTTP client, cutting a
  five-band read from ~57 s cold to roughly 7 s warm on a consumer connection.
- Report PDFs are written to `storage/reports` and referenced by path in the database. If the file is
  missing, the download endpoint returns 410 with a regeneration hint.
