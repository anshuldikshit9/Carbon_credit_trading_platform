"""
M3 — Isolation Forest Fraud Detection Pipeline
- Generates synthetic normal + anomalous transactions
- Engineers 12 transaction features
- Trains Isolation Forest
- Provides real-time risk scoring (0-100)
- Saves model to disk
"""
from __future__ import annotations
import json, logging, joblib, os
from datetime import datetime, timedelta, timezone
from pathlib import Path
import numpy as np
import pandas as pd
from sklearn.ensemble import IsolationForest
from sklearn.preprocessing import StandardScaler

logger = logging.getLogger(__name__)

MODELS_DIR = Path(os.getenv("ML_MODELS_DIR", "./ml/models"))
DATA_DIR   = Path(os.getenv("PRICE_DATA_DIR",  "./ml/data"))
MODELS_DIR.mkdir(parents=True, exist_ok=True)
DATA_DIR.mkdir(parents=True, exist_ok=True)


# ── Synthetic dataset ────────────────────────────────────────────────────────

def generate_synthetic_transactions(n: int = 15000) -> pd.DataFrame:
    """
    Generate labelled synthetic transaction records.
    Normal (90%) + anomalous (10%).
    Labels are for evaluation only — IF is trained unsupervised on normals.
    """
    np.random.seed(42)
    n_normal = int(n * 0.90)
    n_anom   = n - n_normal

    def rand_wallet():
        return "0x" + "".join(np.random.choice(list("0123456789abcdef"), 40).tolist())

    # ── Normal transactions ───────────────────────────────────────────────────
    normal = pd.DataFrame({
        "tx_amount_usd":       np.random.lognormal(mean=5.5, sigma=1.0, size=n_normal).clip(10, 5000),
        "credit_quantity":     np.random.randint(1, 100, n_normal).astype(float),
        "wallet_age_days":     np.random.randint(30, 1000, n_normal).astype(float),
        "tx_freq_24h":         np.random.poisson(2, n_normal).astype(float),
        "repeated_tx_count":   np.random.poisson(1, n_normal).astype(float),
        "price_deviation_pct": np.random.normal(0, 5, n_normal),
        "avg_tx_value_usd":    np.random.lognormal(mean=5.5, sigma=0.8, size=n_normal).clip(10, 5000),
        "recent_volume_30d":   np.random.lognormal(mean=7, sigma=1, size=n_normal),
        "time_since_prev_tx_h": np.random.exponential(24, n_normal),
        "counterparty_count":  np.random.randint(1, 20, n_normal).astype(float),
        "unusual_freq_flag":   np.zeros(n_normal),
        "new_wallet_flag":     (np.random.randint(30, 1000, n_normal) < 30).astype(float),
        "is_anomaly":          np.zeros(n_normal, dtype=int),
    })

    # ── Anomalous transactions ────────────────────────────────────────────────
    anom_types = np.random.choice(["large","rapid","suspicious","deviation"], size=n_anom)
    anom_rows  = []
    for atype in anom_types:
        row = {}
        if atype == "large":
            row = dict(tx_amount_usd=np.random.uniform(50000,500000),
                       credit_quantity=np.random.uniform(500,5000),
                       wallet_age_days=np.random.randint(1,10),
                       tx_freq_24h=1, repeated_tx_count=0,
                       price_deviation_pct=np.random.normal(0,3),
                       avg_tx_value_usd=np.random.uniform(200,2000),
                       recent_volume_30d=np.random.uniform(100,500),
                       time_since_prev_tx_h=np.random.exponential(24),
                       counterparty_count=np.random.randint(1,5),
                       unusual_freq_flag=0, new_wallet_flag=1)
        elif atype == "rapid":
            row = dict(tx_amount_usd=np.random.uniform(100,2000),
                       credit_quantity=np.random.uniform(1,50),
                       wallet_age_days=np.random.randint(1,30),
                       tx_freq_24h=np.random.randint(20,100),
                       repeated_tx_count=np.random.randint(10,50),
                       price_deviation_pct=np.random.normal(0,5),
                       avg_tx_value_usd=np.random.uniform(100,2000),
                       recent_volume_30d=np.random.uniform(5000,50000),
                       time_since_prev_tx_h=np.random.uniform(0,0.5),
                       counterparty_count=np.random.randint(1,3),
                       unusual_freq_flag=1, new_wallet_flag=0)
        elif atype == "suspicious":
            row = dict(tx_amount_usd=np.random.uniform(5000,20000),
                       credit_quantity=np.random.uniform(200,1000),
                       wallet_age_days=np.random.randint(1,5),
                       tx_freq_24h=np.random.randint(5,15),
                       repeated_tx_count=np.random.randint(3,10),
                       price_deviation_pct=np.random.uniform(-30,30),
                       avg_tx_value_usd=np.random.uniform(500,5000),
                       recent_volume_30d=np.random.uniform(1000,10000),
                       time_since_prev_tx_h=np.random.uniform(0.1,2),
                       counterparty_count=np.random.randint(1,2),
                       unusual_freq_flag=1, new_wallet_flag=1)
        else:  # deviation
            row = dict(tx_amount_usd=np.random.uniform(100,5000),
                       credit_quantity=np.random.uniform(1,100),
                       wallet_age_days=np.random.randint(30,500),
                       tx_freq_24h=np.random.poisson(2),
                       repeated_tx_count=np.random.poisson(1),
                       price_deviation_pct=np.random.uniform(40,100),
                       avg_tx_value_usd=np.random.uniform(50,500),
                       recent_volume_30d=np.random.uniform(100,1000),
                       time_since_prev_tx_h=np.random.exponential(24),
                       counterparty_count=np.random.randint(1,10),
                       unusual_freq_flag=0, new_wallet_flag=0)
        row["is_anomaly"] = 1
        anom_rows.append(row)

    anomalies = pd.DataFrame(anom_rows)
    df = pd.concat([normal, anomalies], ignore_index=True).sample(frac=1, random_state=42)
    df["data_source"] = "synthetic"
    df["created_at"]  = datetime.now(timezone.utc).isoformat()
    return df


