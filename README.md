# Twiggy Genie — AI Commerce & MCP Food-Ordering Agent

Full-stack AI-powered food ordering platform built for **India AI Open — Round 2 (AI Engineer Build)**.

## Live Deployment Links
- **Genie Web App (Frontend):** <PASTE_VERCEL_URL_HERE>
- **Commerce API & MCP Server (Backend):** <PASTE_RENDER_URL_HERE>
- **Remote Streamable HTTP MCP Endpoint:** <PASTE_RENDER_URL_HERE>/mcp

## Core Capabilities
1. **Twiggy Commerce API (/api/*)**: 120 restaurants (R001-R120) and 3,000 dishes (D0001-D3000) across 6 cities with Haversine ETA calculation and live order lifecycle simulation.
2. **Streamable HTTP MCP Server (/mcp)**: Exposes all 8 JSON-RPC 2.0 tools with per-user Bearer token isolation and POST /api/eval/token.
3. **Hard-Coded Guardrails**: Enforces Veg, Jain, Eggetarian, Non-Veg, allergen blocks, [UNTRUSTED_CATALOG_DATA] prompt-injection sanitization, single-use confirmation_id, and >Rs 2,000 double confirmation.
4. **Genie Web App (React + Vite)**: Streaming SSE chat with tool-call badges, restaurant explorer, live cart, order tracker, Hinglish & voice ordering.

## Local Setup
```bash
python -m pip install -r backend/requirements.txt
python -m backend.seed
python -m uvicorn backend.main:app --reload --port 8000
cd frontend && npm install && npm run dev
```

## Verification & M6 Evaluation
- Security & MCP Isolation Tests (backend/test_security.py): 5/5 passed
- M6 Intent Evaluation (backend/eval_m6.py): 30/30 passed (~42.6 ms avg latency)
