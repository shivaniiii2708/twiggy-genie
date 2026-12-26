from contextlib import asynccontextmanager
from dotenv import load_dotenv
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

load_dotenv()

try:
    from backend.database import init_db
    from backend.seed import seed_database
    from backend import auth, commerce, mcp_server, agent
except ImportError:
    from database import init_db
    from seed import seed_database
    import auth, commerce, mcp_server, agent


@asynccontextmanager
async def lifespan(app: FastAPI):
    init_db()
    seed_database()
    yield


app = FastAPI(
    title="Twiggy Genie Commerce & MCP API",
    version="1.0.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(auth.router)
app.include_router(commerce.router)
app.include_router(mcp_server.router)
app.include_router(agent.router)


@app.get("/")
def health():
    return {
        "service": "Twiggy Genie",
        "status": "ok",
        "mcp_endpoint": "/mcp",
        "eval_token_endpoint": "/api/eval/token",
    }