"""
Hybrid search ranker combining BM25 lexical matching, dense vector cosine similarity,
domain credibility weighting, and human-readable ranking explainability.
"""

from __future__ import annotations

import math
import re
from typing import Optional

from rank_bm25 import BM25Okapi

from app.ai.research_schemas import SourceItem
from app.ai.router import llm_router

_TOKEN_RE = re.compile(r"[^\W_]{2,}", re.UNICODE)


def _tokenize(text: str) -> list[str]:
    """Unicode-aware word tokenization with fallback for short/agglutinative scripts."""
    lowered = text.lower()
    words = _TOKEN_RE.findall(lowered)
    if words:
        return words
    stripped = re.sub(r"\s+", "", lowered)
    return [stripped[i : i + 2] for i in range(max(0, len(stripped) - 1))] if len(stripped) >= 2 else ([stripped] if stripped else [])


def safe_bm25_scores(query_tokens: list[str], corpus: list[list[str]]) -> list[float]:
    """Compute normalized BM25 scores in [0, 1] safely even on empty/Unicode-edge corpora."""
    if not corpus:
        return []
    if not query_tokens or not any(corpus):
        return [0.0] * len(corpus)
    try:
        bm25 = BM25Okapi(corpus)
        raw = bm25.get_scores(query_tokens)
        max_val = max(raw) if len(raw) and max(raw) > 0 else 0.0
        if max_val <= 0:
            q_set = set(query_tokens)
            return [float(len(q_set & set(doc))) / max(1, len(q_set)) for doc in corpus]
        return [float(max(0.0, v) / max_val) for v in raw]
    except ZeroDivisionError:
        return [0.0] * len(corpus)


def _cosine_similarity(a: list[float], b: list[float]) -> float:
    if not a or not b or len(a) != len(b):
        return 0.0
    dot = sum(x * y for x, y in zip(a, b))
    na = math.sqrt(sum(x * x for x in a))
    nb = math.sqrt(sum(y * y for y in b))
    if na == 0 or nb == 0:
        return 0.0
    return max(0.0, dot / (na * nb))


def _best_supporting_passages(query_tokens: set[str], text: str, max_passages: int = 2) -> list[str]:
    if not text:
        return []
    sentences = re.split(r"(?<=[.!?])\s+", text)
    scored: list[tuple[int, str]] = []
    for sent in sentences:
        s_clean = sent.strip()
        if len(s_clean) < 30:
            continue
        overlap = len(query_tokens & set(_tokenize(s_clean)))
        if overlap > 0:
            scored.append((overlap, s_clean[:280]))
    scored.sort(key=lambda pair: pair[0], reverse=True)
    return [s for _, s in scored[:max_passages]]


async def hybrid_rerank_sources(
    query: str,
    sources: list[SourceItem],
    provider_override: Optional[str] = None,
    use_semantic_vectors: bool = True,
) -> list[SourceItem]:
    """
    Rerank web/academic/document sources with BM25 + optional Vector Cosine + Credibility.
    Populates `relevance_score`, `supporting_passages`, and `rank_explanation`.
    """
    if not sources:
        return []

    query_tokens = _tokenize(query)
    query_token_set = set(query_tokens)
    corpus = [_tokenize(f"{s.title} {s.snippet} {s.extracted_content[:1800]}") for s in sources]

    # BM25 lexical scores (safe on Unicode / empty corpora)
    norm_bm25 = safe_bm25_scores(query_tokens, corpus)

    # Semantic vector scores (gracefully skipped if disabled or offline)
    sem_scores = [0.0] * len(sources)
    has_vectors = False
    if use_semantic_vectors and len(sources) <= 20:
        texts_to_embed = [query] + [f"{s.title}. {s.snippet or s.extracted_content[:500]}" for s in sources]
        vectors = await llm_router.embed_texts(texts_to_embed, provider_override=provider_override)
        if len(vectors) == len(texts_to_embed):
            has_vectors = True
            q_vec = vectors[0]
            sem_scores = [_cosine_similarity(q_vec, doc_vec) for doc_vec in vectors[1:]]

    for idx, src in enumerate(sources):
        lex = norm_bm25[idx]
        sem = sem_scores[idx] if has_vectors else lex * 0.85
        cred = src.credibility_score
        fresh_bonus = 0.05 if src.published_date else 0.0

        combined = round((0.40 * sem) + (0.35 * lex) + (0.20 * cred) + fresh_bonus, 4)
        src.relevance_score = min(0.99, max(0.1, combined))
        src.citation_quality_score = round(min(0.99, 0.55 * cred + 0.35 * lex + (0.10 if src.published_date else 0.0)), 2)

        body = src.extracted_content or src.snippet
        passages = _best_supporting_passages(query_token_set, body)
        if not passages and src.snippet:
            passages = [src.snippet[:260]]
        src.supporting_passages = passages

        src.rank_explanation = (
            f"Semantic={sem:.2f} | Keyword(BM25)={lex:.2f} | Credibility={cred:.2f}"
            + (f" | Published={src.published_date}" if src.published_date else "")
        )

    sources.sort(key=lambda item: item.relevance_score, reverse=True)
    for new_id, src in enumerate(sources, start=1):
        src.id = new_id
    return sources
