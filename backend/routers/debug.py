"""
Debug router — only active when DEBUG=true in .env.

GET /api/debug/status   — DB connectivity + collection counts
"""
from __future__ import annotations
import logging, os
from datetime import datetime, timezone

from fastapi import APIRouter, HTTPException
from database import Collections, get_db, get_client

logger = logging.getLogger(__name__)
router = APIRouter()


@router.get("/status")
async def debug_status():
    """
    Returns MongoDB connectivity info and collection document counts.
    Only useful in development — disable by setting DEBUG=false.
    """
    if os.getenv("DEBUG", "false").lower() != "true":
        raise HTTPException(
            status_code=403,
            detail={"success": False, "message": "Debug endpoint disabled in production.", "code": "FORBIDDEN"},
        )

    try:
        db     = await get_db()
        client = get_client()

        # Ping
        await client.admin.command("ping")
        connected = True
    except Exception as exc:
        logger.error(f"debug_status ping failed: {exc}")
        return {
            "success":   False,
            "connected": False,
            "error":     str(exc),
            "timestamp": datetime.now(timezone.utc).isoformat(),
        }

    # Collection counts
    counts = {}
    for col_name in [Collections.USERS, Collections.REWARDS, Collections.TRADES, Collections.PORTFOLIO]:
        try:
            counts[col_name] = await db[col_name].count_documents({})
        except Exception:
            counts[col_name] = "error"

    return {
        "success":     True,
        "connected":   connected,
        "database":    os.getenv("MONGODB_DB_NAME", "carbonx"),
        "collections": counts,
        "timestamp":   datetime.now(timezone.utc).isoformat(),
    }
