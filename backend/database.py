"""
Shared MongoDB connection via Motor (async driver).

Usage in routers:
    from database import get_db, Collections

    db = await get_db()
    await db[Collections.USERS].find_one({"email": email})

Collections
-----------
  users        — registered accounts
  rewards      — eco-points, badges, actions per user
  trades       — every buy/sell trade (credits market)
  portfolio    — per-user holdings snapshot
"""

from __future__ import annotations

import logging
import os

from motor.motor_asyncio import AsyncIOMotorClient, AsyncIOMotorDatabase

logger = logging.getLogger(__name__)

# ── Collection name constants ─────────────────────────────────────────────────
class Collections:
    USERS     = "users"
    REWARDS   = "rewards"
    TRADES    = "trades"
    PORTFOLIO = "portfolio"


# ── Singleton client ──────────────────────────────────────────────────────────
_client: AsyncIOMotorClient | None = None


def get_client() -> AsyncIOMotorClient:
    """Return the singleton Motor client (must call connect() first)."""
    if _client is None:
        raise RuntimeError("MongoDB client is not initialised. Call connect() on startup.")
    return _client


async def get_db() -> AsyncIOMotorDatabase:
    """Return the carbonx database handle."""
    db_name = os.getenv("MONGODB_DB_NAME", "carbonx")
    return get_client()[db_name]


async def connect() -> None:
    """Create the Motor client. Ping is best-effort — server starts even if Atlas is temporarily unreachable."""
    global _client
    uri = os.getenv("MONGODB_URI")
    if not uri:
        raise RuntimeError("MONGODB_URI environment variable is not set.")

    _client = AsyncIOMotorClient(
        uri,
        serverSelectionTimeoutMS=8_000,
        connectTimeoutMS=8_000,
        socketTimeoutMS=30_000,
        maxPoolSize=10,
        tlsAllowInvalidCertificates=True,
    )

    # Best-effort ping — warn but do NOT crash the server if Atlas is unreachable
    try:
        await _client.admin.command("ping")
        logger.info("✅ Connected to MongoDB Atlas")
        await _ensure_indexes()
    except Exception as exc:
        logger.warning(
            f"⚠️  MongoDB ping failed at startup: {exc}\n"
            "Server will start anyway. Fix Atlas Network Access (whitelist your IP)."
        )


async def disconnect() -> None:
    """Close the Motor client gracefully."""
    global _client
    if _client is not None:
        _client.close()
        _client = None
        logger.info("MongoDB connection closed.")


async def _ensure_indexes() -> None:
    """Create indexes needed for query performance and uniqueness."""
    db = await get_db()

    # users — unique email lookup
    await db[Collections.USERS].create_index("email", unique=True, background=True)

    # rewards — one document per user_id
    await db[Collections.REWARDS].create_index("user_id", unique=True, background=True)
    await db[Collections.REWARDS].create_index(
        [("ecoPoints", -1)], background=True  # leaderboard sort
    )

    # trades — sorted feed + per-user history
    await db[Collections.TRADES].create_index(
        [("timestamp", -1)], background=True
    )
    await db[Collections.TRADES].create_index("user_id", background=True)

    # portfolio — one document per user_id
    await db[Collections.PORTFOLIO].create_index(
        "user_id", unique=True, background=True
    )

    logger.info("MongoDB indexes verified.")
