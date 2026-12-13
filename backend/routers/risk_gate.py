"""
M6 — Integration Risk Gate
Weighted composite risk: M1(40%) + M3(20%) + M2(15%) + M4(15%) + M5(10%)
Transaction lifecycle: pending → held | approved | rejected
"""
from __future__ import annotations
import logging, traceback, uuid, os
from datetime import datetime, timezone
from typing import Optional, Literal
from routers.auth import require_reviewer
from fastapi import Depends, APIRouter, HTTPException, Query
from pydantic import BaseModel, Field
from database import get_db
logger = logging.getLogger(__name__)
router = APIRouter()

# ── Weights (sum = 1.0) ───────────────────────────────────────────────────────
WEIGHTS = {"m1_integrity": 0.40, "m3_fraud": 0.20,
           "m2_volatility": 0.15, "m4_sustainability": 0.15, "m5_portfolio": 0.10}

LOW_MAX   = int(os.getenv("RISK_GATE_LOW_MAX",  "39"))
MED_MAX   = int(os.getenv("RISK_GATE_MED_MAX",  "69"))
AUTO_HOLD = int(os.getenv("RISK_AUTO_HOLD_THRESHOLD", "70"))


def composite_risk(scores: dict) -> tuple[int, dict]:
    """
    All inputs 0-100 where 100 = maximum risk.
    Missing modules default to 50 (neutral) with a flag.
    """
    contributions = {}
    total = 0.0
    missing = []
    for key, weight in WEIGHTS.items():
        val = scores.get(key)
        if val is None:
            val = 50
            missing.append(key)
        capped = min(max(float(val), 0), 100)
        contributions[key] = {"score": capped, "weight": weight,
                               "contribution": round(capped * weight, 2)}
        total += capped * weight

    risk_score = min(int(total), 100)
    level = "low" if risk_score <= LOW_MAX else ("medium" if risk_score <= MED_MAX else "high")
    return risk_score, {"risk_score": risk_score, "risk_level": level,
                        "contributions": contributions, "missing_modules": missing}


# ── Models ────────────────────────────────────────────────────────────────────

class RiskAssessRequest(BaseModel):
    transaction_id:   Optional[str] = None
    user_id:          str = Field(..., min_length=1)
    tx_amount_usd:    float = Field(..., ge=0)
    credit_quantity:  float = Field(..., ge=0)
    # Optional pre-computed module scores (0-100)
    m1_integrity_score:    Optional[float] = None  # high integrity = LOW risk
    m3_fraud_score:        Optional[float] = None
    m2_volatility_score:   Optional[float] = None
    m4_sustainability_risk: Optional[float] = None
    m5_portfolio_risk:     Optional[float] = None
    # Raw fraud features for inline analysis
    wallet_age_days:       float = Field(default=30, ge=0)
    tx_freq_24h:           float = Field(default=1,  ge=0)

class AuditorDecision(BaseModel):
    transaction_id: str
    decision:       Literal["approved", "rejected", "investigating"]
    notes:          Optional[str] = None


# ── Endpoints ─────────────────────────────────────────────────────────────────

