from __future__ import annotations

import asyncio
import base64
import json
import uuid

from fastapi import APIRouter, Depends, Query, Request, WebSocket, WebSocketDisconnect
from google import genai
from google.genai import types

from app.agents import OrchestrationService
from app.api.deps import (
    get_orchestrator,
    get_repo,
    limiter,
    require_roles,
)
from app.config import get_settings
from app.models import (
    ExecutionStatus,
    UserContext,
    UserRole,
    VoiceProcessRequest,
    VoiceProcessResponse,
    WorkspaceScope,
)
from app.repositories import BaseRepository
from app.services import ensure_org_bootstrap

router = APIRouter(tags=["Voice Command"])
settings = get_settings()


@router.post("/voice/process", response_model=VoiceProcessResponse)
@limiter.limit(settings.rate_limit_voice)
async def process_voice_command(
    request: Request,
    payload: VoiceProcessRequest,
    user: UserContext = Depends(
        require_roles(UserRole.OPERATOR, UserRole.SUPERVISOR, UserRole.ADMIN)
    ),
    orchestrator: OrchestrationService = Depends(get_orchestrator),
):
    execution = await orchestrator.process_instruction(
        user,
        payload.transcript,
        voice_session_id=payload.voice_session_id or f"VS-{uuid.uuid4().hex[:8].upper()}",
        idempotency_key=payload.idempotency_key,
        auto_approve=payload.auto_approve,
        language_hint=payload.language_hint,
        asr_confidence=payload.asr_confidence,
        noise_level_db=payload.noise_level_db,
        previous_execution_id=payload.previous_execution_id,
    )
    return VoiceProcessResponse(
        execution=execution,
        needs_clarification=bool(execution.clarification_question),
        clarification_question=execution.clarification_question,
        needs_approval=execution.status == ExecutionStatus.AWAITING_APPROVAL,
        spoken_response=execution.assistant_response,
        ai_mode=execution.ai_mode,
    )


