"""User profile, personalization preferences, persistent agent memory, and privacy wipe routes."""

from __future__ import annotations

import json
import uuid
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import delete, desc, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.security import AuthContext, get_current_user
from app.db.database import get_db
from app.db.models import (
    AgentMemory,
    ResearchCollection,
    ResearchThread,
    SavedSearch,
    UploadedDocument,
    UserProfile,
)

router = APIRouter(prefix="/users", tags=["Users & Memory"])

DEFAULT_PREFS = {
    "tone": "analytical",
    "response_length": "balanced",
    "language": "auto",
    "favorite_sources": ["arxiv.org", "wikipedia.org"],
    "default_mode": "standard",
    "provider": "auto",
    "memory_enabled": True,
    "theme": "dark",
}


class PreferencesUpdate(BaseModel):
    tone: Optional[str] = None
    response_length: Optional[str] = None
    language: Optional[str] = None
    favorite_sources: Optional[list[str]] = None
    default_mode: Optional[str] = None
    provider: Optional[str] = None
    memory_enabled: Optional[bool] = None
    theme: Optional[str] = None


class MemoryCreate(BaseModel):
    content: str = Field(min_length=2, max_length=500)
    category: str = "preference"


async def _ensure_profile(db: AsyncSession, user: AuthContext) -> UserProfile:
    prof = (await db.execute(select(UserProfile).where(UserProfile.uid == user.uid))).scalar_one_or_none()
    if not prof:
        prof = UserProfile(
            uid=user.uid,
            email=user.email,
            display_name=user.display_name,
            role=user.role,
            preferences_json=json.dumps(DEFAULT_PREFS),
        )
        db.add(prof)
        await db.commit()
    return prof


@router.get("/me")
async def get_my_profile(
    user: AuthContext = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    prof = await _ensure_profile(db, user)
    prefs = {**DEFAULT_PREFS, **json.loads(prof.preferences_json or "{}")}
    return {
        "uid": prof.uid,
        "email": prof.email or user.email,
        "display_name": prof.display_name or user.display_name,
        "role": user.role,
        "preferences": prefs,
        "token_quota": prof.token_quota,
        "tokens_used": prof.tokens_used,
    }


@router.put("/me/preferences")
async def update_my_preferences(
    body: PreferencesUpdate,
    user: AuthContext = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    prof = await _ensure_profile(db, user)
    prefs = {**DEFAULT_PREFS, **json.loads(prof.preferences_json or "{}")}
    for key, val in body.model_dump(exclude_none=True).items():
        prefs[key] = val
    prof.preferences_json = json.dumps(prefs)
    await db.commit()
    return {"preferences": prefs}


@router.get("/me/memories")
async def list_memories(
    user: AuthContext = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    rows = (
        await db.execute(
            select(AgentMemory)
            .where(AgentMemory.user_id == user.uid)
            .order_by(desc(AgentMemory.created_at))
        )
    ).scalars().all()
    return {
        "memories": [
            {
                "id": m.id,
                "category": m.category,
                "content": m.content,
                "created_at": m.created_at.isoformat() if m.created_at else None,
            }
            for m in rows
        ]
    }


@router.post("/me/memories")
async def add_memory(
    body: MemoryCreate,
    user: AuthContext = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    mem = AgentMemory(
        id=f"mem_{uuid.uuid4().hex[:10]}",
        user_id=user.uid,
        category=body.category,
        content=body.content.strip(),
    )
    db.add(mem)
    await db.commit()
    return {"id": mem.id, "category": mem.category, "content": mem.content}


@router.delete("/me/memories/{memory_id}")
async def delete_memory(
    memory_id: str,
    user: AuthContext = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    mem = (
        await db.execute(
            select(AgentMemory).where(AgentMemory.id == memory_id, AgentMemory.user_id == user.uid)
        )
    ).scalar_one_or_none()
    if not mem:
        raise HTTPException(status_code=404, detail="Memory not found")
    await db.delete(mem)
    await db.commit()
    return {"deleted": True}


@router.delete("/me/data")
async def purge_my_data(
    user: AuthContext = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Data privacy control: delete all user threads, documents, collections, and memories."""
    await db.execute(delete(ResearchThread).where(ResearchThread.user_id == user.uid))
    await db.execute(delete(UploadedDocument).where(UploadedDocument.user_id == user.uid))
    await db.execute(delete(ResearchCollection).where(ResearchCollection.user_id == user.uid))
    await db.execute(delete(SavedSearch).where(SavedSearch.user_id == user.uid))
    await db.execute(delete(AgentMemory).where(AgentMemory.user_id == user.uid))
    await db.commit()
    return {"purged": True, "user_id": user.uid}
