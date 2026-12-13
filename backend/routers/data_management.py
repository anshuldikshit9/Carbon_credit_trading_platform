"""
Phase 3 — ML Data Management API
- CSV import for price data
- External data collection trigger
- Model registry (version management, rollback, activation)
- Scheduled retraining control
"""
from __future__ import annotations
import logging, traceback
from routers.auth import require_admin
from fastapi import Depends, APIRouter, BackgroundTasks, HTTPException, Query, UploadFile, File
from pydantic import BaseModel
logger = logging.getLogger(__name__)
router = APIRouter(dependencies=[Depends(require_admin)])

@router.post("/import-csv")
async def import_price_csv(file: UploadFile = File(...)):
    """Import historical price data from uploaded CSV."""
    import tempfile, os
    from ml.data_collector import import_csv_price_data

    try:
        content = await file.read()
        tmp = tempfile.NamedTemporaryFile(delete=False, suffix=".csv")
        tmp.write(content)
        tmp.close()
        result = import_csv_price_data(tmp.name)
        os.unlink(tmp.name)
        return result
    except Exception as exc:
        logger.error(f"CSV import error: {exc}\n{traceback.format_exc()}")
        raise HTTPException(500, {"success": False, "message": str(exc)})

@router.post("/collect-external")
async def collect_external_data(background_tasks: BackgroundTasks):
    """Trigger external data collection (World Bank, ICAP)."""
    async def _collect():
        from ml.data_collector import collect_external_price_data
        result = await collect_external_price_data()
        logger.info(f"External collection: {result}")
    background_tasks.add_task(_collect)
    return {"success": True, "message": "External data collection started in background."}

@router.get("/registry")
async def get_model_registry():
    """Get model registry — all versions, active models, metrics."""
    from ml.data_collector import get_registry_status
    return {"success": True, "data": get_registry_status()}

@router.post("/registry/activate")
async def activate_model(model_type: str = Query(...), version: str = Query(...)):
    """Activate a staged model version (after evaluation passes)."""
    from ml.data_collector import activate_model as _activate
    return _activate(model_type, version)

@router.post("/registry/rollback")
async def rollback_model(model_type: str = Query(...)):
    """Rollback to previous model version."""
    from ml.data_collector import rollback_model as _rollback
    return _rollback(model_type)

@router.get("/status")
async def data_status():
    """Return overall ML data management status."""
    from ml.data_collector import get_registry_status
    from ml.price_pipeline import get_model_status
    from ml.fraud_pipeline import get_fraud_model_status
    import os
    from pathlib import Path

    data_dir = Path(os.getenv("PRICE_DATA_DIR", "./ml/data"))
    models_dir = Path(os.getenv("ML_MODELS_DIR", "./ml/models"))

    price_csv = data_dir / "price_history.csv"
    fraud_csv = data_dir / "synthetic_transactions.csv"

    price_records = 0
    if price_csv.exists():
        import pandas as pd
        price_records = len(pd.read_csv(str(price_csv)))

    fraud_records = 0
    if fraud_csv.exists():
        import pandas as pd
        fraud_records = len(pd.read_csv(str(fraud_csv)))

    return {
        "success": True,
        "data": {
            "price_data_records": price_records,
            "fraud_data_records": fraud_records,
            "price_model": get_model_status(),
            "fraud_model": get_fraud_model_status(),
            "registry": get_registry_status(),
            "data_files": [f.name for f in data_dir.iterdir()] if data_dir.exists() else [],
            "model_files": [f.name for f in models_dir.iterdir()] if models_dir.exists() else [],
            "last_sync": get_model_status().get("last_sync"),
        }
    }
