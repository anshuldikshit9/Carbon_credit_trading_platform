"""M3 — Isolation Forest Fraud Detection API"""
from __future__ import annotations
import logging, traceback, uuid
from datetime import datetime, timezone
from typing import Optional
from routers.auth import require_admin
from fastapi import Depends, APIRouter, BackgroundTasks, HTTPException, Query
from pydantic import BaseModel, Field
from database import get_db
logger = logging.getLogger(__name__)
router = APIRouter()

class FraudAnalysisRequest(BaseModel):
    transaction_id:       Optional[str] = None
    tx_amount_usd:        float = Field(..., ge=0)
    credit_quantity:      float = Field(..., ge=0)
    wallet_age_days:      float = Field(default=30, ge=0)
    tx_freq_24h:          float = Field(default=1,  ge=0)
    repeated_tx_count:    float = Field(default=0,  ge=0)
    price_deviation_pct:  float = Field(default=0)
    avg_tx_value_usd:     float = Field(default=100, ge=0)
    recent_volume_30d:    float = Field(default=500, ge=0)
    time_since_prev_tx_h: float = Field(default=24, ge=0)
    counterparty_count:   float = Field(default=3,  ge=0)
    unusual_freq_flag:    int   = Field(default=0,  ge=0, le=1)
    new_wallet_flag:      int   = Field(default=0,  ge=0, le=1)
    user_id:              Optional[str] = None

@router.post("/train", dependencies=[Depends(require_admin)])
async def train_fraud_model(background_tasks: BackgroundTasks):
    def _train():
        from ml.fraud_pipeline import train_fraud_model
        try:
            train_fraud_model()
            logger.info("IF training complete")
        except Exception as e:
            logger.error(f"IF training failed: {e}\n{traceback.format_exc()}")
    background_tasks.add_task(_train)
    return {"success": True, "message": "Isolation Forest training started in background."}

@router.post("/analyze")
async def analyze_transaction(req: FraudAnalysisRequest):
    try:
        from ml.fraud_pipeline import analyze_transaction
        result = analyze_transaction(req.model_dump())
        tx_id  = req.transaction_id or str(uuid.uuid4())

        # Persist to MongoDB
        db  = await get_db()
        doc = {
            "transaction_id": tx_id,
            "user_id":        req.user_id,
            "tx_amount_usd":  req.tx_amount_usd,
            "credit_quantity": req.credit_quantity,
            **result,
            "created_at": datetime.now(timezone.utc).isoformat(),
        }
        await db["fraud_analyses"].insert_one(doc)

        return {"success": True, "transaction_id": tx_id, "analysis": result}
    except FileNotFoundError as e:
        raise HTTPException(404, {"success": False, "message": str(e), "code": "MODEL_NOT_FOUND"})
    except Exception as e:
        logger.error(f"Fraud analyze error: {e}\n{traceback.format_exc()}")
        raise HTTPException(500, {"success": False, "message": "Analysis failed.", "code": "ANALYSIS_ERROR"})

@router.get("/alerts")
async def get_alerts(limit: int = Query(default=50, ge=1, le=500)):
    try:
        import asyncio
        db     = await get_db()
        cursor = db["fraud_analyses"].find(
            {"risk_level": {"$in": ["medium","high"]}},
            {"_id": 0}
        ).sort("created_at", -1).limit(limit)
        alerts = await asyncio.wait_for(cursor.to_list(length=limit), timeout=6.0)
        return {"success": True, "count": len(alerts), "alerts": alerts}
    except Exception as e:
        logger.error(f"get_alerts error: {e}")
        return {"success": True, "count": 0, "alerts": []}

@router.get("/transactions/{tx_id}")
async def get_transaction_analysis(tx_id: str):
    db  = await get_db()
    doc = await db["fraud_analyses"].find_one({"transaction_id": tx_id}, {"_id": 0})
    if not doc:
        raise HTTPException(404, {"success": False, "message": "Transaction not found."})
    return {"success": True, "data": doc}

