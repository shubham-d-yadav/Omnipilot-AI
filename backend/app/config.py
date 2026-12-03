from __future__ import annotations

import os
from functools import lru_cache
from pathlib import Path
from typing import Literal

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Application configuration loaded from environment variables."""

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    # Application
    app_name: str = "OmniPilot AI"
    app_env: Literal["development", "staging", "production", "test"] = "development"
    debug: bool = False
    api_prefix: str = "/api"
    cors_origins: str = "http://localhost:3000,http://127.0.0.1:3000"
    cors_origin_regex: str = r"https://.*\.vercel\.app"

    # Authentication & RBAC
    auth_mode: Literal["demo", "header_rbac"] = "demo"
    default_org_id: str = "org_apex_build"
    default_org_name: str = "Apex Infrastructure & Logistics"

    # Gemini & ADK
    gemini_api_key: str = ""
    google_api_key: str = ""
    gemini_model: str = "gemini-2.5-flash"
    gemini_live_model: str = "gemini-2.5-flash-native-audio-preview-12-2025"

    # Database (auto uses Firestore if credentials/emulator exist, else local SQLite)
    data_backend: Literal["auto", "firestore", "sqlite"] = "auto"
    google_cloud_project: str = ""
    firestore_emulator_host: str = ""
    sqlite_path: str = str(Path(__file__).resolve().parents[1] / "data" / "omnipilot.db")

    # Approval & Governance
    require_approval_for_critical: bool = True
    require_approval_for_notifications: bool = True
    require_approval_for_assignments: bool = True

    # Notifications (if webhook_url is empty, notifications are recorded as simulated_no_provider)
    notification_webhook_url: str = ""

    # Rate Limiting
    rate_limit_voice: str = "30/minute"
    rate_limit_write: str = "60/minute"

    @property
    def resolved_gemini_key(self) -> str:
        return (self.gemini_api_key or self.google_api_key or "").strip()

    @property
    def cors_origin_list(self) -> list[str]:
        return [o.strip() for o in self.cors_origins.split(",") if o.strip()]

    def apply_env_exports(self) -> None:
        """Ensure Google ADK / GenAI SDKs see GOOGLE_API_KEY when GEMINI_API_KEY is set."""
        key = self.resolved_gemini_key
        if key and not os.environ.get("GOOGLE_API_KEY"):
            os.environ["GOOGLE_API_KEY"] = key
        if key and not os.environ.get("GEMINI_API_KEY"):
            os.environ["GEMINI_API_KEY"] = key


@lru_cache
def get_settings() -> Settings:
    settings = Settings()
    settings.apply_env_exports()
    return settings