FEATURE_COLS = [
    "tx_amount_usd","credit_quantity","wallet_age_days","tx_freq_24h",
    "repeated_tx_count","price_deviation_pct","avg_tx_value_usd",
    "recent_volume_30d","time_since_prev_tx_h","counterparty_count",
    "unusual_freq_flag","new_wallet_flag",
]


# ── Training ──────────────────────────────────────────────────────────────────

def train_fraud_model() -> dict:
    logger.info("Generating synthetic transaction dataset...")
    df = generate_synthetic_transactions(15000)
    df.to_csv(str(DATA_DIR / "synthetic_transactions.csv"), index=False)

    # Train only on normal transactions (unsupervised)
    X_normal = df[df["is_anomaly"] == 0][FEATURE_COLS].values

    scaler = StandardScaler()
    X_scaled = scaler.fit_transform(X_normal)

    logger.info("Training Isolation Forest...")
    model = IsolationForest(
        n_estimators=200,
        contamination=0.05,
        random_state=42,
        n_jobs=-1,
    )
    model.fit(X_scaled)

    # Evaluate on full dataset (anomaly detection, not fraud detection)
    X_all    = scaler.transform(df[FEATURE_COLS].values)
    preds    = model.predict(X_all)       # -1=anomaly, 1=normal
    scores   = model.score_samples(X_all) # lower = more anomalous

    df["if_pred"]  = preds
    df["if_score"] = scores

    # Metrics vs synthetic labels
    from sklearn.metrics import precision_score, recall_score, f1_score, confusion_matrix
    y_true = df["is_anomaly"].values
    y_pred = (preds == -1).astype(int)

    precision = float(precision_score(y_true, y_pred, zero_division=0))
    recall    = float(recall_score(y_true, y_pred, zero_division=0))
    f1        = float(f1_score(y_true, y_pred, zero_division=0))
    cm        = confusion_matrix(y_true, y_pred).tolist()
    fp_rate   = cm[0][1] / (cm[0][0] + cm[0][1]) if (cm[0][0] + cm[0][1]) > 0 else 0

    joblib.dump(model,  str(MODELS_DIR / "isolation_forest.pkl"))
    joblib.dump(scaler, str(MODELS_DIR / "fraud_scaler.pkl"))

    version = datetime.now(timezone.utc).strftime("%Y%m%d_%H%M%S")
    metrics = {
        "version":          version,
        "trained_at":       datetime.now(timezone.utc).isoformat(),
        "n_total":          len(df),
        "n_normal":         int((df["is_anomaly"]==0).sum()),
        "n_anomaly":        int((df["is_anomaly"]==1).sum()),
        "precision":        round(precision, 4),
        "recall":           round(recall,    4),
        "f1_score":         round(f1,        4),
        "false_positive_rate": round(fp_rate,4),
        "confusion_matrix": cm,
        "data_source":      "synthetic",
        "note":             "Synthetic evaluation — not validated on real fraud ground truth",
    }
    with open(str(MODELS_DIR / "fraud_metrics.json"), "w") as f:
        json.dump(metrics, f, indent=2)

    logger.info(f"IF training complete: precision={precision:.3f} recall={recall:.3f} f1={f1:.3f}")
    return metrics


