"""
Rewards router — EcoPoints, badges, leaderboard — MongoDB backend.

POST /api/rewards/update
GET  /api/rewards/user/{user_id}
GET  /api/rewards/leaderboard
GET  /api/rewards/badges
"""
from __future__ import annotations
import logging, os, traceback, uuid
from datetime import datetime, timezone
from typing import List, Optional

from fastapi import APIRouter, HTTPException, Query, status
from pydantic import BaseModel, Field, validator

from database import Collections, get_db

logger = logging.getLogger(__name__)
router = APIRouter()

# ── Static definitions ────────────────────────────────────────────────────────

BADGE_DEFINITIONS: dict[str, dict] = {
    "carbon_saver":       {"name": "Carbon Saver",        "description": "Offset your first 1 ton of CO2",         "points_required": 100,  "icon": "🌱"},
    "green_champion":     {"name": "Green Champion",      "description": "Offset 10 tons of CO2",                  "points_required": 1000, "icon": "🏆"},
    "eco_investor":       {"name": "Eco Investor",        "description": "Invest in 5+ carbon credit projects",    "points_required": 500,  "icon": "💚"},
    "calculator_master":  {"name": "Calculator Master",   "description": "Use calculators 10+ times",              "points_required": 200,  "icon": "🧮"},
    "water_warrior":      {"name": "Water Warrior",       "description": "Calculate and reduce water footprint",   "points_required": 150,  "icon": "💧"},
    "plastic_fighter":    {"name": "Plastic Fighter",     "description": "Track and reduce plastic usage",         "points_required": 150,  "icon": "♻️"},
    "ai_explorer":        {"name": "AI Explorer",         "description": "Use AI tools 20+ times",                 "points_required": 300,  "icon": "🤖"},
    "sustainability_hero":{"name": "Sustainability Hero", "description": "Reach 5000 EcoPoints",                   "points_required": 5000, "icon": "🦸"},
}

ACTION_POINTS: dict[str, int] = {
    "carbon_offset":       50,
    "calculator_use":      10,
    "water_calculation":   15,
    "plastic_calculation": 15,
    "ai_tool_use":         20,
    "investment":          30,
    "energy_savings":      25,
}

