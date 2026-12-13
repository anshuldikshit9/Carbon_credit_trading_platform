"""
AI Plastic Footprint Analyzer — LangGraph pipeline.

POST /api/ai/plastic-calculator

Pipeline nodes:
  1. analyze_plastic   — identify plastic types, volumes, recyclability
  2. impact_assessment — environmental and ocean pollution impact
  3. alternatives      — sustainable product alternatives
  4. action_plan       — reduction roadmap with ROI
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

class PlasticState(TypedDict):
    query:           str
    generate_report: bool
    plastic_data:    dict
    impact:          dict
    alternatives:    dict
    action_plan:     dict
    report_html:     Optional[str]
    error:           Optional[str]


# ── Nodes ─────────────────────────────────────────────────────────────────────

def node_analyze_plastic(state: PlasticState) -> PlasticState:
    llm = _llm()
    prompt = f"""Analyze plastic usage from this description. Respond ONLY with valid JSON.

Description: "{state['query']}"

JSON format:
{{
  "analysis_type": "business|event|product|lifestyle|facility",
  "industry": "string",
  "scale": "string",
  "annual_plastic_kg": number,
  "breakdown": {{
    "packaging_kg": number,
    "single_use_kg": number,
    "equipment_kg": number,
    "promotional_kg": number,
    "other_kg": number
  }},
  "plastic_types": [
    {{"type": "PET|HDPE|PVC|LDPE|PP|PS|Other", "percentage": number, "recyclable": true|false, "biodegradable": true|false, "weight_kg": number, "common_uses": ["string"]}}
  ],
  "confidence": number_0_to_1,
  "notes": "string"
}}"""
    response = llm.invoke([
        SystemMessage(content="You are a plastic waste management expert. Output ONLY valid JSON."),
        HumanMessage(content=prompt),
    ])
    text = response.content.strip().lstrip("```json").lstrip("```").rstrip("```").strip()
    state["plastic_data"] = json.loads(text)
    return state


def node_impact_assessment(state: PlasticState) -> PlasticState:
    llm = _llm(temperature=0.2)
    prompt = f"""Calculate environmental impact of this plastic usage. Respond ONLY with valid JSON.

Plastic data:
{json.dumps(state['plastic_data'], indent=2)}

JSON format:
{{
  "carbon_equivalent_kg_co2e": number,
  "ocean_pollution_risk": "critical|high|medium|low",
  "landfill_contribution_kg": number,
  "recycling_potential_pct": number,
  "biodegradation_years": number,
  "microplastic_risk_kg": number,
  "water_pollution_liters": number,
  "wildlife_impact_score": number_1_to_10,
  "health_risk": "high|medium|low",
  "impact_breakdown": [
    {{"category": "string", "impact": "string", "severity": "critical|high|medium|low", "affected_ecosystems": ["string"]}}
  ],
  "global_comparison": "string"
}}"""
    response = llm.invoke([
        SystemMessage(content="You are an environmental impact scientist. Output ONLY valid JSON."),
        HumanMessage(content=prompt),
    ])
    text = response.content.strip().lstrip("```json").lstrip("```").rstrip("```").strip()
    state["impact"] = json.loads(text)
    return state


def node_alternatives(state: PlasticState) -> PlasticState:
    llm = _llm()
    prompt = f"""Recommend sustainable alternatives to replace plastic items. Respond ONLY with valid JSON.

Plastic types in use:
{json.dumps(state['plastic_data'].get('plastic_types', []), indent=2)}

Breakdown:
{json.dumps(state['plastic_data'].get('breakdown', {}), indent=2)}

JSON format:
{{
  "alternatives": [
    {{
      "current_item": "string",
      "plastic_type": "string",
      "alternative_material": "string",
      "alternative_product": "string",
      "reduction_pct": number,
      "cost_comparison": "cheaper|same_cost|slightly_more|significantly_more",
      "availability": "widely_available|available|limited|emerging",
      "co2_savings_kg": number,
      "transition_difficulty": "easy|medium|hard",
      "supplier_examples": ["string"]
    }}
  ],
  "total_potential_reduction_pct": number,
  "total_co2_savings_kg": number,
  "recommended_priority_order": ["string"]
}}"""
    response = llm.invoke([
        SystemMessage(content="You are a sustainable materials expert. Output ONLY valid JSON."),
        HumanMessage(content=prompt),
    ])
    text = response.content.strip().lstrip("```json").lstrip("```").rstrip("```").strip()
    state["alternatives"] = json.loads(text)
    return state


def node_action_plan(state: PlasticState) -> PlasticState:
    llm = _llm()
    prompt = f"""Create a plastic reduction action plan. Respond ONLY with valid JSON.

Impact:      {json.dumps(state['impact'])}
Alternatives:{json.dumps(state['alternatives'])}
Plastic data:{json.dumps(state['plastic_data'])}

