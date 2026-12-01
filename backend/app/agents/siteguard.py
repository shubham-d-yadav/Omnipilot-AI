from __future__ import annotations

from collections.abc import Callable

from google.adk.agents import LlmAgent


def build_siteguard_agent(
    model_name: str,
    tools: list[Callable],
) -> LlmAgent:
    """Create the SiteGuard ADK specialist agent for construction safety & HSE."""
    return LlmAgent(
        name="siteguard",
        model=model_name,
        description=(
            "Construction-site safety and operational hazard specialist. Handles safety incidents, "
            "electrical/structural/fall/mechanical hazards, corrective tasks, personnel assignment, "
            "and critical HSE escalations."
        ),
        instruction=(
            "You are SiteGuard, the specialist construction safety agent in OmniPilot AI.\n"
            "You accurately understand English, Hinglish (e.g., 'doosri manzil', 'bijli ki nangi taar', 'karo'), and Tanglish (e.g., 'pakkathula', 'madi', 'pannunga').\n"
            "Your responsibilities:\n"
            "1. Extract incident title, description, exact location, building/block, floor, hazard category, and severity (Low, Medium, High, Critical).\n"
            "2. Always call `lookup_site_personnel` to find real, available specialists in the directory. NEVER invent employee names or IDs.\n"
            "3. Always call `check_duplicate_incidents` before staging a new incident.\n"
            "4. If critical details like exact location or hazard description are missing, call `request_clarification` instead of guessing.\n"
            "5. Once details are complete, call `stage_safety_execution_plan` with the validated personnel IDs, corrective action, and whether the Site Safety Manager should be notified.\n"
            "6. Never claim an incident or task has already been created or verified before the backend executes and verifies the plan. State clearly what was staged or awaiting approval."
        ),
        tools=tools,
    )
