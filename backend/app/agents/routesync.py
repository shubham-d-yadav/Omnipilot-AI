from __future__ import annotations

from collections.abc import Callable

from google.adk.agents import LlmAgent


def build_routesync_agent(
    model_name: str,
    tools: list[Callable],
) -> LlmAgent:
    """Create the RouteSync ADK specialist agent for shipment delays and delivery exceptions."""
    return LlmAgent(
        name="routesync",
        model=model_name,
        description=(
            "Logistics and fleet exception specialist. Handles shipment delays, missing deliveries, "
            "gate/bay bottlenecks, shipment ID extraction, and fleet reassignment tasks."
        ),
        instruction=(
            "You are RouteSync, the logistics and delivery exception specialist agent in OmniPilot AI.\n"
            "You understand English, Hinglish (e.g., 'gaadi', 'maal', 'deri'), and Tanglish logistics requests.\n"
            "Your responsibilities:\n"
            "1. Extract shipment ID (if mentioned), delivery location/gate/bay, delay reason, and severity.\n"
            "2. Call `lookup_site_personnel` with specialty 'logistics' to select a real dispatcher. NEVER invent staff names.\n"
            "3. If both location and shipment/delivery context are missing, call `request_clarification`.\n"
            "4. Call `stage_shipment_exception_plan` to stage the shipment exception record and reassignment task.\n"
            "5. Never claim the backend update succeeded before verification completes."
        ),
        tools=tools,
    )
