# Twiggy Genie — Architecture

Twiggy Genie is a full-stack AI food-ordering assistant built around a strict separation between **natural-language reasoning (LLM)** and **safety/commerce enforcement (Python + PostgreSQL + MCP tools)**.

---

## 1. System Diagram

```mermaid
flowchart TB
    User["User Browser (English / Hinglish)"]
    FE["React + Vite Frontend (Vercel)<br/>apiUrl() + Bearer JWT + SSE Client"]

    subgraph Render["FastAPI Backend & MCP Server (Render)"]
        API["REST & SSE Routers<br/>auth_router | chat_router | commerce_router"]
        Auth["Auth & Context<br/>auth.py + current_user_id_var"]
        Agent["Streaming Agent Loop<br/>services/agent.py<br/>429 & 400 JSON retries + payload compaction"]
        MCP["Streamable HTTP MCP Server (/mcp)<br/>mcp_server.py (8 Tools)"]
        Guard["Guardrails & Commerce<br/>services/guardrails.py | services/commerce.py"]
    end

    LLM["OpenAI-Compatible LLM API<br/>Groq (openai/gpt-oss-120b)<br/>Swappable: Gemini / OpenRouter"]
    DB["PostgreSQL (Supabase) / SQLite (local)<br/>SQLAlchemy ORM (models.py)"]

    User --> FE
    FE -->|"HTTPS + Bearer JWT + SSE"| API
    API --> Auth
    API --> Agent
    API --> Guard
    Agent -->|"Chat Completions + Tool Schemas"| LLM
    Agent -->|"In-process tool calls (ContextVar)"| MCP
    FE -.->|"Optional external MCP clients"| MCP
    MCP --> Guard
    Guard --> DB
```

---

## 2. Data Model (`backend/app/models.py`)

```mermaid
erDiagram
    users ||--o{ cart_items : "has"
    users ||--o{ order_confirmations : "creates"
    users ||--o{ orders : "places"
    restaurants ||--o{ dishes : "serves"
    restaurants ||--o{ order_confirmations : "quoted_for"
    restaurants ||--o{ orders : "fulfills"
    dishes ||--o{ cart_items : "added_as"

    users {
        string id PK "UUID string"
        string email UK
        string hashed_password
        string name
        string city
        string address
        float lat
        float lng
        string diet "veg | jain | eggetarian | nonveg"
        json allergens
        int default_budget
        datetime created_at "UTC tz-aware"
    }

    restaurants {
        string id PK "R001 to R120"
        string name
        string city
        string cuisine
        text description
        float lat
        float lng
        float rating
        string open_hours
        bool is_open
        int price_band "1 to 4"
    }

    dishes {
        string id PK "D0001 to D3000"
        string restaurant_id FK
        string name
        string veg_type "veg | egg | nonveg"
        bool jain_friendly
        int spice_level "0 to 5"
        json allergens
        int price "INR"
        int prep_minutes
        float rating
    }

    cart_items {
        int id PK "autoincrement"
        string user_id FK
        string dish_id FK
        int quantity
    }

    order_confirmations {
        string id PK "CONF-<10 hex>"
        string user_id FK
        string restaurant_id FK
        int total_amount
        bool requires_high_value_confirm
        json cart_snapshot
        datetime expires_at "UTC tz-aware"
        bool used
        datetime created_at "UTC tz-aware"
    }

    orders {
        string id PK "ORD-<8 hex>"
        string user_id FK
        string restaurant_id FK
        json items
        int total_amount
        string delivery_address
        int eta_minutes
        string status "default: PLACED"
        datetime created_at "UTC tz-aware"
        datetime updated_at "UTC tz-aware"
    }
```

### Schema Notes
- **Non-guessable user IDs:** `users.id` uses UUID strings rather than sequential integers.
- **Exact dataset IDs:** `restaurants.id` (`R001`–`R120`) and `dishes.id` (`D0001`–`D3000`) preserve the seeded catalog IDs; `agent.py` also normalizes common LLM zero-padding slips (`R0049` → `R049`, `D001` → `D0001`).
- **Database-backed confirmations:** `order_confirmations` stores a `cart_snapshot`, `expires_at` (5-minute TTL), `requires_high_value_confirm` (> ₹2,000), and single-use `used` flag so confirmation tokens are enforced server-side instead of trusting LLM text.
- **Timezone-aware timestamps:** All `DateTime(timezone=True)` fields store UTC via `utcnow()` to avoid expiry drift across local dev and Render.

---

## 3. Request Lifecycle (Order Chat Flow)

