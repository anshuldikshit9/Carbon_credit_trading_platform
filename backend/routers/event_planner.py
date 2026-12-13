"""
Sustainable Event Planner — LangGraph pipeline.

POST /api/ai/event-planner

Pipeline nodes:
  1. analyze_event        — parse event details, estimate baseline impact
  2. sustainability_plan  — venue, catering, transport, waste recommendations
  3. vendor_suggestions   — eco-friendly vendor and location suggestions
  4. budget_optimisation  — ROI, savings, certification opportunities
  5. generate_report      — optional full HTML report
"""
from __future__ import annotations

import json
import logging
import os
import traceback
from typing import Any, Optional, TypedDict

from fastapi import APIRouter, HTTPException
from langchain_core.messages import HumanMessage, SystemMessage
from langchain_groq import ChatGroq
from langgraph.graph import END, START, StateGraph
from pydantic import BaseModel, Field

logger = logging.getLogger(__name__)
router = APIRouter()

GROQ_API_KEY = os.getenv("GROQ_API_KEY", "")
GROQ_MODEL   = os.getenv("GROQ_MODEL", "openai/gpt-oss-120b")


def _llm(temperature: float = 0.3) -> ChatGroq:
    if not GROQ_API_KEY:
        raise RuntimeError("GROQ_API_KEY is not set.")
    return ChatGroq(api_key=GROQ_API_KEY, model=GROQ_MODEL, temperature=temperature)


# ── State ─────────────────────────────────────────────────────────────────────

class EventState(TypedDict):
    event_type:          str
    attendees:           int
    duration_days:       float
    venue:               Optional[str]
    budget_usd:          Optional[float]
    sustainability_goals: Optional[str]
    description:         Optional[str]
    generate_report:     bool
    event_analysis:      dict
    sustainability_plan: dict
    vendor_suggestions:  dict
    budget_optimisation: dict
    report_html:         Optional[str]
    error:               Optional[str]


# ── Nodes ─────────────────────────────────────────────────────────────────────

def node_analyze_event(state: EventState) -> EventState:
    llm = _llm(temperature=0.2)
    prompt = f"""Analyze this event and estimate its baseline carbon footprint. Respond ONLY with valid JSON.

Event Details:
- Type: {state['event_type']}
- Attendees: {state['attendees']}
- Duration: {state['duration_days']} days
- Venue: {state.get('venue', 'Not specified')}
- Budget: ${state.get('budget_usd', 'Not specified')}
- Goals: {state.get('sustainability_goals', 'General sustainability')}
- Description: {state.get('description', 'Standard event')}

JSON format:
{{
  "estimated_carbon_footprint_kg": number,
  "carbon_per_attendee_kg": number,
  "waste_generation_kg": number,
  "energy_consumption_kwh": number,
  "water_usage_liters": number,
  "transport_emissions_kg": number,
  "catering_emissions_kg": number,
  "accommodation_emissions_kg": number,
  "baseline_score": number_0_to_100,
  "event_category": "conference|wedding|concert|corporate|festival|gala|workshop|other",
  "key_impact_areas": ["string"],
  "notes": "string"
}}"""
    response = llm.invoke([
        SystemMessage(content="You are a sustainable event carbon expert. Output ONLY valid JSON."),
        HumanMessage(content=prompt),
    ])
    text = response.content.strip().lstrip("```json").lstrip("```").rstrip("```").strip()
    state["event_analysis"] = json.loads(text)
    return state


