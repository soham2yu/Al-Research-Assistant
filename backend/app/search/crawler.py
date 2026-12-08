"""
Async web content crawler, metadata extractor, credibility scorer, and deduplicator.
"""

from __future__ import annotations

import asyncio
import logging
import re
from urllib.parse import urlparse, urlunparse

import httpx
import trafilatura
from bs4 import BeautifulSoup

from app.ai.research_schemas import SourceItem
from app.core.security import is_safe_public_url, sanitize_untrusted_text

logger = logging.getLogger(__name__)

HIGH_CREDIBILITY_SUFFIXES = (".edu", ".gov", ".ac.uk", ".ac.in", ".org")
HIGH_CREDIBILITY_DOMAINS = {
    "arxiv.org", "nature.com", "science.org", "ieee.org", "acm.org", "nih.gov",
    "pubmed.ncbi.nlm.nih.gov", "semanticscholar.org", "openalex.org", "wikipedia.org",
    "reuters.com", "apnews.com", "bbc.com", "docs.python.org", "developer.mozilla.org",
    "github.com", "w3.org", "mit.edu", "stanford.edu", "harvard.edu", "who.int",
}
LOW_CREDIBILITY_MARKERS = ("blogspot.", "wordpress.com", "medium.com", "quora.com", "reddit.com")


def extract_domain(url: str) -> str:
    try:
        host = urlparse(url).netloc.lower()
        return host[4:] if host.startswith("www.") else host
    except Exception:
        return "unknown"


def canonicalize_url(url: str) -> str:
    """Normalize URL for duplicate detection (strip fragments, tracking params, trailing slash)."""
    try:
        parsed = urlparse(url.strip())
        query_parts = [
            p for p in parsed.query.split("&")
            if p and not p.lower().startswith(("utm_", "fbclid=", "gclid=", "ref="))
        ]
        clean_path = parsed.path.rstrip("/") or "/"
        return urlunparse((parsed.scheme.lower(), parsed.netloc.lower(), clean_path, "", "&".join(query_parts), ""))
    except Exception:
        return url


def score_domain_credibility(url: str, source_type: str = "web") -> float:
    """Heuristic credibility score [0.25, 0.98] prioritizing peer-reviewed, .gov/.edu, and official docs."""
    if source_type == "document":
        return 0.90
    if source_type == "academic":
        return 0.94

    domain = extract_domain(url)
    if domain in HIGH_CREDIBILITY_DOMAINS:
        return 0.92
    if any(domain.endswith(suf) for suf in HIGH_CREDIBILITY_SUFFIXES):
        return 0.88
    if any(m in domain for m in LOW_CREDIBILITY_MARKERS):
        return 0.52
    if url.startswith("https://"):
        return 0.72
    return 0.55


def _extract_html_details(html: str, url: str) -> tuple[str, str, Optional[str]]:
    """Extract main clean text, title, and publication date using Trafilatura + BeautifulSoup fallback."""
    title = ""
    pub_date = None
    extracted = ""

    try:
        meta = trafilatura.extract_metadata(html, default_url=url)
        if meta:
            title = (meta.title or "").strip()
            pub_date = meta.date or None
        extracted = trafilatura.extract(html, url=url, include_comments=False, include_tables=True) or ""
    except Exception as exc:
        logger.debug("Trafilatura extraction error for %s: %s", url, exc)

    if not extracted or not title:
        try:
            soup = BeautifulSoup(html, "lxml")
            if not title and soup.title and soup.title.string:
                title = soup.title.string.strip()
            if not pub_date:
                for attr in ("article:published_time", "pubdate", "date", "DC.date.issued"):
                    tag = soup.find("meta", attrs={"property": attr}) or soup.find("meta", attrs={"name": attr})
                    if tag and tag.get("content"):
                        pub_date = str(tag["content"])[:10]
                        break
            if not extracted:
                for bad in soup(["script", "style", "nav", "footer", "header", "aside"]):
                    bad.decompose()
                extracted = re.sub(r"\s+", " ", soup.get_text(" ")).strip()
        except Exception:
            pass

    return extracted, title, pub_date


