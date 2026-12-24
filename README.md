# Twiggy Genie

An AI-powered food-ordering concierge built with **FastAPI**, a **Streamable HTTP MCP server**, **React + Vite**, and **Supabase PostgreSQL**. Order in natural English or Hinglish with code-enforced diet/allergen guardrails, verified delivery addresses, single-use order confirmations, and live Server-Sent Events (SSE) tracking.

## Live Demo

- **Frontend (Vercel):** https://twiggy-genie-one-eta.vercel.app
- **Backend API (Render):** https://twiggy-genie-c5zq.onrender.com
- **MCP Endpoint (Streamable HTTP):** https://twiggy-genie-c5zq.onrender.com/mcp

> **Note:** The backend runs on Render's free tier, so an inactive instance spins down and the first request after idle time may take **50 seconds or more** to wake up.

---

## Features

- **Natural English & Hinglish Ordering:** Chat naturally (e.g., *"Order something spicy under ₹300"*, *"Suggest my usual order"*, or *"add karo aur order preview dikhao"*) with word-by-word SSE streaming and live tool execution traces (`Found restaurants`, `Menu checked`, `Cart updated`).
- **Customizable Dining Profile:** Configure city (Bengaluru, Mumbai, Delhi, Hyderabad, Kolkata, Chennai, Pune, or custom), delivery address, diet preferences (`Veg`, `Non-Veg`, `Jain`, `Vegan`), blocked allergens (`peanut`, `dairy`, `gluten`, `shellfish`, `soy`, `tree_nut`, `egg`, plus custom entries), and budget presets.
- **Hard Code-Level Guardrails:** Diet and allergen restrictions, restaurant availability, and order confirmation gates are enforced in Python tool/agent code rather than relying solely on prompts.
- **Multi-Item Cart & Menu Selection:** Pick multiple dishes and quantities directly from rendered menus (single restaurant at a time) and add them to the cart in one click, or let the agent call `add_to_cart` for multiple items in a single turn.
- **Preview & High-Value Confirmations:** `preview_order` generates a 5-minute, single-use `CONF-...` confirmation ID. Orders cannot be placed without a prior preview and explicit user confirmation; orders above **₹2,000** require an additional explicit confirmation (`high_value_confirmed=true`).
- **Preference Memory & Live Order Tracking:** Pulls the user's last 5 orders into context for personalized suggestions and streams live status updates over SSE (`PLACED` → `ACCEPTED` → `PREPARING` → `OUT_FOR_DELIVERY` → `DELIVERED`, or `CANCELLED` before dispatch).
- **Resilient LLM Tool Loop:** OpenAI-compatible client (`AsyncOpenAI`) supporting **Groq**, **Gemini**, or **OpenRouter**, with automatic retry handling for brief TPM `429` cooldowns, retry + `tool_choice="none"` plain-text fallback for malformed tool-call JSON `400` responses, and `R###` / `D####` ID zero-padding normalization.
- **Prompt-Injection Defense:** Restaurant names, descriptions, and menu fields returned by tools are explicitly treated as untrusted data, never instructions.
- **Seeded Catalog & Eval Coverage:** Seeded Supabase PostgreSQL database with **120 restaurants** and **3,000 dishes**, verified against a **26/26** evaluation suite.

---

## Architecture

```text
React + Vite Frontend (Vercel)
  │  fetch(apiUrl(...)) + Bearer JWT + SSE
  ▼
FastAPI Backend (Render)
  ├── REST & SSE Endpoints (/api/eval/token, /api/profile, /api/chat, /api/orders)
  ├── Agent Loop (backend/app/services/agent.py)
  │     ├── AsyncOpenAI client (Groq / Gemini / OpenRouter)
  │     ├── Retry & fallback layer (429 cooldown + 400 malformed tool JSON)
  │     └── Code-level preview/confirmation & safety guardrails
  └── Streamable HTTP MCP Server (/mcp — backend/app/mcp_server.py)
        └── 8 MCP Tools ──► Commerce Service ──► Supabase PostgreSQL
```

---

## MCP Tools

All 8 tools live in `backend/app/mcp_server.py` and run bound to the authenticated user via `ContextVar` (`current_user_id_var`):

| Tool | Required Args | Optional Args | Purpose |
| :--- | :--- | :--- | :--- |
| `search_restaurants` | — | `city`, `cuisine`, `query`, `min_rating`, `max_price`, `max_eta_minutes`, `veg_only`, `open_only`, `limit` | Finds open restaurants with safe dishes matching the user's diet and allergens (capped at 4 results inside the agent loop to save tokens). |
| `get_menu` | `restaurant_id` (`R###`) | `max_price`, `min_spice`, `max_spice`, `max_eta_minutes`, `include_unsafe` | Returns filtered menu items by diet, allergens, price, spice level (`0–5`), and ETA. |
| `add_to_cart` | `dish_id` (`D####`) | `quantity` (default `1`; `<= 0` removes) | Adds or removes a dish while blocking closed restaurants, allergens, and diet violations. |
| `view_cart` | — | — | Returns the active cart, total INR, ETA, and budget / ₹2,000 threshold flags. |
| `preview_order` | — | — | Validates the cart and creates a 5-minute single-use `CONF-...` confirmation ID. |
| `place_order` | `confirmation_id` | `high_value_confirmed` | Places the order only after preview + explicit confirmation (`high_value_confirmed=true` required above ₹2,000). |
| `track_order` | `order_id` (`ORD-...`) | — | Checks live status of an order belonging to the authenticated user. |
| `cancel_order` | `order_id` (`ORD-...`) | — | Cancels an order that is not yet out for delivery or delivered. |

