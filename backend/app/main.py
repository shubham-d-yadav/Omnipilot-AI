from __future__ import annotations

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from slowapi import _rate_limit_exceeded_handler
from slowapi.errors import RateLimitExceeded

from app.api import (
    activity,
    agents,
    analytics,
    executions,
    health,
    incidents,
    tasks,
    voice,
    ws,
)
from app.api import (
    settings as settings_router,
)
from app.api.deps import limiter
from app.config import get_settings
from app.repositories import RepositoryError

cfg = get_settings()

app = FastAPI(
    title="OmniPilot AI Enterprise Operations API",
    version="1.0.0",
    description="Voice-driven multi-agent enterprise automation platform powered by Google ADK, Gemini, and Firestore.",
)

app.state.limiter = limiter
app.add_exception_handler(RateLimitExceeded, _rate_limit_exceeded_handler)

app.add_middleware(
    CORSMiddleware,
    allow_origins=cfg.cors_origin_list,
    allow_origin_regex=cfg.cors_origin_regex or None,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/")
def root_status() -> dict[str, str]:
    return {
        "service": cfg.app_name,
        "status": "ok",
        "health": f"{cfg.api_prefix}/health",
    }


@app.exception_handler(RepositoryError)
async def repository_error_handler(request: Request, exc: RepositoryError):
    return JSONResponse(
        status_code=503,
        content={"error": "database_unavailable", "detail": str(exc)},
    )


# Mount REST API routes under /api
for router in (
    health.router,
    incidents.router,
    tasks.router,
    agents.router,
    analytics.router,
    activity.router,
    executions.router,
    voice.router,
    settings_router.router,
):
    app.include_router(router, prefix=cfg.api_prefix)

# Mount WebSocket endpoints at root (/ws/events, /ws/voice/live)
app.include_router(ws.router)
app.include_router(voice.router)
