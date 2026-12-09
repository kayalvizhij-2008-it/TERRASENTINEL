"""PDF report generation from a completed analysis (ReportLab)."""

from __future__ import annotations

import base64
import io
import logging
from datetime import datetime, timezone
from typing import Any

from reportlab.lib import colors
from reportlab.lib.enums import TA_LEFT
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import mm
from reportlab.platypus import (
    Image,
    KeepTogether,
    PageBreak,
    Paragraph,
    SimpleDocTemplate,
    Spacer,
    Table,
    TableStyle,
)

logger = logging.getLogger(__name__)

INK = colors.HexColor("#0B1220")
MUTED = colors.HexColor("#5B6675")
ACCENT = colors.HexColor("#0E7C6B")
CORAL = colors.HexColor("#C4563F")
LINE = colors.HexColor("#D8DEE6")
PANEL = colors.HexColor("#F2F5F8")


def _safe(text: Any) -> str:
    """Escape markup and drop characters the standard fonts cannot render."""
    value = str(text if text is not None else "")
    for bad, good in (
        ("&", "&amp;"),
        ("<", "&lt;"),
        (">", "&gt;"),
        ("\u2014", "-"),
        ("\u2013", "-"),
        ("\u00b7", "-"),
        ("\u2019", "'"),
        ("\u201c", '"'),
        ("\u201d", '"'),
        ("\u20ac", "EUR"),
    ):
        value = value.replace(bad, good)
    return value.encode("latin-1", "replace").decode("latin-1")


def _decode_image(data_url: str | None) -> io.BytesIO | None:
    if not data_url or "," not in data_url:
        return None
    try:
        raw = base64.b64decode(data_url.split(",", 1)[1])
        from PIL import Image as PILImage

        image = PILImage.open(io.BytesIO(raw))
        buffer = io.BytesIO()
        image.convert("RGB").save(buffer, format="JPEG", quality=88)
        buffer.seek(0)
        return buffer
    except Exception as exc:  # noqa: BLE001
        logger.warning("Report image could not be decoded: %s", exc)
        return None


def _styles() -> dict[str, ParagraphStyle]:
    base = getSampleStyleSheet()
    return {
        "title": ParagraphStyle("Title", parent=base["Title"], fontName="Helvetica-Bold", fontSize=22, leading=26, textColor=INK, alignment=TA_LEFT, spaceAfter=4),
        "subtitle": ParagraphStyle("Subtitle", parent=base["Normal"], fontName="Helvetica", fontSize=9.5, leading=13, textColor=MUTED, spaceAfter=12),
        "h2": ParagraphStyle("H2", parent=base["Heading2"], fontName="Helvetica-Bold", fontSize=12.5, leading=16, textColor=INK, spaceBefore=12, spaceAfter=5),
        "body": ParagraphStyle("Body", parent=base["BodyText"], fontName="Helvetica", fontSize=9, leading=13.5, textColor=INK, spaceAfter=4),
        "small": ParagraphStyle("Small", parent=base["BodyText"], fontName="Helvetica", fontSize=7.6, leading=10.5, textColor=MUTED),
        "mono": ParagraphStyle("Mono", parent=base["BodyText"], fontName="Courier", fontSize=8, leading=11, textColor=INK),
        "bullet": ParagraphStyle("Bullet", parent=base["BodyText"], fontName="Helvetica", fontSize=8.8, leading=13, textColor=INK, leftIndent=10, bulletIndent=0),
    }


def _page_decor(canvas, doc) -> None:
    canvas.saveState()
    width, height = A4
    canvas.setFillColor(INK)
    canvas.rect(0, height - 16 * mm, width, 16 * mm, stroke=0, fill=1)
    canvas.setFillColor(colors.HexColor("#38DDF2"))
    canvas.setFont("Helvetica-Bold", 10)
    canvas.drawString(18 * mm, height - 10.5 * mm, "TERRASENTINEL")
    canvas.setFillColor(colors.HexColor("#B6B8D1"))
    canvas.setFont("Helvetica", 7.5)
    canvas.drawRightString(width - 18 * mm, height - 10.5 * mm, "SATELLITE ENVIRONMENTAL INTELLIGENCE REPORT")
    canvas.setFillColor(MUTED)
    canvas.setFont("Helvetica", 7)
    canvas.drawString(18 * mm, 10 * mm, "Generated from computed Sentinel-2 / Landsat observations. Indices are indicators, not event confirmation.")
    canvas.drawRightString(width - 18 * mm, 10 * mm, f"Page {doc.page}")
    canvas.setStrokeColor(LINE)
    canvas.line(18 * mm, 13 * mm, width - 18 * mm, 13 * mm)
    canvas.restoreState()


