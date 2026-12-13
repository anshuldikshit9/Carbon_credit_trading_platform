"""
CarbonX FastAPI backend — entry point.

Startup:  connects to MongoDB Atlas, verifies indexes.
Shutdown: closes Motor client cleanly.
"""
from __future__ import annotations

import logging
import os

from contextlib import asynccontextmanager
from dotenv import load_dotenv

# Load .env before anything else reads os.getenv()
load_dotenv()

from fastapi import FastAPI, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from datetime import datetime, timezone

from database import connect, disconnect, get_db, Collections

# ── Logging ───────────────────────────────────────────────────────────────────
log_level = os.getenv("LOG_LEVEL", "INFO").upper()
logging.basicConfig(
    level=getattr(logging, log_level, logging.INFO),
    format="%(asctime)s | %(levelname)-8s | %(name)s — %(message)s",
)
logger = logging.getLogger("carbonx")


# ── Lifespan (replaces on_event deprecated pattern) ──────────────────────────
@asynccontextmanager
async def lifespan(app: FastAPI):
    # ── startup ──────────────────────────────────────────────────
    logger.info("Starting CarbonX backend …")
    await connect()
    logger.info("MongoDB connected. Server ready.")

    # Start ML retraining scheduler
    scheduler = None
    try:
        from ml.data_collector import setup_scheduled_retraining
        scheduler = setup_scheduled_retraining(app)
        if scheduler:
            scheduler.start()
            logger.info("ML scheduled retraining enabled (24h interval).")
    except Exception as exc:
        logger.warning(f"Scheduler setup skipped: {exc}")

    yield
    # ── shutdown ─────────────────────────────────────────────────
    logger.info("Shutting down …")
    try:
        if scheduler:
            scheduler.shutdown(wait=False)
    except Exception:
        pass
    await disconnect()


# ── App ───────────────────────────────────────────────────────────────────────
app = FastAPI(
    title="CarbonX Backend",
    version="1.0.0",
    description="Carbon credit marketplace + rewards + auth",
    lifespan=lifespan,
)

# ── CORS ──────────────────────────────────────────────────────────────────────
_raw_origins = os.getenv(
    "ALLOWED_ORIGINS",
    "http://localhost:3000,http://127.0.0.1:3000",
)
origins = [o.strip() for o in _raw_origins.split(",") if o.strip()]

app.add_middleware(
    CORSMiddleware,
    allow_origins=origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# ── Routers ───────────────────────────────────────────────────────────────────
from routers import wallet, auth, credits, rewards  # noqa: E402
from routers import ai_calculator, plastic_calculator, event_planner, chatbot  # noqa: E402
from routers import prediction, fraud, sustainability, portfolio, risk_gate, audit  # noqa: E402
from routers import data_management  # noqa: E402

app.include_router(wallet.router, prefix="/api/wallet", tags=["Wallet"])
app.include_router(auth.router,              prefix="/api/auth",           tags=["Auth"])
app.include_router(credits.router,           prefix="/api/credits",        tags=["Credits"])
app.include_router(rewards.router,           prefix="/api/rewards",        tags=["Rewards"])
if os.getenv("ENABLE_DEBUG_ROUTES") == "1":
    from routers import debug
    app.include_router(debug.router, prefix="/api/debug", tags=["Debug"])
app.include_router(ai_calculator.router,     prefix="/api/ai",             tags=["AI"])
app.include_router(plastic_calculator.router,prefix="/api/ai",             tags=["AI"])
app.include_router(event_planner.router,     prefix="/api/ai",             tags=["AI"])
app.include_router(chatbot.router,           prefix="/api/ai",             tags=["AI"])
app.include_router(prediction.router,        prefix="/api/prediction",     tags=["M2-Prediction"])
app.include_router(fraud.router,             prefix="/api/fraud",          tags=["M3-Fraud"])
app.include_router(sustainability.router,    prefix="/api/sustainability",  tags=["M4-Sustainability"])
app.include_router(portfolio.router,         prefix="/api/portfolio",      tags=["M5-Portfolio"])
app.include_router(risk_gate.router,         prefix="/api/risk",           tags=["M6-RiskGate"])
app.include_router(audit.router,             prefix="/api/audit",          tags=["Audit"])
app.include_router(data_management.router, prefix="/api/data",            tags=["ML-Data"])


# ── Root ──────────────────────────────────────────────────────────────────────
@app.get("/", tags=["Root"])
def root():
    return {"status": "ok", "service": "carbonx-backend", "version": "1.0.0"}


# ── Health / Readiness probes ─────────────────────────────────────────────────
@app.get("/health", tags=["Health"])
def health():
    """Liveness probe — always 200 if process is alive."""
    return {"status": "ok", "timestamp": datetime.now(timezone.utc).isoformat()}


@app.get("/ready", tags=["Health"])
async def ready():
    """Readiness probe — pings MongoDB to confirm connectivity."""
    checks: dict = {"mongodb": {"ok": False, "reason": None}}

    try:
        db = await get_db()
        await db.command("ping")
        checks["mongodb"]["ok"] = True
    except Exception:
        logger.exception("MongoDB readiness check failed")
        checks["mongodb"]["reason"] = "Database unavailable"

    all_ok = all(v["ok"] for v in checks.values())
    body   = {
        "status":    "ready" if all_ok else "not_ready",
        "checks":    checks,
        "timestamp": datetime.now(timezone.utc).isoformat(),
    }

    if all_ok:
        return body
    return JSONResponse(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, content=body)
