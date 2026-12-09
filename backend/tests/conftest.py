"""Test configuration.

The test suite must never touch the developer database or the live satellite
providers. Configuration is redirected to a throwaway SQLite file and storage
directory before the application package is imported.
"""

from __future__ import annotations

import os
import shutil
import tempfile
from pathlib import Path

_TMP = Path(tempfile.mkdtemp(prefix="terrasentinel-tests-"))

os.environ["DATABASE_URL"] = f"sqlite:///{(_TMP / 'test.db').as_posix()}"
os.environ["STORAGE_DIR"] = str(_TMP / "storage")
os.environ["APP_ENV"] = "test"
os.environ["LLM_API_KEY"] = ""
os.environ["SENTINELHUB_CLIENT_ID"] = ""
os.environ["SENTINELHUB_CLIENT_SECRET"] = ""
os.environ["RATE_LIMIT_PER_MINUTE"] = "1000"

import pytest  # noqa: E402


@pytest.fixture(scope="session", autouse=True)
def _cleanup() -> None:
    yield
    shutil.rmtree(_TMP, ignore_errors=True)
