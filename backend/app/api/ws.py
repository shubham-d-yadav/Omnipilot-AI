from __future__ import annotations

from fastapi import APIRouter, Query, WebSocket, WebSocketDisconnect

from app.config import get_settings
from app.services.realtime import event_bus

router = APIRouter(tags=["WebSocket Events"])


@router.websocket("/ws/events")
async def websocket_events(
    websocket: WebSocket,
    org_id: str | None = Query(None),
    scope: str = Query("live"),
):
    settings = get_settings()
    resolved_org = org_id or settings.default_org_id
    resolved_scope = scope if scope in {"live", "demo"} else "live"

    await event_bus.connect(websocket, resolved_org, resolved_scope)
    try:
        await websocket.send_json(
            {
                "type": "connection.ready",
                "org_id": resolved_org,
                "scope": resolved_scope,
            }
        )
        while True:
            # Keep connection alive; echo ping/pong if client sends heartbeat
            msg = await websocket.receive_text()
            if msg == "ping":
                await websocket.send_text('{"type":"pong"}')
    except WebSocketDisconnect:
        await event_bus.disconnect(websocket)
    except Exception:
        await event_bus.disconnect(websocket)
