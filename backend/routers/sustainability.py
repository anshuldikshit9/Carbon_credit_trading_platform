"""M4 — Sustainability Intelligence — footprint history, analytics, recommendations."""
from __future__ import annotations
import logging, traceback, uuid
from datetime import datetime, timezone
from typing import Optional
from fastapi import APIRouter, HTTPException, Query
from pydantic import BaseModel, Field
from database import get_db
logger = logging.getLogger(__name__)
router = APIRouter()

class FootprintRecord(BaseModel):
    user_id:           str   = Field(..., min_length=1)
    carbon_kg:         float = Field(..., ge=0, description="kg CO2e for this period")
    plastic_kg:        float = Field(default=0, ge=0)
    water_liters:      float = Field(default=0, ge=0)
    energy_kwh:        float = Field(default=0, ge=0)
    transport_km:      float = Field(default=0, ge=0)
    category:          str   = Field(default="general")
    period:            str   = Field(default="monthly", description="daily|weekly|monthly")
    source:            str   = Field(default="calculator", description="How this was measured")
    notes:             Optional[str] = None

EMISSION_BENCHMARKS = {
    "carbon_kg":    500,   # kg CO2e/month global average
    "plastic_kg":   4.5,   # kg plastic/month
    "water_liters": 3000,  # liters/month
    "energy_kwh":   350,   # kWh/month
}

def _sustainability_score(record: dict) -> int:
    """0=worst, 100=best sustainability."""
    score = 100
    for key, benchmark in EMISSION_BENCHMARKS.items():
        val = float(record.get(key, 0))
        if val > 0 and benchmark > 0:
            ratio  = val / benchmark
            penalty = min(int((ratio - 1) * 20), 25) if ratio > 1 else 0
            score  -= penalty
    return max(0, min(100, score))

def _generate_recommendations(history: list[dict]) -> list[str]:
    recs = []
    if not history:
        return ["Start tracking your footprint to get personalized recommendations."]

    avg_carbon = sum(h.get("carbon_kg", 0) for h in history) / len(history)
    avg_plastic = sum(h.get("plastic_kg", 0) for h in history) / len(history)
    avg_energy = sum(h.get("energy_kwh", 0) for h in history) / len(history)

    if avg_carbon > EMISSION_BENCHMARKS["carbon_kg"] * 1.2:
        recs.append("Your carbon emissions are above average. Consider offsetting with verified carbon credits.")
    if avg_plastic > EMISSION_BENCHMARKS["plastic_kg"] * 1.5:
        recs.append("High plastic usage detected. Switch to reusable alternatives to reduce plastic footprint.")
    if avg_energy > EMISSION_BENCHMARKS["energy_kwh"] * 1.3:
        recs.append("Energy consumption is elevated. Consider renewable energy sources or efficiency improvements.")
    if len(history) >= 3:
        recent_trend = history[-1].get("carbon_kg", 0) - history[-3].get("carbon_kg", 0)
        if recent_trend > 50:
            recs.append("Your carbon emissions have been increasing. Review recent activity categories.")
        elif recent_trend < -50:
            recs.append("Great progress! Your carbon emissions are trending downward. Keep it up!")
    if not recs:
        recs.append("You are within sustainable benchmarks. Consider purchasing carbon credits to go carbon neutral.")
    return recs

@router.post("/footprint")
async def record_footprint(rec: FootprintRecord):
    try:
        db     = await get_db()
        doc_id = str(uuid.uuid4())
        score  = _sustainability_score(rec.model_dump())
        doc    = {
            "id": doc_id,
            **rec.model_dump(),
            "sustainability_score": score,
            "created_at": datetime.now(timezone.utc).isoformat(),
        }
        await db["footprint_history"].insert_one(doc)

        # Update sustainability profile
        await db["sustainability_profiles"].update_one(
            {"user_id": rec.user_id},
            {"$set": {"user_id": rec.user_id, "last_score": score,
                      "updated_at": datetime.now(timezone.utc).isoformat()},
             "$inc": {"total_records": 1}},
            upsert=True,
        )
        return {"success": True, "id": doc_id, "sustainability_score": score}
    except Exception as e:
        logger.error(f"record_footprint error: {e}\n{traceback.format_exc()}")
        raise HTTPException(500, {"success": False, "message": "Failed to save footprint."})

@router.get("/history")
async def get_history(user_id: str = Query(...), limit: int = Query(default=12, ge=1, le=100)):
    try:
        db   = await get_db()
        docs = await db["footprint_history"].find(
            {"user_id": user_id}, {"_id": 0}
        ).sort("created_at", -1).limit(limit).to_list(length=limit)
        return {"success": True, "count": len(docs), "history": docs}
    except Exception as e:
        logger.error(f"get_history error: {e}")
        return {"success": False, "count": 0, "history": [], "error": "Database unavailable"}