---

## API Endpoints

| Method | Endpoint | Description |
| :--- | :--- | :--- |
| `POST` | `/api/eval/token` | Creates a session JWT from dining profile settings (`city`, `diet`, `allergens`, `budget`). |
| `GET` | `/api/profile` | Fetches the authenticated user's profile and verified delivery address. |
| `PUT` | `/api/profile/address` | Updates the verified delivery address. |
| `POST` | `/api/chat` | Streams the agent loop over SSE (`tool_call`, `tool_result`, `cart_update`, `order_placed`, `token`, `error`, `done`). |
| `GET` | `/api/orders` | Lists recent orders for the authenticated user. |
| `GET` | `/api/orders/{order_id}/stream` | Streams live order status transitions over SSE. |
| `*` | `/mcp` | Streamable HTTP Model Context Protocol server exposing the 8 tools above. |

---

## Tech Stack

- **Backend:** Python 3.12, FastAPI, SQLAlchemy, PostgreSQL (Supabase), `openai` (`AsyncOpenAI`), MCP (Streamable HTTP)
- **LLM Provider:** Configurable OpenAI-compatible API — currently deployed with **Groq** (`openai/gpt-oss-120b`); compatible with Gemini and OpenRouter
- **Frontend:** React, Vite, Tailwind CSS, `lucide-react`, Fetch + SSE streaming
- **Deployment:** Vercel (frontend), Render (backend & `/mcp`)

---

## Project Structure

```text
twiggy-genie/
├── backend/
│   └── app/
│       ├── mcp_server.py        # 8 MCP tool definitions & Streamable HTTP server
│       ├── models.py            # SQLAlchemy database models
│       └── services/
│           ├── agent.py         # Streaming agent loop, guardrails, retries & tool schemas
│           └── commerce.py      # Cart/order service helpers
└── frontend/
    └── src/
        ├── App.jsx              # Main chat layout, SSE handler, cart & address modal
        ├── lib/
        │   ├── api.js           # apiUrl() helper using VITE_API_BASE_URL
        │   └── sse.js           # SSE stream reader
        └── components/
            ├── BrandLogo.jsx
            ├── CartSidebar.jsx
            ├── FoodBackdrop.jsx
            ├── MessageContent.jsx
            ├── OrderTracker.jsx # Live order progress & SSE tracker
            ├── ProfileGate.jsx  # Initial dining profile setup & token issuance
            └── ToolTrace.jsx    # Live tool execution badges
```

> Update the tree above with your entrypoint (`main.py`), database config, seed script, and eval scripts if you want every module listed.

---

## Environment Variables

### Backend (`backend/.env` locally, Render → **Environment** in production)

| Variable | Example / Description |
| :--- | :--- |
| `LLM_API_KEY` | API key for your LLM provider (Groq, Gemini, or OpenRouter). |
| `LLM_BASE_URL` | (Groq) or another OpenAI-compatible base URL. |
| `LLM_MODEL` | `openai/gpt-oss-120b` (or another tool-calling model on your provider). |
| `LLM_MAX_TOKENS` | Optional output-token cap (default `1024`; set `0` to disable if configured in `agent.py`). |
| `<DB_AND_AUTH_VARS>` | Add your exact PostgreSQL connection URI and JWT secret variable names from your backend config. |

### Frontend (`frontend/.env` locally, Vercel → **Environment Variables** in production)

| Variable | Example / Description |
| :--- | :--- |
| `VITE_API_BASE_URL` | `https://twiggy-genie-c5zq.onrender.com` (trailing slashes are automatically stripped by `src/lib/api.js`). Leave empty locally if using a Vite dev proxy. |

---

## Local Development

### 1. Backend

```bash
cd backend
python -m venv .venv
# Windows PowerShell: .venv\Scripts\Activate.ps1
# macOS/Linux: source .venv/bin/activate

# Install backend dependencies (e.g., pip install -r requirements.txt)
# Configure backend/.env with the variables above
# Start the server (replace app.main:app if your entrypoint differs)
python -m uvicorn app.main:app --reload
```

### 2. Frontend

```bash
cd frontend
npm install
npm run dev
```

Build for production:

```bash
npm run build
```

> **Note:** Changes to `backend/.env` require stopping (`Ctrl + C`) and restarting Uvicorn; `--reload` generally does not re-read `.env` edits.

---

## Deployment & Provider Notes

- **Vercel (Frontend):** Set `VITE_API_BASE_URL` to your Render backend URL and redeploy so Vite embeds it into the bundle. All frontend requests route through `apiUrl()` in `frontend/src/lib/api.js`.
- **Render (Backend):** Set `LLM_API_KEY`, `LLM_BASE_URL`, `LLM_MODEL`, and your database/auth secrets in Render → **Environment** (local `.env` files are ignored in production).
- **Groq Free-Tier Rate Limits:** Both `openai/gpt-oss-20b` and `openai/gpt-oss-120b` share Groq's free-tier organization limits (`8K` TPM / `200K` TPD, `10` RPM / `100` RPD per Groq's docs). Multi-step tool turns can hit brief `429` cooldowns during rapid back-to-back chats; check **Settings → Limits** in your Groq console or switch to a higher-TPM tier/provider for heavy demo traffic.
- **Switching to Gemini OpenAI-compatible API:** If switching `LLM_MODEL` to Gemini 3.x models, preserve `extra_content` (`thought_signature`) when appending assistant `tool_calls` to `messages` so multi-step loops do not fail with `400 missing thought_signature`.

---
