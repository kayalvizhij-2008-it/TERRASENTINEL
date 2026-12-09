# TerraSentinel Datasets

> **Everything in this folder is SAMPLE DATA.** The files are produced by a
> deterministic generator (`backend/app/ml/synthetic.py`, seeded with
> `20261208`) purely to demonstrate and test the platform. No value here is a
> real environmental measurement, and none of it may be used for regulatory,
> health or operational decisions.

## Files

| File | Rows | Contents |
| --- | --- | --- |
| `water_quality_readings_synthetic.csv` | 1 800 | 10 demo monitoring sites × 180 daily sample readings, 9 water-quality parameters, plus injected anomaly events for the ML pipeline to detect |
| `monitoring_locations_synthetic.csv` | 10 | Site name, region, type, coordinates (placed on real coordinates so the map renders plausibly — the *readings* are still simulated) |
| `community_reports_synthetic.csv` | 30 | Simulated community pollution reports with category / severity / status workflow |

## Columns (`water_quality_readings_synthetic.csv`)

`location_name, recorded_at, ph, turbidity_ntu, dissolved_oxygen_mg_l,
conductivity_us_cm, tds_mg_l, bod_mg_l, nitrate_mg_l, phosphate_mg_l,
coliform_mpn, data_source`

Units and reference thresholds are defined in
`backend/app/ml/thresholds.py` (configurable, documented as heuristics).

## Regenerating

```bash
python ml/generate_dataset.py      # from the repository root
```

The database seeder uses the *same* generator, so CSV and database never
diverge.

## Replacing sample data with real data

1. Export your sensor / laboratory data to CSV using the column layout above
   (one row per reading; `location_name` links to the sites table).
2. Set in `backend/.env`:
   ```
   WATER_QUALITY_CSV=C:/path/to/your_export.csv
   ```
3. Start the backend against an **empty** database (delete
   `backend/storage/terrasentinel.db` or point `DATABASE_URL` at a fresh DB).
4. Readings are ingested with `data_source=import`, and every API response
   reports that source instead of `synthetic_demo_dataset`.

After the first import you can clear `WATER_QUALITY_CSV`; the data stays in the
database.
