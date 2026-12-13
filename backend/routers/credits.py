"""
Credits router — Carbon credit market with MongoDB persistence.

GET  /api/credits/price
GET  /api/credits/price/history
POST /api/credits/trade
GET  /api/credits/portfolio/{user_id}
GET  /api/credits/trades
"""
from __future__ import annotations
import asyncio
import logging, os, traceback, uuid
from datetime import datetime, timedelta, timezone
from typing import List, Literal, Optional

from fastapi import APIRouter, HTTPException, Query, status
from pydantic import BaseModel, Field, validator
from pymongo import DESCENDING

from database import Collections, get_db

logger   = logging.getLogger(__name__)
router   = APIRouter()

BASE_PRICE       = float(os.getenv("CARBON_CREDIT_BASE_PRICE", "12.34"))
MAX_TRADE_AMOUNT = int(os.getenv("MAX_TRADE_AMOUNT", "10000"))


# ── Price helpers ─────────────────────────────────────────────────────────────

async def _current_price() -> float:
    """Simulate live price from buy/sell pressure in last 24 h."""
    try:
        db     = await get_db()
        cutoff = (datetime.now(timezone.utc) - timedelta(hours=24)).isoformat()
        trades = await db[Collections.TRADES].find(
            {"timestamp": {"$gte": cutoff}},
            {"action": 1, "amount": 1, "_id": 0},
        ).to_list(length=5000)

        buy_vol  = sum(t["amount"] for t in trades if t.get("action") == "buy")
        sell_vol = sum(t["amount"] for t in trades if t.get("action") == "sell")
        total    = buy_vol + sell_vol

        if total > 0:
            pressure = (buy_vol - sell_vol) / total   # -1 … +1
            price    = BASE_PRICE + BASE_PRICE * 0.08 * pressure
        else:
            price = BASE_PRICE

        return round(max(price, 0.01), 4)
    except Exception:
        return round(BASE_PRICE, 4)


async def _price_history(hours: int = 24) -> list:
    """Build hourly OHLC buckets from stored trades."""
    try:
        db     = await get_db()
        now    = datetime.now(timezone.utc)
        cutoff = (now - timedelta(hours=hours)).isoformat()
        trades = await db[Collections.TRADES].find(
            {"timestamp": {"$gte": cutoff}},
            {"action": 1, "amount": 1, "price": 1, "timestamp": 1, "_id": 0},
        ).sort("timestamp", 1).to_list(length=50000)

        history    = []
        last_close = BASE_PRICE

        for h in range(hours, 0, -1):
            b_end   = now - timedelta(hours=h - 1)
            b_start = now - timedelta(hours=h)
            bucket  = [t for t in trades
                       if b_start.isoformat() <= t.get("timestamp", "") < b_end.isoformat()]
            if bucket:
                prices     = [t.get("price", BASE_PRICE) for t in bucket]
                last_close = prices[-1]
                history.append({
                    "timestamp": b_start.isoformat(),
                    "open":  round(prices[0],       4),
                    "high":  round(max(prices),      4),
                    "low":   round(min(prices),      4),
                    "close": round(last_close,       4),
                    "volume": round(sum(t.get("amount", 0) for t in bucket), 4),
                })
            else:
                history.append({
                    "timestamp": b_start.isoformat(),
                    "open": round(last_close, 4), "high": round(last_close, 4),
                    "low":  round(last_close, 4), "close": round(last_close, 4),
                    "volume": 0,
                })
        return history
    except Exception as exc:
        logger.error(f"price_history error: {exc}")
        return []


# ── Models ────────────────────────────────────────────────────────────────────

class TradeRequest(BaseModel):
    user_id: str             = Field(..., min_length=1)
    action:  Literal["buy", "sell"]
    amount:  float           = Field(..., gt=0)

    @validator("user_id")
    def strip_uid(cls, v): return v.strip()

    @validator("amount")
    def cap_amount(cls, v):
        max_a = int(os.getenv("MAX_TRADE_AMOUNT", "10000"))
        if v > max_a:
            raise ValueError(f"amount cannot exceed {max_a}")
        return round(v, 6)


# ── Endpoints ─────────────────────────────────────────────────────────────────

