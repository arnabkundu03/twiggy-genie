from contextlib import asynccontextmanager
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from app.routers import auth_router, commerce_router
from app.seed import seed_database


@asynccontextmanager
async def lifespan(app: FastAPI):
    # Ensures DB tables exist and 120 restaurants + 3,000 dishes are seeded on startup
    seed_database()
    yield


app = FastAPI(title="Twiggy Genie API", version="1.0.0", lifespan=lifespan)

# Allows our React frontend (and MCP clients) to call the API cleanly
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(auth_router.router)
app.include_router(commerce_router.router)


@app.get("/health")
def health():
    return {"status": "ok", "service": "twiggy-genie"}