@router.websocket("/ws/voice/live")
async def voice_live_websocket(
    websocket: WebSocket,
    org_id: str | None = Query(None),
    scope: str = Query("live"),
    user_id: str = Query("usr_supervisor_01"),
    user_name: str = Query("Arjun Mehta"),
    user_role: str = Query("supervisor"),
):
    """Bidirectional Gemini Live API voice bridge with backend tool verification."""
    await websocket.accept()
    cfg = get_settings()
    repo: BaseRepository = get_repo()
    orchestrator: OrchestrationService = get_orchestrator()

    resolved_org = org_id or cfg.default_org_id
    ensure_org_bootstrap(repo, resolved_org)
    try:
        role_enum = UserRole(user_role.lower())
    except ValueError:
        role_enum = UserRole.SUPERVISOR
    scope_enum = WorkspaceScope.DEMO if scope == "demo" else WorkspaceScope.LIVE

    user = UserContext(
        user_id=user_id,
        name=user_name,
        role=role_enum,
        org_id=resolved_org,
        org_name=cfg.default_org_name,
        scope=scope_enum,
        auth_mode=cfg.auth_mode,
    )
    voice_session_id = f"LIVE-{uuid.uuid4().hex[:8].upper()}"

    gemini_key = cfg.resolved_gemini_key
    if not gemini_key:
        await websocket.send_json(
            {
                "type": "fallback_required",
                "mode": "speech_and_text_fallback",
                "voice_session_id": voice_session_id,
                "reason": "GEMINI_API_KEY is not configured on the backend. Using browser speech recognition / text fallback via /api/voice/process.",
            }
        )
        await websocket.close(code=1000)
        return

    client = genai.Client(api_key=gemini_key, http_options={"api_version": "v1beta"})

    dispatch_tool = types.FunctionDeclaration(
        name="dispatch_omnipilot_instruction",
        description=(
            "Send a complete operational report or command to the OmniPilot Supervisor & SiteGuard/RouteSync "
            "backend orchestration engine for planning, human approval gating, database persistence, and verification."
        ),
        parameters=types.Schema(
            type=types.Type.OBJECT,
            properties={
                "instruction": types.Schema(
                    type=types.Type.STRING,
                    description="The full natural language instruction from the user including location and hazard/shipment details.",
                )
            },
            required=["instruction"],
        ),
    )

    live_config = types.LiveConnectConfig(
        response_modalities=[types.Modality.AUDIO],
        speech_config=types.SpeechConfig(
            voice_config=types.VoiceConfig(
                prebuilt_voice_config=types.PrebuiltVoiceConfig(voice_name="Puck")
            )
        ),
        input_audio_transcription=types.AudioTranscriptionConfig(),
        output_audio_transcription=types.AudioTranscriptionConfig(),
        system_instruction=(
            "You are OmniPilot AI, a real-time enterprise voice operations assistant fluent in English, "
            "Indian English, Hindi, Hinglish, and Tanglish (code-switched speech). "
            "Handle mid-sentence interruptions and spoken corrections gracefully. "
            "When an employee reports a site hazard or shipment exception, briefly read back key details if anything "
            "sounds noisy or unclear, and call `dispatch_omnipilot_instruction` with their complete corrected details. "
            "Respond concisely in the user's preferred language/register (e.g. Hinglish if they spoke Hinglish). "
            "Speak ONLY the verified outcome returned by `dispatch_omnipilot_instruction`. Never invent incident IDs or claim success before tool confirmation."
        ),
        tools=[types.Tool(function_declarations=[dispatch_tool])],
    )

    try:
        async with client.aio.live.connect(
            model=cfg.gemini_live_model, config=live_config
        ) as session:
            await websocket.send_json(
                {
                    "type": "live.ready",
                    "mode": "gemini_live_api",
                    "model": cfg.gemini_live_model,
                    "voice_session_id": voice_session_id,
                }
            )

            async def _receive_from_client() -> None:
                while True:
                    raw = await websocket.receive_text()
                    msg = json.loads(raw)
                    msg_type = msg.get("type")
                    if msg_type == "audio":
                        pcm_bytes = base64.b64decode(msg["data"])
                        await session.send_realtime_input(
                            audio=types.Blob(
                                data=pcm_bytes, mime_type="audio/pcm;rate=16000"
                            )
                        )
                    elif msg_type == "text":
                        text = (msg.get("text") or "").strip()
                        if text:
                            await session.send_realtime_input(text=text)
                    elif msg_type == "audio_end":
                        await session.send_realtime_input(audio_stream_end=True)

            async def _receive_from_gemini() -> None:
                async for response in session.receive():
                    server_content = getattr(response, "server_content", None)
                    if server_content:
                        if getattr(server_content, "interrupted", False):
                            await websocket.send_json({"type": "interrupted"})
                        in_tx = getattr(server_content, "input_transcription", None)
                        if in_tx and getattr(in_tx, "text", None):
                            await websocket.send_json(
                                {"type": "input_transcript", "text": in_tx.text}
                            )
                        out_tx = getattr(server_content, "output_transcription", None)
                        if out_tx and getattr(out_tx, "text", None):
                            await websocket.send_json(
                                {"type": "output_transcript", "text": out_tx.text}
                            )
                        model_turn = getattr(server_content, "model_turn", None)
                        if model_turn and getattr(model_turn, "parts", None):
                            for part in model_turn.parts:
                                if getattr(part, "inline_data", None) and part.inline_data.data:
                                    b64_audio = base64.b64encode(part.inline_data.data).decode("ascii")
                                    await websocket.send_json(
                                        {
                                            "type": "audio",
                                            "data": b64_audio,
                                            "sample_rate": 24000,
                                        }
                                    )
                                if getattr(part, "text", None):
                                    await websocket.send_json(
                                        {"type": "output_transcript", "text": part.text}
                                    )
                        if getattr(server_content, "turn_complete", False):
                            await websocket.send_json({"type": "turn_complete"})

                    tool_call = getattr(response, "tool_call", None)
                    if tool_call and getattr(tool_call, "function_calls", None):
                        fn_responses = []
                        for fn in tool_call.function_calls:
                            if fn.name == "dispatch_omnipilot_instruction":
                                args = fn.args or {}
                                instruction = str(args.get("instruction", "")).strip()
                                await websocket.send_json(
                                    {
                                        "type": "agent_executing",
                                        "instruction": instruction,
                                    }
                                )
                                execution = await orchestrator.process_instruction(
                                    user,
                                    instruction,
                                    voice_session_id=voice_session_id,
                                )
                                await websocket.send_json(
                                    {
                                        "type": "execution",
                                        "execution": execution.model_dump(mode="json"),
                                    }
                                )
                                fn_responses.append(
                                    types.FunctionResponse(
                                        id=fn.id,
                                        name=fn.name,
                                        response={
                                            "execution_id": execution.execution_id,
                                            "status": execution.status.value,
                                            "verified": execution.verified,
                                            "spoken_summary": execution.assistant_response,
                                            "incident_id": execution.created_incident_id,
                                            "task_ids": execution.created_task_ids,
                                        },
                                    )
                                )
                        if fn_responses:
                            await session.send_tool_response(function_responses=fn_responses)

            client_task = asyncio.create_task(_receive_from_client())
            gemini_task = asyncio.create_task(_receive_from_gemini())
            done, pending = await asyncio.wait(
                [client_task, gemini_task],
                return_when=asyncio.FIRST_COMPLETED,
            )
            for t in pending:
                t.cancel()
            for t in done:
                exc = t.exception()
                if exc and not isinstance(exc, WebSocketDisconnect):
                    raise exc

    except WebSocketDisconnect:
        return
    except Exception as exc:
        try:
            await websocket.send_json(
                {
                    "type": "fallback_required",
                    "mode": "speech_and_text_fallback",
                    "voice_session_id": voice_session_id,
                    "reason": f"Gemini Live API session error: {exc}",
                }
            )
            await websocket.close(code=1011)
        except Exception:
            pass
