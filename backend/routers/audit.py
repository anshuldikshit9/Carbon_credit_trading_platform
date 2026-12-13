"""Audit Trail — all endpoints safe-return JSON even when MongoDB is down."""
from __future__ import annotations
import logging, uuid
from datetime import datetime, timezone
from typing import Optional
from routers.auth import require_reviewer
from fastapi import Depends, APIRouter, HTTPException, Query
from pydantic import BaseModel, Field
from database import get_db
logger = logging.getLogger(__name__)
router = APIRouter(dependencies=[Depends(require_reviewer)])

class AuditEvent(BaseModel):
    transaction_id:    Optional[str] = None
    wallet_address:    Optional[str] = None
    event_type:        str = Field(...)
    module:            str = Field(default="SYSTEM")
    fraud_score:       Optional[float] = None
    composite_risk:    Optional[float] = None
    risk_explanation:  Optional[str]   = None
    approval_decision: Optional[str]   = None
    reviewer_id:       Optional[str]   = None
    blockchain_tx_hash: Optional[str]  = None
    metadata:          Optional[dict]  = None

@router.post("/log")
async def log_event(event: AuditEvent, reviewer: dict = Depends(require_reviewer)):
    try:
        db  = await get_db()
        doc = {"event_id": str(uuid.uuid4()), **event.model_dump(), "reviewer_id": reviewer["id"],
               "timestamp": datetime.now(timezone.utc).isoformat()}
        await db["audit_logs"].insert_one(doc)
        doc.pop("_id", None)
        return {"success": True, "event_id": doc["event_id"]}
    except Exception as e:
        logger.error(f"log_event error: {e}")
        return {"success": False, "error": "Database unavailable", "event_id": None}

@router.get("/history")
async def get_audit_history(
    event_type:     Optional[str] = Query(default=None),
    transaction_id: Optional[str] = Query(default=None),
    wallet_address: Optional[str] = Query(default=None),
    limit: int = Query(default=100, ge=1, le=1000),
):
    try:
        db = await get_db()
        query: dict = {}
        if event_type:     query["event_type"]     = event_type
        if transaction_id: query["transaction_id"] = transaction_id
        if wallet_address: query["wallet_address"] = wallet_address
        docs = await db["audit_logs"].find(
            query, {"_id": 0}
        ).sort("timestamp", -1).limit(limit).to_list(length=limit)
        return {"success": True, "count": len(docs), "events": docs}
    except Exception as e:
        logger.error(f"get_audit_history error: {e}")
        return {"success": False, "count": 0, "events": [], "error": "Database unavailable"}

@router.get("/stats")
async def audit_stats():
    try:
        db    = await get_db()
        total = await db["audit_logs"].count_documents({})
        types = {}
        pipeline = [{"$group": {"_id": "$event_type", "count": {"$sum": 1}}}]
        async for doc in db["audit_logs"].aggregate(pipeline):
            types[doc["_id"]] = doc["count"]
        return {"success": True, "data": {"total_events": total, "by_type": types}}
    except Exception as e:
        logger.error(f"audit_stats error: {e}")
        return {"success": True, "data": {"total_events": 0, "by_type": {}}}

@router.get("/{event_id}")
async def get_event(event_id: str):
    try:
        db  = await get_db()
        doc = await db["audit_logs"].find_one({"event_id": event_id}, {"_id": 0})
        if not doc:
            raise HTTPException(404, {"success": False, "message": "Event not found."})
        return {"success": True, "event": doc}
    except HTTPException: raise
    except Exception as e:
        logger.error(f"get_event error: {e}")
        return {"success": False, "error": "Database unavailable", "event": None}
