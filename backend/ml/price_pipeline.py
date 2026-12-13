"""
M2 — ANN Carbon Credit Price Prediction Pipeline
- Generates synthetic historical price data (realistic carbon market simulation)
- Engineers 15 features
- Trains a TF/Keras ANN with chronological splits
- Saves model + scaler to disk
- Provides 30-day forecast
"""
from __future__ import annotations
import os, json, logging, joblib
from datetime import datetime, timedelta, timezone
from pathlib import Path
import numpy as np
import pandas as pd
from sklearn.preprocessing import MinMaxScaler
from sklearn.metrics import mean_squared_error, mean_absolute_error

logger = logging.getLogger(__name__)

MODELS_DIR = Path(os.getenv("ML_MODELS_DIR", "./ml/models"))
DATA_DIR   = Path(os.getenv("PRICE_DATA_DIR",  "./ml/data"))
MODELS_DIR.mkdir(parents=True, exist_ok=True)
DATA_DIR.mkdir(parents=True, exist_ok=True)

# ── Synthetic data generation ─────────────────────────────────────────────────

def generate_synthetic_price_history(n_days: int = 730) -> pd.DataFrame:
    """
    Simulate ~2 years of daily carbon credit prices.
    Realistic: trend + seasonality + noise + occasional shocks.
    Clearly labelled as synthetic.
    """
    np.random.seed(42)
    dates = [datetime(2023, 1, 1) + timedelta(days=i) for i in range(n_days)]

    base  = 12.0
    trend = np.linspace(0, 6, n_days)                    # gradual uptrend
    seas  = 1.5 * np.sin(2 * np.pi * np.arange(n_days) / 365)  # annual cycle
    noise = np.random.normal(0, 0.4, n_days)
    shocks = np.zeros(n_days)
    for _ in range(8):
        idx = np.random.randint(30, n_days - 30)
        shocks[idx:idx+5] += np.random.choice([-2.5, 2.5])

    prices = base + trend + seas + noise + shocks
    prices = np.clip(prices, 4.0, 35.0)

    volume = np.random.randint(500, 5000, n_days) + (prices * 80).astype(int)

    df = pd.DataFrame({
        "date":     dates,
        "price":    prices,
        "volume":   volume,
        "source":   "synthetic",
        "category": "voluntary",
    })
    return df


# ── Feature engineering ───────────────────────────────────────────────────────

def engineer_features(df: pd.DataFrame) -> pd.DataFrame:
    df = df.copy().sort_values("date").reset_index(drop=True)
    df["prev_price"]       = df["price"].shift(1)
    df["ma7"]              = df["price"].rolling(7).mean()
    df["ma30"]             = df["price"].rolling(30).mean()
    df["vol7"]             = df["price"].rolling(7).std()
    df["vol30"]            = df["price"].rolling(30).std()
    df["daily_change"]     = df["price"].diff()
    df["pct_change"]       = df["price"].pct_change()
    df["vol_ma7"]          = df["volume"].rolling(7).mean()
    df["momentum_7"]       = df["price"] - df["price"].shift(7)
    df["momentum_30"]      = df["price"] - df["price"].shift(30)
    df["month"]            = pd.to_datetime(df["date"]).dt.month
    df["day_of_week"]      = pd.to_datetime(df["date"]).dt.dayofweek
    df["price_to_ma30"]    = df["price"] / df["ma30"].replace(0, np.nan)
    df["vol_ratio"]        = df["vol7"] / df["vol30"].replace(0, np.nan)
    df["high_vol_flag"]    = (df["vol7"] > df["vol30"]).astype(int)
    df = df.dropna().reset_index(drop=True)
    return df


FEATURE_COLS = [
    "prev_price","ma7","ma30","vol7","vol30","daily_change","pct_change",
    "vol_ma7","momentum_7","momentum_30","month","day_of_week",
    "price_to_ma30","vol_ratio","high_vol_flag",
]
TARGET_COL = "price"


# ── ANN model ────────────────────────────────────────────────────────────────

def build_ann(input_dim: int):
    """Build ANN using sklearn MLPRegressor (no TF dependency needed)."""
    from sklearn.neural_network import MLPRegressor
    model = MLPRegressor(
        hidden_layer_sizes=(128, 64, 32),
        activation="relu",
        solver="adam",
        max_iter=500,
        early_stopping=True,
        validation_fraction=0.15,
        n_iter_no_change=10,
        random_state=42,
        verbose=False,
    )
    return model


# ── Training ──────────────────────────────────────────────────────────────────

