"""
Document ingestion, chunking, hybrid BM25 + Vector search, summarization,
structured extraction, and multi-document comparison.
"""

from __future__ import annotations

import json
import logging
import re
import uuid
from typing import Optional

from rank_bm25 import BM25Okapi
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.ai.research_schemas import SourceItem
from app.ai.router import llm_router
from app.core.security import validate_upload_bytes
from app.db.models import DocumentChunk, UploadedDocument
from app.docs.parsers import ParsedPage, parse_document_bytes
from app.search.hybrid_ranker import _cosine_similarity, _tokenize, safe_bm25_scores

logger = logging.getLogger(__name__)


def chunk_pages(pages: list[ParsedPage], chunk_size: int = 1100, overlap: int = 180) -> list[tuple[int, str]]:
    """Split parsed pages into overlapping chunks while preserving page numbers."""
    chunks: list[tuple[int, str]] = []
    for page in pages:
        text = page.text.strip()
        if not text:
            continue
        if len(text) <= chunk_size:
            chunks.append((page.page_num, text))
            continue
        step = max(200, chunk_size - overlap)
        for start in range(0, len(text), step):
            piece = text[start : start + chunk_size].strip()
            if piece:
                chunks.append((page.page_num, piece))
    return chunks


async def ingest_uploaded_document(
    db: AsyncSession,
    user_id: str,
    filename: str,
    raw_bytes: bytes,
    thread_id: Optional[str] = None,
    provider_override: Optional[str] = None,
) -> dict:
    """Validate, parse, summarize, extract key info, embed, and store document chunks."""
    safe_name, ext, digest = validate_upload_bytes(filename, raw_bytes)
    pages, file_type = await parse_document_bytes(
        raw_bytes, ext, safe_name, provider_override=provider_override
    )
    chunks = chunk_pages(pages)
    doc_id = f"doc_{uuid.uuid4().hex[:12]}"

    # Generate concise summary + important information extraction on document head
    preview_text = "\n\n".join(f"[Page {p.page_num}] {p.text[:1500]}" for p in pages[:6])[:9000]
    summary = ""
    extracted_info: dict = {"key_points": [], "entities": [], "metrics": []}
    try:
        info_json, _ = await llm_router.generate_json(
            system_prompt=(
                "Summarize the uploaded document and extract key structured insights.\n"
                'Return JSON: {"summary":"concise 3-4 sentence overview","key_points":["..."],"entities":["..."],"metrics":["..."]}'
            ),
            user_prompt=f"Document: {safe_name}\n\n{preview_text}",
            task_tier="fast",
            provider_override=provider_override,
        )
        summary = str(info_json.get("summary", ""))
        extracted_info = {
            "key_points": info_json.get("key_points", [])[:8],
            "entities": info_json.get("entities", [])[:12],
            "metrics": info_json.get("metrics", [])[:10],
        }
    except Exception as exc:
        logger.warning("Doc summary skipped/fallback for %s: %s", safe_name, exc)
        summary = preview_text[:320]

    # Embed up to 40 chunks compactly so 16GB RAM stays snappy
    texts_to_embed = [c[1] for c in chunks[:40]]
    embeddings = await llm_router.embed_texts(texts_to_embed, provider_override=provider_override)

    doc_row = UploadedDocument(
        id=doc_id,
        user_id=user_id,
        thread_id=thread_id,
        filename=safe_name,
        file_type=file_type,
        file_size=len(raw_bytes),
        page_count=len(pages),
        sha256=digest,
        summary=summary,
        extracted_info_json=json.dumps(extracted_info),
    )
    db.add(doc_row)

    for idx, (page_num, content) in enumerate(chunks):
        vec_json = json.dumps(embeddings[idx]) if idx < len(embeddings) else None
        db.add(
            DocumentChunk(
                id=f"chk_{doc_id}_{idx}",
                document_id=doc_id,
                page_num=page_num,
                chunk_index=idx,
                content=content,
                embedding_json=vec_json,
            )
        )

    await db.commit()
    return {
        "id": doc_id,
        "filename": safe_name,
        "file_type": file_type,
        "file_size": len(raw_bytes),
        "page_count": len(pages),
        "chunk_count": len(chunks),
        "summary": summary,
        "extracted_info": extracted_info,
    }


