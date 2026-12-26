# System Architecture — Twiggy Genie

## Overview
React + Vite UI (Vercel) -> FastAPI Backend (Render) -> /api/* REST + /api/chat (Gemini 2.5 Flash) + /mcp (Streamable HTTP JSON-RPC 2.0) -> Guardrails Layer -> SQLAlchemy ORM.

## Key Design Decisions
1. **Code-Enforced Guardrails**: Allergen, Jain/Veg, open-restaurant, confirmation_id, and >Rs 2,000 checks are enforced in Python commerce functions.
2. **Shared Domain Logic**: Both REST endpoints and MCP tools call the exact same *_logic() functions.
3. **Resilient Agent**: Uses gemini-2.5-flash function calling when GEMINI_API_KEY is set, with a deterministic tool-calling fallback.
4. **Per-User Isolation**: All carts, previews, and orders are scoped strictly by Bearer token user_id.
