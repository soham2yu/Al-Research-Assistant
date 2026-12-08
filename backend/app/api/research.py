"""
Core AI Research endpoints: SSE streaming, autocomplete, thread CRUD, bookmarks,
human-in-the-loop approvals, YouTube research, and visual/image search.
"""

from __future__ import annotations

import json
import logging
import uuid
from typing import Optional

from fastapi import APIRouter, Depends, File, Form, HTTPException, Request, UploadFile
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field
from sqlalchemy import desc, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.agent.research_agent import stream_research_pipeline
from app.ai.research_schemas import ResearchRequest
from app.ai.router import llm_router
from app.core.security import AuthContext, get_current_user, limiter, validate_upload_bytes
from app.db.database import get_db
from app.db.models import PendingApproval, ResearchMessage, ResearchThread
from app.export.exporters import render_markdown_export, render_pdf_bytes, send_email_report
from app.search.query_engine import generate_autocomplete_suggestions
from app.search.web_search import fetch_youtube_by_url, run_parallel_search
from app.ai.research_schemas import SearchFilters

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/research", tags=["Research"])


class ThreadUpdateRequest(BaseModel):
    title: Optional[str] = None
    pinned: Optional[bool] = None
    create_share_link: Optional[bool] = None


class FeedbackRequest(BaseModel):
    feedback: Optional[str] = Field(default=None, description="up | down | null")


class ApprovalCreateRequest(BaseModel):
    thread_id: Optional[str] = None
    action_type: str = Field(description="email_report | deep_crawl | batch_workflow")
    description: str
    payload: dict = Field(default_factory=dict)


class ApprovalDecisionRequest(BaseModel):
    approved: bool


class YouTubeRequest(BaseModel):
    url: str


def _serialize_message(msg: ResearchMessage) -> dict:
    def _loads(raw: Optional[str], fallback):
        try:
            return json.loads(raw) if raw else fallback
        except Exception:
            return fallback

    return {
        "id": msg.id,
        "thread_id": msg.thread_id,
        "role": msg.role,
        "content": msg.content,
        "query_metadata": _loads(msg.query_metadata_json, {}),
        "citations": _loads(msg.citations_json, []),
        "epistemic": _loads(msg.epistemic_json, {}),
        "knowledge_graph": _loads(msg.knowledge_graph_json, {}),
        "agent_trace": _loads(msg.agent_trace_json, []),
        "related_questions": _loads(msg.related_questions_json, []),
        "chart_data": _loads(msg.chart_data_json, {}),
        "bookmarked": bool(msg.bookmarked),
        "feedback": msg.feedback,
        "model_used": msg.model_used,
        "tokens_used": msg.tokens_used,
        "created_at": msg.created_at.isoformat() if msg.created_at else None,
    }


