from __future__ import annotations

from fastapi import APIRouter, Depends, Request

from app.api.deps import get_repo, get_user_context, limiter, require_roles
from app.config import get_settings
from app.models import (
    SystemSettingsResponse,
    SystemSettingsUpdate,
    UserContext,
    UserRole,
)
from app.repositories import BaseRepository
from app.services import AuditService, event_bus, reset_demo_dataset

router = APIRouter(tags=["Settings & Demo"])
settings = get_settings()


def _build_settings_response(user: UserContext, repo: BaseRepository) -> SystemSettingsResponse:
    db_ok, _ = repo.health_check()
    policy = repo.get_org_policy(user.org_id)
    gemini_connected = bool(settings.resolved_gemini_key)
    agents = repo.list_agents(user.org_id)
    order = [
        "supervisor",
        "siteguard",
        "routesync",
        "mediflow",
        "stockpilot",
        "claimflow",
        "opspilot",
        "lexavoice",
    ]
    rank = {k: i for i, k in enumerate(order)}
    agents.sort(key=lambda a: rank.get(a.agent_key.value, 99))

    return SystemSettingsResponse(
        organisation_id=user.org_id,
        organisation_name=user.org_name,
        user_id=user.user_id,
        user_name=user.name,
        user_role=user.role.value,
        auth_mode=user.auth_mode,
        workspace_scope=user.scope,
        ai_provider="Google Gemini + ADK" if gemini_connected else "Offline Rule Fallback (No API Key)",
        gemini_connected=gemini_connected,
        gemini_model=settings.gemini_model,
        gemini_live_model=settings.gemini_live_model,
        gemini_live_supported=gemini_connected,
        database_mode=repo.backend_mode,
        firestore_connected=repo.backend_mode in {"firestore", "firestore_emulator"} and db_ok,
        backend_health="healthy" if db_ok else "degraded",
        notification_provider=(
            "webhook" if settings.notification_webhook_url else "simulated_no_provider"
        ),
        require_approval_for_critical=policy.get(
            "require_approval_for_critical", settings.require_approval_for_critical
        ),
        require_approval_for_notifications=policy.get(
            "require_approval_for_notifications", settings.require_approval_for_notifications
        ),
        require_approval_for_assignments=policy.get(
            "require_approval_for_assignments", settings.require_approval_for_assignments
        ),
        agents=agents,
    )


@router.get("/settings", response_model=SystemSettingsResponse)
def get_system_settings(
    user: UserContext = Depends(get_user_context),
    repo: BaseRepository = Depends(get_repo),
):
    return _build_settings_response(user, repo)


@router.patch("/settings", response_model=SystemSettingsResponse)
@limiter.limit(settings.rate_limit_write)
async def update_system_settings(
    request: Request,
    payload: SystemSettingsUpdate,
    user: UserContext = Depends(require_roles(UserRole.SUPERVISOR, UserRole.ADMIN)),
    repo: BaseRepository = Depends(get_repo),
):
    repo.update_org_policy(user.org_id, payload.model_dump(exclude_none=True))
    audit = AuditService(repo)
    await audit.log(
        user,
        agent="supervisor",
        action="Governance Policy Updated",
        status="Succeeded",
        result=str(payload.model_dump(exclude_none=True)),
    )
    return _build_settings_response(user, repo)


@router.post("/demo/reset")
@limiter.limit(settings.rate_limit_write)
async def reset_demo(
    request: Request,
    user: UserContext = Depends(get_user_context),
    repo: BaseRepository = Depends(get_repo),
):
    counts = reset_demo_dataset(repo, user.org_id)
    await event_bus.publish(
        "demo.reset",
        {"seeded": counts},
        org_id=user.org_id,
        scope="demo",
    )
    return {
        "status": "reset",
        "scope": "demo",
        "seeded": counts,
    }
