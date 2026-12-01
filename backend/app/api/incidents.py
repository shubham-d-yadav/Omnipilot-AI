from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, Query, Request, status

from app.api.deps import (
    get_incident_service,
    get_repo,
    get_user_context,
    limiter,
    require_roles,
)
from app.config import get_settings
from app.models import (
    IncidentCreate,
    IncidentRecord,
    IncidentUpdate,
    PaginatedResponse,
    UserContext,
    UserRole,
)
from app.repositories import BaseRepository
from app.services import IncidentService

router = APIRouter(prefix="/incidents", tags=["Incidents"])
settings = get_settings()


@router.get("", response_model=PaginatedResponse[IncidentRecord])
def list_incidents(
    page: int = Query(1, ge=1),
    page_size: int = Query(20, ge=1, le=100),
    severity: str | None = Query(None),
    status_filter: str | None = Query(None, alias="status"),
    location: str | None = Query(None),
    search: str | None = Query(None),
    assigned_agent: str | None = Query(None),
    sort_by: str = Query("created_at"),
    sort_order: str = Query("desc"),
    user: UserContext = Depends(get_user_context),
    repo: BaseRepository = Depends(get_repo),
):
    return repo.list_incidents(
        user.org_id,
        user.scope,
        page=page,
        page_size=page_size,
        severity=severity,
        status=status_filter,
        location=location,
        search=search,
        assigned_agent=assigned_agent,
        sort_by=sort_by,
        sort_order=sort_order,
    )


@router.post("", status_code=status.HTTP_201_CREATED)
@limiter.limit(settings.rate_limit_write)
async def create_incident(
    request: Request,
    payload: IncidentCreate,
    user: UserContext = Depends(
        require_roles(UserRole.OPERATOR, UserRole.SUPERVISOR, UserRole.ADMIN)
    ),
    service: IncidentService = Depends(get_incident_service),
):
    try:
        incident, verification, created_new = await service.create_incident(user, payload)
        return {
            "incident": incident,
            "verified": verification.verified,
            "verification_summary": verification.summary,
            "created_new": created_new,
        }
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc


@router.get("/{incident_id}", response_model=IncidentRecord)
def get_incident(
    incident_id: str,
    user: UserContext = Depends(get_user_context),
    repo: BaseRepository = Depends(get_repo),
):
    inc = repo.get_incident(user.org_id, user.scope, incident_id)
    if not inc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Incident '{incident_id}' not found",
        )
    return inc


@router.patch("/{incident_id}", response_model=IncidentRecord)
@limiter.limit(settings.rate_limit_write)
async def update_incident(
    request: Request,
    incident_id: str,
    payload: IncidentUpdate,
    user: UserContext = Depends(require_roles(UserRole.SUPERVISOR, UserRole.ADMIN)),
    service: IncidentService = Depends(get_incident_service),
):
    try:
        updated = await service.update_incident(user, incident_id, payload)
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc
    if not updated:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Incident '{incident_id}' not found",
        )
    return updated
