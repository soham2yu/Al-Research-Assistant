"""
Al-Research-Assistant — Agentic AI Research Assistant & Epistemic Command Center Backend.

FastAPI entry point. Initializes database, rate limiter, CORS, and mounts all routers.
"""

from __future__ import annotations

import logging
import os
from contextlib import asynccontextmanager

from dotenv import load_dotenv
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from slowapi.errors import RateLimitExceeded
from slowapi.middleware import SlowAPIMiddleware
from slowapi import _rate_limit_exceeded_handler

load_dotenv()

from app.api import (  # noqa: E402
    admin,
    analysis,
    collections,
    documents,
    exports,
    incidents,
    integrations,
    research,
    rooms,
    transcript,
    tts,
    users,
    websocket,
)

try:  # noqa: E402
    from app.api import agora
except ImportError:
    agora = None
from app.config import settings  # noqa: E402
from app.core.security import limiter  # noqa: E402
from app.db.database import init_db  # noqa: E402

logging.basicConfig(
    level=os.getenv("LOG_LEVEL", "info").upper(),
    format="%(asctime)s | %(levelname)-8s | %(name)s | %(message)s",
    datefmt="%Y-%m-%d %H:%M:%S",
)
logger = logging.getLogger(__name__)


@asynccontextmanager
async def lifespan(_: FastAPI):
    await init_db()
    logger.info("Al-Research-Assistant DB initialized (%s)", settings.database_url.split("://")[0])
    yield


app = FastAPI(
    title="Al-Research-Assistant",
    description="Agentic AI Research Assistant with Epistemic Verification, Hybrid RAG & Knowledge Graphs.",
    version="1.0.0",
    lifespan=lifespan,
)

app.state.limiter = limiter
app.add_exception_handler(RateLimitExceeded, _rate_limit_exceeded_handler)
app.add_middleware(SlowAPIMiddleware)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins + ["http://127.0.0.1:3000"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# New AI Research Assistant Routers
app.include_router(research.router, prefix="/api")
app.include_router(rooms.router, prefix="/api")
app.include_router(documents.router, prefix="/api")
app.include_router(collections.router, prefix="/api")
app.include_router(exports.router, prefix="/api")
app.include_router(users.router, prefix="/api")
app.include_router(admin.router, prefix="/api")

# Legacy Routers (preserved for compatibility & voice features)
app.include_router(analysis.router, prefix="/api", tags=["Legacy Analysis"])
app.include_router(incidents.router, prefix="/api", tags=["Legacy Incidents"])
app.include_router(transcript.router, prefix="/api", tags=["Legacy Transcript"])
app.include_router(websocket.router, prefix="/api", tags=["WebSocket"])
app.include_router(integrations.router, prefix="/api", tags=["Integrations"])
if agora is not None:
    app.include_router(agora.router, prefix="/api/agora", tags=["Agora"])
app.include_router(tts.router, prefix="/api/tts", tags=["TTS"])


@app.get("/health")
async def health_check():
    """Health check reporting active LLM provider and service status."""
    return {
        "status": "healthy",
        "service": "al-research-assistant-backend",
        "version": "1.0.0",
        "llm_provider": settings.llm_provider,
        "model": settings.llm_model,
    }


if __name__ == "__main__":
    import uvicorn

    uvicorn.run(
        "app.main:app",
        host=os.getenv("HOST", "0.0.0.0"),
        port=int(os.getenv("PORT", "8000")),
        reload=True,
    )
