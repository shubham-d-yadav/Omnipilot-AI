from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, Query, Request, status

from app.agents import OrchestrationService
from app.api.deps import (
    get_orchestrator,
    get_repo,
    get_user_context,
    limiter,
    require_roles,
)
from app.config import get_settings
from app.models import (
    ApprovalDecisionRequest,
    ExecutionRecord,
    MultiChannelBrief,
    UserContext,
    UserRole,
)
from app.repositories import BaseRepository

router = APIRouter(prefix="/executions", tags=["Executions & Approvals"])
settings = get_settings()


@router.get("", response_model=list[ExecutionRecord])
def list_executions(
    limit: int = Query(50, ge=1, le=200),
    user: UserContext = Depends(get_user_context),
    repo: BaseRepository = Depends(get_repo),
):
    return repo.list_executions(user.org_id, user.scope, limit=limit)


@router.get("/{execution_id}", response_model=ExecutionRecord)
def get_execution(
    execution_id: str,
    user: UserContext = Depends(get_user_context),
    repo: BaseRepository = Depends(get_repo),
):
    exe = repo.get_execution(user.org_id, user.scope, execution_id)
    if not exe:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Execution '{execution_id}' not found",
        )
    return exe


@router.post("/{execution_id}/approve", response_model=ExecutionRecord)
@limiter.limit(settings.rate_limit_write)
async def approve_execution(
    request: Request,
    execution_id: str,
    payload: ApprovalDecisionRequest | None = None,
    user: UserContext = Depends(require_roles(UserRole.SUPERVISOR, UserRole.ADMIN)),
    orchestrator: OrchestrationService = Depends(get_orchestrator),
):
    try:
        return await orchestrator.approve_execution(
            user, execution_id, reason=(payload.reason if payload else "")
        )
    except PermissionError as exc:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=str(exc)) from exc
    except KeyError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc


@router.post("/{execution_id}/reject", response_model=ExecutionRecord)
@limiter.limit(settings.rate_limit_write)
async def reject_execution(
    request: Request,
    execution_id: str,
    payload: ApprovalDecisionRequest | None = None,
    user: UserContext = Depends(require_roles(UserRole.SUPERVISOR, UserRole.ADMIN)),
    orchestrator: OrchestrationService = Depends(get_orchestrator),
):
    try:
        return await orchestrator.reject_execution(
            user, execution_id, reason=(payload.reason if payload else "")
        )
    except PermissionError as exc:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=str(exc)) from exc
    except KeyError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc


@router.post("/{execution_id}/undo", response_model=ExecutionRecord)
@limiter.limit(settings.rate_limit_write)
async def undo_execution(
    request: Request,
    execution_id: str,
    payload: ApprovalDecisionRequest | None = None,
    user: UserContext = Depends(
        require_roles(UserRole.OPERATOR, UserRole.SUPERVISOR, UserRole.ADMIN)
    ),
    orchestrator: OrchestrationService = Depends(get_orchestrator),
):
    try:
        return await orchestrator.undo_execution(
            user, execution_id, reason=(payload.reason if payload else "")
        )
    except KeyError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc


@router.post("/{execution_id}/brief", response_model=MultiChannelBrief)
async def generate_execution_brief(
    execution_id: str,
    user: UserContext = Depends(get_user_context),
    orchestrator: OrchestrationService = Depends(get_orchestrator),
):
    try:
        return await orchestrator.generate_multi_channel_brief(user, execution_id)
    except KeyError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