def train_price_model() -> dict:
    """Full training run. Returns evaluation metrics."""
    logger.info("Starting ANN price model training...")

    df_raw = generate_synthetic_price_history(730)
    df     = engineer_features(df_raw)

    X = df[FEATURE_COLS].values
    y = df[TARGET_COL].values

    # Chronological split — no random shuffle for time series
    n      = len(X)
    n_train = int(n * 0.70)
    n_val   = int(n * 0.15)

    X_train, y_train = X[:n_train],          y[:n_train]
    X_val,   y_val   = X[n_train:n_train+n_val], y[n_train:n_train+n_val]
    X_test,  y_test  = X[n_train+n_val:],    y[n_train+n_val:]

    # Scale features
    scaler = MinMaxScaler()
    X_train_s = scaler.fit_transform(X_train)
    X_val_s   = scaler.transform(X_val)
    X_test_s  = scaler.transform(X_test)

    model = build_ann(X_train_s.shape[1])

    try:
        model.fit(X_train_s, y_train)
    except Exception as exc:
        logger.error(f"Training failed: {exc}")
        raise

    # Evaluate on test set
    y_pred = model.predict(X_test_s)
    rmse   = float(np.sqrt(mean_squared_error(y_test, y_pred)))
    mae    = float(mean_absolute_error(y_test, y_pred))
    mean_p = float(np.mean(y_test))
    rmse_pct = rmse / mean_p * 100 if mean_p else None

    # Directional accuracy
    dir_acc = float(np.mean(np.sign(np.diff(y_test)) == np.sign(np.diff(y_pred))))

    # Save model + scaler
    joblib.dump(model, str(MODELS_DIR / "ann_price_model.pkl"))
    joblib.dump(scaler, str(MODELS_DIR / "price_scaler.pkl"))

    # Save last known data for forecasting
    df_raw.to_csv(str(DATA_DIR / "price_history.csv"), index=False)

    # Baseline comparison (persistence model)
    from ml.data_collector import train_baseline_model
    baseline = train_baseline_model(df_raw)

    version = datetime.now(timezone.utc).strftime("%Y%m%d_%H%M%S")
    metrics = {
        "version":          version,
        "trained_at":       datetime.now(timezone.utc).isoformat(),
        "n_train":          n_train,
        "n_val":            n_val,
        "n_test":           len(y_test),
        "rmse":             round(rmse, 4),
        "mae":              round(mae, 4),
        "rmse_pct":         round(rmse_pct, 2) if rmse_pct else None,
        "directional_acc":  round(dir_acc, 4),
        "mean_test_price":  round(mean_p, 4),
        "baseline":         baseline,
        "ann_vs_baseline": {
            "rmse_improvement_pct":  round((baseline["rmse"] - rmse) / baseline["rmse"] * 100, 2) if baseline["rmse"] else 0,
            "mae_improvement_pct":   round((baseline["mae"] - mae) / baseline["mae"] * 100, 2) if baseline["mae"] else 0,
        },
        "actual_vs_predicted": [
            {"actual": float(y_test[i]), "predicted": float(y_pred[i])}
            for i in range(min(30, len(y_test)))
        ],
        "data_source":      "synthetic",
        "last_sync":        datetime.now(timezone.utc).isoformat(),
        "note":             "Synthetic data — results do not reflect real market accuracy",
    }
    with open(str(MODELS_DIR / "price_metrics.json"), "w") as f:
        json.dump(metrics, f, indent=2)

    logger.info(f"ANN training complete: RMSE={rmse:.4f} MAE={mae:.4f}")
    return metrics


# ── Forecast ──────────────────────────────────────────────────────────────────

def generate_forecast(days: int = 30) -> dict:
    """
    Load trained model, generate a n-day rolling forecast.
    Each day uses the predicted price as input for the next.
    """
    model_path  = MODELS_DIR / "ann_price_model.pkl"
    scaler_path = MODELS_DIR / "price_scaler.pkl"
    csv_path    = DATA_DIR / "price_history.csv"

    if not model_path.exists():
        raise FileNotFoundError("Model not trained yet. Call /api/prediction/train first.")

    model  = joblib.load(str(model_path))
    scaler = joblib.load(str(scaler_path))
    df_raw = pd.read_csv(str(csv_path))
    df     = engineer_features(df_raw)

    # Use last row as seed
    last_row = df.iloc[-1].copy()
    last_date = pd.to_datetime(df["date"].iloc[-1])

    forecasts = []
    current_price = float(last_row["price"])
    window = df["price"].values[-30:].tolist()  # rolling window

    for i in range(1, days + 1):
        fc_date = last_date + timedelta(days=i)
        window_s = pd.Series(window)

        row_features = np.array([[
            window[-1],                          # prev_price
            window_s.tail(7).mean(),             # ma7
            window_s.tail(30).mean(),            # ma30
            window_s.tail(7).std(),              # vol7
            window_s.tail(30).std(),             # vol30
            window[-1] - window[-2],             # daily_change
            (window[-1] - window[-2]) / (window[-2] or 1),  # pct_change
            window_s.tail(7).mean() * 300,       # vol_ma7 (proxy)
            window[-1] - (window[-7] if len(window)>=7 else window[0]),   # momentum_7
            window[-1] - (window[-30] if len(window)>=30 else window[0]), # momentum_30
            fc_date.month,                       # month
            fc_date.dayofweek,                   # day_of_week
            window[-1] / (window_s.tail(30).mean() or 1),  # price_to_ma30
            window_s.tail(7).std() / (window_s.tail(30).std() or 1),  # vol_ratio
            int(window_s.tail(7).std() > window_s.tail(30).std()),    # high_vol_flag
        ]])

        X_scaled = scaler.transform(row_features)
        pred     = float(model.predict(X_scaled)[0])
        pred     = max(pred, 1.0)

        forecasts.append({
            "date":           fc_date.strftime("%Y-%m-%d"),
            "predicted_price": round(pred, 4),
        })
        window.append(pred)
        if len(window) > 30:
            window = window[-30:]

    return {
        "forecast":    forecasts,
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "days":        days,
        "last_known_price": round(current_price, 4),
        "data_source": "synthetic",
    }


def get_model_status() -> dict:
    metrics_path = MODELS_DIR / "price_metrics.json"
    if not metrics_path.exists():
        return {"trained": False, "message": "Model not trained yet."}
    with open(str(metrics_path)) as f:
        m = json.load(f)
    return {"trained": True, **m}


def get_price_history(limit: int = 365) -> list:
    csv_path = DATA_DIR / "price_history.csv"
    if not csv_path.exists():
        return []
    df = pd.read_csv(str(csv_path)).tail(limit)
    return df[["date","price","volume","source"]].to_dict(orient="records")
