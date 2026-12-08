"""Document upload, listing, RAG search, comparison, and deletion endpoints."""

from __future__ import annotations

import json
from typing import Optional

from fastapi import APIRouter, Depends, File, Form, HTTPException, Request, UploadFile
from pydantic import BaseModel, Field
from sqlalchemy import desc, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.security import AuthContext, get_current_user, limiter
from app.db.database import get_db
from app.db.models import UploadedDocument
from app.docs.rag_service import (
    compare_documents_analysis,
    ingest_uploaded_document,
    search_documents_hybrid,
)

router = APIRouter(prefix="/documents", tags=["Documents"])


class DocSearchRequest(BaseModel):
    query: str = Field(min_length=1)
    document_ids: list[str] = Field(default_factory=list)
    top_k: int = 8


class DocCompareRequest(BaseModel):
    document_ids: list[str] = Field(min_length=2)
    focus_prompt: str = "Compare key findings, differences, agreements, and gaps across these documents."


@router.post("/upload")
@limiter.limit("20/minute")
async def upload_document(
    request: Request,
    file: UploadFile = File(...),
    thread_id: Optional[str] = Form(default=None),
    user: AuthContext = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    raw = await file.read()
    try:
        return await ingest_uploaded_document(
            db=db,
            user_id=user.uid,
            filename=file.filename or "document.txt",
            raw_bytes=raw,
            thread_id=thread_id,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.get("")
async def list_documents(
    user: AuthContext = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    rows = (
        await db.execute(
            select(UploadedDocument)
            .where(UploadedDocument.user_id == user.uid)
            .order_by(desc(UploadedDocument.created_at))
        )
    ).scalars().all()
    docs = []
    for d in rows:
        try:
            extracted = json.loads(d.extracted_info_json or "{}")
        except Exception:
            extracted = {}
        docs.append(
            {
                "id": d.id,
                "filename": d.filename,
                "file_type": d.file_type,
                "file_size": d.file_size,
                "page_count": d.page_count,
                "summary": d.summary,
                "extracted_info": extracted,
                "created_at": d.created_at.isoformat() if d.created_at else None,
            }
        )
    return {"documents": docs}


@router.post("/search")
async def search_inside_documents(
    body: DocSearchRequest,
    user: AuthContext = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    hits = await search_documents_hybrid(
        db=db,
        query=body.query,
        user_id=user.uid,
        document_ids=body.document_ids or None,
        top_k=body.top_k,
    )
    return {"results": [h.model_dump() for h in hits]}


@router.post("/compare")
async def compare_documents(
    body: DocCompareRequest,
    user: AuthContext = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    try:
        return await compare_documents_analysis(
            db=db,
            document_ids=body.document_ids,
            user_id=user.uid,
            focus_prompt=body.focus_prompt,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.delete("/{doc_id}")
async def delete_document(
    doc_id: str,
    user: AuthContext = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    doc = (
        await db.execute(
            select(UploadedDocument).where(UploadedDocument.id == doc_id, UploadedDocument.user_id == user.uid)
        )
    ).scalar_one_or_none()
    if not doc:
        raise HTTPException(status_code=404, detail="Document not found")
    await db.delete(doc)
    await db.commit()
    return {"deleted": True, "id": doc_id}