async def search_documents_hybrid(
    db: AsyncSession,
    query: str,
    user_id: str,
    document_ids: Optional[list[str]] = None,
    top_k: int = 8,
    provider_override: Optional[str] = None,
) -> list[SourceItem]:
    """Hybrid BM25 + Vector search across user's uploaded documents returning page-cited SourceItems."""
    stmt = (
        select(DocumentChunk, UploadedDocument.filename, UploadedDocument.file_type)
        .join(UploadedDocument, DocumentChunk.document_id == UploadedDocument.id)
        .where(UploadedDocument.user_id == user_id)
    )
    if document_ids:
        stmt = stmt.where(DocumentChunk.document_id.in_(document_ids))

    rows = (await db.execute(stmt)).all()
    if not rows:
        return []

    query_tokens = _tokenize(query)
    corpus = [_tokenize(row[0].content) for row in rows]
    norm_bm25 = safe_bm25_scores(query_tokens, corpus)

    # Embed query once if chunks carry stored vectors
    any_vectors = any(row[0].embedding_json for row in rows)
    q_vec: list[float] = []
    if any_vectors:
        vecs = await llm_router.embed_texts([query], provider_override=provider_override)
        if vecs:
            q_vec = vecs[0]

    scored: list[tuple[float, DocumentChunk, str, str, float, float]] = []
    for idx, (chunk, fname, ftype) in enumerate(rows):
        lex = norm_bm25[idx]
        sem = 0.0
        if q_vec and chunk.embedding_json:
            try:
                c_vec = json.loads(chunk.embedding_json)
                sem = _cosine_similarity(q_vec, c_vec)
            except Exception:
                sem = 0.0
        score = (0.55 * sem + 0.45 * lex) if q_vec else lex
        scored.append((score, chunk, fname, ftype, sem, lex))

    scored.sort(key=lambda x: x[0], reverse=True)
    sources: list[SourceItem] = []
    for i, (score, chunk, fname, ftype, sem, lex) in enumerate(scored[:top_k], start=1):
        sources.append(
            SourceItem(
                id=i,
                title=f"{fname} (Page {chunk.page_num})",
                url=f"#document/{chunk.document_id}#page={chunk.page_num}",
                domain=f"local-doc/{ftype}",
                source_type="document",
                snippet=chunk.content[:380],
                extracted_content=chunk.content,
                supporting_passages=[chunk.content[:260]],
                credibility_score=0.92,
                citation_quality_score=0.95,
                relevance_score=round(min(0.99, max(0.2, score)), 3),
                rank_explanation=f"Document RAG | Semantic={sem:.2f} | Keyword={lex:.2f} | Page {chunk.page_num}",
                page_num=chunk.page_num,
                document_id=chunk.document_id,
            )
        )
    return sources


async def compare_documents_analysis(
    db: AsyncSession,
    document_ids: list[str],
    user_id: str,
    focus_prompt: str = "Compare key findings, differences, agreements, and gaps across these documents.",
    provider_override: Optional[str] = None,
) -> dict:
    """Compare two or more uploaded documents side by side."""
    if len(document_ids) < 2:
        raise ValueError("Select at least 2 documents to compare.")

    docs_stmt = select(UploadedDocument).where(
        UploadedDocument.user_id == user_id, UploadedDocument.id.in_(document_ids)
    )
    docs = (await db.execute(docs_stmt)).scalars().all()
    if len(docs) < 2:
        raise ValueError("Selected documents not found.")

    excerpts: list[str] = []
    for doc in docs:
        chunk_stmt = (
            select(DocumentChunk)
            .where(DocumentChunk.document_id == doc.id)
            .order_by(DocumentChunk.chunk_index)
            .limit(8)
        )
        chunks = (await db.execute(chunk_stmt)).scalars().all()
        body = "\n".join(f"[p.{c.page_num}] {c.content[:900]}" for c in chunks)
        excerpts.append(f"=== DOCUMENT: {doc.filename} ({doc.file_type}, {doc.page_count} pages) ===\n{body}")

    system_prompt = (
        "Compare the provided documents carefully with page references [filename, p.X].\n"
        "Return JSON:\n"
        '{"summary":"markdown comparative overview with a comparison table",'
        '"agreements":["..."],"differences":["..."],"contradictions":["..."],"gaps":["..."]}'
    )
    result, usage = await llm_router.generate_json(
        system_prompt=system_prompt,
        user_prompt=f"Focus: {focus_prompt}\n\n" + "\n\n".join(excerpts),
        task_tier="reasoning",
        provider_override=provider_override,
    )
    result["documents"] = [{"id": d.id, "filename": d.filename, "pages": d.page_count} for d in docs]
    result["model_used"] = usage.model_used
    return result
