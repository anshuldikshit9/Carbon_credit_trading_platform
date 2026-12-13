"""
Real Fraud Feature Extractor
Reads actual trade history from MongoDB per user/wallet.
Computes 12 behavioral features that the Isolation Forest was trained on.
These are extracted automatically — no manual input needed.
"""
from __future__ import annotations
import logging
from datetime import datetime, timedelta, timezone
from typing import Optional
import numpy as np

logger = logging.getLogger(__name__)


async def extract_user_features(user_id: str, db, current_trade: Optional[dict] = None) -> dict:
    """
    Pull the user's full trade history from MongoDB and compute behavioral features.
    current_trade: the new trade being submitted right now (not yet saved).
    Returns a feature dict ready for the Isolation Forest.
    """
    now = datetime.now(timezone.utc)

    # ── Load full trade history for this user ──────────────────────────────────
    all_trades = await db["trades"].find(
        {"user_id": user_id},
        {"_id": 0, "amount": 1, "total_value": 1, "price": 1, "timestamp": 1, "action": 1}
    ).sort("timestamp", 1).to_list(length=10000)

    # Include the current in-flight trade for feature computation
    if current_trade:
        all_trades.append(current_trade)

    n_trades = len(all_trades)

    # ── Base defaults for users with no history ────────────────────────────────
    if n_trades == 0:
        return {
            "tx_amount_usd":        current_trade.get("total_value", 0) if current_trade else 0,
            "credit_quantity":      current_trade.get("amount", 0) if current_trade else 0,
            "wallet_age_days":      0,     # brand new — not inherently suspicious
            "tx_freq_24h":          1,
            "repeated_tx_count":    0,
            "price_deviation_pct":  0,
            "avg_tx_value_usd":     current_trade.get("total_value", 0) if current_trade else 0,
            "recent_volume_30d":    current_trade.get("total_value", 0) if current_trade else 0,
            "time_since_prev_tx_h": 9999,  # first tx ever
            "counterparty_count":   0,
            "unusual_freq_flag":    0,
            "new_wallet_flag":      1,
        }

    # ── Parse timestamps ────────────────────────────────────────────────────────
    timestamps = []
    for t in all_trades:
        try:
            ts_str = t.get("timestamp", "")
            if ts_str:
                ts = datetime.fromisoformat(ts_str.replace("Z", "+00:00"))
                if ts.tzinfo is None:
                    ts = ts.replace(tzinfo=timezone.utc)
                timestamps.append(ts)
        except Exception:
            pass
    timestamps.sort()

    # ── Wallet age: time since first trade ─────────────────────────────────────
    wallet_age_days = (now - timestamps[0]).days if timestamps else 0

    # ── TX frequency in last 24h ───────────────────────────────────────────────
    cutoff_24h = now - timedelta(hours=24)
    tx_freq_24h = sum(1 for ts in timestamps if ts >= cutoff_24h)

    # ── Recent volume (last 30 days) ───────────────────────────────────────────
    cutoff_30d = now - timedelta(days=30)
    recent_trades = [t for t, ts in zip(all_trades, timestamps) if ts >= cutoff_30d]
    recent_volume_30d = sum(float(t.get("total_value", 0)) for t in recent_trades)

    # ── All values ────────────────────────────────────────────────────────────
    all_values = [float(t.get("total_value", 0)) for t in all_trades if t.get("total_value")]
    avg_tx_value = float(np.mean(all_values)) if all_values else 0

    # ── Current trade value ───────────────────────────────────────────────────
    current_value = float(current_trade.get("total_value", avg_tx_value)) if current_trade else avg_tx_value
    current_amount = float(current_trade.get("amount", 0)) if current_trade else 0

    # ── Price deviation from user's average ───────────────────────────────────
    price_deviation_pct = 0.0
    if avg_tx_value > 0 and current_value > 0:
        price_deviation_pct = abs((current_value - avg_tx_value) / avg_tx_value) * 100

    # ── Repeated transactions: same amount in last 24h ────────────────────────
    repeated_tx_count = sum(
        1 for t in recent_trades
        if abs(float(t.get("total_value", 0)) - current_value) < current_value * 0.05
    )

    # ── Time since previous transaction ───────────────────────────────────────
    time_since_prev_h = 9999.0
    if len(timestamps) >= 2:
        time_since_prev_h = (timestamps[-1] - timestamps[-2]).total_seconds() / 3600
    elif len(timestamps) == 1 and current_trade:
        time_since_prev_h = (now - timestamps[0]).total_seconds() / 3600

    # ── Unusual frequency flag: >10 tx in 24h ────────────────────────────────
    unusual_freq_flag = int(tx_freq_24h > 10)

    # ── New wallet: less than 7 days old ─────────────────────────────────────
    new_wallet_flag = int(wallet_age_days < 7)

    # ── Counterparty count: unique sellers/buyers traded with ────────────────
    # Approximate from trade count in last 30d (each trade implies a counterparty)
    counterparty_count = len(recent_trades)

    return {
        "tx_amount_usd":        round(current_value, 4),
        "credit_quantity":      round(current_amount, 4),
        "wallet_age_days":      wallet_age_days,
        "tx_freq_24h":          tx_freq_24h,
        "repeated_tx_count":    repeated_tx_count,
        "price_deviation_pct":  round(price_deviation_pct, 2),
        "avg_tx_value_usd":     round(avg_tx_value, 4),
        "recent_volume_30d":    round(recent_volume_30d, 4),
        "time_since_prev_tx_h": round(time_since_prev_h, 2),
        "counterparty_count":   counterparty_count,
        "unusual_freq_flag":    unusual_freq_flag,
        "new_wallet_flag":      new_wallet_flag,
    }


async def get_user_behavior_summary(user_id: str, db) -> dict:
    """Full behavioral profile for display in the dashboard."""
    features = await extract_user_features(user_id, db)

    trades = await db["trades"].find(
        {"user_id": user_id}, {"_id": 0}
    ).sort("timestamp", -1).limit(100).to_list(length=100)

    buy_vol  = sum(float(t.get("amount", 0)) for t in trades if t.get("action") == "buy")
    sell_vol = sum(float(t.get("amount", 0)) for t in trades if t.get("action") == "sell")

    return {
        "user_id":          user_id,
        "total_trades":     len(trades),
        "buy_volume":       round(buy_vol, 2),
        "sell_volume":      round(sell_vol, 2),
        "features":         features,
        "recent_trades":    trades[:10],
    }
