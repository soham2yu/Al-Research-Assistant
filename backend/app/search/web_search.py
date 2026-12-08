"""
Multi-source parallel search across Web (Tavily/Brave/Serper/DuckDuckGo/Wikipedia),
Academic literature (arXiv + OpenAlex), and YouTube videos + transcripts.
"""

from __future__ import annotations

import asyncio
import logging
import re
import xml.etree.ElementTree as ET
from typing import Optional
from urllib.parse import parse_qs, urlparse

import httpx
from ddgs import DDGS

from app.ai.research_schemas import SearchFilters, SourceItem
from app.config import settings
from app.core.security import sanitize_untrusted_text
from app.search.crawler import deduplicate_sources, extract_domain, score_domain_credibility

logger = logging.getLogger(__name__)

_DDG_TIMELIMIT_MAP = {"day": "d", "week": "w", "month": "m", "year": "y"}
_AD_URL_MARKERS = ("bing.com/aclick", "googleadservices.com", "doubleclick.net", "adclick.")


def extract_youtube_video_id(url: str) -> Optional[str]:
    parsed = urlparse(url)
    if "youtu.be" in parsed.netloc:
        return parsed.path.lstrip("/")[:20] or None
    if "youtube.com" in parsed.netloc:
        qs = parse_qs(parsed.query)
        if "v" in qs:
            return qs["v"][0][:20]
        if "/shorts/" in parsed.path:
            return parsed.path.split("/shorts/")[-1].split("/")[0][:20]
    return None


def _ddg_text_sync(query: str, timelimit: Optional[str], max_results: int = 8) -> list[dict]:
    try:
        with DDGS() as ddgs:
            return list(ddgs.text(query, timelimit=timelimit, max_results=max_results))
    except Exception as exc:
        logger.warning("DuckDuckGo search error for '%s': %s", query, exc)
        return []


def _ddg_videos_sync(query: str, max_results: int = 4) -> list[dict]:
    try:
        with DDGS() as ddgs:
            return list(ddgs.videos(query, max_results=max_results))
    except Exception as exc:
        logger.warning("DuckDuckGo video search error for '%s': %s", query, exc)
        return []


def _fetch_youtube_transcript_sync(video_id: str) -> str:
    try:
        from youtube_transcript_api import YouTubeTranscriptApi

        api = YouTubeTranscriptApi()
        transcript = api.fetch(video_id)
        lines = [f"[{int(entry.start // 60):02d}:{int(entry.start % 60):02d}] {entry.text}" for entry in transcript]
        return "\n".join(lines)[:9000]
    except Exception as exc:
        logger.debug("Transcript unavailable for YouTube video %s: %s", video_id, exc)
        return ""


async def _search_tavily(query: str, max_results: int = 8) -> list[SourceItem]:
    if not settings.tavily_api_key:
        return []
    try:
        async with httpx.AsyncClient(timeout=12.0) as client:
            resp = await client.post(
                "https://api.tavily.com/search",
                json={
                    "api_key": settings.tavily_api_key,
                    "query": query,
                    "max_results": max_results,
                    "include_raw_content": False,
                },
            )
            resp.raise_for_status()
            items = []
            for idx, r in enumerate(resp.json().get("results", []), start=1):
                url = r.get("url", "")
                snippet, _ = sanitize_untrusted_text(r.get("content", ""), max_chars=2500)
                items.append(
                    SourceItem(
                        id=idx,
                        title=r.get("title") or url,
                        url=url,
                        domain=extract_domain(url),
                        source_type="web",
                        snippet=snippet[:450],
                        extracted_content=snippet,
                        credibility_score=score_domain_credibility(url, "web"),
                        relevance_score=float(r.get("score", 0.8)),
                    )
                )
            return items
    except Exception as exc:
        logger.warning("Tavily search failed: %s", exc)
        return []


