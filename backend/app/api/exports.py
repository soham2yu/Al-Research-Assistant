"""Export routes for Markdown, PDF, DOCX, Presentation Outlines (.pptx), and BibTeX/APA references."""

from __future__ import annotations

import json
import re

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import Response
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.security import AuthContext, get_current_user
from app.db.database import get_db
from app.db.models import ResearchMessage, ResearchThread
from app.export.exporters import (
    format_references,
    generate_presentation_outline,
    render_docx_bytes,
    render_markdown_export,
    render_pdf_bytes,
)

router = APIRouter(prefix="/exports", tags=["Exports"])


def _safe_slug(name: str) -> str:
    return re.sub(r"[^a-zA-Z0-9_-]", "_", name or "research_report")[:50]


async def _load_thread_export_payload(db: AsyncSession, thread_id: str, user: AuthContext):
    thread = (
        await db.execute(
            select(ResearchThread).where(ResearchThread.id == thread_id, ResearchThread.user_id == user.uid)
        )
    ).scalar_one_or_none()
    if not thread:
        raise HTTPException(status_code=404, detail="Thread not found")

    msgs = (
        await db.execute(
            select(ResearchMessage)
            .where(ResearchMessage.thread_id == thread_id)
            .order_by(ResearchMessage.created_at)
        )
    ).scalars().all()

    serialized = []
    all_citations = []
    seen_urls = set()
    for m in msgs:
        cits = json.loads(m.citations_json or "[]")
        for c in cits:
            if c.get("url") not in seen_urls:
                seen_urls.add(c.get("url"))
                all_citations.append(c)
        serialized.append({"role": m.role, "content": m.content, "citations": cits})

    return thread.title or "Al-Research-Assistant Report", serialized, all_citations


@router.get("/thread/{thread_id}")
async def export_thread(
    thread_id: str,
    fmt: str = "markdown",
    user: AuthContext = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    title, messages, all_citations = await _load_thread_export_payload(db, thread_id, user)
    slug = _safe_slug(title)
    fmt = fmt.lower()

    if fmt in ("md", "markdown"):
        md = render_markdown_export(title, messages)
        return Response(
            content=md.encode("utf-8"),
            media_type="text/markdown; charset=utf-8",
            headers={"Content-Disposition": f'attachment; filename="{slug}.md"'},
        )

    if fmt == "pdf":
        pdf_bytes = render_pdf_bytes(title, messages)
        return Response(
            content=pdf_bytes,
            media_type="application/pdf",
            headers={"Content-Disposition": f'attachment; filename="{slug}.pdf"'},
        )

    if fmt == "docx":
        docx_bytes = render_docx_bytes(title, messages)
        return Response(
            content=docx_bytes,
            media_type="application/vnd.openxmlformats-officedocument.wordprocessingml.document",
            headers={"Content-Disposition": f'attachment; filename="{slug}.docx"'},
        )

    if fmt in ("bibtex", "apa", "json"):
        refs = format_references(all_citations, fmt=fmt)
        ext = "bib" if fmt == "bibtex" else ("json" if fmt == "json" else "txt")
        return Response(
            content=refs.encode("utf-8"),
            media_type="text/plain; charset=utf-8",
            headers={"Content-Disposition": f'attachment; filename="{slug}_refs.{ext}"'},
        )

    raise HTTPException(status_code=400, detail="Unsupported export format")


@router.post("/slides/{thread_id}")
async def export_slides(
    thread_id: str,
    download_pptx: bool = False,
    user: AuthContext = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    title, messages, all_citations = await _load_thread_export_payload(db, thread_id, user)
    combined = "\n\n".join(m["content"] for m in messages if m["role"] == "assistant")
    deck, pptx_bytes = await generate_presentation_outline(title, combined, all_citations)
    if download_pptx:
        slug = _safe_slug(title)
        return Response(
            content=pptx_bytes,
            media_type="application/vnd.openxmlformats-officedocument.presentationml.presentation",
            headers={"Content-Disposition": f'attachment; filename="{slug}.pptx"'},
        )
    return {"outline": deck}
