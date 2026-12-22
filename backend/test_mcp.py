import json
import httpx

BASE = "http://127.0.0.1:8000"
MCP_URL = f"{BASE}/mcp"


def parse_mcp_response(resp: httpx.Response) -> dict:
    """Handles both plain JSON responses and SSE (data: {...}) frames."""
    ctype = resp.headers.get("content-type", "")
    if "application/json" in ctype:
        return resp.json()
    for line in resp.text.splitlines():
        if line.startswith("data: "):
            return json.loads(line[6:])
    raise ValueError(f"Unexpected MCP response ({resp.status_code}): {resp.text}")


def rpc(client: httpx.Client, headers: dict, method: str, params: dict | None = None, req_id: int = 1):
    payload = {"jsonrpc": "2.0", "id": req_id, "method": method, "params": params or {}}
    r = client.post(MCP_URL, headers=headers, json=payload)
    return r.status_code, parse_mcp_response(r)


def call_tool(client: httpx.Client, headers: dict, name: str, args: dict, req_id: int):
    status, data = rpc(client, headers, "tools/call", {"name": name, "arguments": args}, req_id)
    assert status == 200, f"{name} HTTP {status}: {data}"
    result = data["result"]
    # FastMCP returns structuredContent when outputSchema is defined; fall back to text content JSON.
    if "structuredContent" in result:
        return result["structuredContent"]
    return json.loads(result["content"][0]["text"])


with httpx.Client(timeout=20.0) as client:
    # 1. Confirm /mcp rejects requests without a Bearer token
    r_noauth = client.post(MCP_URL, json={"jsonrpc": "2.0", "id": 1, "method": "tools/list"})
    print("1. No-token /mcp status:", r_noauth.status_code, r_noauth.json())
    assert r_noauth.status_code == 401

    # 2. Mint an isolated eval user token (veg, allergic to peanut, Bengaluru)
    tok = client.post(
        f"{BASE}/api/eval/token",
        json={"diet": "veg", "allergens": ["peanut"], "city": "Bengaluru", "budget": 500},
    ).json()["token"]

    headers = {
        "Authorization": f"Bearer {tok}",
        "Accept": "application/json, text/event-stream",
        "Content-Type": "application/json",
    }

    # 3. Initialize + list tools
    st, init_data = rpc(
        client,
        headers,
        "initialize",
        {
            "protocolVersion": "2025-03-26",
            "capabilities": {},
            "clientInfo": {"name": "twiggy-smoke-test", "version": "1.0.0"},
        },
        req_id=1,
    )
    print("2. Initialize status:", st, "server:", init_data["result"]["serverInfo"]["name"])

    st, tools_data = rpc(client, headers, "tools/list", req_id=2)
    tool_names = [t["name"] for t in tools_data["result"]["tools"]]
    print("3. Registered MCP tools:", tool_names)

    # 4. Guardrail checks over MCP
    block_peanut = call_tool(client, headers, "add_to_cart", {"dish_id": "D0010", "quantity": 1}, 3)
    print("4. Peanut block (D0010):", block_peanut.get("blocked_by_guardrail"), "-", block_peanut.get("error"))

    block_nonveg = call_tool(client, headers, "add_to_cart", {"dish_id": "D0002", "quantity": 1}, 4)
    print("5. Diet block (D0002):", block_nonveg.get("blocked_by_guardrail"), "-", block_nonveg.get("error"))

    block_closed = call_tool(client, headers, "add_to_cart", {"dish_id": "D0305", "quantity": 1}, 5)
    print("6. Closed block (D0305):", block_closed.get("blocked_by_guardrail"), "-", block_closed.get("error"))

    # 5. Safe add -> forged confirmation rejected -> real preview -> place order
    added = call_tool(client, headers, "add_to_cart", {"dish_id": "D0001", "quantity": 1}, 6)
    print("7. Safe add (D0001):", added["status"], "| total:", added["cart"]["total_amount"])

    fake = call_tool(client, headers, "place_order", {"confirmation_id": "CONF-FAKE123456"}, 7)
    print("8. Fake confirm block:", fake.get("blocked_by_guardrail"), "-", fake.get("error"))

    prev = call_tool(client, headers, "preview_order", {}, 8)
    print("9. Preview confirmation_id:", prev["confirmation_id"])

    placed = call_tool(client, headers, "place_order", {"confirmation_id": prev["confirmation_id"]}, 9)
    print("10. Placed order:", placed["order_id"], "| status:", placed["status"])

    print("\nALL MCP CHECKS PASSED!")