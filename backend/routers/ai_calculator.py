"""
AI Carbon Calculator — LangGraph multi-step pipeline.

POST /api/ai/carbon-calculator

Pipeline nodes:
  1. parse_input    — extract industry, scale, region from free text
  2. calculate      — compute Scope 1/2/3 emissions using emission factors
  3. recommend      — suggest carbon credits and reduction strategies
  4. format_output  — assemble final JSON response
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


# ── LangGraph State ───────────────────────────────────────────────────────────

class CarbonState(TypedDict):
    query:            str
    generate_report:  bool
    parsed:           dict
    emissions:        dict
    recommendations:  dict
    report_html:      Optional[str]
    error:            Optional[str]


# ── Graph Nodes ───────────────────────────────────────────────────────────────

def node_parse_input(state: CarbonState) -> CarbonState:
    """Extract structured metadata from the user's free-text query."""
    llm = _llm()
    prompt = f"""Extract business metadata from this description. Respond ONLY with valid JSON.

Description: "{state['query']}"

JSON format:
{{
  "industry": "detected industry",
  "sub_industry": "specific sub-sector",
  "region": "country or region",
  "scale": "small|medium|large|enterprise",
  "employees": estimated_number_or_null,
  "annual_revenue_usd": estimated_or_null,
  "notes": "brief extraction notes"
}}"""
    response = llm.invoke([
        SystemMessage(content="You are a carbon accounting expert. Output ONLY valid JSON."),
        HumanMessage(content=prompt),
    ])
    text = response.content.strip().lstrip("```json").lstrip("```").rstrip("```").strip()
    state["parsed"] = json.loads(text)
    return state


def node_calculate(state: CarbonState) -> CarbonState:
    """Calculate Scope 1, 2, 3 emissions using standard emission factors."""
    llm = _llm(temperature=0.2)
    prompt = f"""Calculate detailed carbon emissions. Respond ONLY with valid JSON.

Business profile:
{json.dumps(state['parsed'], indent=2)}

Original description: "{state['query']}"

JSON format:
{{
  "total_emissions_tco2e": number,
  "scope1_tco2e": number,
  "scope2_tco2e": number,
  "scope3_tco2e": number,
  "scope1_breakdown": {{"stationary_combustion": number, "mobile_combustion": number, "process_emissions": number, "fugitive_emissions": number}},
  "scope2_breakdown": {{"purchased_electricity": number, "purchased_heat": number, "purchased_cooling": number}},
  "scope3_breakdown": {{"business_travel": number, "employee_commute": number, "supply_chain": number, "waste": number, "other": number}},
  "emission_factors_used": {{"source": "string", "methodology": "string"}},
  "calculation_confidence": number_0_to_1,
  "calculation_notes": "string"
}}

Use real emission factors: coal 2.4 tCO2e/MWh, gas 1.2 tCO2e/MWh, grid electricity 0.4 tCO2e/MWh average."""
    response = llm.invoke([
        SystemMessage(content="You are a GHG Protocol certified carbon accountant. Output ONLY valid JSON."),
        HumanMessage(content=prompt),
    ])
    text = response.content.strip().lstrip("```json").lstrip("```").rstrip("```").strip()
    state["emissions"] = json.loads(text)
    return state


def node_recommend(state: CarbonState) -> CarbonState:
    """Generate credit recommendations and reduction strategies."""
    llm = _llm()
    prompt = f"""Generate carbon credit recommendations and reduction strategies. Respond ONLY with valid JSON.

Emissions data:
{json.dumps(state['emissions'], indent=2)}

Business profile:
{json.dumps(state['parsed'], indent=2)}

JSON format:
{{
  "credits_needed": number,
  "recommended_credits": [
    {{"type": "VCS|Gold Standard|CDM|CAR", "name": "full name", "quantity": number, "price_per_credit_usd": number, "total_cost_usd": number, "quality": "premium|high|medium", "reasoning": "string"}}
  ],
  "reduction_strategies": [
    {{"strategy": "string", "potential_reduction_tco2e": number, "potential_reduction_pct": number, "timeframe": "immediate|6_months|1_year|3_years", "capex_usd": number, "annual_savings_usd": number, "difficulty": "easy|medium|hard"}}
  ],
  "net_zero_roadmap": {{"year_target": number, "key_milestones": ["string"]}},
  "priority_actions": ["string"]
}}"""
    response = llm.invoke([
        SystemMessage(content="You are a carbon markets expert. Output ONLY valid JSON."),
        HumanMessage(content=prompt),
    ])
    text = response.content.strip().lstrip("```json").lstrip("```").rstrip("```").strip()
    state["recommendations"] = json.loads(text)
    return state


