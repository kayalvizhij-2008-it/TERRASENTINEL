"""Application configuration, loaded from environment / .env."""

from __future__ import annotations

from functools import lru_cache
from pathlib import Path

from pydantic_settings import BaseSettings, SettingsConfigDict

BASE_DIR = Path(__file__).resolve().parent.parent


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=str(BASE_DIR / ".env"),
        env_file_encoding="utf-8",
        extra="ignore",
        case_sensitive=False,
    )

    app_env: str = "development"
    api_host: str = "127.0.0.1"
    api_port: int = 8000
    log_level: str = "INFO"
    cors_origins: str = "http://localhost:5173,http://127.0.0.1:5173"

    database_url: str = ""
    storage_dir: str = "./storage"
    redis_url: str = ""

    # Optional: ingest a real water-quality CSV on first boot instead of the
    # synthetic demonstration dataset (see datasets/README.md).
    water_quality_csv: str = ""

    earth_search_stac_url: str = "https://earth-search.aws.element84.com/v1"
    cdse_stac_url: str = "https://catalogue.dataspace.copernicus.eu/stac"
    nasa_gibs_base: str = "https://gibs.earthdata.nasa.gov"
    nominatim_url: str = "https://nominatim.openstreetmap.org"
    nominatim_user_agent: str = "TerraSentinel/1.0 (environmental research demo)"

    sentinelhub_client_id: str = ""
    sentinelhub_client_secret: str = ""
    sentinelhub_base_url: str = "https://services.sentinel-hub.com"
    sentinelhub_token_url: str = "https://services.sentinel-hub.com/oauth/token"

    llm_api_key: str = ""
    llm_base_url: str = "https://api.openai.com/v1"
    llm_model: str = "gpt-4o-mini"
    llm_timeout_seconds: int = 45

    default_aoi_size_km: float = 12.0
    max_aoi_size_km: float = 120.0
    max_raster_pixels: int = 2_000_000
    index_preview_px: int = 640
    request_timeout_seconds: int = 30
    rate_limit_per_minute: int = 90

    @property
    def cors_origin_list(self) -> list[str]:
        return [o.strip() for o in self.cors_origins.split(",") if o.strip()]

    @property
    def storage_path(self) -> Path:
        p = Path(self.storage_dir)
        if not p.is_absolute():
            p = BASE_DIR / p
        p.mkdir(parents=True, exist_ok=True)
        return p

    @property
    def reports_path(self) -> Path:
        p = self.storage_path / "reports"
        p.mkdir(parents=True, exist_ok=True)
        return p

    @property
    def resolved_database_url(self) -> str:
        url = self.database_url or f"sqlite:///{(self.storage_path / 'terrasentinel.db').as_posix()}"
        if url.startswith("sqlite:///") and not url.startswith("sqlite:////"):
            raw = url.replace("sqlite:///", "", 1)
            candidate = Path(raw)
            if not candidate.is_absolute():
                candidate = (BASE_DIR / candidate).resolve()
            candidate.parent.mkdir(parents=True, exist_ok=True)
            url = f"sqlite:///{candidate.as_posix()}"
        return url

    @property
    def sentinelhub_enabled(self) -> bool:
        return bool(self.sentinelhub_client_id and self.sentinelhub_client_secret)

    @property
    def llm_enabled(self) -> bool:
        return bool(self.llm_api_key)


@lru_cache
def get_settings() -> Settings:
    return Settings()


settings = get_settings()
