"""Earth Intelligence Copilot: deterministic question answering over stored data.

The copilot classifies the question into an intent, reads the same tables the
dashboard reads, and returns an answer with the figures that support it. It
never calls an external model, so it cannot invent measurements. Every answer
lists its evidence and the API endpoint that produced it.
"""

from __future__ import annotations

import re
from datetime import datetime, timezone
from typing import Any

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api._common import DISCLAIMER, SYNTHETIC_SOURCE, utc_iso
from app.ml import risk as risk_mod
from app.ml.analyze import _frame, _latest_per_location
from app.ml.forecast import WINDOW_DAYS, forecast_risk, load_readings_window
from app.ml.thresholds import PARAMETERS, evaluate_severity
from app.models.entities import Location, PollutionHotspot, PollutionReport
from app.services.early_warning import build_early_warnings

ENGINE = "rule-based copilot (deterministic over stored data)"
SUGGESTIONS = [
    "Which location has the highest risk right now?",
    "What are the current early warnings?",
    "Forecast the risk for the next four weeks.",
    "Tell me about Yamuna River",
    "Which hotspots are emerging?",
    "Is the overall trend improving or worsening?",
]


def _match_location(question: str, locations: list[Location]) -> Location | None:
    q = question.lower()
    best: tuple[int, Location] | None = None
    for loc in locations:
        name = loc.name.lower()
        prefix = re.split(r"[—–-]", loc.name)[0].strip().lower()
        score = 0
        if name and name in q:
            score = len(name) + 5
        elif len(prefix) >= 3 and prefix in q:
            score = len(prefix)
        elif loc.region and loc.region.lower() in q:
            score = max(score, len(loc.region))
        if score and (best is None or score > best[0]):
            best = (score, loc)
    return best[1] if best else None


def _latest_state(db: Session, locations: list[Location]):
    ids = [loc.id for loc in locations]
    readings, anchor, start = load_readings_window(db, ids, days=WINDOW_DAYS)
    frame = _frame(readings)
    return readings, anchor, start, frame, _latest_per_location(frame)


def _rank_locations(db: Session, locations: list[Location]) -> tuple[list[dict[str, Any]], Any]:
    _, _, _, _, latest = _latest_state(db, locations)
    by_id = {loc.id: loc for loc in locations}
    rows: list[dict[str, Any]] = []
    if latest.empty:
        return rows, latest
    for _, row in latest.iterrows():
        loc = by_id.get(int(row["location_id"]))
        if loc is None:
            continue
        reading = row.to_dict()
        score = risk_mod.risk_score_from_reading(reading)
        contributions = risk_mod.parameter_contributions(reading)
        top_key = next(iter(contributions), None)
        rows.append(
            {
                "id": loc.id,
                "name": loc.name,
                "region": loc.region,
                "lat": loc.lat,
                "lon": loc.lon,
                "score": score,
                "label": risk_mod.classify_risk(score),
                "top_parameter": PARAMETERS[top_key]["label"] if top_key else None,
                "top_value": reading.get(top_key) if top_key else None,
                "top_unit": PARAMETERS[top_key]["unit"] if top_key else None,
            }
        )
    rows.sort(key=lambda r: -r["score"])
    return rows, latest


def _params_text(reading: dict[str, Any]) -> tuple[str, list[dict[str, Any]]]:
    contributions = risk_mod.parameter_contributions(reading)
    parts: list[dict[str, Any]] = []
    for key, points in contributions.items():
        if points <= 0:
            continue
        spec = PARAMETERS[key]
        value = reading.get(key)
        parts.append(
            {
                "label": spec["label"],
                "value": value,
                "unit": spec["unit"],
                "severity": evaluate_severity(key, value),
                "points": points,
            }
        )
        if len(parts) >= 3:
            break
    text = "; ".join(
        f"{p['label']} {p['value']:g} {p['unit']} ({p['severity']})" for p in parts if p["value"] is not None
    )
    return text, parts