@router.post("/stream")
@limiter.limit("30/minute")
async def stream_research(
    request: Request,
    payload: ResearchRequest,
    user: AuthContext = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Execute autonomous AI research and stream SSE events."""
    if payload.thread_id:
        existing = (
            await db.execute(select(ResearchThread).where(ResearchThread.id == payload.thread_id))
        ).scalar_one_or_none()
        if existing and existing.user_id != user.uid:
            raise HTTPException(status_code=403, detail="Access denied to target research thread")

    return StreamingResponse(
        stream_research_pipeline(db, user, payload),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )


@router.get("/suggest")
async def autocomplete_suggestions(
    q: str = "",
    user: AuthContext = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Return instant search autocomplete blending user history and fast LLM completions."""
    hist_rows = (
        await db.execute(
            select(ResearchThread.title)
            .where(ResearchThread.user_id == user.uid)
            .order_by(desc(ResearchThread.updated_at))
            .limit(30)
        )
    ).scalars().all()
    suggestions = await generate_autocomplete_suggestions(q, list(hist_rows))
    return {"suggestions": suggestions}


@router.get("/threads")
async def list_threads(
    q: str = "",
    bookmarked_only: bool = False,
    user: AuthContext = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    stmt = (
        select(ResearchThread)
        .where(ResearchThread.user_id == user.uid)
        .order_by(desc(ResearchThread.pinned), desc(ResearchThread.updated_at))
        .limit(100)
    )
    threads = (await db.execute(stmt)).scalars().all()
    results = []
    for t in threads:
        if q and q.lower() not in (t.title or "").lower():
            continue
        results.append(
            {
                "id": t.id,
                "title": t.title,
                "pinned": bool(t.pinned),
                "shared_slug": t.shared_slug,
                "mode": t.mode,
                "created_at": t.created_at.isoformat() if t.created_at else None,
                "updated_at": t.updated_at.isoformat() if t.updated_at else None,
            }
        )
    if bookmarked_only:
        bm_thread_ids = set(
            (
                await db.execute(
                    select(ResearchMessage.thread_id).where(ResearchMessage.bookmarked.is_(True))
                )
            ).scalars().all()
        )
        results = [r for r in results if r["id"] in bm_thread_ids]
    return {"threads": results}


@router.get("/threads/{thread_id}")
async def get_thread(
    thread_id: str,
    user: AuthContext = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    thread = (
        await db.execute(
            select(ResearchThread).where(ResearchThread.id == thread_id, ResearchThread.user_id == user.uid)
        )
    ).scalar_one_or_none()
    if not thread:
        raise HTTPException(status_code=404, detail="Research thread not found")

    msgs = (
        await db.execute(
            select(ResearchMessage)
            .where(ResearchMessage.thread_id == thread_id)
            .order_by(ResearchMessage.created_at)
        )
    ).scalars().all()
    return {
        "thread": {
            "id": thread.id,
            "title": thread.title,
            "pinned": bool(thread.pinned),
            "shared_slug": thread.shared_slug,
            "mode": thread.mode,
            "created_at": thread.created_at.isoformat() if thread.created_at else None,
        },
        "messages": [_serialize_message(m) for m in msgs],
    }


@router.patch("/threads/{thread_id}")
async def update_thread(
    thread_id: str,
    body: ThreadUpdateRequest,
    user: AuthContext = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    thread = (
        await db.execute(
            select(ResearchThread).where(ResearchThread.id == thread_id, ResearchThread.user_id == user.uid)
        )
    ).scalar_one_or_none()
    if not thread:
        raise HTTPException(status_code=404, detail="Thread not found")

    if body.title is not None:
        thread.title = body.title.strip()[:140] or thread.title
    if body.pinned is not None:
        thread.pinned = body.pinned
    if body.create_share_link:
        thread.shared_slug = thread.shared_slug or uuid.uuid4().hex[:10]

    await db.commit()
    return {
        "id": thread.id,
        "title": thread.title,
        "pinned": bool(thread.pinned),
        "shared_slug": thread.shared_slug,
    }


@router.delete("/threads/{thread_id}")
async def delete_thread(
    thread_id: str,
    user: AuthContext = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    thread = (
        await db.execute(
            select(ResearchThread).where(ResearchThread.id == thread_id, ResearchThread.user_id == user.uid)
        )
    ).scalar_one_or_none()
    if not thread:
        raise HTTPException(status_code=404, detail="Thread not found")
    await db.delete(thread)
    await db.commit()
    return {"deleted": True, "id": thread_id}


@router.get("/shared/{slug}")
async def get_shared_thread(slug: str, db: AsyncSession = Depends(get_db)):
    """Public read-only snapshot of a shared research conversation."""
    thread = (
        await db.execute(select(ResearchThread).where(ResearchThread.shared_slug == slug))
    ).scalar_one_or_none()
    if not thread:
        raise HTTPException(status_code=404, detail="Shared conversation not found")

    msgs = (
        await db.execute(
            select(ResearchMessage)
            .where(ResearchMessage.thread_id == thread.id)
            .order_by(ResearchMessage.created_at)
        )
    ).scalars().all()
    return {
        "thread": {"id": thread.id, "title": thread.title, "mode": thread.mode},
        "messages": [_serialize_message(m) for m in msgs],
    }


@router.post("/messages/{message_id}/bookmark")
async def toggle_bookmark(
    message_id: str,
    user: AuthContext = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    msg = (
        await db.execute(
            select(ResearchMessage)
            .join(ResearchThread, ResearchMessage.thread_id == ResearchThread.id)
            .where(ResearchMessage.id == message_id, ResearchThread.user_id == user.uid)
        )
    ).scalar_one_or_none()
    if not msg:
        raise HTTPException(status_code=404, detail="Message not found")
    msg.bookmarked = not bool(msg.bookmarked)
    await db.commit()
    return {"id": msg.id, "bookmarked": bool(msg.bookmarked)}


@router.post("/messages/{message_id}/feedback")
async def submit_feedback(
    message_id: str,
    body: FeedbackRequest,
    user: AuthContext = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    msg = (
        await db.execute(
            select(ResearchMessage)
            .join(ResearchThread, ResearchMessage.thread_id == ResearchThread.id)
            .where(ResearchMessage.id == message_id, ResearchThread.user_id == user.uid)
        )
    ).scalar_one_or_none()
    if not msg:
        raise HTTPException(status_code=404, detail="Message not found")
    msg.feedback = body.feedback
    await db.commit()
    return {"id": msg.id, "feedback": msg.feedback}


@router.post("/approvals/request")
async def create_approval_request(
    body: ApprovalCreateRequest,
    user: AuthContext = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Queue an external action requiring explicit human approval before execution."""
    rec = PendingApproval(
        id=f"apr_{uuid.uuid4().hex[:10]}",
        user_id=user.uid,
        thread_id=body.thread_id,
        action_type=body.action_type,
        description=body.description,
        payload_json=json.dumps(body.payload),
        status="pending",
    )
    db.add(rec)
    await db.commit()
    return {
        "approval_id": rec.id,
        "status": rec.status,
        "action_type": rec.action_type,
        "description": rec.description,
    }


@router.post("/approvals/{approval_id}/decide")
async def decide_approval_request(
    approval_id: str,
    body: ApprovalDecisionRequest,
    user: AuthContext = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    rec = (
        await db.execute(
            select(PendingApproval).where(PendingApproval.id == approval_id, PendingApproval.user_id == user.uid)
        )
    ).scalar_one_or_none()
    if not rec:
        raise HTTPException(status_code=404, detail="Approval request not found")
    if rec.status != "pending":
        return {"approval_id": rec.id, "status": rec.status, "result": json.loads(rec.result_json or "{}")}

    if not body.approved:
        rec.status = "rejected"
        await db.commit()
        return {"approval_id": rec.id, "status": "rejected"}

    payload = json.loads(rec.payload_json or "{}")
    result: dict = {"status": "completed"}

    if rec.action_type == "email_report":
        recipient = str(payload.get("recipient", "")).strip()
        if not recipient:
            raise HTTPException(status_code=400, detail="Recipient email required")
        thread_id = rec.thread_id or payload.get("thread_id")
        thread = (
            await db.execute(select(ResearchThread).where(ResearchThread.id == thread_id))
        ).scalar_one_or_none()
        msgs = (
            await db.execute(
                select(ResearchMessage).where(ResearchMessage.thread_id == thread_id).order_by(ResearchMessage.created_at)
            )
        ).scalars().all()
        ser = [_serialize_message(m) for m in msgs]
        title = thread.title if thread else "Al-Research-Assistant Report"
        md_body = render_markdown_export(title, ser)
        pdf_bytes = render_pdf_bytes(title, ser)
        result = await send_email_report(recipient, f"Research Report: {title}", md_body, pdf_bytes)

    rec.status = "executed"
    rec.result_json = json.dumps(result)
    await db.commit()
    return {"approval_id": rec.id, "status": rec.status, "result": result}


@router.post("/youtube")
async def summarize_youtube(body: YouTubeRequest, user: AuthContext = Depends(get_current_user)):
    """Extract transcript and generate a structured summary with timestamps for a YouTube video."""
    src = await fetch_youtube_by_url(body.url)
    if not src:
        raise HTTPException(status_code=400, detail="Invalid YouTube URL")

    summary, usage = await llm_router.generate_text(
        system_prompt=(
            "Summarize this YouTube video transcript clearly with:\n"
            "1. Key Takeaways\n2. Timestamped Highlights\n3. Core Claims / Facts mentioned."
        ),
        user_prompt=f"Video URL: {body.url}\n\nTranscript:\n{src.extracted_content or src.snippet}",
        task_tier="fast",
    )
    return {"source": src.model_dump(), "summary": summary, "model_used": usage.model_used}


@router.post("/visual-search")
async def visual_search(
    file: UploadFile = File(...),
    question: str = Form("Describe this image, extract any visible text, and identify searchable entities."),
    user: AuthContext = Depends(get_current_user),
):
    """Image understanding, OCR extraction, and automatic follow-up web search."""
    data = await file.read()
    safe_name, ext, _ = validate_upload_bytes(file.filename or "image.png", data)
    if ext not in {".png", ".jpg", ".jpeg", ".webp"}:
        raise HTTPException(status_code=400, detail="Visual search requires an image (PNG, JPG, WEBP).")

    mime_map = {".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp"}
    prompt = (
        f"User question: {question}\n"
        "Provide: 1) Detailed visual analysis & OCR text, 2) A short 4-8 word search query on the last line prefixed with SEARCH_QUERY:."
    )
    analysis, usage = await llm_router.analyze_image(data, mime_map[ext], prompt)
    search_query = safe_name
    for line in reversed(analysis.splitlines()):
        if "SEARCH_QUERY:" in line:
            search_query = line.split("SEARCH_QUERY:", 1)[1].strip()
            break

    web_hits = await run_parallel_search([search_query], SearchFilters(), max_per_query=4)
    return {
        "filename": safe_name,
        "analysis": analysis,
        "search_query": search_query,
        "related_sources": [s.model_dump() for s in web_hits[:5]],
        "model_used": usage.model_used,
    }
