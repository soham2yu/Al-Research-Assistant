"""Administration, RBAC user management, usage analytics, token tracking, error logs, and key management."""

from __future__ import annotations

from typing import Optional

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy import desc, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import settings
from app.core.security import AuthContext, require_admin
from app.db.database import get_db
from app.db.models import RequestAuditLog, ResearchThread, UploadedDocument, UserProfile

router = APIRouter(prefix="/admin", tags=["Administration"])


class RoleUpdate(BaseModel):
    role: str


class KeyUpdateRequest(BaseModel):
    gemini_api_key: Optional[str] = None
    tavily_api_key: Optional[str] = None
    openai_api_key: Optional[str] = None
    rime_api_key: Optional[str] = None
    llm_provider: Optional[str] = None


@router.get("/overview")
async def get_admin_overview(
    admin: AuthContext = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
):
    total_requests = (await db.execute(select(func.count(RequestAuditLog.id)))).scalar() or 0
    total_prompt_tok = (await db.execute(select(func.sum(RequestAuditLog.prompt_tokens)))).scalar() or 0
    total_comp_tok = (await db.execute(select(func.sum(RequestAuditLog.completion_tokens)))).scalar() or 0
    avg_latency = (await db.execute(select(func.avg(RequestAuditLog.latency_ms)))).scalar() or 0
    error_count = (
        await db.execute(select(func.count(RequestAuditLog.id)).where(RequestAuditLog.status_code >= 400))
    ).scalar() or 0
    thread_count = (await db.execute(select(func.count(ResearchThread.id)))).scalar() or 0
    doc_count = (await db.execute(select(func.count(UploadedDocument.id)))).scalar() or 0

    recent_logs = (
        await db.execute(select(RequestAuditLog).order_by(desc(RequestAuditLog.created_at)).limit(25))
    ).scalars().all()
    users = (
        await db.execute(select(UserProfile).order_by(desc(UserProfile.updated_at)).limit(50))
    ).scalars().all()

    return {
        "metrics": {
            "total_requests": int(total_requests),
            "total_tokens": int(total_prompt_tok + total_comp_tok),
            "prompt_tokens": int(total_prompt_tok),
            "completion_tokens": int(total_comp_tok),
            "avg_latency_ms": round(float(avg_latency), 1),
            "error_count": int(error_count),
            "threads_count": int(thread_count),
            "documents_count": int(doc_count),
        },
        "api_keys": settings.masked_keys(),
        "active_provider": settings.llm_provider,
        "users": [
            {
                "uid": u.uid,
                "email": u.email,
                "display_name": u.display_name,
                "role": u.role,
                "tokens_used": u.tokens_used,
                "token_quota": u.token_quota,
            }
            for u in users
        ],
        "recent_logs": [
            {
                "id": log.id,
                "user_id": log.user_id,
                "endpoint": log.endpoint,
                "query_preview": log.query_preview,
                "model_used": log.model_used,
                "tokens": (log.prompt_tokens or 0) + (log.completion_tokens or 0),
                "latency_ms": log.latency_ms,
                "status_code": log.status_code,
                "error_message": log.error_message,
                "created_at": log.created_at.isoformat() if log.created_at else None,
            }
            for log in recent_logs
        ],
    }


@router.patch("/users/{uid}/role")
async def update_user_role(
    uid: str,
    body: RoleUpdate,
    admin: AuthContext = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
):
    if body.role not in ("admin", "researcher", "viewer"):
        raise HTTPException(status_code=400, detail="Invalid role")
    prof = (await db.execute(select(UserProfile).where(UserProfile.uid == uid))).scalar_one_or_none()
    if not prof:
        raise HTTPException(status_code=404, detail="User not found")
    prof.role = body.role
    await db.commit()
    return {"uid": prof.uid, "role": prof.role}


@router.post("/keys")
async def update_runtime_keys(
    body: KeyUpdateRequest,
    admin: AuthContext = Depends(require_admin),
):
    """Secure runtime update of backend provider keys (admin-only, masked in responses)."""
    if body.gemini_api_key:
        settings.llm_api_key = body.gemini_api_key.strip()
    if body.tavily_api_key is not None:
        settings.tavily_api_key = body.tavily_api_key.strip()
    if body.openai_api_key is not None:
        settings.openai_api_key = body.openai_api_key.strip()
    if body.rime_api_key is not None:
        settings.rime_api_key = body.rime_api_key.strip()
    if body.llm_provider in ("auto", "gemini", "openai", "ollama"):
        settings.llm_provider = body.llm_provider

    # Reset lazy cached LLM clients so new keys take effect immediately
    from app.ai.router import llm_router
    llm_router._gemini_client = None
    llm_router._openai_client = None

    return {"api_keys": settings.masked_keys(), "active_provider": settings.llm_provider}