# ── Inference ────────────────────────────────────────────────────────────────

def analyze_transaction(tx: dict) -> dict:
    """
    Given a transaction dict, return anomaly score + risk level.
    tx keys: tx_amount_usd, credit_quantity, wallet_age_days,
             tx_freq_24h, repeated_tx_count, price_deviation_pct,
             avg_tx_value_usd, recent_volume_30d, time_since_prev_tx_h,
             counterparty_count, unusual_freq_flag, new_wallet_flag
    """
    model_path  = MODELS_DIR / "isolation_forest.pkl"
    scaler_path = MODELS_DIR / "fraud_scaler.pkl"

    if not model_path.exists():
        raise FileNotFoundError("Fraud model not trained. Call /api/fraud/train first.")

    model  = joblib.load(str(model_path))
    scaler = joblib.load(str(scaler_path))

    row = np.array([[
        float(tx.get("tx_amount_usd",      100)),
        float(tx.get("credit_quantity",    1)),
        float(tx.get("wallet_age_days",    30)),
        float(tx.get("tx_freq_24h",        1)),
        float(tx.get("repeated_tx_count",  0)),
        float(tx.get("price_deviation_pct",0)),
        float(tx.get("avg_tx_value_usd",   100)),
        float(tx.get("recent_volume_30d",  500)),
        float(tx.get("time_since_prev_tx_h",24)),
        float(tx.get("counterparty_count", 3)),
        float(tx.get("unusual_freq_flag",  0)),
        float(tx.get("new_wallet_flag",    0)),
    ]])

    X_scaled    = scaler.transform(row)
    raw_score   = float(model.score_samples(X_scaled)[0])   # typically -0.8 … 0
    if_pred     = int(model.predict(X_scaled)[0])           # -1 or 1

    # Normalize to 0-100 risk score (higher = riskier)
    # score_samples range ~[-0.8, 0]; map to [100, 0]
    risk_score = int(np.clip((raw_score + 0.8) / 0.8 * (-100) + 100, 0, 100))

    if risk_score <= 39:
        risk_level = "low"
    elif risk_score <= 69:
        risk_level = "medium"
    else:
        risk_level = "high"

    reasons = []
    if float(tx.get("tx_amount_usd", 0)) > 20000:
        reasons.append("Unusually large transaction amount")
    if float(tx.get("tx_freq_24h", 0)) > 10:
        reasons.append("High transaction frequency in 24h")
    if float(tx.get("wallet_age_days", 999)) < 7:
        reasons.append("Very new wallet")
    if abs(float(tx.get("price_deviation_pct", 0))) > 25:
        reasons.append("Significant price deviation from market")
    if float(tx.get("repeated_tx_count", 0)) > 5:
        reasons.append("High repeated transaction count")

    return {
        "is_anomaly":   if_pred == -1,
        "risk_score":   risk_score,
        "risk_level":   risk_level,
        "raw_if_score": round(raw_score, 6),
        "reasons":      reasons,
        "analyzed_at":  datetime.now(timezone.utc).isoformat(),
    }


def get_fraud_model_status() -> dict:
    p = MODELS_DIR / "fraud_metrics.json"
    if not p.exists():
        return {"trained": False, "message": "Model not trained yet."}
    with open(str(p)) as f:
        m = json.load(f)
    return {"trained": True, **m}