@router.get("/price")
async def get_price():
    try:
        price  = await _current_price()
        db     = await get_db()
        cutoff = (datetime.now(timezone.utc) - timedelta(hours=24)).isoformat()
        trades = await db[Collections.TRADES].find(
            {"timestamp": {"$gte": cutoff}},
            {"action": 1, "amount": 1, "price": 1, "_id": 0},
        ).to_list(length=5000)

        buy_vol    = round(sum(t["amount"] for t in trades if t.get("action") == "buy"),  4)
        sell_vol   = round(sum(t["amount"] for t in trades if t.get("action") == "sell"), 4)
        prices_24h = [t.get("price", BASE_PRICE) for t in trades]
        open_price = prices_24h[0] if prices_24h else price
        change     = round(price - open_price, 4)
        change_pct = round((change / open_price) * 100, 2) if open_price else 0.0

        return {
            "success":     True,
            "symbol":      "CO2C",
            "name":        "Carbon Credit",
            "price":       price,
            "currency":    "USD",
            "change_24h":  change,
            "change_pct":  change_pct,
            "volume_24h":  round(buy_vol + sell_vol, 4),
            "buy_volume":  buy_vol,
            "sell_volume": sell_vol,
            "trades_24h":  len(trades),
            "timestamp":   datetime.now(timezone.utc).isoformat(),
        }
    except Exception as exc:
        logger.error(f"get_price error: {exc}\n{traceback.format_exc()}")
        raise HTTPException(500, {"success": False, "message": "Failed to fetch price.", "code": "PRICE_ERROR"})


@router.get("/price/history")
async def get_price_history(hours: int = Query(default=24, ge=1, le=168)):
    try:
        return {"success": True, "symbol": "CO2C", "hours": hours, "history": await _price_history(hours)}
    except Exception as exc:
        logger.error(f"price_history error: {exc}\n{traceback.format_exc()}")
        raise HTTPException(500, {"success": False, "message": "Failed to fetch history.", "code": "HISTORY_ERROR"})


@router.post("/trade", status_code=201)
async def trade(req: TradeRequest):
    import asyncio, json as _json
    from pathlib import Path as _P

    price        = await _current_price()
    total_value  = round(req.amount * price, 4)
    trade_id     = str(uuid.uuid4())
    now          = datetime.now(timezone.utc).isoformat()

    trade_doc = {
        "id": trade_id, "user_id": req.user_id, "action": req.action,
        "amount": req.amount, "price": price, "total_value": total_value,
        "status": "filled", "timestamp": now,
    }

    # ── Try MongoDB with a short timeout ─────────────────────────────────────
    local_db_file = _P("./ml/data/local_portfolio.json")
    local_db_file.parent.mkdir(parents=True, exist_ok=True)

    try:
        db   = await get_db()
        pcol = db[Collections.PORTFOLIO]
        tcol = db[Collections.TRADES]

        async def _db_ops():
            p = await pcol.find_one({"user_id": req.user_id}) or {
                "user_id": req.user_id, "holdings": 0.0, "total_bought": 0.0,
                "total_sold": 0.0, "total_spent": 0.0, "total_earned": 0.0,
            }
            if req.action == "sell" and req.amount > float(p.get("holdings", 0)):
                raise HTTPException(400, {"success": False,
                    "message": f"Insufficient holdings. Have {p.get('holdings',0)}, tried to sell {req.amount}.",
                    "code": "INSUFFICIENT_HOLDINGS", "holdings": p.get("holdings", 0)})
            await tcol.insert_one({**trade_doc})
            inc = {"holdings": req.amount, "total_bought": req.amount, "total_spent": total_value} \
                  if req.action == "buy" else \
                  {"holdings": -req.amount, "total_sold": req.amount, "total_earned": total_value}
            await pcol.update_one({"user_id": req.user_id},
                                  {"$inc": inc, "$set": {"updated_at": now}}, upsert=True)
            return await pcol.find_one({"user_id": req.user_id}, {"_id": 0})

        updated = await asyncio.wait_for(_db_ops(), timeout=6.0)
        if updated is None:
            updated = {}
        logger.info(f"Trade (MongoDB): {req.action} {req.amount} @ {price} user={req.user_id}")

    except HTTPException: raise
    except Exception as mongo_exc:
        # ── Fallback: persist to local JSON ──────────────────────────────────
        logger.warning(f"MongoDB unavailable for trade, using local fallback: {mongo_exc}")
        try:
            pdata: dict = {}
            if local_db_file.exists():
                pdata = _json.loads(local_db_file.read_text())
            port = pdata.get(req.user_id, {
                "user_id": req.user_id, "holdings": 0.0, "total_bought": 0.0,
                "total_sold": 0.0, "total_spent": 0.0, "total_earned": 0.0,
            })
            if req.action == "sell" and req.amount > float(port.get("holdings", 0)):
                raise HTTPException(400, {"success": False,
                    "message": f"Insufficient holdings. Have {port.get('holdings',0)}, tried to sell {req.amount}.",
                    "code": "INSUFFICIENT_HOLDINGS", "holdings": port.get("holdings", 0)})
            if req.action == "buy":
                port["holdings"]     = round(float(port.get("holdings",0))     + req.amount, 6)
                port["total_bought"] = round(float(port.get("total_bought",0)) + req.amount, 6)
                port["total_spent"]  = round(float(port.get("total_spent",0))  + total_value, 4)
            else:
                port["holdings"]     = round(float(port.get("holdings",0))     - req.amount, 6)
                port["total_sold"]   = round(float(port.get("total_sold",0))   + req.amount, 6)
                port["total_earned"] = round(float(port.get("total_earned",0)) + total_value, 4)
            pdata[req.user_id] = port
            local_db_file.write_text(_json.dumps(pdata, indent=2))
            # Also append to local trades log
            trades_file = _P("./ml/data/local_trades.json")
            all_trades = _json.loads(trades_file.read_text()) if trades_file.exists() else []
            all_trades.append({k: v for k, v in trade_doc.items()})
            all_trades = all_trades[-500:]  # keep last 500
            trades_file.write_text(_json.dumps(all_trades, indent=2))
            updated = port
        except HTTPException: raise
        except Exception as fb_exc:
            logger.error(f"Local fallback also failed: {fb_exc}")
            updated = {}

    # ── Background fraud analysis (non-blocking) ─────────────────────────────
    try:
        from ml.feature_extractor import extract_user_features
        from ml.fraud_pipeline import analyze_transaction
        import asyncio as _aio
        async def _fraud():
            try:
                db2 = await get_db()
                features = await _aio.wait_for(
                    extract_user_features(req.user_id, db2, {"total_value": total_value,
                        "amount": req.amount, "timestamp": now, "action": req.action}),
                    timeout=4.0)
                result = analyze_transaction(features)
                await db2["fraud_analyses"].insert_one({
                    "transaction_id": trade_id, "user_id": req.user_id,
                    "tx_amount_usd": total_value, "credit_quantity": req.amount,
                    "features": features, **result, "created_at": now})
            except Exception: pass
        asyncio.create_task(_fraud())
    except Exception: pass

    return {
        "success": True,
        "trade":   {k: v for k, v in trade_doc.items() if k != "_id"},
        "portfolio": {
            "holdings":     updated.get("holdings",     0),
            "total_bought": updated.get("total_bought", 0),
            "total_sold":   updated.get("total_sold",   0),
        },
    }