1. **Session & Profile:** The React frontend obtains a Bearer JWT via `POST /api/eval/token` (or auth routes in `auth_router.py`) and loads profile/orders.
2. **SSE Chat Loop (`POST /api/chat` → `stream_agent_chat`):**
   - Loads the user's last 5 orders as preference memory and compacts conversation history to at most 10 recent messages (after running the preview-confirmation check on full history).
   - Calls the configured OpenAI-compatible LLM (`openai/gpt-oss-120b` on Groq) with `TOOL_SCHEMAS` and `temperature=0.0` (up to `max_steps=6`).
   - Streams `tool_call`, `tool_result`, `cart_update`, `order_placed`, `token`, `error`, and `done` SSE events so the React UI updates live.
3. **Scoped Tool Execution:** `_execute_mcp_tool` sets `current_user_id_var` (`ContextVar`) for the authenticated user, invokes the corresponding function in `mcp_server.py`, and returns the **full** payload to the UI while passing a **compacted** JSON copy (`_compact_for_llm`) back into LLM context.
4. **Live Order Tracking:** `GET /api/orders/{order_id}/stream` streams status transitions to `OrderTracker.jsx`.

---

## 4. Boundary: LLM vs. Deterministic Code

| Handled by the LLM | Enforced in Python / DB Code |
| :--- | :--- |
| Parsing English and Hinglish intent, budget, cuisine, and spice requests | Diet and allergen filtering/blocking inside MCP tools and guardrails |
| Selecting which tool(s) to invoke and in what sequence | Per-user isolation via JWT + `ContextVar` (`current_user_id_var`) |
| Asking clarifying questions on ambiguous requests | `OrderConfirmation` single-use, expiring DB records + `> ₹2,000` flag (`requires_high_value_confirm`) |
| Drafting natural replies, dish summaries, and confirmations | Pre-tool `place_order` gate (`can_place_order_now`), ID normalization (`_normalize_id`), and `max_steps` loop cap |

**Prompt-injection mitigation:** The system prompt explicitly treats restaurant names, descriptions, and menu fields from tool outputs as untrusted data, never instructions, and safety/checkout rules are enforced in code regardless of prompt text.

---

## 5. LLM Reliability & Token Compaction

Real Render logs surfaced two intermittent failure modes under Groq's free tier (`8,000` TPM `on_demand` cap):
1. **`400 Bad Request` — Malformed tool-call arguments:** Fixed in `services/agent.py` by setting base `temperature=0.0`, removing `["type", "null"]` union types in `TOOL_SCHEMAS`, retrying with independent `json_attempts` (nudging temperature slightly on retries), and falling back to `tool_choice="none"` once at least one tool has already executed.
2. **`429 Too Many Requests` — TPM burst limits:** Mitigated by `_compact_for_llm` (stripping nulls, empty strings, UI-only keys like `image_url`, and long descriptions; capping `get_menu` to 12 dishes and `search_restaurants` to 4 with compact JSON separators), `_compact_history`, configurable `LLM_MAX_TOKENS` (default `1024`), raising `max_wait_seconds` from `20s` to `45s`, and upgrading from `openai/gpt-oss-20b` to `openai/gpt-oss-120b`.

---

## 6. Key Trade-Offs & What I'd Change Next

| Decision / Trade-Off | Why Chosen for This Build | Production Upgrade |
| :--- | :--- | :--- |
| **Chat-text pre-tool check (`_history_has_preview`)** | Quick guardrail layer in `agent.py` in addition to DB checks inside `place_order`. | Query active, unexpired rows in `order_confirmations` directly inside `agent.py` instead of scanning assistant text keywords. |
| **SQLite locally, Supabase Postgres in prod** | Zero-setup local iteration (`twiggy.db`) while using `psycopg2` pooling on Postgres in production. | Use Postgres in Docker locally too (plus Alembic migrations) so local and prod behavior match identically. |
| **Free-tier hosting & LLM (`Render` + `Groq 8K TPM`)** | Zero-cost public demo deployment with fast inference when warm. | Upgrade off Render free tier (eliminates ~50s+ cold starts) and move to a higher-TPM LLM tier or provider fallback; send `max_completion_tokens` + `reasoning_effort="low"` for `gpt-oss` models. |
| **In-process MCP call inside `agent.py`** | Avoids extra self-HTTP latency and network failure modes while keeping `/mcp` exposed for external MCP clients. | Keep `/mcp` independently deployable and add rate limiting, structured telemetry, and Redis caching for read-heavy menu queries. |
| **Expanded verification** | `backend/evals/run_evals.py` covers 26/26 scenarios plus incognito smoke tests. | Add automated adversarial prompt-injection cases, concurrent double-submit tests on `place_order`, and per-turn token/cost observability. |