@router.post("/assess")
async def assess_transaction(req: RiskAssessRequest):
    """Compute composite risk and decide: approve / hold / reject."""
    try:
        db = await get_db()
        tx_id = req.transaction_id or str(uuid.uuid4())

        # --- M1: integrity score (0=low integrity=high risk, 100=fully verified=low risk)
        # We invert: risk = 100 - integrity
        m1_raw = req.m1_integrity_score if req.m1_integrity_score is not None else 80
        m1_risk = 100 - m1_raw

        # --- M3: run fraud model if score not provided
        m3_score = req.m3_fraud_score
        if m3_score is None:
            try:
                from ml.fraud_pipeline import analyze_transaction
                fa = analyze_transaction({
                    "tx_amount_usd": req.tx_amount_usd,
                    "credit_quantity": req.credit_quantity,
                    "wallet_age_days": req.wallet_age_days,
                    "tx_freq_24h": req.tx_freq_24h,
                    "repeated_tx_count": 0,
                    "price_deviation_pct": 0,
                    "avg_tx_value_usd": req.tx_amount_usd,
                    "recent_volume_30d": req.tx_amount_usd * 3,
                    "time_since_prev_tx_h": 24,
                    "counterparty_count": 3,
                    "unusual_freq_flag": 0,
                    "new_wallet_flag": int(req.wallet_age_days < 7),
                })
                m3_score = float(fa["risk_score"])
            except Exception:
                m3_score = None  # will default to 50

        scores_in = {
            "m1_integrity":     m1_risk,
            "m3_fraud":         m3_score,
            "m2_volatility":    req.m2_volatility_score,
            "m4_sustainability": req.m4_sustainability_risk,
            "m5_portfolio":     req.m5_portfolio_risk,
        }

        risk_score, breakdown = composite_risk(scores_in)

        # Root cause explanations
        root_causes = []
        if m1_risk > 60:
            root_causes.append(f"M1: Low transaction integrity (integrity={req.m1_integrity_score}/100, risk={m1_risk}/100)")
        if m3_score and m3_score > 60:
            root_causes.append(f"M3: High fraud risk score ({m3_score}/100)")
        if req.m2_volatility_score and req.m2_volatility_score > 60:
            root_causes.append(f"M2: High market volatility ({req.m2_volatility_score}/100)")
        if req.m4_sustainability_risk and req.m4_sustainability_risk > 60:
            root_causes.append(f"M4: High sustainability risk ({req.m4_sustainability_risk}/100)")
        if req.m5_portfolio_risk and req.m5_portfolio_risk > 60:
            root_causes.append(f"M5: High portfolio risk ({req.m5_portfolio_risk}/100)")
        if breakdown["missing_modules"]:
            root_causes.append(f"Missing module inputs: {', '.join(breakdown['missing_modules'])} — defaulted to neutral score (50)")

        # Decision
        if risk_score >= AUTO_HOLD:
            status   = "held"
            action   = "Transaction held pending auditor review."
        elif risk_score >= MED_MAX:
            status   = "held"
            action   = "Medium-high risk transaction held for review."
        else:
            status   = "approved"
            action   = "Transaction approved. Low composite risk."

        doc = {
            "transaction_id":   tx_id,
            "user_id":          req.user_id,
            "tx_amount_usd":    req.tx_amount_usd,
            "credit_quantity":  req.credit_quantity,
            "risk_score":       risk_score,
            "risk_level":       breakdown["risk_level"],
            "status":           status,
            "contributions":    breakdown["contributions"],
            "missing_modules":  breakdown["missing_modules"],
            "root_causes":      root_causes,
            "action":           action,
            "created_at":       datetime.now(timezone.utc).isoformat(),
            "updated_at":       datetime.now(timezone.utc).isoformat(),
            "auditor_decision": None,
        }
        await db["risk_assessments"].insert_one(doc)
        doc.pop("_id", None)

        return {"success": True, "transaction_id": tx_id, "status": status,
                "risk_score": risk_score, "breakdown": breakdown, "action": action}

    except HTTPException: raise
    except Exception as e:
        logger.error(f"risk_assess error: {e}\n{traceback.format_exc()}")
        raise HTTPException(500, {"success": False, "message": "Risk assessment failed."})


@router.post("/decision")
async def auditor_decision(req: AuditorDecision, reviewer: dict = Depends(require_reviewer)):
    """Auditor approves / rejects a held transaction."""
    db  = await get_db()
    doc = await db["risk_assessments"].find_one({"transaction_id": req.transaction_id})
    if not doc:
        raise HTTPException(404, {"success": False, "message": "Transaction not found."})
    if doc.get("status") not in ("held",):
        raise HTTPException(400, {"success": False,
                                  "message": f"Transaction is already '{doc.get('status')}'."})

    now = datetime.now(timezone.utc).isoformat()
    result = await db["risk_assessments"].update_one(
        {"_id": doc["_id"], "status": "held"},
        {"$set": {"status": req.decision, "auditor_decision": {
            "decision": req.decision, "reviewer_id": reviewer["id"],
            "notes": req.notes, "decided_at": now,
        }, "updated_at": now}},
    )
    if not result.modified_count:
        raise HTTPException(409, "Already reviewed")
    await db["audit_logs"].insert_one({
        "event_id":       str(uuid.uuid4()),
        "transaction_id": req.transaction_id,
        "event_type":     "auditor_decision",
        "module":         "M6_RISK_GATE",
        "decision":       req.decision,
        "reviewer_id":    reviewer["id"],
        "notes":          req.notes,
        "timestamp":      now,
    })
    return {"success": True, "message": f"Transaction {req.decision}."}


@router.get("/held", dependencies=[Depends(require_reviewer)])
async def get_held_transactions(limit: int = Query(default=50, ge=1, le=200)):
    try:
        db   = await get_db()
        docs = await db["risk_assessments"].find(
            {"status": "held"}, {"_id": 0}
        ).sort("created_at", -1).limit(limit).to_list(length=limit)
        return {"success": True, "count": len(docs), "transactions": docs}
    except Exception as e:
        logger.error(f"get_held_transactions error: {e}")
        return {"success": False, "count": 0, "transactions": [], "error": "Database unavailable"}


@router.get("/history", dependencies=[Depends(require_reviewer)])
async def get_risk_history(user_id: Optional[str] = Query(default=None),
                           limit: int = Query(default=100, ge=1, le=500)):
    db     = await get_db()
    query  = {"user_id": user_id} if user_id else {}
    docs   = await db["risk_assessments"].find(
        query, {"_id": 0}
    ).sort("created_at", -1).limit(limit).to_list(length=limit)
    return {"success": True, "count": len(docs), "history": docs}


@router.get("/metrics")
async def risk_metrics():
    db    = await get_db()
    total = await db["risk_assessments"].count_documents({})
    held  = await db["risk_assessments"].count_documents({"status": "held"})
    app   = await db["risk_assessments"].count_documents({"status": "approved"})
    rej   = await db["risk_assessments"].count_documents({"status": "rejected"})
    high  = await db["risk_assessments"].count_documents({"risk_level": "high"})
    return {"success": True, "data": {
        "total": total, "approved": app, "held": held,
        "rejected": rej, "high_risk": high,
    }}
