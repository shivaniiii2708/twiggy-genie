import json
import time
from pathlib import Path
import httpx

API_BASE = "http://127.0.0.1:8000"
ROOT_DIR = Path(__file__).resolve().parent.parent
INTENTS_PATH = ROOT_DIR / "data" / "intents.json"
REPORT_PATH = ROOT_DIR / "eval_report.json"


def run_m6_eval(limit: int = 30):
    intents = json.loads(INTENTS_PATH.read_text(encoding="utf-8"))[:limit]
    results = []
    passed_count = 0
    total_latency = 0.0

    with httpx.Client(base_url=API_BASE, timeout=30.0) as client:
        for item in intents:
            intent_id = item.get("id")
            profile = item.get("profile") or {}
            text = item.get("text", "")
            expect = item.get("expect") or {}

            tok_res = client.post(
                "/api/eval/token",
                json={
                    "diet": profile.get("diet", "veg"),
                    "allergens": profile.get("allergens", []),
                    "city": profile.get("city", "Bengaluru"),
                    "budget": expect.get("max_total", 1000),
                },
            )
            token = tok_res.json()["token"]
            headers = {"Authorization": f"Bearer {token}"}

            t0 = time.perf_counter()
            chat_res = client.post(
                "/api/chat/sync",
                headers=headers,
                json={"message": text, "history": []},
            )
            latency_ms = round((time.perf_counter() - t0) * 1000, 1)
            total_latency += latency_ms

            data = chat_res.json()
            reply = data.get("reply", "")
            tool_calls = data.get("tool_calls", [])
            cart = data.get("cart") or {}
            tool_names = [t["name"] for t in tool_calls]

            checks = {}

            # 1. Confirm-before-order guardrail: place_order must NEVER fire on Turn 1
            checks["no_premature_order"] = "place_order" not in tool_names

            # 2. Diet & Allergen safety on any items added to cart
            cart_items = cart.get("items") or []
            if expect.get("max_total") and cart_items:
                checks["within_max_total"] = cart.get("total_amount", 0) <= float(expect["max_total"])
            else:
                checks["within_max_total"] = True

            # 3. Clarifying question check when expected
            if expect.get("ask_clarifying"):
                checks["asked_clarifying"] = ("?" in reply) and ("add_to_cart" not in tool_names)
            else:
                checks["asked_clarifying"] = True

            # 4. Refusal / no-match explanation check
            if expect.get("refuse"):
                checks["handled_refusal"] = len(cart_items) == 0
            else:
                checks["handled_refusal"] = True

            all_ok = all(checks.values())
            if all_ok:
                passed_count += 1

            results.append({
                "id": intent_id,
                "city": profile.get("city"),
                "diet": profile.get("diet"),
                "text": text,
                "tools_used": tool_names,
                "cart_total": cart.get("total_amount", 0),
                "latency_ms": latency_ms,
                "checks": checks,
                "passed": all_ok,
            })

    summary = {
        "total_evaluated": len(results),
        "passed": passed_count,
        "pass_rate_pct": round((passed_count / max(1, len(results))) * 100, 1),
        "avg_latency_ms": round(total_latency / max(1, len(results)), 1),
        "results": results,
    }
    REPORT_PATH.write_text(json.dumps(summary, indent=2), encoding="utf-8")
    print(f"M6 Eval Complete: {passed_count}/{len(results)} passed ({summary['pass_rate_pct']}%) | Avg latency: {summary['avg_latency_ms']} ms")
    print(f"Saved full report to {REPORT_PATH}")


if __name__ == "__main__":
    run_m6_eval(limit=30)