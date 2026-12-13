"""Integer CXC demo ledger. Each account trades against a simulated exchange."""
import hashlib
import hmac
import json
from datetime import datetime, timezone

PRICES = {"solar": 80, "forest": 125, "wind": 100}
OPENING = 10000


def digest(secret, row):
    payload = json.dumps(row, sort_keys=True, separators=(",", ":")).encode()
    return hmac.new(secret.encode(), payload, hashlib.sha256).hexdigest()


def opening(account, secret):
    wallet = {"_id": account, "balance": 0, "holdings": dict.fromkeys(PRICES, 0),
              "retired": 0, "events": [], "version": 0}
    return append(wallet, {"id": "opening", "action": "grant", "project": "", "quantity": 0}, secret)


def append(wallet, order, secret, risk=None):
    action, project, qty = order["action"], order["project"], order["quantity"]
    if action == "grant" and not wallet["events"]:
        cash, units, fee = OPENING, 0, 0
    else:
        if action not in ("buy", "sell", "retire") or project not in PRICES or type(qty) is not int or not 1 <= qty <= 10000:
            raise ValueError("Invalid order")
        units = qty if action == "buy" else -qty
        fee = 0 if action == "retire" else 1
        cash = 0 if action == "retire" else -units * PRICES[project]
        if wallet["holdings"][project] + units < 0 or wallet["balance"] + cash < fee:
            raise ValueError("Insufficient balance")
    holdings = dict(wallet["holdings"])
    if project:
        holdings[project] += units
    balance = wallet["balance"] + cash - fee
    row = {**order, "at": datetime.now(timezone.utc).isoformat(), "fee": fee,
           "delta": cash - fee, "units": units, "balance": balance, "risk": risk,
           "postings": {"wallet": cash - fee, "exchange": -cash, "fees": fee},
           "previous": wallet["events"][-1]["hash"] if wallet["events"] else wallet["_id"]}
    row["hash"] = digest(secret, row)
    return {**wallet, "balance": balance, "holdings": holdings,
            "retired": wallet["retired"] + (qty if action == "retire" else 0),
            "version": wallet["version"] + 1, "events": [*wallet["events"], row]}


def reconcile(wallet, secret):
    previous = wallet["_id"]
    cash = retired = 0
    holdings = dict.fromkeys(PRICES, 0)
    for event in wallet["events"]:
        row = dict(event)
        signature = row.pop("hash")
        if row["previous"] != previous or not hmac.compare_digest(digest(secret, row), signature):
            return False
        previous = signature
        cash += row["delta"]
        if sum(row["postings"].values()) or cash != row["balance"]:
            return False
        if row["project"]:
            holdings[row["project"]] += row["units"]
        if row["action"] == "retire":
            retired += row["quantity"]
    return (cash == wallet["balance"] and holdings == wallet["holdings"]
            and retired == wallet["retired"] and wallet["version"] == len(wallet["events"]) > 0)


def duplicate(wallet, order):
    for event in wallet["events"]:
        if event["id"] == order["id"]:
            if any(event[k] != v for k, v in order.items()):
                raise ValueError("Order ID already used")
            return True
    return False


async def save_version(table, wallet, updated):
    # A pending order may only replace the exact wallet version it inspected.
    if updated["_id"] != wallet["_id"] or updated["version"] != wallet["version"] + 1:
        raise ValueError("Invalid wallet revision")
    result = await table.replace_one({"_id": wallet["_id"], "version": wallet["version"]}, updated)
    return bool(result.modified_count)
