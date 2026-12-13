import unittest
from wallet_ledger import opening, append, duplicate, reconcile


class LedgerTest(unittest.TestCase):
    def setUp(self):
        self.wallet = opening("alice", "test")
        self.order = dict(action="buy", quantity=5, project="solar", id="a")

    def test_lifecycle(self):
        w = append(self.wallet, self.order, "test")
        self.assertEqual(w["balance"], 9599)
        w = append(w, dict(self.order, id="b", action="sell", quantity=2), "test")
        w = append(w, dict(self.order, id="c", action="retire", quantity=3), "test")
        self.assertEqual((w["balance"], w["retired"], w["holdings"]["solar"]), (9758, 3, 0))
        self.assertTrue(reconcile(w, "test"))
        with self.assertRaises(ValueError):
            append(w, dict(self.order, action="sell"), "test")

    def test_invalid(self):
        for changes in [dict(quantity=0), dict(quantity=-1), dict(quantity=1.2),
                        dict(quantity=125), dict(project="fake"), dict(action="grant"),
                        dict(action="retire"), dict(action="sell")]:
            with self.assertRaises(ValueError):
                append(self.wallet, dict(self.order, **changes), "test")

    def test_replay(self):
        w = append(self.wallet, self.order, "test")
        self.assertTrue(duplicate(w, self.order))
        with self.assertRaises(ValueError):
            duplicate(w, dict(self.order, quantity=8))

    def test_tampering(self):
        w = append(self.wallet, self.order, "test")
        self.assertFalse(reconcile(dict(w, balance=0), "test"))
        self.assertFalse(reconcile(dict(w, _id="bob"), "test"))
        w["events"][0]["at"] = "changed"
        self.assertFalse(reconcile(w, "test"))


class RaceTest(unittest.IsolatedAsyncioTestCase):
    async def test_two_buyers_one_balance(self):
        import asyncio
        from types import SimpleNamespace
        from wallet_ledger import save_version

        class Collection:
            def __init__(self, current):
                self.current = current

            async def replace_one(self, query, replacement):
                await asyncio.sleep(0)
                if all(self.current[k] == v for k, v in query.items()):
                    self.current = replacement
                    return SimpleNamespace(modified_count=1)
                return SimpleNamespace(modified_count=0)

        original = opening("alice", "secret")
        table = Collection(original)
        orders = [dict(id=i, action="buy", project="solar", quantity=100) for i in ["first", "second"]]
        winners = await asyncio.gather(*(save_version(table, original, append(original, o, "secret")) for o in orders))
        self.assertEqual(sum(winners), 1)
        self.assertEqual(table.current["balance"], 1999)
        self.assertEqual(table.current["holdings"]["solar"], 100)
        self.assertTrue(reconcile(table.current, "secret"))