def _answer_location(db: Session, loc: Location) -> dict[str, Any]:
    readings, anchor, start, frame, latest = _latest_state(db, [loc])
    bullets: list[str] = []
    evidence: list[dict[str, Any]] = []

    if latest.empty:
        return {
            "intent": "location",
            "answer": f"{loc.name} ({loc.region or 'region not set'}) has no stored readings in the last {WINDOW_DAYS} days.",
            "bullets": [],
            "evidence": [],
        }

    row = latest.iloc[-1]
    reading = row.to_dict()
    score = risk_mod.risk_score_from_reading(reading)
    label = risk_mod.classify_risk(score)
    param_text, parts = _params_text(reading)
    answer = (
        f"{loc.name} in {loc.region or 'an unset region'} has a current risk score of {score} "
        f"({label}). The latest stored reading is from {utc_iso(row['recorded_at'])[:10]}."
    )
    if param_text:
        bullets.append(f"Main contributors: {param_text}.")
    for part in parts:
        evidence.append(
            {
                "label": f"{part['label']} at {loc.name}",
                "value": f"{part['value']:g} {part['unit']} ({part['severity']})",
                "source": "GET /api/water-quality",
            }
        )

    # worsening parameter trends for this site
    if not frame.empty:
        from app.ml import trends as trends_mod

        group = frame.sort_values("recorded_at")
        days_series = (group["recorded_at"] - start).dt.total_seconds() / 86400.0
        worsening = []
        for key in PARAMETERS:
            values = group[key].astype(float)
            if values.notna().sum() < 8:
                continue
            result = trends_mod.trend_summary(key, days_series.tolist(), values.tolist())
            if result["worsening"] and result["trend"] != "stable":
                worsening.append((PARAMETERS[key]["label"], result))
        if worsening:
            bullets.append(
                "Worsening trends: "
                + ", ".join(f"{name} {r['delta']:+.2f} over {WINDOW_DAYS} days" for name, r in worsening[:3])
                + "."
            )
            evidence.append(
                {
                    "label": "Worsening parameter trends",
                    "value": ", ".join(name for name, _ in worsening[:3]),
                    "source": "GET /api/water-quality",
                }
            )

    # open community reports for this site
    reports = list(
        db.scalars(
            select(PollutionReport).where(
                PollutionReport.location_name == loc.name,
                PollutionReport.status != "resolved",
            )
        ).all()
    )
    if reports:
        bullets.append(f"{len(reports)} unresolved community report(s) mention this site.")
        evidence.append(
            {"label": "Unresolved community reports", "value": str(len(reports)), "source": "GET /api/reports"}
        )

    # nearby hotspot
    hotspots = [hs for hs in db.scalars(select(PollutionHotspot)).all() if hs.location_id == loc.id]
    if hotspots:
        hs = sorted(hotspots, key=lambda h: -h.score)[0]
        bullets.append(
            f"Linked hotspot '{hs.name}' is {hs.severity} (score {round(hs.score, 1)}, status {hs.status})."
        )
        evidence.append(
            {"label": "Linked hotspot", "value": f"{hs.name} ({hs.severity})", "source": "GET /api/pollution-hotspots"}
        )

    # forecast for this site
    fc = forecast_risk(db, location_id=loc.id, horizon_weeks=4)
    if fc["projected_end"]:
        end = fc["projected_end"]
        bullets.append(
            f"Projected in 4 weeks (forecast, not observed): {end['score']} ({end['label']}), "
            f"range {end['score_low']}-{end['score_high']}, confidence {fc['confidence']['level']}."
        )
        evidence.append(
            {
                "label": "4-week risk projection",
                "value": f"{end['score']} ({end['label']}), 80% band {end['score_low']}-{end['score_high']}",
                "source": "GET /api/risk-forecast",
            }
        )
        if fc.get("crossing"):
            bullets.append(fc["crossing"]["description"])

    return {"intent": "location", "answer": answer, "bullets": bullets, "evidence": evidence}


