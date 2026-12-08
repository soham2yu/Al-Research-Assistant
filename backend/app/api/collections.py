"""Research collections and saved search / automated workflow endpoints."""

from __future__ import annotations

import datetime
import json
import uuid

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import desc, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.security import AuthContext, get_current_user
from app.db.database import get_db
from app.db.models import ResearchCollection, SavedSearch
from app.search.web_search import run_parallel_search
from app.ai.research_schemas import SearchFilters
from app.ai.router import llm_router

router = APIRouter(prefix="/collections", tags=["Collections & Workflows"])


class CollectionCreateRequest(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    description: str = ""
    color: str = "#3b82f6"


class CollectionAddItemRequest(BaseModel):
    item_type: str = "thread"  # thread | source | note
    title: str
    ref_id_or_url: str


class SavedSearchCreateRequest(BaseModel):
    query: str = Field(min_length=1, max_length=500)
    mode: str = "deep_research"
    schedule_label: str = "Manual"


@router.get("")
async def list_collections(
    user: AuthContext = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    rows = (
        await db.execute(
            select(ResearchCollection)
            .where(ResearchCollection.user_id == user.uid)
            .order_by(desc(ResearchCollection.updated_at))
        )
    ).scalars().all()
    return {
        "collections": [
            {
                "id": c.id,
                "name": c.name,
                "description": c.description,
                "color": c.color,
                "items": json.loads(c.items_json or "[]"),
                "created_at": c.created_at.isoformat() if c.created_at else None,
            }
            for c in rows
        ]
    }


@router.post("")
async def create_collection(
    body: CollectionCreateRequest,
    user: AuthContext = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    col = ResearchCollection(
        id=f"col_{uuid.uuid4().hex[:10]}",
        user_id=user.uid,
        name=body.name.strip(),
        description=body.description.strip(),
        color=body.color,
        items_json="[]",
    )
    db.add(col)
    await db.commit()
    return {"id": col.id, "name": col.name, "description": col.description, "color": col.color, "items": []}


@router.post("/{col_id}/items")
async def add_item_to_collection(
    col_id: str,
    body: CollectionAddItemRequest,
    user: AuthContext = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    col = (
        await db.execute(
            select(ResearchCollection).where(ResearchCollection.id == col_id, ResearchCollection.user_id == user.uid)
        )
    ).scalar_one_or_none()
    if not col:
        raise HTTPException(status_code=404, detail="Collection not found")
    items = json.loads(col.items_json or "[]")
    items.append({"item_type": body.item_type, "title": body.title, "ref": body.ref_id_or_url})
    col.items_json = json.dumps(items)
    await db.commit()
    return {"id": col.id, "items": items}


@router.delete("/{col_id}")
async def delete_collection(
    col_id: str,
    user: AuthContext = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    col = (
        await db.execute(
            select(ResearchCollection).where(ResearchCollection.id == col_id, ResearchCollection.user_id == user.uid)
        )
    ).scalar_one_or_none()
    if not col:
        raise HTTPException(status_code=404, detail="Collection not found")
    await db.delete(col)
    await db.commit()
    return {"deleted": True}


@router.get("/saved-searches")
async def list_saved_searches(
    user: AuthContext = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    rows = (
        await db.execute(
            select(SavedSearch)
            .where(SavedSearch.user_id == user.uid)
            .order_by(desc(SavedSearch.created_at))
        )
    ).scalars().all()
    return {
        "saved_searches": [
            {
                "id": s.id,
                "query": s.query,
                "mode": s.mode,
                "schedule_label": s.schedule_label,
                "last_run_at": s.last_run_at.isoformat() if s.last_run_at else None,
                "last_summary": s.last_summary,
            }
            for s in rows
        ]
    }


@router.post("/saved-searches")
async def create_saved_search(
    body: SavedSearchCreateRequest,
    user: AuthContext = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    rec = SavedSearch(
        id=f"sav_{uuid.uuid4().hex[:10]}",
        user_id=user.uid,
        query=body.query.strip(),
        mode=body.mode,
        schedule_label=body.schedule_label,
    )
    db.add(rec)
    await db.commit()
    return {"id": rec.id, "query": rec.query, "mode": rec.mode, "schedule_label": rec.schedule_label}


@router.post("/saved-searches/{search_id}/run")
async def run_saved_workflow(
    search_id: str,
    user: AuthContext = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Execute a saved automated research workflow and store a concise fresh update."""
    rec = (
        await db.execute(
            select(SavedSearch).where(SavedSearch.id == search_id, SavedSearch.user_id == user.uid)
        )
    ).scalar_one_or_none()
    if not rec:
        raise HTTPException(status_code=404, detail="Saved search not found")

    sources = await run_parallel_search([rec.query], SearchFilters(date_range="month"), max_per_query=5)
    brief = "\n".join(f"[{s.id}] {s.title} ({s.url}): {s.snippet}" for s in sources[:6])
    summary, _ = await llm_router.generate_text(
        system_prompt="Produce a concise executive research update with citations [1] summarizing the latest developments.",
        user_prompt=f"Saved Workflow Query: {rec.query}\n\nSources:\n{brief}",
        task_tier="fast",
    )
    rec.last_run_at = datetime.datetime.now(datetime.timezone.utc).replace(tzinfo=None)
    rec.last_summary = summary
    await db.commit()
    return {"id": rec.id, "last_summary": summary, "sources": [s.model_dump() for s in sources[:6]]}