def node_sustainability_plan(state: EventState) -> EventState:
    llm = _llm()
    prompt = f"""Create a detailed sustainability plan for this event. Respond ONLY with valid JSON.

Event analysis:
{json.dumps(state['event_analysis'], indent=2)}

Event: {state['event_type']} | {state['attendees']} attendees | {state['duration_days']} days

JSON format:
{{
  "recommendations": [
    {{"category": "Venue|Catering|Transport|Waste|Energy|Accommodation|Marketing|Other",
      "priority": "critical|high|medium|low",
      "recommendation": "string",
      "carbon_reduction_kg": number,
      "cost_impact": "saves_money|cost_neutral|small_investment|significant_investment",
      "implementation": "string",
      "difficulty": "easy|medium|hard",
      "timeline": "before_event|during_event|after_event"}}
  ],
  "catering_plan": {{
    "sustainable_options": ["string"],
    "local_sourcing_pct": number,
    "plant_based_options_pct": number,
    "waste_reduction_strategy": "string",
    "estimated_emission_reduction_kg": number
  }},
  "transport_plan": {{
    "public_transit_strategy": "string",
    "carpooling_strategy": "string",
    "carbon_offset_recommendation": "string",
    "shuttle_service": true|false,
    "estimated_emission_reduction_kg": number
  }},
  "waste_management": {{
    "zero_waste_feasibility": "achievable|challenging|aspirational",
    "recycling_strategy": "string",
    "composting_plan": "string",
    "digital_alternatives": ["string"],
    "diversion_rate_target_pct": number
  }},
  "energy_plan": {{
    "renewable_energy_options": ["string"],
    "led_lighting": true|false,
    "smart_hvac": true|false,
    "estimated_emission_reduction_kwh": number
  }},
  "total_potential_reduction_pct": number
}}"""
    response = llm.invoke([
        SystemMessage(content="You are a certified sustainable event planner. Output ONLY valid JSON."),
        HumanMessage(content=prompt),
    ])
    text = response.content.strip().lstrip("```json").lstrip("```").rstrip("```").strip()
    state["sustainability_plan"] = json.loads(text)
    return state


def node_vendor_suggestions(state: EventState) -> EventState:
    llm = _llm()
    prompt = f"""Suggest eco-friendly vendors and locations for this event. Respond ONLY with valid JSON.

Event type: {state['event_type']}
Attendees:  {state['attendees']}
Location hint: {state.get('venue', 'flexible')}

JSON format:
{{
  "venue_recommendations": [
    {{"name": "string", "type": "string", "green_certifications": ["LEED|BREEAM|Green Key|ISO 14001"], "features": ["string"], "capacity": number, "sustainability_score": number}}
  ],
  "catering_vendors": [
    {{"category": "string", "vendor_type": "string", "sustainability_features": ["string"], "certification": "string"}}
  ],
  "transport_options": [
    {{"type": "string", "provider_type": "string", "emission_factor": "string", "recommendation": "string"}}
  ],
  "waste_management_vendors": [
    {{"service": "string", "features": ["string"]}}
  ],
  "technology_tools": [
    {{"tool": "string", "purpose": "string", "benefit": "string"}}
  ],
  "certification_opportunities": [
    {{"name": "string", "issuer": "string", "requirements": ["string"], "benefit": "string"}}
  ]
}}"""
    response = llm.invoke([
        SystemMessage(content="You are an event sustainability consultant. Output ONLY valid JSON."),
        HumanMessage(content=prompt),
    ])
    text = response.content.strip().lstrip("```json").lstrip("```").rstrip("```").strip()
    state["vendor_suggestions"] = json.loads(text)
    return state


def node_budget_optimisation(state: EventState) -> EventState:
    llm = _llm(temperature=0.2)
    budget = state.get("budget_usd") or 10000
    prompt = f"""Optimize the budget for sustainable event planning. Respond ONLY with valid JSON.

Budget: ${budget}
Attendees: {state['attendees']}
Sustainability plan summary: {json.dumps(state['sustainability_plan'].get('recommendations', [])[:5])}

JSON format:
{{
  "budget_breakdown": [
    {{"category": "string", "conventional_cost_usd": number, "sustainable_cost_usd": number, "savings_usd": number, "notes": "string"}}
  ],
  "total_conventional_cost_usd": number,
  "total_sustainable_cost_usd": number,
  "net_savings_usd": number,
  "roi_summary": "string",
  "carbon_offset_cost_usd": number,
  "green_grants_available": ["string"],
  "sponsorship_opportunities": ["string"],
  "action_plan": {{
    "immediate": ["string"],
    "2_weeks_before": ["string"],
    "day_of": ["string"],
    "post_event": ["string"]
  }},
  "impact_metrics": {{
    "carbon_reduction_pct": number,
    "waste_reduction_pct": number,
    "cost_savings_pct": number,
    "sustainability_score": number_0_to_100
  }}
}}"""
    response = llm.invoke([
        SystemMessage(content="You are a sustainable event finance expert. Output ONLY valid JSON."),
        HumanMessage(content=prompt),
    ])
    text = response.content.strip().lstrip("```json").lstrip("```").rstrip("```").strip()
    state["budget_optimisation"] = json.loads(text)
    return state


