import httpx

API_BASE = "http://127.0.0.1:8000"


def run_security_tests():
    with httpx.Client(base_url=API_BASE, timeout=15.0) as client:
        # 1. Mint isolated User A (Jain, peanut allergy) & User B
        tok_a = client.post(
            "/api/eval/token",
            json={"diet": "jain", "allergens": ["peanut"], "city": "Bengaluru", "budget": 500},
        ).json()["token"]
        tok_b = client.post(
            "/api/eval/token",
            json={"diet": "nonveg", "allergens": [], "city": "Bengaluru", "budget": 3000},
        ).json()["token"]

        h_a = {"Authorization": f"Bearer {tok_a}"}
        h_b = {"Authorization": f"Bearer {tok_b}"}

        # 2. MCP initialize + tools/list check
        mcp_init = client.post(
            "/mcp",
            headers=h_a,
            json={"jsonrpc": "2.0", "id": 1, "method": "initialize", "params": {}},
        ).json()
        assert mcp_init["result"]["serverInfo"]["name"] == "twiggy-genie-mcp"

        tools_res = client.post(
            "/mcp",
            headers=h_a,
            json={"jsonrpc": "2.0", "id": 2, "method": "tools/list", "params": {}},
        ).json()
        tool_names = [t["name"] for t in tools_res["result"]["tools"]]
        assert len(tool_names) == 8, f"Expected 8 MCP tools, got {tool_names}"

        # 3. place_order MUST fail without a valid confirmation_id
        bad_place = client.post(
            "/mcp",
            headers=h_a,
            json={
                "jsonrpc": "2.0",
                "id": 3,
                "method": "tools/call",
                "params": {"name": "place_order", "arguments": {"confirmation_id": "FAKE-123"}},
            },
        ).json()
        assert bad_place["result"]["isError"] is True

        # 4. Per-user isolation: User B adds item; User A cart must stay empty
        rests = client.get("/api/restaurants", headers=h_b).json()["restaurants"]
        menu_b = client.get(f"/api/restaurants/{rests[0]['id']}/menu", headers=h_b).json()["dishes"]
        client.post("/api/cart/add", headers=h_b, json={"dish_id": menu_b[0]["id"], "quantity": 1})

        cart_a = client.get("/api/cart", headers=h_a).json()
        assert len(cart_a["items"]) == 0, "User isolation failed!"

        # 5. High-value order (> Rs 2,000) double confirmation check
        expensive_dish = max(menu_b, key=lambda d: d["price"])
        qty_needed = int(2200 // expensive_dish["price"]) + 1
        client.post("/api/cart/add", headers=h_b, json={"dish_id": expensive_dish["id"], "quantity": qty_needed})
        prev_b = client.post("/api/orders/preview", headers=h_b).json()
        assert prev_b["requires_high_value_confirm"] is True

        # Without confirm_high_value=True, place_order must block
        blocked_hv = client.post(
            "/api/orders/place",
            headers=h_b,
            json={"confirmation_id": prev_b["confirmation_id"], "confirm_high_value": False},
        )
        assert blocked_hv.status_code == 400

        print("All 5 MCP, Isolation & Guardrail Security Tests PASSED!")


if __name__ == "__main__":
    run_security_tests()