@router.get("/analytics")
async def get_analytics(user_id: str = Query(...)):
    try:
        db   = await get_db()
        docs = await db["footprint_history"].find(
            {"user_id": user_id}, {"_id": 0}
        ).sort("created_at", 1).to_list(length=100)

        if not docs:
            return {"success": True, "data": {"message": "No footprint history found.", "history": [], "summary": {"total_carbon_kg": 0, "avg_carbon_kg": 0, "total_plastic_kg": 0, "avg_energy_kwh": 0, "records_count": 0, "latest_score": 0, "benchmarks": EMISSION_BENCHMARKS}, "monthly_trend": []}}

        import pandas as pd
        df = pd.DataFrame(docs)
        summary = {
            "total_carbon_kg":  round(df.get("carbon_kg", pd.Series()).sum(), 2),
            "avg_carbon_kg":    round(df.get("carbon_kg", pd.Series()).mean(), 2),
            "total_plastic_kg": round(df.get("plastic_kg", pd.Series(dtype=float)).sum(), 2),
            "avg_energy_kwh":   round(df.get("energy_kwh", pd.Series(dtype=float)).mean(), 2),
            "records_count":    len(docs),
            "latest_score":     docs[-1].get("sustainability_score", 0) if docs else 0,
            "benchmarks":       EMISSION_BENCHMARKS,
        }
        monthly = []
        if "created_at" in df.columns:
            df["month"] = pd.to_datetime(df["created_at"]).dt.to_period("M").astype(str)
            monthly = df.groupby("month")[["carbon_kg","plastic_kg","energy_kwh"]].sum().reset_index().to_dict("records")

        return {"success": True, "data": {"summary": summary, "monthly_trend": monthly, "history": docs}}
    except Exception as e:
        logger.error(f"get_analytics error: {e}")
        return {"success": False, "data": {"message": "Database unavailable", "history": [], "summary": {"total_carbon_kg": 0, "avg_carbon_kg": 0, "total_plastic_kg": 0, "avg_energy_kwh": 0, "records_count": 0, "latest_score": 0, "benchmarks": EMISSION_BENCHMARKS}, "monthly_trend": []}}

@router.get("/recommendations")
async def get_recommendations(user_id: str = Query(...)):
    try:
        db   = await get_db()
        docs = await db["footprint_history"].find(
            {"user_id": user_id}, {"_id": 0}
        ).sort("created_at", -1).limit(6).to_list(length=6)
        recs = _generate_recommendations(docs)
        return {"success": True, "recommendations": recs, "based_on_records": len(docs)}
    except Exception as e:
        logger.error(f"get_recommendations error: {e}")
        return {"success": True, "recommendations": ["Connect to database to get personalized recommendations.", "Start tracking your footprint to get personalized recommendations."], "based_on_records": 0}

@router.get("/score")
async def get_score(user_id: str = Query(...)):
    db  = await get_db()
    doc = await db["sustainability_profiles"].find_one({"user_id": user_id}, {"_id": 0})
    if not doc:
        return {"success": True, "score": None, "message": "No data yet."}
    return {"success": True, "score": doc.get("last_score"), "total_records": doc.get("total_records", 0)}


# ── Carbon Offset History ────────────────────────────────────────────────────

class OffsetRecord(BaseModel):
    user_id:       str  = Field(..., min_length=1)
    credits_offset: float = Field(..., ge=0, description="Tonnes of CO2 offset")
    project_name:  Optional[str] = None
    project_type:  Optional[str] = None
    cost_usd:      float = Field(default=0, ge=0)
    credit_standard: Optional[str] = None  # VCS, Gold Standard, CDM
    notes:         Optional[str] = None

@router.post("/offset")
async def record_offset(rec: OffsetRecord):
    """Record a carbon offset purchase — links sustainability to trading."""
    try:
        db     = await get_db()
        doc_id = str(uuid.uuid4())
        doc    = {
            "id": doc_id,
            **rec.model_dump(),
            "created_at": datetime.now(timezone.utc).isoformat(),
        }
        await db["carbon_offsets"].insert_one(doc)

        # Update profile totals
        await db["sustainability_profiles"].update_one(
            {"user_id": rec.user_id},
            {"$inc": {"total_offset_tons": rec.credits_offset,
                      "total_offset_cost": rec.cost_usd}},
            upsert=True,
        )
        return {"success": True, "id": doc_id, "offset_tons": rec.credits_offset}
    except Exception as e:
        logger.error(f"record_offset error: {e}")
        raise HTTPException(500, {"success": False, "message": "Failed to record offset."})

@router.get("/offset-history")
async def get_offset_history(user_id: str = Query(...)):
    """Return a user's carbon offset purchase history."""
    db   = await get_db()
    docs = await db["carbon_offsets"].find(
        {"user_id": user_id}, {"_id": 0}
    ).sort("created_at", -1).to_list(length=100)
    total_tons = sum(d.get("credits_offset", 0) for d in docs)
    return {"success": True, "count": len(docs), "total_offset_tons": round(total_tons, 2), "history": docs}
