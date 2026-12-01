from __future__ import annotations

from fastapi import APIRouter, Depends

from app.api.deps import get_analytics_service, get_user_context
from app.models import AnalyticsOverview, UserContext
from app.services import AnalyticsService

router = APIRouter(prefix="/analytics", tags=["Analytics"])


@router.get("/overview", response_model=AnalyticsOverview)
def get_analytics_overview(
    user: UserContext = Depends(get_user_context),
    service: AnalyticsService = Depends(get_analytics_service),
):
    return service.get_overview(user.org_id, user.scope)
