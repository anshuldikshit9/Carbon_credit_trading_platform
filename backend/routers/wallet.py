"""Authenticated demo wallet. The version check makes each MongoDB write atomic."""
import asyncio
import logging
from typing import Literal
from uuid import UUID
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from pymongo.errors import DuplicateKeyError
from database import get_db
from routers.auth import JWT_SECRET, get_current_user
from wallet_ledger import PRICES, append, duplicate, opening, reconcile, save_version
import os

router = APIRouter()
SECRET = os.getenv("WALLET_LEDGER_SECRET") or JWT_SECRET


class Order(BaseModel):
    id: UUID
    action: Literal["buy", "sell", "retire"]
    project: Literal["solar", "forest", "wind"]
    quantity: int = Field(strict=True, ge=1, le=10000)
    version: int = Field(strict=True, ge=1)
    price: int = Field(strict=True, ge=1)


async def load(user):
    table = (await get_db())["demo_wallets"]
    key = user["id"]
    wallet = await table.find_one({"_id": key})
    if not wallet:
        wallet = opening(key, SECRET)
        try:
            await table.insert_one(wallet)
        except DuplicateKeyError:
            wallet = await table.find_one({"_id": key})
    if not wallet or not reconcile(wallet, SECRET):
        raise HTTPException(503, "Ledger verification failed")
    return table, wallet


def response(wallet, user):
    return {"success": True, "wallet": {**wallet, "name": user["name"], "verified": True}}


@router.get("")
async def read_wallet(user=Depends(get_current_user)):
    _, wallet = await load(user)
    return response(wallet, user)


def score(order):
    try:
        from ml.fraud_pipeline import analyze_transaction
        # Fixed demo convention for the model only. CXC has no redemption value.
        result = analyze_transaction({"tx_amount_usd": order.price * order.quantity,
                                      "credit_quantity": order.quantity})
        return result["risk_level"]
    except Exception:
        logging.getLogger(__name__).warning("Demo anomaly scoring unavailable")
        return None


@router.post("")
async def trade(order: Order, user=Depends(get_current_user)):
    table, wallet = await load(user)
    entry = order.model_dump(mode="json", exclude={"version"})
    try:
        if duplicate(wallet, entry):
            return response(wallet, user)
        if wallet["version"] != order.version or PRICES[order.project] != order.price:
            raise HTTPException(409, "Refresh before trading")
        if wallet["version"] >= 5000:
            raise HTTPException(429, "Demo ledger full")
        risk = await asyncio.to_thread(score, order) if order.action != "retire" else None
        updated = append(wallet, entry, SECRET, risk)
        if not await save_version(table, wallet, updated):
            _, current = await load(user)
            if duplicate(current, entry):
                return response(current, user)
            raise HTTPException(409, "Concurrent trade")
        return response(updated, user)
    except ValueError as exc:
        raise HTTPException(422, str(exc)) from exc
