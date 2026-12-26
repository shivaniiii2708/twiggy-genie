# Twiggy Genie — AI Commerce & MCP Food-Ordering Agent

Full-stack AI-powered food ordering platform and remote Model Context Protocol (MCP) server built for **India AI Open — Round 2 (AI Engineer Build)**.

## Live Deployment Links

- **Genie Web App (Frontend):** https://twiggy-genie-theta-one.vercel.app/
- **Commerce API & MCP Server (Backend):** https://twiggy-genie-xflg.onrender.com
- **Remote Streamable HTTP MCP Endpoint:** https://twiggy-genie-xflg.onrender.com/mcp
- **Source Repository:** https://github.com/shivaniiii2708/twiggy-genie

---

## Core Capabilities

### 1. Twiggy Commerce API (`/api/*`)
- **Catalog & Multi-City Coverage:** Seeded with 120 restaurants (`R001`–`R120`) and 3,000 dishes (`D0001`–`D3000`) across 6 cities (**Bengaluru, Mumbai, Delhi, Hyderabad, Chennai, Pune**).
- **Dynamic ETA & Availability:** Computes delivery ETAs using dish preparation time plus Haversine distance travel estimates, while enforcing open/closed restaurant hours.
- **Automated Order Lifecycle:** Simulates real-time order progression (`PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED`) with cancellation support prior to dispatch.

### 2. Streamable HTTP MCP Server (`/mcp`)
- Exposes all **8 JSON-RPC 2.0 tools** (`initialize`, `tools/list`, `tools/call`):
  1. `search_restaurants` — Filter open restaurants by city, cuisine, rating, budget, and delivery ETA.
  2. `get_menu` — Retrieve dishes annotated with dietary, Jain, spice, and allergen safety metadata.
  3. `add_to_cart` — Add validated, single-restaurant items to the authenticated user's cart.
  4. `view_cart` — Inspect current items, subtotal, delivery fee, 5% GST, total, and ETA.
  5. `preview_order` — Generate an itemized summary and single-use `confirmation_id`.
  6. `place_order` — Commit an order only after verifying a valid `confirmation_id`.
  7. `track_order` — Query live order status and remaining ETA.
  8. `cancel_order` — Cancel eligible active orders.
- **Per-User Data Isolation:** Every session is scoped by an `Authorization: Bearer <token>` header, with isolated test-user minting via `POST /api/eval/token`.

### 3. Hard-Coded Guardrails & Prompt-Injection Defense
- **Dietary & Allergen Enforcement:** Vegetarian (`veg`), Jain (`jain_friendly`), Eggetarian (`eggetarian`), Non-Veg (`nonveg`), and blocked allergens are enforced in Python commerce logic rather than relying solely on LLM prompts.
- **Catalog Prompt-Injection Defense:** Restaurant `description` fields are sanitized and wrapped with `[UNTRUSTED_CATALOG_DATA]` markers so injected instructions inside catalog entries cannot trigger unauthorized tool calls.
- **Confirmation & High-Value Gates:** `place_order` rejects requests lacking a valid single-use `confirmation_id` from `preview_order`, and orders exceeding **₹2,000** require an explicit second confirmation (`confirm_high_value: true`).

### 4. Genie Web App (`React + Vite`)
- **Streaming SSE Chat (`/api/chat`):** Real-time responses powered by **Gemini 2.5 Flash** (with a deterministic multi-step tool-calling fallback) alongside visible tool-execution badges.
- **Interactive Commerce UI:** Includes a visual restaurant & safe-menu explorer, live cart with free-delivery progress, 5-step live order tracker, Hinglish query support, Web Speech voice input/output, and time-of-day meal suggestions.

---

## Verification & M6 Evaluation Results

| Evaluation Suite | Script | Result | Notes |
| :--- | :--- | :--- | :--- |
| **Security & MCP Guardrails** | `backend/test_security.py` | **5 / 5 Passed** | Verifies MCP tool discovery, unconfirmed order blocking, cross-user cart isolation, and >₹2,000 double confirmation. |
| **M6 End-to-End Intent Eval** | `backend/eval_m6.py` | **30 / 30 Passed** | Evaluates multi-city dietary, allergen, budget, clarifying-question, and refusal intents (`42.6 ms` avg local latency). |

---

## Project Structure

```text
twiggy-genie/
├── backend/
│   ├── main.py             # FastAPI app, REST routes, SSE chat & /mcp endpoint
│   ├── commerce.py         # Shared domain logic for restaurants, cart, preview & orders
│   ├── guardrails.py       # Diet, allergen, open-status, injection & confirmation checks
│   ├── mcp_server.py       # Streamable HTTP JSON-RPC 2.0 handler & 8 tool schemas
│   ├── agent.py            # Gemini 2.5 Flash tool loop + deterministic fallback planner
│   ├── auth.py             # Bearer token auth & /api/eval/token user minting
│   ├── models.py           # SQLAlchemy ORM models
│   ├── database.py         # SQLite / PostgreSQL engine configuration
│   ├── seed.py             # Dataset loader for 120 restaurants & 3,000 dishes
│   ├── eval_m6.py          # Automated 30-intent M6 evaluation runner
│   ├── test_security.py    # Automated MCP & guardrail verification suite
│   └── requirements.txt
├── data/
│   ├── restaurants.json
│   ├── dishes.json
│   └── intents.json
├── frontend/
│   ├── src/
│   │   ├── App.jsx         # Genie chat, restaurant explorer, live cart & order tracker
│   │   └── App.css         # Light-theme commerce UI styling
│   └── package.json
├── ARCHITECTURE.md
├── eval_report.json
└── render.yaml