async def _search_wikipedia(query: str, max_results: int = 3) -> list[SourceItem]:
    try:
        async with httpx.AsyncClient(timeout=8.0) as client:
            resp = await client.get(
                "https://en.wikipedia.org/w/api.php",
                params={
                    "action": "query",
                    "list": "search",
                    "srsearch": query,
                    "format": "json",
                    "srlimit": max_results,
                },
                headers={"User-Agent": "AlResearchAssistant/1.0 (https://github.com/soham2yu/Al-Research-Assistant; contact@al-research-assistant.local)"},
            )
            resp.raise_for_status()
            items: list[SourceItem] = []
            for idx, entry in enumerate(resp.json().get("query", {}).get("search", []), start=1):
                title = entry.get("title", "")
                raw_snip = re.sub(r"<[^>]+>", "", entry.get("snippet", ""))
                url = f"https://en.wikipedia.org/wiki/{title.replace(' ', '_')}"
                items.append(
                    SourceItem(
                        id=idx,
                        title=f"{title} — Wikipedia",
                        url=url,
                        domain="en.wikipedia.org",
                        source_type="web",
                        snippet=raw_snip,
                        published_date=(entry.get("timestamp") or "")[:10] or None,
                        credibility_score=0.86,
                        relevance_score=0.78,
                    )
                )
            return items
    except Exception:
        return []


async def search_academic_papers(query: str, max_results: int = 5) -> list[SourceItem]:
    """Query OpenAlex + arXiv APIs for peer-reviewed papers and preprints."""
    items: list[SourceItem] = []

    async def _openalex() -> list[SourceItem]:
        try:
            async with httpx.AsyncClient(timeout=10.0) as client:
                resp = await client.get(
                    "https://api.openalex.org/works",
                    params={"search": query, "per-page": max_results},
                    headers={"User-Agent": "AlResearchAssistant/1.0 (https://github.com/soham2yu/Al-Research-Assistant; contact@al-research-assistant.local)"},
                )
                resp.raise_for_status()
                out = []
                for idx, work in enumerate(resp.json().get("results", []), start=1):
                    title = work.get("title") or "Academic Work"
                    url = work.get("doi") or work.get("id") or ""
                    year = work.get("publication_year")
                    pub_date = work.get("publication_date") or (str(year) if year else None)
                    cites = work.get("cited_by_count", 0)
                    venue = (work.get("primary_location") or {}).get("source", {}) or {}
                    venue_name = venue.get("display_name") or "OpenAlex"
                    snippet = f"Published in {venue_name} ({year or 'n/d'}). Cited by {cites} works."
                    out.append(
                        SourceItem(
                            id=idx,
                            title=title,
                            url=url,
                            domain=extract_domain(url) if url.startswith("http") else "openalex.org",
                            source_type="academic",
                            snippet=snippet,
                            extracted_content=snippet,
                            published_date=pub_date,
                            credibility_score=0.95,
                            citation_quality_score=min(0.99, 0.78 + min(cites, 200) / 1000),
                            relevance_score=0.88,
                        )
                    )
                return out
        except Exception as exc:
            logger.debug("OpenAlex search failed: %s", exc)
            return []

    async def _arxiv() -> list[SourceItem]:
        try:
            async with httpx.AsyncClient(timeout=10.0) as client:
                resp = await client.get(
                    "http://export.arxiv.org/api/query",
                    params={"search_query": f"all:{query}", "start": 0, "max_results": max_results},
                )
                resp.raise_for_status()
                root = ET.fromstring(resp.text)
                ns = {"a": "http://www.w3.org/2005/Atom"}
                out = []
                for idx, entry in enumerate(root.findall("a:entry", ns), start=1):
                    title = re.sub(r"\s+", " ", (entry.findtext("a:title", "", ns) or "")).strip()
                    summary = re.sub(r"\s+", " ", (entry.findtext("a:summary", "", ns) or "")).strip()
                    link = (entry.findtext("a:id", "", ns) or "").strip()
                    pub = (entry.findtext("a:published", "", ns) or "")[:10] or None
                    clean_sum, _ = sanitize_untrusted_text(summary, max_chars=2500)
                    out.append(
                        SourceItem(
                            id=idx,
                            title=title,
                            url=link,
                            domain="arxiv.org",
                            source_type="academic",
                            snippet=clean_sum[:450],
                            extracted_content=clean_sum,
                            published_date=pub,
                            credibility_score=0.92,
                            citation_quality_score=0.90,
                            relevance_score=0.86,
                        )
                    )
                return out
        except Exception as exc:
            logger.debug("arXiv search failed: %s", exc)
            return []

    res_oa, res_ax = await asyncio.gather(_openalex(), _arxiv())
    items.extend(res_ax)
    items.extend(res_oa)
    return items


