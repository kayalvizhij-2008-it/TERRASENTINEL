"""Pure-NumPy tests for the index mathematics and change classification."""

from __future__ import annotations

import numpy as np
import pytest

from app.utils import indices as idx


def test_ndvi_extremes_and_range() -> None:
    nir = np.array([[0.8, 0.2]], dtype=np.float32)
    red = np.array([[0.2, 0.2]], dtype=np.float32)
    result = idx.ndvi(nir, red)
    assert result[0, 0] == pytest.approx(0.6, abs=1e-5)
    assert result[0, 1] == pytest.approx(0.0, abs=1e-5)
    assert np.all(result <= 1.0)


def test_ndwi_detects_water_and_handles_zero_denominator() -> None:
    green = np.array([[0.3, 0.0]], dtype=np.float32)
    nir = np.array([[0.1, 0.0]], dtype=np.float32)
    result = idx.ndwi(green, nir)
    assert result[0, 0] == pytest.approx(0.5, abs=1e-5)
    assert np.isnan(result[0, 1]), "a zero denominator must produce NaN, never infinity"


def test_mndwi_uses_swir() -> None:
    green = np.array([[0.35]], dtype=np.float32)
    swir = np.array([[0.05]], dtype=np.float32)
    assert idx.mndwi(green, swir)[0, 0] == pytest.approx(0.75, abs=1e-5)


def test_mask_removes_pixels_entirely() -> None:
    nir = np.ones((2, 2), dtype=np.float32) * 0.8
    red = np.ones((2, 2), dtype=np.float32) * 0.2
    mask = np.array([[True, False], [False, False]])
    result = idx.ndvi(nir, red, mask)
    assert np.isfinite(result[0, 0])
    assert np.isnan(result[0, 1])


def test_index_stats_ignore_nan() -> None:
    array = np.array([[0.1, 0.5, np.nan], [0.9, np.nan, np.nan]], dtype=np.float32)
    stats = idx.index_stats(array, pixel_area_km2=0.01)
    assert stats.valid_pixels == 3
    assert stats.total_pixels == 6
    assert stats.valid_percent == pytest.approx(50.0)
    assert stats.mean == pytest.approx(0.5, abs=1e-5)
    assert stats.area_km2 == pytest.approx(0.03, abs=1e-6)


def test_empty_index_is_safe() -> None:
    stats = idx.index_stats(np.full((2, 2), np.nan, dtype=np.float32), 0.01)
    assert stats.valid_pixels == 0
    assert stats.valid_percent == 0.0
    assert idx.histogram(np.full((2, 2), np.nan, dtype=np.float32)) == []


def test_histogram_counts_every_valid_pixel() -> None:
    array = np.linspace(-1, 1, 100, dtype=np.float32).reshape(10, 10)
    bins = idx.histogram(array, bins=10)
    assert len(bins) == 10
    assert sum(item["count"] for item in bins) == 100


def test_classify_change_assigns_expected_classes() -> None:
    before = np.array([[0.6, 0.6, 0.2, 0.2]], dtype=np.float32)
    after = np.array([[0.8, 0.2, 0.2, np.nan]], dtype=np.float32)
    classes = idx.classify_change(before, after)
    assert classes[0, 0] == 2, "strong NDVI rise is vegetation increase"
    assert classes[0, 1] == 3, "strong NDVI drop is vegetation decrease"
    assert classes[0, 2] == 1, "small change is stable"
    assert classes[0, 3] == 0, "missing observation is no_data"


def test_water_change_takes_precedence_over_vegetation() -> None:
    before_ndvi = np.array([[0.7]], dtype=np.float32)
    after_ndvi = np.array([[0.3]], dtype=np.float32)
    water_before = np.array([[0.0]], dtype=np.float32)
    water_after = np.array([[0.4]], dtype=np.float32)
    classes = idx.classify_change(before_ndvi, after_ndvi, water_before, water_after)
    assert classes[0, 0] == 4, "flooding must report water gain, not vegetation loss"


def test_custom_thresholds_change_sensitivity() -> None:
    before = np.array([[0.5]], dtype=np.float32)
    after = np.array([[0.56]], dtype=np.float32)
    assert idx.classify_change(before, after)[0, 0] == 1
    assert idx.classify_change(before, after, thresholds={"veg_change": 0.02})[0, 0] == 2


def test_class_summary_totals_are_consistent() -> None:
    classes = np.array([[1, 2], [3, 0]], dtype=np.int8)
    rows, stats = idx.class_summary(classes, pixel_area_km2=0.5)
    assert stats["valid_pixels"] == 3
    assert stats["changed_pixels"] == 2
    assert stats["changed_area_km2"] == pytest.approx(1.0)
    assert stats["changed_percent_of_valid"] == pytest.approx(66.67, abs=0.01)
    assert sum(row["pixels"] for row in rows) == 4


def test_area_above_threshold() -> None:
    array = np.array([[0.1, 0.5], [0.7, np.nan]], dtype=np.float32)
    assert idx.area_above(array, 0.4, 2.0) == pytest.approx(4.0)
