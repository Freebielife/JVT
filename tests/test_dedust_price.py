"""A gas-sponsored trade must use the exchange amounts in the pool log."""
import unittest
from unittest.mock import patch

import trades
from scripts.project_runtime import canonical_address


class DeDustPriceTests(unittest.TestCase):
    def test_pool_payout_replaces_gas_inclusive_wallet_credit(self):
        tx, proof, wallet = "a" * 64, "b" * 64, "0:" + "c" * 64
        pool = trades.PRIMARY
        action = {"type": "JettonSwap", "status": "ok", "base_transactions": [tx],
                  "JettonSwap": {"dex": "dedust", "amount_in": "10568971221", "ton_out": 487778088,
                                 "jetton_master_in": {"address": trades.MASTER_RAW},
                                 "user_wallet": {"address": wallet}}}
        event = {"in_progress": False, "actions": [action], "timestamp": 1796954371, "lt": 1}
        body = {"asset_in": {"sum_type": "Jetton", "jetton": {"workchain_id": 0, "address": trades.MASTER_RAW[2:]}},
                "asset_out": {"sum_type": "Native"}, "amount_in": "10568971221",
                "amount_out": "214805092", "field4": {"sender_addr": wallet}}
        trace = {"transaction": {"account": {"address": canonical_address(pool)}, "hash": proof,
                                  "success": True, "out_msgs": [{"decoded_op_name": "dedust_swap",
                                  "op_code": "0x9c610de3", "decoded_body": body}]}}
        with patch.object(trades, "fetch", return_value=trace) as fetch:
            row, = trades.swap_rows(event, pool)
            self.assertEqual((row["ton"], row["quoteAmount"], row["priceProof"]), ("0.214805092", "0.214805092", proof))
            self.assertEqual(list(trades.swap_rows(event, pool, {tx: row})), [row])
            fetch.assert_called_once()
            body["field4"]["sender_addr"] = "0:" + "d" * 64
            with self.assertRaisesRegex(ValueError, "one matching on-chain"):
                list(trades.swap_rows(event, pool))