def _calc_rank(points: int) -> int:
    return max(1, points // 100)

def _check_badges(earned: list[str], points: int, action_type: str, actions: list[dict]) -> list[str]:
    """Return list of newly earned badge IDs."""
    earned_set = set(earned)
    new: list[str] = []

    for bid, bdef in BADGE_DEFINITIONS.items():
        if bid in earned_set:
            continue
        eligible = False
        if bid == "carbon_saver"        and points >= bdef["points_required"]: eligible = True
        elif bid == "green_champion"    and points >= bdef["points_required"]: eligible = True
        elif bid == "sustainability_hero" and points >= bdef["points_required"]: eligible = True
        elif bid == "eco_investor":
            if sum(1 for a in actions if a.get("type") == "investment") >= 5: eligible = True
        elif bid == "calculator_master":
            if sum(1 for a in actions if "calculator" in a.get("type", "")) >= 10: eligible = True
        elif bid == "water_warrior"   and action_type == "water_calculation":   eligible = True
        elif bid == "plastic_fighter" and action_type == "plastic_calculation": eligible = True
        elif bid == "ai_explorer":
            if sum(1 for a in actions if "ai" in a.get("type", "").lower()) >= 20: eligible = True

        if eligible:
            new.append(bid)
            earned_set.add(bid)

    return new


# ── Models ────────────────────────────────────────────────────────────────────

class UpdateRewardsRequest(BaseModel):
    user_id:     str           = Field(..., min_length=1)
    action_type: str           = Field(...)
    amount:      Optional[float] = Field(default=1.0, ge=0)
    metadata:    Optional[dict]  = Field(default_factory=dict)

    @validator("user_id")
    def strip_uid(cls, v): return v.strip()

    @validator("action_type")
    def check_action(cls, v):
        if v not in ACTION_POINTS:
            raise ValueError(f"Invalid action_type. Must be one of: {', '.join(ACTION_POINTS)}")
        return v

    @validator("amount")
    def check_amount(cls, v):
        return float(v) if v is not None else 1.0


# ── Endpoints ─────────────────────────────────────────────────────────────────

@router.post("/update")
async def update_rewards(req: UpdateRewardsRequest):
    """Award EcoPoints for an eco-action and check badge eligibility."""
    try:
        db  = await get_db()
        col = db[Collections.REWARDS]

        # Upsert — create document if user is new
        doc = await col.find_one({"user_id": req.user_id})
        if not doc:
            doc = {
                "user_id":   req.user_id,
                "ecoPoints": 0,
                "rank":      1,
                "badges":    [],
                "actions":   [],
                "created_at": datetime.now(timezone.utc).isoformat(),
                "updated_at": datetime.now(timezone.utc).isoformat(),
            }
            await col.insert_one(doc)

        # Calculate points
        base   = ACTION_POINTS.get(req.action_type, 10)
        amount = max(0.0, float(req.amount or 1.0))
        pts    = int(base * amount)

        current_pts = int(doc.get("ecoPoints", 0))
        new_pts     = current_pts + pts
        new_rank    = _calc_rank(new_pts)

        # Build action record
        action = {
            "id":           str(uuid.uuid4()),
            "type":         req.action_type,
            "amount":       amount,
            "points_earned": pts,
            "timestamp":    datetime.now(timezone.utc).isoformat(),
            "metadata":     req.metadata or {},
        }

        # Keep last 100 actions
        actions = doc.get("actions", [])
        if not isinstance(actions, list): actions = []
        actions.append(action)
        actions = actions[-100:]

        # Badge check
        current_badges = doc.get("badges", [])
        if not isinstance(current_badges, list): current_badges = []
        new_badge_ids = _check_badges(current_badges, new_pts, req.action_type, actions)
        all_badges    = current_badges + new_badge_ids

        await col.update_one(
            {"user_id": req.user_id},
            {"$set": {
                "ecoPoints":  new_pts,
                "rank":       new_rank,
                "badges":     all_badges,
                "actions":    actions,
                "updated_at": datetime.now(timezone.utc).isoformat(),
            }},
        )

        badge_details = [{"id": bid, **BADGE_DEFINITIONS[bid]} for bid in new_badge_ids if bid in BADGE_DEFINITIONS]

        logger.info(f"Rewards updated: user={req.user_id} +{pts}pts total={new_pts}")
        return {
            "success":      True,
            "points_earned": pts,
            "total_points": new_pts,
            "rank":         new_rank,
            "new_badges":   badge_details,
            "action":       action,
        }

    except HTTPException: raise
    except ValueError as ve:
        raise HTTPException(400, {"success": False, "message": str(ve), "code": "VALIDATION_ERROR"})
    except Exception as exc:
        logger.error(f"update_rewards error: {exc}\n{traceback.format_exc()}")
        debug = os.getenv("DEBUG", "false").lower() == "true"
        raise HTTPException(500, {
            "success": False, "message": "Internal error.", "code": "INTERNAL_ERROR",
            **({"details": str(exc)} if debug else {}),
        })


@router.get("/user/{user_id}")
async def get_user_rewards(user_id: str):
    """Return a user's full rewards profile."""
    try:
        user_id = user_id.strip()
        if not user_id:
            raise HTTPException(400, {"success": False, "message": "Invalid user_id.", "code": "INVALID_USER_ID"})

        db  = await get_db()
        doc = await db[Collections.REWARDS].find_one({"user_id": user_id}, {"_id": 0})

        if not doc:
            # Return empty profile — don't 404, the frontend handles new users
            return {
                "success":   True,
                "user_id":   user_id,
                "ecoPoints": 0,
                "rank":      0,
                "position":  None,
                "badges":    [],
                "stats":     {"total_actions": 0, "carbon_offset_tons": 0.0, "badge_count": 0},
                "recent_actions": [],
            }

        eco_points = int(doc.get("ecoPoints", 0))
        badges_raw = doc.get("badges", [])
        actions    = doc.get("actions", []) or []

        badge_details = [{"id": bid, **BADGE_DEFINITIONS[bid]} for bid in badges_raw if bid in BADGE_DEFINITIONS]

        carbon_offset = sum(
            float(a.get("amount", 0)) for a in actions
            if isinstance(a, dict) and a.get("type") == "carbon_offset"
        )

        # Leaderboard position — count users with more points
        position = await db[Collections.REWARDS].count_documents({"ecoPoints": {"$gt": eco_points}})
        position += 1  # 1-indexed

        return {
            "success":   True,
            "user_id":   user_id,
            "ecoPoints": eco_points,
            "rank":      int(doc.get("rank", 0)),
            "position":  position,
            "badges":    badge_details,
            "stats": {
                "total_actions":      len(actions),
                "carbon_offset_tons": round(carbon_offset, 2),
                "badge_count":        len(badge_details),
            },
            "recent_actions": actions[-10:],
        }

    except HTTPException: raise
    except Exception as exc:
        logger.error(f"get_user_rewards error: {exc}\n{traceback.format_exc()}")
        raise HTTPException(500, {"success": False, "message": "Failed to fetch user rewards.", "code": "INTERNAL_ERROR"})


@router.get("/leaderboard")
async def get_leaderboard(
    limit:  int            = Query(default=100, ge=1, le=1000),
    region: Optional[str]  = Query(default=None),
):
    """Return global leaderboard sorted by EcoPoints (desc)."""
    try:
        db  = await get_db()
        col = db[Collections.REWARDS]

        # Build filter — region support (stored in doc if user has one)
        query: dict = {}
        if region:
            query["region"] = region

        cursor = col.find(query, {"_id": 0}).sort("ecoPoints", -1).limit(limit)
        docs   = await cursor.to_list(length=limit)

        leaderboard = []
        for pos, doc in enumerate(docs, start=1):
            badges_raw = doc.get("badges", [])
            leaderboard.append({
                "position":   pos,
                "user_id":    doc.get("user_id"),
                "ecoPoints":  int(doc.get("ecoPoints", 0)),
                "rank":       int(doc.get("rank", 0)),
                "badge_count": len(badges_raw),
                "badges":     badges_raw,
            })

        total = await col.count_documents(query)

        return {
            "success":     True,
            "leaderboard": leaderboard,
            "region":      region or "global",
            "total_users": total,
        }

    except HTTPException: raise
    except Exception as exc:
        logger.error(f"get_leaderboard error: {exc}\n{traceback.format_exc()}")
        raise HTTPException(500, {"success": False, "message": "Failed to load leaderboard.", "code": "INTERNAL_ERROR"})


@router.get("/badges")
async def get_badges():
    """Return all badge definitions."""
    return {
        "success": True,
        "badges":  {bid: {"id": bid, **bdef} for bid, bdef in BADGE_DEFINITIONS.items()},
    }
