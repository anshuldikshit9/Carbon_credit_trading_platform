import os
import unittest
from unittest.mock import AsyncMock, patch, MagicMock

os.environ.setdefault("JWT_SECRET", "test-only-secret-never-used-for-deployment")
from fastapi import HTTPException
from routers.auth import require_admin, require_reviewer
from routers.risk_gate import AuditorDecision, auditor_decision, composite_risk, WEIGHTS


class ReviewTests(unittest.IsolatedAsyncioTestCase):
    async def test_roles(self):
        for role in ("admin", "auditor"):
            user = {"role": role}
            self.assertIs(await require_reviewer(user), user)
        for check, user in [(require_admin, {"role": "auditor"}),
                            (require_reviewer, {}), (require_reviewer, {"role": "trader"})]:
            with self.assertRaises(HTTPException) as caught:
                await check(user)
            self.assertEqual(caught.exception.status_code, 403)

    async def test_decision_race_and_attribution(self):
        db = MagicMock()
        records, logs = AsyncMock(), AsyncMock()
        db.__getitem__.side_effect = {"risk_assessments": records, "audit_logs": logs}.__getitem__
        records.find_one.return_value = {"_id": 7, "status": "held"}
        req = AuditorDecision(transaction_id="123", decision="approved", reviewer_id="spoof")
        with patch("routers.risk_gate.get_db", AsyncMock(return_value=db)):
            records.update_one.return_value.modified_count = 0
            with self.assertRaises(HTTPException) as caught:
                await auditor_decision(req, {"id": "alice"})
            self.assertEqual(caught.exception.status_code, 409)
            logs.insert_one.assert_not_awaited()
            records.update_one.return_value.modified_count = 1
            await auditor_decision(req, {"id": "alice"})
            self.assertEqual(records.update_one.await_args.args[0], {"_id": 7, "status": "held"})
            self.assertEqual(logs.insert_one.await_args.args[0]["reviewer_id"], "alice")

    def test_risk(self):
        self.assertEqual(composite_risk({})[0], 50)
        for value, expected in [(-1, 0), (101, 100)]:
            self.assertEqual(composite_risk(dict.fromkeys(WEIGHTS, value))[0], expected)