async def search_youtube_videos(query: str, max_results: int = 3) -> list[SourceItem]:
    """Search YouTube videos and pull transcripts when captions are available."""
    raw = await asyncio.to_thread(_ddg_videos_sync, query, max_results)
    items: list[SourceItem] = []

    async def _process(idx: int, v: dict) -> Optional[SourceItem]:
        url = v.get("content") or v.get("url") or ""
        vid = extract_youtube_video_id(url)
        transcript = await asyncio.to_thread(_fetch_youtube_transcript_sync, vid) if vid else ""
        desc = v.get("description") or ""
        combined, _ = sanitize_untrusted_text(transcript or desc, max_chars=6000)
        return SourceItem(
            id=idx,
            title=v.get("title") or "YouTube Video",
            url=url,
            domain="youtube.com",
            source_type="video",
            snippet=(desc or combined)[:450],
            extracted_content=combined,
            published_date=(v.get("published") or "")[:10] or None,
            credibility_score=0.68,
            relevance_score=0.80,
        )

    processed = await asyncio.gather(*(_process(i + 1, v) for i, v in enumerate(raw)))
    for item in processed:
        if item and item.url:
            items.append(item)
    return items


async def fetch_youtube_by_url(url: str) -> Optional[SourceItem]:
    """Fetch transcript directly for a pasted YouTube link."""
    vid = extract_youtube_video_id(url)
    if not vid:
        return None
    transcript = await asyncio.to_thread(_fetch_youtube_transcript_sync, vid)
    cleaned, _ = sanitize_untrusted_text(transcript, max_chars=10000)
    return SourceItem(
        id=1,
        title=f"YouTube Video ({vid})",
        url=url,
        domain="youtube.com",
        source_type="video",
        snippet=cleaned[:400] if cleaned else "Transcript unavailable; metadata-only reference.",
        extracted_content=cleaned,
        credibility_score=0.70,
        relevance_score=0.95,
    )


async def run_parallel_search(
    queries: list[str],
    filters: SearchFilters,
    include_academic: bool = False,
    include_video: bool = False,
    max_per_query: int = 6,
) -> list[SourceItem]:
    """Execute multi-query parallel web, academic, and video searches with filtering and deduplication."""
    timelimit = _DDG_TIMELIMIT_MAP.get(filters.date_range)
    tasks = []

    effective_queries = list(queries)
    if filters.domains:
        domain_clause = " OR ".join(f"site:{d}" for d in filters.domains[:3])
        effective_queries = [f"({domain_clause}) {q}" for q in effective_queries]

    async def _web_single(q: str) -> list[SourceItem]:
        if filters.source_type in ("academic", "docs"):
            return []
        if settings.tavily_api_key:
            tav = await _search_tavily(q, max_results=max_per_query)
            if tav:
                return tav
        ddg_rows = await asyncio.to_thread(_ddg_text_sync, q, timelimit, max_per_query)
        out: list[SourceItem] = []
        for idx, row in enumerate(ddg_rows, start=1):
            url = row.get("href") or row.get("url") or ""
            if not url or any(marker in url.lower() for marker in _AD_URL_MARKERS):
                continue
            snippet, _ = sanitize_untrusted_text(row.get("body") or row.get("snippet") or "", max_chars=2000)
            out.append(
                SourceItem(
                    id=idx,
                    title=row.get("title") or url,
                    url=url,
                    domain=extract_domain(url),
                    source_type="web",
                    snippet=snippet[:450],
                    credibility_score=score_domain_credibility(url, "web"),
                    relevance_score=max(0.55, 0.92 - idx * 0.04),
                )
            )
        return out

    if filters.source_type in ("all", "web"):
        for q in effective_queries[:3]:
            tasks.append(_web_single(q))
        tasks.append(_search_wikipedia(effective_queries[0], max_results=2))

    if include_academic or filters.source_type == "academic":
        tasks.append(search_academic_papers(effective_queries[0], max_results=5))

    if include_video or filters.source_type == "video":
        tasks.append(search_youtube_videos(effective_queries[0], max_results=3))

    batches = await asyncio.gather(*tasks, return_exceptions=True)
    combined: list[SourceItem] = []
    for batch in batches:
        if isinstance(batch, list):
            combined.extend(batch)

    deduped = deduplicate_sources(combined)
    if filters.min_credibility > 0:
        deduped = [s for s in deduped if s.credibility_score >= filters.min_credibility]

    for idx, src in enumerate(deduped, start=1):
        src.id = idx
    return deduped