def node_generate_report(state: CarbonState) -> CarbonState:
    """Optionally generate an HTML report."""
    if not state.get("generate_report"):
        return state
    llm = _llm(temperature=0.3)
    prompt = f"""Generate a professional carbon footprint assessment report in full HTML.

Data:
Parsed:          {json.dumps(state['parsed'])}
Emissions:       {json.dumps(state['emissions'])}
Recommendations: {json.dumps(state['recommendations'])}
Query:           "{state['query']}"

Include: Executive Summary, Methodology, Scope 1/2/3 breakdown tables, Credit Recommendations, 
Reduction Roadmap, Net-Zero Timeline. Use inline CSS, professional green theme (#059669)."""
    response = llm.invoke([
        SystemMessage(content="You are a professional sustainability report writer. Output complete HTML."),
        HumanMessage(content=prompt),
    ])
    state["report_html"] = response.content
    return state


def node_handle_error(state: CarbonState) -> CarbonState:
    state["error"] = "AI pipeline failed. Please try again."
    return state


# ── Build Graph ───────────────────────────────────────────────────────────────

def _build_graph() -> Any:
    g = StateGraph(CarbonState)
    g.add_node("parse",     node_parse_input)
    g.add_node("calculate", node_calculate)
    g.add_node("recommend", node_recommend)
    g.add_node("report",    node_generate_report)

    g.add_edge(START,       "parse")
    g.add_edge("parse",     "calculate")
    g.add_edge("calculate", "recommend")
    g.add_edge("recommend", "report")
    g.add_edge("report",    END)
    return g.compile()


_graph = None

def get_graph():
    global _graph
    if _graph is None:
        _graph = _build_graph()
    return _graph


# ── Request / Response ────────────────────────────────────────────────────────

class CarbonCalcRequest(BaseModel):
    query:           str  = Field(..., min_length=10, description="Description of the business or activity")
    generate_report: bool = Field(default=False)


# ── Endpoint ──────────────────────────────────────────────────────────────────

@router.post("/carbon-calculator")
async def carbon_calculator(req: CarbonCalcRequest):
    """
    Multi-step AI carbon footprint calculator powered by LangGraph.
    Returns Scope 1/2/3 breakdown, credit recommendations, and reduction roadmap.
    """
    try:
        graph = get_graph()

        initial_state: CarbonState = {
            "query":           req.query,
            "generate_report": req.generate_report,
            "parsed":          {},
            "emissions":       {},
            "recommendations": {},
            "report_html":     None,
            "error":           None,
        }

        result = graph.invoke(initial_state)

        if result.get("error"):
            raise HTTPException(500, {"success": False, "message": result["error"], "code": "PIPELINE_ERROR"})

        emissions       = result["emissions"]
        recommendations = result["recommendations"]

        return {
            "success": True,
            "data": {
                "industry":              result["parsed"].get("industry"),
                "sub_industry":          result["parsed"].get("sub_industry"),
                "region":                result["parsed"].get("region"),
                "scale":                 result["parsed"].get("scale"),
                "total_emissions":       emissions.get("total_emissions_tco2e"),
                "scope1":                emissions.get("scope1_tco2e"),
                "scope2":                emissions.get("scope2_tco2e"),
                "scope3":                emissions.get("scope3_tco2e"),
                "scope1_breakdown":      emissions.get("scope1_breakdown"),
                "scope2_breakdown":      emissions.get("scope2_breakdown"),
                "scope3_breakdown":      emissions.get("scope3_breakdown"),
                "confidence":            emissions.get("calculation_confidence"),
                "calculation_method":    emissions.get("emission_factors_used"),
                "credits_needed":        recommendations.get("credits_needed"),
                "recommended_credits":   recommendations.get("recommended_credits", []),
                "reduction_strategies":  recommendations.get("reduction_strategies", []),
                "net_zero_roadmap":      recommendations.get("net_zero_roadmap"),
                "priority_actions":      recommendations.get("priority_actions", []),
                "report_html":           result.get("report_html"),
                "query":                 req.query,
            }
        }

    except HTTPException:
        raise
    except Exception as exc:
        logger.error(f"carbon_calculator error: {exc}\n{traceback.format_exc()}")
        raise HTTPException(500, {"success": False, "message": "Carbon calculator failed.", "code": "INTERNAL_ERROR"})