async def crawl_url(url: str, max_chars: int = 8000, timeout_sec: float = 8.0) -> dict:
    """Fetch a single public URL safely (SSRF-protected, size-capped) and extract sanitized text + metadata."""
    if not await asyncio.to_thread(is_safe_public_url, url):
        logger.warning("Blocked unsafe/private URL in crawl_url: %s", url)
        return {"url": url, "text": "", "title": "", "published_date": None, "flagged": False}

    headers = {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AlResearchAssistant/1.0"
    }
    max_bytes = 2_000_000
    try:
        async with httpx.AsyncClient(follow_redirects=True, timeout=timeout_sec) as client:
            async with client.stream("GET", url, headers=headers) as resp:
                if not await asyncio.to_thread(is_safe_public_url, str(resp.url)):
                    logger.warning("Blocked unsafe redirect target: %s", resp.url)
                    return {"url": url, "text": "", "title": "", "published_date": None, "flagged": False}
                content_type = resp.headers.get("content-type", "").lower()
                if resp.status_code >= 400 or ("text/html" not in content_type and "text/plain" not in content_type):
                    return {"url": url, "text": "", "title": "", "published_date": None, "flagged": False}

                chunks: list[bytes] = []
                total = 0
                async for chunk in resp.aiter_bytes(chunk_size=16384):
                    chunks.append(chunk)
                    total += len(chunk)
                    if total >= max_bytes:
                        break
                raw_text = b"".join(chunks).decode(resp.encoding or "utf-8", errors="replace")

            if "text/plain" in content_type:
                cleaned, flagged = sanitize_untrusted_text(raw_text, max_chars=max_chars)
                return {"url": url, "text": cleaned, "title": url, "published_date": None, "flagged": flagged}

            extracted, title, pub_date = await asyncio.to_thread(_extract_html_details, raw_text, url)
            cleaned, flagged = sanitize_untrusted_text(extracted, max_chars=max_chars)
            return {"url": url, "text": cleaned, "title": title, "published_date": pub_date, "flagged": flagged}
    except Exception as exc:
        logger.debug("Crawl failed for %s: %s", url, exc)
        return {"url": url, "text": "", "title": "", "published_date": None, "flagged": False}


async def enrich_sources_with_crawl(sources: list[SourceItem], top_k: int = 6) -> list[SourceItem]:
    """Concurrently crawl the top K web sources to pull full body text & publication dates."""
    targets = [s for s in sources[:top_k] if s.source_type == "web" and not s.extracted_content]
    if not targets:
        return sources

    results = await asyncio.gather(*(crawl_url(s.url) for s in targets), return_exceptions=True)
    for src, res in zip(targets, results):
        if isinstance(res, dict):
            if res.get("text"):
                src.extracted_content = res["text"]
            if res.get("title") and len(res["title"]) > len(src.title):
                src.title = res["title"][:160]
            if res.get("published_date") and not src.published_date:
                src.published_date = res["published_date"]
    return sources


def deduplicate_sources(sources: list[SourceItem]) -> list[SourceItem]:
    """Collapse duplicate URLs and near-identical snippet overlaps while keeping best-scored entries."""
    seen_urls: set[str] = set()
    seen_titles: set[str] = set()
    unique: list[SourceItem] = []

    for src in sources:
        canon = canonicalize_url(src.url)
        norm_title = re.sub(r"[^a-z0-9]", "", src.title.lower())[:60]
        if canon in seen_urls:
            continue
        if norm_title and norm_title in seen_titles and src.source_type != "document":
            continue
        seen_urls.add(canon)
        if norm_title:
            seen_titles.add(norm_title)
        unique.append(src)

    return unique
