"""M2 — ANN Price Prediction API"""
from __future__ import annotations
import logging, traceback
from routers.auth import require_admin
from fastapi import Depends, APIRouter, BackgroundTasks, HTTPException, Query
logger = logging.getLogger(__name__)
router = APIRouter()

@router.post("/train", dependencies=[Depends(require_admin)])
async def train_model(background_tasks: BackgroundTasks):
    """Trigger ANN training in background."""
    def _train():
        from ml.price_pipeline import train_price_model
        try:
            train_price_model()
            logger.info("ANN training complete")
        except Exception as e:
            logger.error(f"ANN training failed: {e}\n{traceback.format_exc()}")
    background_tasks.add_task(_train)
    return {"success": True, "message": "ANN training started in background."}

@router.get("/forecast")
async def get_forecast(days: int = Query(default=30, ge=1, le=90)):
    try:
        from ml.price_pipeline import generate_forecast
        return {"success": True, "data": generate_forecast(days)}
    except FileNotFoundError as e:
        raise HTTPException(404, {"success": False, "message": str(e), "code": "MODEL_NOT_FOUND"})
    except Exception as e:
        logger.error(f"Forecast error: {e}")
        raise HTTPException(500, {"success": False, "message": "Forecast failed.", "code": "FORECAST_ERROR"})

@router.get("/history")
async def get_history(limit: int = Query(default=365, ge=30, le=730)):
    try:
        from ml.price_pipeline import get_price_history
        return {"success": True, "data": get_price_history(limit)}
    except Exception as e:
        raise HTTPException(500, {"success": False, "message": "History fetch failed."})

@router.get("/metrics")
async def get_metrics():
    try:
        from ml.price_pipeline import get_model_status
        return {"success": True, "data": get_model_status()}
    except Exception as e:
        raise HTTPException(500, {"success": False, "message": "Metrics fetch failed."})

@router.get("/model-status")
async def model_status():
    from ml.price_pipeline import get_model_status
    return {"success": True, "data": get_model_status()}
