from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, Query, Request, status

from app.api.deps import (
    get_repo,
    get_task_service,
    get_user_context,
    limiter,
    require_roles,
)
from app.config import get_settings
from app.models import PaginatedResponse, TaskCreate, TaskRecord, TaskUpdate, UserContext, UserRole
from app.repositories import BaseRepository
from app.services import TaskService

router = APIRouter(prefix="/tasks", tags=["Tasks"])
settings = get_settings()


@router.get("", response_model=PaginatedResponse[TaskRecord])
def list_tasks(
    page: int = Query(1, ge=1),
    page_size: int = Query(20, ge=1, le=100),
    status_filter: str | None = Query(None, alias="status"),
    priority: str | None = Query(None),
    incident_id: str | None = Query(None),
    search: str | None = Query(None),
    sort_by: str = Query("created_at"),
    sort_order: str = Query("desc"),
    user: UserContext = Depends(get_user_context),
    repo: BaseRepository = Depends(get_repo),
):
    return repo.list_tasks(
        user.org_id,
        user.scope,
        page=page,
        page_size=page_size,
        status=status_filter,
        priority=priority,
        incident_id=incident_id,
        search=search,
        sort_by=sort_by,
        sort_order=sort_order,
    )


@router.post("", status_code=status.HTTP_201_CREATED)
@limiter.limit(settings.rate_limit_write)
async def create_task(
    request: Request,
    payload: TaskCreate,
    user: UserContext = Depends(
        require_roles(UserRole.OPERATOR, UserRole.SUPERVISOR, UserRole.ADMIN)
    ),
    service: TaskService = Depends(get_task_service),
):
    try:
        task, verification, created_new = await service.create_task(user, payload)
        return {
            "task": task,
            "verified": verification.verified,
            "verification_summary": verification.summary,
            "created_new": created_new,
        }
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc


@router.patch("/{task_id}", response_model=TaskRecord)
@limiter.limit(settings.rate_limit_write)
async def update_task(
    request: Request,
    task_id: str,
    payload: TaskUpdate,
    user: UserContext = Depends(
        require_roles(UserRole.OPERATOR, UserRole.SUPERVISOR, UserRole.ADMIN)
    ),
    service: TaskService = Depends(get_task_service),
):
    try:
        updated = await service.update_task(user, task_id, payload)
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc
    if not updated:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Task '{task_id}' not found",
        )
    return updated
