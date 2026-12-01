from __future__ import annotations

from fastapi import APIRouter, Depends, Query

from app.api.deps import get_repo, get_user_context
from app.models import AgentInfo, PersonnelRecord, UserContext
from app.repositories import BaseRepository

router = APIRouter(tags=["Agents & Personnel"])


@router.get("/agents", response_model=list[AgentInfo])
def list_agents(
    user: UserContext = Depends(get_user_context),
    repo: BaseRepository = Depends(get_repo),
):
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
    return sorted(agents, key=lambda a: rank.get(a.agent_key.value, 99))


@router.get("/personnel", response_model=list[PersonnelRecord])
def list_personnel(
    specialty: str | None = Query(None),
    user: UserContext = Depends(get_user_context),
    repo: BaseRepository = Depends(get_repo),
):
    return repo.list_personnel(user.org_id, specialty=specialty)