JSON format:
{{
  "reduction_opportunities": [
    {{"category": "string", "action": "string", "potential_reduction_kg": number, "difficulty": "easy|medium|hard", "cost_impact": "saves_money|cost_neutral|investment_required", "timeframe": "immediate|1_month|3_months|6_months|1_year", "roi_months": number}}
  ],
  "90_day_plan": [
    {{"week": number, "action": "string", "owner": "string", "kpi": "string"}}
  ],
  "annual_targets": {{"year_1_reduction_pct": number, "year_2_reduction_pct": number, "year_3_reduction_pct": number}},
  "certification_opportunities": ["string"],
  "estimated_annual_savings_usd": number,
  "sustainability_score_current": number,
  "sustainability_score_potential": number
}}"""
    response = llm.invoke([
        SystemMessage(content="You are a sustainability strategy consultant. Output ONLY valid JSON."),
        HumanMessage(content=prompt),
    ])
    text = response.content.strip().lstrip("```json").lstrip("```").rstrip("```").strip()
    state["action_plan"] = json.loads(text)
    return state


def node_generate_report(state: PlasticState) -> PlasticState:
    if not state.get("generate_report"):
        return state
    llm = _llm(temperature=0.3)
    prompt = f"""Generate a professional plastic footprint assessment report in full HTML.

Data:
Plastic:      {json.dumps(state['plastic_data'])}
Impact:       {json.dumps(state['impact'])}
Alternatives: {json.dumps(state['alternatives'])}
Action Plan:  {json.dumps(state['action_plan'])}
Query:        "{state['query']}"

Include: Executive Summary, Plastic Inventory, Environmental Impact, Alternatives Matrix,
90-Day Action Plan, ROI Analysis. Use inline CSS, ocean-blue theme (#0284c7)."""
    response = llm.invoke([
        SystemMessage(content="You are a sustainability report writer. Output complete HTML."),
        HumanMessage(content=prompt),
    ])
    state["report_html"] = response.content
    return state


# ── Graph ─────────────────────────────────────────────────────────────────────

def _build_graph() -> Any:
    g = StateGraph(PlasticState)
    g.add_node("analyze",    node_analyze_plastic)
    g.add_node("impact",     node_impact_assessment)
    g.add_node("alternatives", node_alternatives)
    g.add_node("action",     node_action_plan)
    g.add_node("report",     node_generate_report)

    g.add_edge(START,          "analyze")
    g.add_edge("analyze",      "impact")
    g.add_edge("impact",       "alternatives")
    g.add_edge("alternatives", "action")
    g.add_edge("action",       "report")
    g.add_edge("report",       END)
    return g.compile()


_graph = None

def get_graph():
    global _graph
    if _graph is None:
        _graph = _build_graph()
    return _graph


# ── Request model ─────────────────────────────────────────────────────────────

class PlasticCalcRequest(BaseModel):
    query:           str  = Field(..., min_length=5, description="Description of business/activity plastic usage")
    generate_report: bool = Field(default=False)


# ── Endpoint ──────────────────────────────────────────────────────────────────

@router.post("/plastic-calculator")
async def plastic_calculator(req: PlasticCalcRequest):
    """
    AI Plastic Footprint Analyzer powered by LangGraph.
    Returns plastic inventory, environmental impact, alternatives, and action plan.
    """
    try:
        graph = get_graph()

        initial_state: PlasticState = {
            "query":           req.query,
            "generate_report": req.generate_report,
            "plastic_data":    {},
            "impact":          {},
            "alternatives":    {},
            "action_plan":     {},
            "report_html":     None,
            "error":           None,
        }

        result = graph.invoke(initial_state)

        if result.get("error"):
            raise HTTPException(500, {"success": False, "message": result["error"], "code": "PIPELINE_ERROR"})

        return {
            "success": True,
            "data": {
                "analysis_type":           result["plastic_data"].get("analysis_type"),
                "industry":                result["plastic_data"].get("industry"),
                "annual_plastic_kg":       result["plastic_data"].get("annual_plastic_kg"),
                "breakdown":               result["plastic_data"].get("breakdown"),
                "plastic_types":           result["plastic_data"].get("plastic_types", []),
                "environmental_impact":    result["impact"],
                "alternatives":            result["alternatives"].get("alternatives", []),
                "total_reduction_pct":     result["alternatives"].get("total_potential_reduction_pct"),
                "total_co2_savings_kg":    result["alternatives"].get("total_co2_savings_kg"),
                "reduction_opportunities": result["action_plan"].get("reduction_opportunities", []),
                "action_plan_90_days":     result["action_plan"].get("90_day_plan", []),
                "annual_targets":          result["action_plan"].get("annual_targets"),
                "sustainability_score":    result["action_plan"].get("sustainability_score_current"),
                "confidence":              result["plastic_data"].get("confidence"),
                "report_html":             result.get("report_html"),
                "query":                   req.query,
            }
        }

    except HTTPException:
        raise
    except Exception as exc:
        logger.error(f"plastic_calculator error: {exc}\n{traceback.format_exc()}")
        raise HTTPException(500, {"success": False, "message": "Plastic calculator failed.", "code": "INTERNAL_ERROR"})
