from __future__ import annotations

import asyncio
import json
from dataclasses import dataclass
from typing import Any

from fastapi import WebSocket


@dataclass
class _ClientConn:
    websocket: WebSocket
    org_id: str
    scope: str


class RealtimeEventBus:
    """Manages live WebSocket subscribers for dashboard and execution updates."""

    def __init__(self) -> None:
        self._clients: list[_ClientConn] = []
        self._lock = asyncio.Lock()

    async def connect(self, websocket: WebSocket, org_id: str, scope: str) -> None:
        await websocket.accept()
        async with self._lock:
            self._clients.append(_ClientConn(websocket=websocket, org_id=org_id, scope=scope))

    async def disconnect(self, websocket: WebSocket) -> None:
        async with self._lock:
            self._clients = [c for c in self._clients if c.websocket is not websocket]

    async def publish(
        self,
        event_type: str,
        payload: dict[str, Any],
        *,
        org_id: str,
        scope: str,
    ) -> None:
        message = json.dumps({"type": event_type, "scope": scope, "payload": payload})
        async with self._lock:
            targets = [c for c in self._clients if c.org_id == org_id and c.scope == scope]

        stale: list[WebSocket] = []
        for client in targets:
            try:
                await client.websocket.send_text(message)
            except Exception:
                stale.append(client.websocket)

        if stale:
            async with self._lock:
                self._clients = [c for c in self._clients if c.websocket not in stale]


event_bus = RealtimeEventBus()