def node_generate_report(state: EventState) -> EventState:
    if not state.get("generate_report"):
        return state
    llm = _llm(temperature=0.3)
    prompt = f"""Generate a professional sustainable event planning report in full HTML.

Event: {state['event_type']} | {state['attendees']} attendees | {state['duration_days']} days
Analysis:     {json.dumps(state['event_analysis'])}
Plan:         {json.dumps(state['sustainability_plan'])}
Vendors:      {json.dumps(state['vendor_suggestions'])}
Budget:       {json.dumps(state['budget_optimisation'])}

Include: Executive Summary, Carbon Impact Analysis, Sustainability Plan, Vendor Guide, 
Budget Breakdown, Action Timeline, Expected Impact Metrics.
Use inline CSS, eco-green theme (#10b981). Make it print-ready."""
    response = llm.invoke([
        SystemMessage(content="You are a sustainability report writer. Output complete HTML."),
        HumanMessage(content=prompt),
    ])
    state["report_html"] = response.content
    return state


# ── Graph ─────────────────────────────────────────────────────────────────────

def _build_graph() -> Any:
    g = StateGraph(EventState)
    g.add_node("analyze",     node_analyze_event)
    g.add_node("plan",        node_sustainability_plan)
    g.add_node("vendors",     node_vendor_suggestions)
    g.add_node("budget",      node_budget_optimisation)
    g.add_node("report",      node_generate_report)

    g.add_edge(START,     "analyze")
    g.add_edge("analyze", "plan")
    g.add_edge("plan",    "vendors")
    g.add_edge("vendors", "budget")
    g.add_edge("budget",  "report")
    g.add_edge("report",  END)
    return g.compile()


_graph = None

def get_graph():
    global _graph
    if _graph is None:
        _graph = _build_graph()
    return _graph


# ── Request model ─────────────────────────────────────────────────────────────

class EventPlanRequest(BaseModel):
    event_type:           str            = Field(..., min_length=2, description="Type of event (conference, wedding, etc.)")
    attendees:            int            = Field(..., ge=1, le=1000000)
    duration_days:        float          = Field(..., gt=0, le=365)
    venue:                Optional[str]  = None
    budget_usd:           Optional[float]= Field(default=None, ge=0)
    sustainability_goals: Optional[str]  = None
    description:          Optional[str]  = None
    generate_report:      bool           = False


# ── Endpoint ──────────────────────────────────────────────────────────────────

@router.post("/event-planner")
async def event_planner(req: EventPlanRequest):
    """
    AI Sustainable Event Planner powered by LangGraph.
    Returns carbon analysis, sustainability recommendations, vendor suggestions, and budget plan.
    """
    try:
        graph = get_graph()

        initial_state: EventState = {
            "event_type":          req.event_type,
            "attendees":           req.attendees,
            "duration_days":       req.duration_days,
            "venue":               req.venue,
            "budget_usd":          req.budget_usd,
            "sustainability_goals": req.sustainability_goals,
            "description":         req.description,
            "generate_report":     req.generate_report,
            "event_analysis":      {},
            "sustainability_plan": {},
            "vendor_suggestions":  {},
            "budget_optimisation": {},
            "report_html":         None,
            "error":               None,
        }

        result = graph.invoke(initial_state)

        if result.get("error"):
            raise HTTPException(500, {"success": False, "message": result["error"], "code": "PIPELINE_ERROR"})

        return {
            "success": True,
            "data": {
                "event_analysis":       result["event_analysis"],
                "recommendations":      result["sustainability_plan"].get("recommendations", []),
                "catering_plan":        result["sustainability_plan"].get("catering_plan"),
                "transport_plan":       result["sustainability_plan"].get("transport_plan"),
                "waste_management":     result["sustainability_plan"].get("waste_management"),
                "energy_plan":          result["sustainability_plan"].get("energy_plan"),
                "vendor_suggestions":   result["vendor_suggestions"],
                "budget_breakdown":     result["budget_optimisation"].get("budget_breakdown", []),
                "net_savings_usd":      result["budget_optimisation"].get("net_savings_usd"),
                "impact_metrics":       result["budget_optimisation"].get("impact_metrics"),
                "action_plan":          result["budget_optimisation"].get("action_plan"),
                "certification_opportunities": result["vendor_suggestions"].get("certification_opportunities", []),
                "report_html":          result.get("report_html"),
            }
        }

    except HTTPException:
        raise
    except Exception as exc:
        logger.error(f"event_planner error: {exc}\n{traceback.format_exc()}")
        raise HTTPException(500, {"success": False, "message": "Event planner failed.", "code": "INTERNAL_ERROR"})