@router.get("/metrics")
async def get_fraud_metrics():
    try:
        import asyncio
        db    = await get_db()
        async def _counts():
            total = await db["fraud_analyses"].count_documents({})
            high  = await db["fraud_analyses"].count_documents({"risk_level": "high"})
            med   = await db["fraud_analyses"].count_documents({"risk_level": "medium"})
            low   = await db["fraud_analyses"].count_documents({"risk_level": "low"})
            return total, high, med, low
        total, high, med, low = await asyncio.wait_for(_counts(), timeout=6.0)
        from ml.fraud_pipeline import get_fraud_model_status
        model = get_fraud_model_status()
        return {"success": True, "data": {
            "total_analyzed": total, "high_risk": high, "medium_risk": med,
            "low_risk": low, "flagged": high + med, "model": model,
        }}
    except Exception as e:
        logger.error(f"get_fraud_metrics error: {e}")
        from ml.fraud_pipeline import get_fraud_model_status
        return {"success": True, "data": {
            "total_analyzed": 0, "high_risk": 0, "medium_risk": 0,
            "low_risk": 0, "flagged": 0, "model": get_fraud_model_status(),
        }}

@router.get("/model-status")
async def fraud_model_status():
    from ml.fraud_pipeline import get_fraud_model_status
    return {"success": True, "data": get_fraud_model_status()}


# ── Real behavioral endpoints ─────────────────────────────────────────────────

@router.get("/users")
async def get_flagged_users(limit: int = Query(default=50, ge=1, le=500)):
    """Returns all users flagged by Isolation Forest from real trade behavior."""
    try:
        db = await get_db()
        pipeline = [
            {"$sort": {"created_at": -1}},
            {"$group": {
                "_id": "$user_id",
                "latest_tx_id":    {"$first": "$transaction_id"},
                "max_risk_score":  {"$max": "$risk_score"},
                "avg_risk_score":  {"$avg": "$risk_score"},
                "total_trades":    {"$sum": 1},
                "high_risk_count": {"$sum": {"$cond": [{"$eq": ["$risk_level", "high"]}, 1, 0]}},
                "med_risk_count":  {"$sum": {"$cond": [{"$eq": ["$risk_level", "medium"]}, 1, 0]}},
                "last_risk_level": {"$first": "$risk_level"},
                "last_analyzed":   {"$first": "$created_at"},
                "last_features":   {"$first": "$features"},
                "last_reasons":    {"$first": "$reasons"},
                "is_anomaly":      {"$first": "$is_anomaly"},
            }},
            {"$match": {"_id": {"$ne": None}}},
            {"$sort": {"max_risk_score": -1}},
            {"$limit": limit},
        ]
        import asyncio
        docs = await asyncio.wait_for(
            db["fraud_analyses"].aggregate(pipeline).to_list(length=limit),
            timeout=6.0
        )
        users = []
        for d in docs:
            risk_level = "high" if d["max_risk_score"] >= 70 else ("medium" if d["max_risk_score"] >= 40 else "low")
            users.append({
                "user_id":        d["_id"],
                "max_risk_score": round(d["max_risk_score"], 1),
                "avg_risk_score": round(d["avg_risk_score"], 1),
                "risk_level":     risk_level,
                "total_tx_analyzed": d["total_trades"],
                "high_risk_tx":   d["high_risk_count"],
                "medium_risk_tx": d["med_risk_count"],
                "last_analyzed":  d["last_analyzed"],
                "is_anomaly":     d["is_anomaly"],
                "reasons":        d["last_reasons"] or [],
                "behavioral_features": d["last_features"] or {},
            })
        return {"success": True, "count": len(users), "flagged_users": users}
    except Exception as e:
        logger.error(f"get_flagged_users error: {e}")
        return {"success": False, "count": 0, "flagged_users": [], "error": "Database unavailable. Fix Atlas IP whitelist."}


@router.get("/user/{user_id}")
async def get_user_fraud_profile(user_id: str):
    """Full behavioral fraud profile for a specific user."""
    try:
        from ml.feature_extractor import get_user_behavior_summary
        import asyncio
        db = await get_db()
        summary = await asyncio.wait_for(get_user_behavior_summary(user_id, db), timeout=6.0)
        analyses = await asyncio.wait_for(
            db["fraud_analyses"].find(
                {"user_id": user_id}, {"_id": 0}
            ).sort("created_at", -1).to_list(length=100),
            timeout=6.0
        )
        risk_history = [
            {"transaction_id": a.get("transaction_id"), "risk_score": a.get("risk_score"),
             "risk_level": a.get("risk_level"), "is_anomaly": a.get("is_anomaly"),
             "reasons": a.get("reasons", []), "analyzed_at": a.get("created_at")}
            for a in analyses
        ]
        worst_risk = max((a.get("risk_score", 0) for a in analyses), default=0)
        overall_level = "high" if worst_risk >= 70 else ("medium" if worst_risk >= 40 else "low")
        return {"success": True, "user_id": user_id, "overall_risk": round(worst_risk, 1),
                "risk_level": overall_level, "behavior": summary,
                "risk_history": risk_history, "total_analyses": len(analyses)}
    except Exception as e:
        logger.error(f"get_user_fraud_profile error: {e}")
        return {"success": False, "user_id": user_id, "overall_risk": 0,
                "risk_level": "unknown", "behavior": {}, "risk_history": [],
                "total_analyses": 0, "error": "Database unavailable"}