def build_report(
    analysis: dict[str, Any],
    title: str,
    narrative: dict[str, Any] | None = None,
) -> bytes:
    styles = _styles()
    buffer = io.BytesIO()
    doc = SimpleDocTemplate(
        buffer,
        pagesize=A4,
        leftMargin=18 * mm,
        rightMargin=18 * mm,
        topMargin=22 * mm,
        bottomMargin=18 * mm,
        title=title,
        author="TerraSentinel",
    )

    location = analysis.get("location") or {}
    before = analysis.get("before") or {}
    after = analysis.get("after") or {}
    deltas = analysis.get("deltas") or {}
    change = analysis.get("change") or {}
    quality = analysis.get("data_quality") or {}
    provenance = analysis.get("provenance") or {}
    center = location.get("center") or [0, 0]

    story: list[Any] = [
        Paragraph(_safe(title), styles["title"]),
        Paragraph(
            _safe(
                f"{location.get('label', 'Selected area')} - "
                f"{location.get('area_km2', 0):,.1f} km2 - "
                f"{center[1]:.5f} deg N, {center[0]:.5f} deg E - "
                f"observations {before.get('scene', {}).get('acquired_date', 'n/a')} to "
                f"{after.get('scene', {}).get('acquired_date', 'n/a')}"
            ),
            styles["subtitle"],
        ),
    ]

    # ?? Location & acquisition summary ???????????????????????????
    summary_rows = [
        ["Monitoring area", _safe(location.get("label", "-"))],
        ["Centroid", f"{center[1]:.5f}, {center[0]:.5f}"],
        ["Bounding box", _safe(", ".join(f"{v:.4f}" for v in (location.get("bbox") or [])))],
        ["Analysed area", f"{location.get('area_km2', 0):,.1f} km2"],
        ["Before acquisition", _safe(f"{before.get('scene', {}).get('acquired_date')} ({before.get('scene', {}).get('provider')})")],
        ["After acquisition", _safe(f"{after.get('scene', {}).get('acquired_date')} ({after.get('scene', {}).get('provider')})")],
        ["Cloud-free coverage", _safe(f"{quality.get('valid_percent_before', 0):.0f}% before / {quality.get('valid_percent_after', 0):.0f}% after")],
        ["Data confidence (quality only)", _safe(str(quality.get("confidence", "n/a")).upper())],
    ]
    table = Table(summary_rows, colWidths=[45 * mm, 122 * mm])
    table.setStyle(
        TableStyle(
            [
                ("FONTNAME", (0, 0), (0, -1), "Helvetica-Bold"),
                ("FONTNAME", (1, 0), (1, -1), "Helvetica"),
                ("FONTSIZE", (0, 0), (-1, -1), 8.4),
                ("TEXTCOLOR", (0, 0), (0, -1), MUTED),
                ("TEXTCOLOR", (1, 0), (1, -1), INK),
                ("VALIGN", (0, 0), (-1, -1), "TOP"),
                ("TOPPADDING", (0, 0), (-1, -1), 3.5),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 3.5),
                ("LINEBELOW", (0, 0), (-1, -2), 0.4, LINE),
                ("BACKGROUND", (0, 0), (-1, -1), PANEL),
            ]
        )
    )
    story += [Spacer(1, 8), table, Spacer(1, 4)]

    # ?? Imagery ?????????????????????????????????????????????????
    story.append(Paragraph("Satellite imagery", styles["h2"]))
    image_row: list[Any] = []
    captions: list[str] = []
    for label, period in (("Before", before), ("After", after)):
        stream = _decode_image((period.get("imagery") or {}).get("image"))
        if stream is not None:
            image_row.append(Image(stream, width=82 * mm, height=62 * mm))
        captions.append(
            _safe(f"{label}: {period.get('scene', {}).get('acquired_date')} - "
                  f"{(period.get('imagery') or {}).get('source', '')}")
        )
    if image_row:
        story.append(Table([image_row], colWidths=[84 * mm] * len(image_row)))
    for caption in captions:
        story.append(Paragraph(caption, styles["small"]))

    change_stream = _decode_image(change.get("map_image"))
    if change_stream is not None:
        story += [Spacer(1, 6), Paragraph("Change classification", styles["h2"])]
        story.append(Image(change_stream, width=104 * mm, height=82 * mm))
        story.append(
            Paragraph(
                _safe(change.get("method", "")),
                styles["small"],
            )
        )

    # ?? Indicator statistics ????????????????????????????????????
    story.append(Paragraph("Environmental indicator statistics", styles["h2"]))
    header = ["Index", "Mean before", "Mean after", "Delta", "Delta %", "Min / Max (after)"]
    rows: list[list[str]] = [header]
    for key, delta in deltas.items():
        rows.append(
            [
                key.upper(),
                f"{delta['mean_before']:.3f}",
                f"{delta['mean_after']:.3f}",
                f"{delta['delta']:+.3f}",
                f"{delta['delta_percent']:+.1f}%",
                f"{delta.get('min_after', 0):.2f} / {delta.get('max_after', 0):.2f}",
            ]
        )
    stats_table = Table(rows, colWidths=[26 * mm, 30 * mm, 30 * mm, 26 * mm, 26 * mm, 36 * mm])
    stats_table.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, 0), INK),
                ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
                ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
                ("FONTSIZE", (0, 0), (-1, -1), 8.2),
                ("FONTNAME", (0, 1), (-1, -1), "Helvetica"),
                ("ALIGN", (1, 0), (-1, -1), "RIGHT"),
                ("TOPPADDING", (0, 0), (-1, -1), 4),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 4),
                ("GRID", (0, 0), (-1, -1), 0.4, LINE),
            ]
        )
    )
    story += [stats_table, Spacer(1, 4)]

    class_rows: list[list[str]] = [["Change class", "Area (km2)", "% of valid pixels"]]
    for row in change.get("classes") or []:
        if row["key"] == "no_data":
            continue
        class_rows.append([_safe(row["label"]), f"{row['area_km2']:,.2f}", f"{row['percent']:.1f}%"])
    if len(class_rows) > 1:
        class_table = Table(class_rows, colWidths=[70 * mm, 42 * mm, 36 * mm])
        class_table.setStyle(
            TableStyle(
                [
                    ("BACKGROUND", (0, 0), (-1, 0), PANEL),
                    ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
                    ("FONTSIZE", (0, 0), (-1, -1), 8.2),
                    ("ALIGN", (1, 0), (-1, -1), "RIGHT"),
                    ("GRID", (0, 0), (-1, -1), 0.4, LINE),
                    ("TOPPADDING", (0, 0), (-1, -1), 4),
                    ("BOTTOMPADDING", (0, 0), (-1, -1), 4),
                ]
            )
        )
        story += [Spacer(1, 4), class_table]

    # ?? Observations ????????????????????????????????????????????
    story.append(Paragraph("Observed changes", styles["h2"]))
    for line in analysis.get("observations") or []:
        story.append(Paragraph(_safe(line), styles["bullet"], bulletText="\u2022"))

    # ?? AI / analysis narrative ?????????????????????????????????
    if narrative:
        engine = narrative.get("engine") or "analysis"
        story.append(Paragraph(f"Interpretation ({_safe(engine)})", styles["h2"]))
        story.append(Paragraph(_safe(narrative.get("summary", "")), styles["body"]))
        for section, heading in (
            ("key_findings", "Key findings"),
            ("numeric_observations", "Supporting measurements"),
            ("hypotheses", "Possible explanations (hypotheses)"),
            ("limitations", "Limitations and uncertainty"),
            ("next_steps", "Recommended next steps"),
        ):
            items = narrative.get(section) or []
            if not items:
                continue
            story.append(Paragraph(heading, styles["body"]))
            for item in items:
                story.append(Paragraph(_safe(item), styles["bullet"], bulletText="\u2022"))
        confidence = narrative.get("confidence") or {}
        if confidence:
            story.append(
                Paragraph(
                    _safe(
                        f"Confidence: {str(confidence.get('level', 'n/a')).upper()} - "
                        f"{confidence.get('rationale', '')}"
                    ),
                    styles["small"],
                )
            )

    # ?? Method, sources, limitations ????????????????????????????
    story.append(PageBreak())
    story.append(Paragraph("Data sources", styles["h2"]))
    for source in provenance.get("sources") or []:
        story.append(
            Paragraph(
                _safe(f"{source.get('provider')} - {source.get('collection')} - acquired {source.get('acquired')} - {source.get('resolution_m')} m"),
                styles["bullet"],
                bulletText="\u2022",
            )
        )
    story.append(Paragraph("Processing methodology", styles["h2"]))
    for step in provenance.get("processing") or []:
        story.append(Paragraph(_safe(step), styles["bullet"], bulletText="\u2022"))
    story.append(Paragraph("Limitations and confidence", styles["h2"]))
    for item in provenance.get("limitations") or []:
        story.append(Paragraph(_safe(item), styles["bullet"], bulletText="\u2022"))
    story.append(Paragraph("Indicator definitions", styles["h2"]))
    definitions = {
        "ndvi": "NDVI = (NIR - Red) / (NIR + Red). Vegetation vigour; values near 1 indicate dense green canopy, near 0 bare surfaces, negative values water or snow.",
        "ndwi": "NDWI = (Green - NIR) / (Green + NIR). Open surface water (McFeeters 1996); positive values generally indicate water.",
        "mndwi": "MNDWI = (Green - SWIR) / (Green + SWIR). Improved water discrimination in built-up areas (Xu 2006).",
    }
    for key in deltas:
        if key in definitions:
            story.append(Paragraph(_safe(f"{key.upper()}: {definitions[key]}"), styles["bullet"], bulletText="\u2022"))

    story.append(
        Paragraph(
            _safe(
                f"Report generated {datetime.now(timezone.utc).strftime('%Y-%m-%d %H:%M UTC')}. "
                "TerraSentinel derives every value above from satellite pixels retrieved at request time; "
                "no values are hardcoded. Spectral index thresholds identify candidates for investigation "
                "and do not by themselves prove deforestation, drought, flooding, pollution or illegal activity."
            ),
            styles["small"],
        )
    )

    doc.build(story, onFirstPage=_page_decor, onLaterPages=_page_decor)
    return buffer.getvalue()


__all__ = ["build_report"]