def answer_question(db: Session, question: str) -> dict[str, Any]:
    q = question.strip()
    lower = q.lower()
    locations = list(db.scalars(select(Location)).all())
    now = datetime.now(timezone.utc)

    def done(intent: str, answer: str, bullets: list[str], evidence: list[dict[str, Any]]):
        return {
            "intent": intent,
            "answer": answer,
            "bullets": bullets,
            "evidence": evidence,
        }

    # help / greeting
    if re.match(r"^\s*(hi|hello|hey|namaste)\b", lower) or "what can you" in lower or lower in ("help", "help me"):
        result = done(
            "help",
            "I answer questions from the stored TerraSentinel data: monitoring locations, water-quality readings, "
            "risk scores, hotspots, community reports, early warnings and trend forecasts.",
            [s for s in SUGGESTIONS[:4]],
            [],
        )
    else:
        loc = _match_location(q, locations)
        if loc is not None:
            result = _answer_location(db, loc)
        elif re.search(r"forecast|predict|projection|next (week|month)|future|will .* rise", lower):
            fc = forecast_risk(db, horizon_weeks=4)
            latest = fc["latest_observed"]
            end = fc["projected_end"]
            bullets = [
                f"Trend: {fc['trend']['direction']} at {fc['trend']['slope_per_week']:+.2f} points per week "
                f"(R-squared {fc['trend']['r_squared']}).",
                fc["confidence"]["rationale"],
                "Forecast values are projections from a linear trend, not observations.",
            ]
            answer = (
                f"The latest weekly mean risk score is {latest['score']} ({latest['label']}). "
                f"The linear trend projects {end['score']} ({end['label']}) in four weeks, with an 80% "
                f"band of {end['score_low']}-{end['score_high']}."
                if latest and end
                else "Not enough weekly points are stored to fit a forecast."
            )
            if fc.get("crossing"):
                bullets.insert(0, fc["crossing"]["description"])
            result = done(
                "forecast",
                answer,
                bullets,
                [
                    {"label": "Latest weekly risk", "value": f"{latest['score']} ({latest['label']})" if latest else "—", "source": "GET /api/risk-forecast"},
                    {"label": "4-week projection", "value": f"{end['score']} ({end['label']})" if end else "—", "source": "GET /api/risk-forecast"},
                    {"label": "Forecast confidence", "value": f"{fc['confidence']['level']} ({fc['confidence']['score']})", "source": "GET /api/risk-forecast"},
                ],
            )
        elif re.search(r"alert|warning|emergency|exceed|danger|urgent|early", lower):
            ew = build_early_warnings(db, limit=200)
            top = ew["warnings"][:3]
            summary = ew["summary"]
            bullets = [
                f"{w['severity']} · {w['title']} — {w['reason']}" for w in top
            ]
            answer = (
                f"There are {ew['total']} active early warnings: {summary['critical']} critical, "
                f"{summary['high']} high, {summary['moderate']} moderate."
                if ew["total"]
                else "No early-warning rule is triggered by the current stored readings."
            )
            result = done(
                "warnings",
                answer,
                bullets,
                [
                    {"label": "Active warnings", "value": str(ew["total"]), "source": "GET /api/early-warnings"},
                    {"label": "Critical / high", "value": f"{summary['critical']} / {summary['high']}", "source": "GET /api/early-warnings"},
                ],
            )
        elif re.search(r"hotspot|pollution site|dumping|contaminat", lower):
            spots = sorted(
                db.scalars(select(PollutionHotspot)).all(), key=lambda h: -h.score
            )
            emerging = [h for h in spots if h.status == "emerging"]
            top = spots[:3]
            bullets = [
                f"{h.name} ({h.region}): {h.severity}, score {round(h.score, 1)}, status {h.status}. {h.latest_summary}"
                for h in top
            ]
            answer = (
                f"{len(spots)} pollution hotspots are stored; {len(emerging)} are flagged emerging. "
                f"The highest-scoring is {top[0].name} ({top[0].severity}, score {round(top[0].score, 1)})."
                if spots
                else "No pollution hotspots are stored."
            )
            result = done(
                "hotspots",
                answer,
                bullets,
                [
                    {"label": "Hotspots stored", "value": str(len(spots)), "source": "GET /api/pollution-hotspots"},
                    {"label": "Emerging hotspots", "value": str(len(emerging)), "source": "GET /api/pollution-hotspots"},
                ],
            )
        elif re.search(r"report|community|complaint|citizen", lower):
            reports = list(db.scalars(select(PollutionReport)).all())
            open_count = sum(1 for r in reports if r.status == "open")
            in_review = sum(1 for r in reports if r.status == "in_review")
            resolved = sum(1 for r in reports if r.status == "resolved")
            recent = sorted(reports, key=lambda r: _utc_or_min(r.created_at), reverse=True)[:2]
            bullets = [
                f"#{r.id} {r.location_name}: {r.category.replace('_', ' ')} ({r.severity}, {r.status})."
                for r in recent
            ]
            result = done(
                "reports",
                f"{len(reports)} community reports are stored: {open_count} open, {in_review} in review, {resolved} resolved.",
                bullets,
                [{"label": "Community reports", "value": f"{len(reports)} total", "source": "GET /api/reports"}],
            )
        elif re.search(r"trend|improving|worsening|history|over time|changing|change", lower):
            fc = forecast_risk(db, horizon_weeks=4)
            observed = fc["observed"]
            trend = fc["trend"]
            first, last = (observed[0], observed[-1]) if observed else (None, None)
            bullets = [
                f"Slope {trend['slope_per_week']:+.2f} points per week over {trend['n_weeks']} weeks (R-squared {trend['r_squared']}).",
                "Weekly mean risk is computed from stored readings; it is not a real-time measurement.",
            ]
            answer = (
                f"The overall risk trend is {trend['direction']}. Weekly mean risk moved from "
                f"{first['score']} ({first['label']}) on {first['date']} to {last['score']} ({last['label']}) on {last['date']}."
                if first and last
                else "Not enough weekly points are stored to describe a trend."
            )
            result = done(
                "trend",
                answer,
                bullets,
                [{"label": "Risk trend", "value": f"{trend['direction']} ({trend['slope_per_week']:+.2f}/week)", "source": "GET /api/risk-forecast"}],
            )
        elif re.search(r"highest|worst|most polluted|riskiest|rank|top|compare|safest|lowest|cleanest|which (site|location|place)", lower):
            ranked, _ = _rank_locations(db, locations)
            if not ranked:
                result = done("ranking", "No readings are stored for any location yet.", [], [])
            else:
                top = ranked[:3]
                safest = ranked[-1]
                bullets = [
                    f"{i + 1}. {r['name']} ({r['region']}): score {r['score']} ({r['label']})"
                    + (
                        f", mainly {r['top_parameter']} {r['top_value']:g}"
                        + ("" if r["top_unit"] == r["top_parameter"] else f" {r['top_unit']}")
                        if r["top_parameter"] and r["top_value"] is not None
                        else ""
                    )
                    for i, r in enumerate(top)
                ]
                bullets.append(f"Lowest risk: {safest['name']} with score {safest['score']} ({safest['label']}).")
                answer = (
                    f"{top[0]['name']} has the highest current risk score: {top[0]['score']} "
                    f"({top[0]['label']}) across {len(ranked)} monitored locations."
                )
                result = done(
                    "ranking",
                    answer,
                    bullets,
                    [{"label": "Highest risk", "value": f"{top[0]['name']} — {top[0]['score']}", "source": "GET /api/locations"}],
                )
        else:
            ew = build_early_warnings(db, limit=1)
            dl = fetch_dashboard_summary(db, locations)
            result = done(
                "overview",
                f"I could not match that question to a specific data view, so here is the current overview: "
                f"overall risk {dl['score']} ({dl['label']}), {dl['grade']} water-quality grade, "
                f"{ew['total']} active early warnings.",
                SUGGESTIONS[:4],
                [
                    {"label": "Overall risk", "value": f"{dl['score']} ({dl['label']})", "source": "GET /api/dashboard"},
                    {"label": "Early warnings", "value": str(ew["total"]), "source": "GET /api/early-warnings"},
                ],
            )

    return {
        "question": q,
        "intent": result["intent"],
        "answer": result["answer"],
        "bullets": result["bullets"],
        "evidence": result["evidence"],
        "suggestions": SUGGESTIONS,
        "engine": ENGINE,
        "ai_generated": False,
        "grounding_note": (
            "This answer was produced by deterministic rules over stored rows. It cites the numbers "
            "it used and the endpoint that returns them. No language model was used."
        ),
        "generated_at": now.isoformat(),
        "data_source": SYNTHETIC_SOURCE,
        "disclaimer": DISCLAIMER,
    }


def _utc_or_min(value: datetime | None) -> datetime:
    if value is None:
        return datetime.min.replace(tzinfo=timezone.utc)
    if value.tzinfo is None:
        return value.replace(tzinfo=timezone.utc)
    return value


def fetch_dashboard_summary(db: Session, locations: list[Location]) -> dict[str, Any]:
    _, _, _, _, latest = _latest_state(db, locations)
    if latest.empty:
        return {"score": 0.0, "label": "low", "grade": "A"}
    scores = [risk_mod.risk_score_from_reading(row.to_dict()) for _, row in latest.iterrows()]
    score = round(sum(scores) / len(scores), 1)
    return {
        "score": score,
        "label": risk_mod.classify_risk(score),
        "grade": risk_mod.grade_from_index(round(100 - score, 1)),
    }