@router.get("/portfolio/{user_id}")
async def get_portfolio(user_id: str):
    try:
        user_id = user_id.strip()
        if not user_id:
            raise HTTPException(400, {"success": False, "message": "Invalid user_id.", "code": "INVALID_USER_ID"})

        db    = await get_db()
        doc   = await db[Collections.PORTFOLIO].find_one({"user_id": user_id}, {"_id": 0})
        price = await _current_price()

        if not doc:
            return {"success": True, "user_id": user_id, "holdings": 0, "market_value": 0,
                    "current_price": price, "total_bought": 0, "total_sold": 0,
                    "total_spent": 0, "total_earned": 0, "unrealised_pnl": 0, "recent_trades": []}

        holdings    = float(doc.get("holdings",    0))
        total_spent = float(doc.get("total_spent", 0))
        mkt_value   = round(holdings * price, 4)
        pnl         = round(mkt_value - total_spent, 4)

        recent = await db[Collections.TRADES].find(
            {"user_id": user_id}, {"_id": 0}
        ).sort("timestamp", DESCENDING).limit(20).to_list(length=20)

        return {
            "success":        True,
            "user_id":        user_id,
            "holdings":       holdings,
            "market_value":   mkt_value,
            "current_price":  price,
            "total_bought":   doc.get("total_bought", 0),
            "total_sold":     doc.get("total_sold",   0),
            "total_spent":    total_spent,
            "total_earned":   doc.get("total_earned", 0),
            "unrealised_pnl": pnl,
            "recent_trades":  recent,
            "updated_at":     doc.get("updated_at"),
        }

    except HTTPException: raise
    except Exception as exc:
        logger.error(f"get_portfolio error: {exc}\n{traceback.format_exc()}")
        raise HTTPException(500, {"success": False, "message": "Failed to fetch portfolio.", "code": "PORTFOLIO_ERROR"})


@router.get("/trades")
async def get_recent_trades(limit: int = Query(default=50, ge=1, le=500)):
    try:
        db     = await get_db()
        trades = await db[Collections.TRADES].find(
            {}, {"_id": 0, "user_id": 0}
        ).sort("timestamp", DESCENDING).limit(limit).to_list(length=limit)
        if trades:
            return {"success": True, "count": len(trades), "trades": trades}
        raise Exception("empty")
    except Exception:
        # Fallback: read from local JSON file
        import json as _json
        from pathlib import Path as _P
        local_file = _P("./ml/data/local_trades.json")
        if local_file.exists():
            trades = _json.loads(local_file.read_text())
            trades = sorted(trades, key=lambda x: x.get("timestamp",""), reverse=True)[:limit]
            return {"success": True, "count": len(trades), "trades": trades}
        return {"success": True, "count": 0, "trades": []}
