from __future__ import annotations

from fastapi import APIRouter, Depends

from app.api.deps import get_repo
from app.config import get_settings
from app.models import utc_now_iso
from app.repositories import BaseRepository

router = APIRouter(tags=["Health"])


@router.get("/health")
def health_check(repo: BaseRepository = Depends(get_repo)) -> dict:
    settings = get_settings()
    db_ok, db_detail = repo.health_check()
    gemini_configured = bool(settings.resolved_gemini_key)
    return {
        "status": "healthy" if db_ok else "degraded",
        "service": settings.app_name,
        "timestamp": utc_now_iso(),
        "database": {
            "connected": db_ok,
            "mode": repo.backend_mode,
            "detail": db_detail,
        },
        "ai": {
            "gemini_configured": gemini_configured,
            "model": settings.gemini_model,
            "live_model": settings.gemini_live_model,
            "live_api_available": gemini_configured,
            "adk_enabled": gemini_configured,
            "mode": "gemini_adk" if gemini_configured else "offline_rule_fallback",
        },
        "notifications": {
            "provider": "webhook" if settings.notification_webhook_url else "simulated_no_provider",
        },
        "auth_mode": settings.auth_mode,
    }
