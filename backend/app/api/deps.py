from __future__ import annotations

from functools import lru_cache
from typing import Annotated

from fastapi import Depends, Header, HTTPException, status
from slowapi import Limiter
from slowapi.util import get_remote_address

from app.agents import OrchestrationService
from app.config import get_settings
from app.models import UserContext, UserRole, WorkspaceScope
from app.repositories import BaseRepository, get_repository
from app.services import (
    AnalyticsService,
    AuditService,
    IncidentService,
    TaskService,
    VerificationService,
    ensure_org_bootstrap,
)

limiter = Limiter(key_func=get_remote_address)


@lru_cache
def get_orchestrator() -> OrchestrationService:
    return OrchestrationService(get_repository())


def get_repo() -> BaseRepository:
    return get_repository()


def get_user_context(
    x_user_id: Annotated[str | None, Header()] = None,
    x_user_name: Annotated[str | None, Header()] = None,
    x_user_role: Annotated[str | None, Header()] = None,
    x_org_id: Annotated[str | None, Header()] = None,
    x_workspace_scope: Annotated[str | None, Header()] = None,
    repo: BaseRepository = Depends(get_repo),
) -> UserContext:
    settings = get_settings()
    org_id = (x_org_id or settings.default_org_id).strip() or settings.default_org_id
    ensure_org_bootstrap(repo, org_id)

    role_val = (x_user_role or UserRole.SUPERVISOR.value).strip().lower()
    try:
        role = UserRole(role_val)
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Invalid role '{role_val}'. Allowed: {[r.value for r in UserRole]}",
        ) from exc

    scope_val = (x_workspace_scope or WorkspaceScope.LIVE.value).strip().lower()
    try:
        scope = WorkspaceScope(scope_val)
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Invalid workspace scope '{scope_val}'. Allowed: live, demo",
        ) from exc

    return UserContext(
        user_id=(x_user_id or "usr_supervisor_01").strip()[:80],
        name=(x_user_name or "Arjun Mehta").strip()[:120],
        role=role,
        org_id=org_id[:80],
        org_name=settings.default_org_name,
        scope=scope,
        auth_mode=settings.auth_mode,
    )


def require_roles(*allowed: UserRole):
    def _checker(user: UserContext = Depends(get_user_context)) -> UserContext:
        if user.role not in allowed:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=f"Role '{user.role.value}' is not authorized for this action",
            )
        return user

    return _checker


def get_incident_service(repo: BaseRepository = Depends(get_repo)) -> IncidentService:
    audit = AuditService(repo)
    verifier = VerificationService(repo, audit)
    return IncidentService(repo, audit, verifier)


def get_task_service(repo: BaseRepository = Depends(get_repo)) -> TaskService:
    audit = AuditService(repo)
    verifier = VerificationService(repo, audit)
    return TaskService(repo, audit, verifier)


def get_analytics_service(repo: BaseRepository = Depends(get_repo)) -> AnalyticsService:
    return AnalyticsService(repo)
