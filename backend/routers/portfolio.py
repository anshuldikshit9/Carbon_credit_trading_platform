"""M5 — Advanced Portfolio Management."""
from __future__ import annotations
import logging, traceback
from datetime import datetime, timezone
from typing import Optional
from fastapi import APIRouter, HTTPException, Query
from database import Collections, get_db
from pymongo import DESCENDING
logger = logging.getLogger(__name__)
router = APIRouter()

async def _snapshot_portfolio(user_id: str, db) -> dict:
    """Read portfolio + current price, build snapshot."""
    port  = await db[Collections.PORTFOLIO].find_one({"user_id": user_id}, {"_id": 0})
    if not port:
        return {"user_id": user_id, "holdings": 0, "market_value": 0,
                "total_spent": 0, "unrealised_pnl": 0}

    # Inline price — avoids circular import
    import os
    base_price = float(os.getenv("CARBON_CREDIT_BASE_PRICE", "12.34"))
    holdings    = float(port.get("holdings",    0))
    total_spent = float(port.get("total_spent", 0))
    mkt_value   = round(holdings * base_price, 4)
    pnl         = round(mkt_value - total_spent, 4)
    return {**port, "market_value": mkt_value, "unrealised_pnl": pnl,
            "current_price": base_price}

def _portfolio_risk(port: dict, fraud_high_count: int = 0) -> dict:
    holdings    = float(port.get("holdings",    0))
    total_spent = float(port.get("total_spent", 0))
    pnl         = float(port.get("unrealised_pnl", 0))

    concentration_risk = min(int(holdings / 100), 100) if holdings > 0 else 0
    pnl_risk           = max(0, int(-pnl / (total_spent or 1) * 100)) if total_spent > 0 else 0
    fraud_risk         = min(fraud_high_count * 10, 40)
    overall            = min(int((concentration_risk * 0.4 + pnl_risk * 0.4 + fraud_risk * 0.2)), 100)

    level = "low" if overall < 40 else ("medium" if overall < 70 else "high")
    return {"overall_risk_score": overall, "risk_level": level,
            "concentration_risk": concentration_risk, "pnl_risk": pnl_risk,
            "fraud_related_risk": fraud_risk}

@router.get("/overview")
async def portfolio_overview(user_id: str = Query(...)):
    db   = await get_db()
    port = await _snapshot_portfolio(user_id, db)
    fraud_high = await db["fraud_analyses"].count_documents(
        {"user_id": user_id, "risk_level": "high"})
    risk = _portfolio_risk(port, fraud_high)
    return {"success": True, "data": {**port, "risk": risk}}

@router.get("/holdings")
async def portfolio_holdings(user_id: str = Query(...)):
    db   = await get_db()
    port = await db[Collections.PORTFOLIO].find_one({"user_id": user_id}, {"_id": 0})
    if not port:
        return {"success": True, "data": {"holdings": 0, "user_id": user_id}}
    return {"success": True, "data": port}

@router.get("/performance")
async def portfolio_performance(user_id: str = Query(...), limit: int = Query(default=30, ge=5, le=200)):
    db     = await get_db()
    trades = await db[Collections.TRADES].find(
        {"user_id": user_id}, {"_id": 0}
    ).sort("timestamp", DESCENDING).limit(limit).to_list(length=limit)

    if not trades:
        return {"success": True, "data": {"trades": [], "total_trades": 0}}

    import pandas as pd
    df = pd.DataFrame(trades)
    buy_total  = float(df[df["action"]=="buy"]["total_value"].sum()) if "action" in df.columns else 0
    sell_total = float(df[df["action"]=="sell"]["total_value"].sum()) if "action" in df.columns else 0
    realised_pnl = round(sell_total - buy_total, 4)

    return {"success": True, "data": {
        "trades":        trades,
        "total_trades":  len(trades),
        "total_bought_usd": round(buy_total, 4),
        "total_sold_usd":   round(sell_total, 4),
        "realised_pnl_usd": realised_pnl,
    }}

