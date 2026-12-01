from __future__ import annotations

from fastapi import APIRouter, Depends, Query

from app.api.deps import get_repo, get_user_context
from app.models import ActivityLogRecord, NotificationRecord, PaginatedResponse, UserContext
from app.repositories import BaseRepository

router = APIRouter(tags=["Activity & Notifications"])


@router.get("/activity", response_model=PaginatedResponse[ActivityLogRecord])
def list_activity_logs(
    page: int = Query(1, ge=1),
    page_size: int = Query(50, ge=1, le=200),
    agent: str | None = Query(None),
    status_filter: str | None = Query(None, alias="status"),
    incident_id: str | None = Query(None),
    search: str | None = Query(None),
    user: UserContext = Depends(get_user_context),
    repo: BaseRepository = Depends(get_repo),
):
    return repo.list_activity_logs(
        user.org_id,
        user.scope,
        page=page,
        page_size=page_size,
        agent=agent,
        status=status_filter,
        incident_id=incident_id,
        search=search,
    )


@router.get("/notifications", response_model=list[NotificationRecord])
def list_notifications(
    limit: int = Query(50, ge=1, le=200),
    user: UserContext = Depends(get_user_context),
    repo: BaseRepository = Depends(get_repo),
):
    return repo.list_notifications(user.org_id, user.scope, limit=limit)