@router.post("/scan-all")
async def scan_all_users(background_tasks: BackgroundTasks):
    """
    Scans ALL users in the trades collection and runs fraud analysis
    on each one using their real behavioral data. Runs in background.
    """
    async def _scan():
        from ml.feature_extractor import extract_user_features
        from ml.fraud_pipeline import analyze_transaction
        from database import get_db as _get_db
        import traceback as _tb

        db = await _get_db()
        # Get all unique user IDs
        user_ids = await db["trades"].distinct("user_id")
        logger.info(f"Scanning {len(user_ids)} users for fraud...")
        flagged = 0
        for uid in user_ids:
            if not uid:
                continue
            try:
                features = await extract_user_features(uid, db)
                result   = analyze_transaction(features)
                # Only store if medium or high risk
                if result["risk_score"] >= 40:
                    await db["fraud_analyses"].update_one(
                        {"user_id": uid, "transaction_id": f"scan_{uid}"},
                        {"$set": {
                            "transaction_id":  f"scan_{uid}",
                            "user_id":         uid,
                            "tx_amount_usd":   features["tx_amount_usd"],
                            "credit_quantity": features["credit_quantity"],
                            "features":        features,
                            **result,
                            "scan_type":  "full_scan",
                            "created_at": datetime.now(timezone.utc).isoformat(),
                        }},
                        upsert=True,
                    )
                    flagged += 1
            except FileNotFoundError:
                logger.info("Fraud model not trained — scan aborted")
                break
            except Exception as exc:
                logger.warning(f"Scan failed for {uid}: {exc}")
        logger.info(f"Scan complete: {flagged}/{len(user_ids)} users flagged")

    background_tasks.add_task(_scan)
    return {"success": True, "message": "Full user scan started in background."}


# ── Auditor Feedback (Section E) ──────────────────────────────────────────────

class AuditorReview(BaseModel):
    transaction_id: str
    decision:       str = Field(..., description="approved | rejected | investigating")
    reviewer_id:    str = Field(..., min_length=1)
    notes:          Optional[str] = None

@router.post("/review")
async def auditor_review(req: AuditorReview):
    """
    Auditor reviews a flagged transaction.
    Records: flagged tx, anomaly score, risk score, reasons, decision, timestamp, reviewer.
    Supports: approved, rejected, investigating.
    """
    db  = await get_db()
    doc = await db["fraud_analyses"].find_one({"transaction_id": req.transaction_id})
    if not doc:
        raise HTTPException(404, {"success": False, "message": "Transaction analysis not found."})

    review = {
        "reviewer_id":   req.reviewer_id,
        "decision":      req.decision,
        "notes":         req.notes,
        "reviewed_at":   datetime.now(timezone.utc).isoformat(),
        "anomaly_score": doc.get("raw_if_score"),
        "risk_score":    doc.get("risk_score"),
        "risk_level":    doc.get("risk_level"),
        "reasons":       doc.get("reasons", []),
    }
    await db["fraud_analyses"].update_one(
        {"transaction_id": req.transaction_id},
        {"$set": {"auditor_review": review}},
    )
    # Write audit log
    await db["audit_logs"].insert_one({
        "event_id": str(uuid.uuid4()),
        "transaction_id": req.transaction_id,
        "event_type": f"fraud_{req.decision}",
        "module": "M3_FRAUD",
        "reviewer_id": req.reviewer_id,
        "metadata": {"risk_score": doc.get("risk_score"), "notes": req.notes},
        "timestamp": datetime.now(timezone.utc).isoformat(),
    })
    return {"success": True, "message": f"Transaction marked as {req.decision}."}


@router.get("/auditor-queue")
async def get_auditor_queue(limit: int = Query(default=50, ge=1, le=500)):
    """Get transactions needing auditor review (high risk, no review yet)."""
    db   = await get_db()
    docs = await db["fraud_analyses"].find(
        {"risk_level": {"$in": ["medium", "high"]}, "auditor_review": {"$exists": False}},
        {"_id": 0}
    ).sort("created_at", -1).limit(limit).to_list(length=limit)
    return {"success": True, "count": len(docs), "queue": docs}
