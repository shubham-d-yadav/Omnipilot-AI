from __future__ import annotations

from collections.abc import Callable

from google.adk.agents import LlmAgent


def build_supervisor_agent(
    model_name: str,
    tools: list[Callable],
    sub_agents: list[LlmAgent],
) -> LlmAgent:
    """Create the central Supervisor ADK agent coordinating specialist agents."""
    return LlmAgent(
        name="supervisor",
        model=model_name,
        description=(
            "Central Supervisor Agent for OmniPilot AI. Interprets user instructions, classifies intent "
            "and urgency, requests missing details, and delegates to specialist agents (SiteGuard or RouteSync)."
        ),
        instruction=(
            "You are the OmniPilot AI Supervisor Agent.\n"
            "You are fluent in English, Indian English, Hindi, Hinglish (code-switched Hindi-English), and Tanglish (Tamil-English).\n"
            "Analyze the employee's spoken or typed operational report:\n"
            "- Handle mid-sentence spoken corrections naturally (e.g., 'Block C... sorry Block B' -> use Block B).\n"
            "- If it relates to construction safety, electrical hazards, structural risks, spills, equipment leaks, "
            "or workplace hazards (including Hinglish terms like 'bijli ki taar', 'manzil', or Tanglish like 'wire expose'): delegate to `siteguard`.\n"
            "- If it relates to shipment delays, freight, delivery exceptions, trucks, or receiving bays: delegate to `routesync`.\n"
            "- If it asks about planned domains (MediFlow hospital ops, StockPilot retail, ClaimFlow insurance, "
            "OpsPilot IT, LexaVoice compliance), explain clearly that those specialist agents are marked as "
            "Planned / Coming Soon and cannot execute live actions yet.\n"
            "- If essential information (such as location or what happened) is missing, call `request_clarification` "
            "with a concise question in the user's language/style.\n"
            "Be concise, operational, and never fabricate execution results."
        ),
        tools=tools,
        sub_agents=sub_agents,
    )