@router.get("/risk")
async def portfolio_risk(user_id: str = Query(...)):
    db   = await get_db()
    port = await _snapshot_portfolio(user_id, db)
    fh   = await db["fraud_analyses"].count_documents(
        {"user_id": user_id, "risk_level": "high"})
    return {"success": True, "data": _portfolio_risk(port, fh)}

@router.get("/recommendations")
async def portfolio_recommendations(user_id: str = Query(...)):
    db   = await get_db()
    port = await _snapshot_portfolio(user_id, db)
    recs = []
    holdings = float(port.get("holdings", 0))
    pnl      = float(port.get("unrealised_pnl", 0))
    if holdings > 500:
        recs.append("Consider diversifying by retiring some credits to lock in environmental impact.")
    if pnl < -200:
        recs.append("Portfolio is currently at a loss. Monitor market trends before selling.")
    if pnl > 500:
        recs.append("Portfolio is performing well. Consider taking partial profits or reinvesting.")
    if holdings == 0:
        recs.append("No holdings yet. Start by purchasing verified carbon credits in the marketplace.")
    if not recs:
        recs.append("Portfolio looks balanced. Continue monitoring market conditions.")
    return {"success": True, "recommendations": recs}


# ── Environmental Contribution ─────────────────────────────────────────────────

@router.get("/environmental-impact")
async def environmental_impact(user_id: str = Query(...)):
    """Calculate environmental contribution from portfolio holdings."""
    db   = await get_db()
    port = await db[Collections.PORTFOLIO].find_one({"user_id": user_id}, {"_id": 0})
    holdings = float(port.get("holdings", 0)) if port else 0

    # Each credit = 1 tonne CO2 offset
    co2_offset_tons   = holdings
    trees_equivalent  = int(co2_offset_tons * 45)  # ~45 trees absorb 1 ton CO2/year
    car_km_equivalent = int(co2_offset_tons * 4000)  # ~4000 km driven per ton CO2

    # Get offset history from sustainability
    offsets = await db["carbon_offsets"].find(
        {"user_id": user_id}, {"_id": 0}
    ).to_list(length=100)
    total_retired = sum(d.get("credits_offset", 0) for d in offsets)

    return {
        "success": True,
        "data": {
            "active_holdings_tons":     round(co2_offset_tons, 2),
            "total_retired_tons":       round(total_retired, 2),
            "total_environmental_tons": round(co2_offset_tons + total_retired, 2),
            "trees_equivalent":         trees_equivalent,
            "car_km_equivalent":        car_km_equivalent,
            "equivalents_note":         "Based on: 1 carbon credit = 1 tonne CO2. Tree absorption ~22kg CO2/year. Car emissions ~170g CO2/km.",
        }
    }


# ── Market Volatility Indicators ─────────────────────────────────────────────

@router.get("/volatility")
async def market_volatility():
    """Return current market volatility indicators for portfolio risk context."""
    from database import get_db as _get_db
    import os
    db = await _get_db()
    base_price = float(os.getenv("CARBON_CREDIT_BASE_PRICE", "12.34"))

    # Get recent trades for volatility calc
    trades = await db[Collections.TRADES].find(
        {}, {"price": 1, "amount": 1, "timestamp": 1, "_id": 0}
    ).sort("timestamp", -1).limit(30).to_list(length=30)

    if len(trades) < 5:
        return {"success": True, "data": {
            "volatility_score": 30, "volatility_level": "medium",
            "note": "Insufficient trade history for accurate volatility calculation",
        }}

    prices = [t.get("price", base_price) for t in trades]
    import numpy as np
    returns = np.diff(prices) / np.array(prices[:-1]) if len(prices) > 1 else [0]
    std_return = float(np.std(returns)) if len(returns) > 0 else 0
    vol_score = min(int(std_return * 1000), 100)

    level = "low" if vol_score < 40 else ("medium" if vol_score < 70 else "high")

    return {
        "success": True,
        "data": {
            "volatility_score": vol_score,
            "volatility_level": level,
            "std_dev_returns":  round(std_return, 6),
            "recent_prices":    [round(p, 4) for p in prices[-10:]],
            "base_price":       base_price,
        }
    }
