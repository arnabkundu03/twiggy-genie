import os
from contextlib import asynccontextmanager
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from app.mcp_server import MCPAuthMiddleware, mcp, mcp_asgi_app
from app.routers import auth_router, chat_router, commerce_router
from app.seed import seed_database


@asynccontextmanager
async def lifespan(app: FastAPI):
    # 1. Seed restaurants & dishes if DB is empty
    #    (Set SKIP_SEED_ON_STARTUP=true once hosted Postgres is seeded for faster cold starts.)
    if os.getenv("SKIP_SEED_ON_STARTUP", "").strip().lower() not in ("1", "true", "yes"):
        seed_database()
    # 2. Required when mounting FastMCP inside FastAPI: starts the MCP Streamable HTTP session manager.
    #    Without this block, calls to /mcp fail with "Task group is not initialized".
    async with mcp.session_manager.run():
        yield


app = FastAPI(title="Twiggy Genie API", version="1.0.0", lifespan=lifespan)

# IMPORTANT: Starlette runs middleware in REVERSE order of addition (last added = outermost).
# 1. Add MCPAuthMiddleware FIRST so it sits inside CORS.
app.add_middleware(MCPAuthMiddleware)

# 2. Add CORSMiddleware SECOND so preflight OPTIONS and 401 responses still carry CORS headers.
#    Set CORS_ORIGINS in production, e.g.:
#    CORS_ORIGINS=https://your-app.vercel.app,http://localhost:5173
raw_origins = os.getenv("CORS_ORIGINS", "*").strip().strip('"').strip("'")
allow_origins = (
    ["*"]
    if not raw_origins or raw_origins == "*"
    else [o.strip().rstrip("/") for o in raw_origins.split(",") if o.strip()]
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=allow_origins,
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
    expose_headers=["Mcp-Session-Id"],
)

# Register explicit REST routes BEFORE mounting "/" so /api/*, /docs, and /health match first.
app.include_router(auth_router.router)
app.include_router(commerce_router.router)
app.include_router(chat_router.router)

@app.get("/")
def root():
    return {
        "message": "Twiggy Genie API is running",
        "docs": "/docs",
        "health": "/health",
        "mcp_endpoint": "/mcp",
    }


@app.get("/health")
def health():
    return {"status": "ok", "service": "twiggy-genie"}


# Mount at "/" because FastMCP's streamable_http_path is already set to "/mcp".
# This serves POST /mcp directly with NO /mcp/mcp double path and NO 307 redirect.
app.mount("/", mcp_asgi_app)