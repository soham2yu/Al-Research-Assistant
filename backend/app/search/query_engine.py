"""
Intelligent query understanding, operator extraction, rewriting, and autocomplete suggestions.
"""

from __future__ import annotations

import logging
import re
from typing import Optional

from app.ai.research_schemas import ParsedQuery
from app.ai.router import llm_router

logger = logging.getLogger(__name__)

_OP_SITE = re.compile(r"\bsite:([^\s]+)", re.IGNORECASE)
_OP_FILETYPE = re.compile(r"\bfiletype:([^\s]+)", re.IGNORECASE)
_OP_AFTER = re.compile(r"\bafter:([0-9]{4}(?:-[0-9]{2}-[0-9]{2})?)", re.IGNORECASE)
_OP_BEFORE = re.compile(r"\bbefore:([0-9]{4}(?:-[0-9]{2}-[0-9]{2})?)", re.IGNORECASE)
_OP_EXACT = re.compile(r'"([^"]+)"')
_OP_EXCLUDE = re.compile(r"(?<!\S)-([a-zA-Z0-9_]+)")


def parse_search_operators(raw_query: str) -> tuple[str, dict]:
    """Extract search operators (site:, filetype:, before:, after:, quotes, -exclude) from query."""
    operators: dict = {
        "sites": _OP_SITE.findall(raw_query),
        "filetypes": _OP_FILETYPE.findall(raw_query),
        "after": (_OP_AFTER.findall(raw_query) or [None])[0],
        "before": (_OP_BEFORE.findall(raw_query) or [None])[0],
        "exact_phrases": _OP_EXACT.findall(raw_query),
        "excludes": _OP_EXCLUDE.findall(raw_query),
    }
    clean = raw_query
    for pattern in (_OP_SITE, _OP_FILETYPE, _OP_AFTER, _OP_BEFORE, _OP_EXCLUDE):
        clean = pattern.sub("", clean)
    clean = re.sub(r"\s+", " ", clean).strip()
    return clean or raw_query, operators


_CONVERSATIONAL_RE = re.compile(
    r"^(hi+|hello+|hey+|good\s+(morning|afternoon|evening)|thanks?|thank\s+you|who\s+are\s+you|what\s+can\s+you\s+do|how\s+are\s+you)[!?. ]*$",
    re.IGNORECASE,
)


async def understand_and_rewrite_query(
    query: str,
    conversation_context: str = "",
    target_language: str = "auto",
    provider_override: Optional[str] = None,
) -> ParsedQuery:
    """Use fast LLM tier to analyze intent, resolve coreferences, and fan out sub-queries."""
    clean_query, operators = parse_search_operators(query)
    if _CONVERSATIONAL_RE.match(clean_query.strip()):
        return ParsedQuery(
            original_query=query,
            rewritten_queries=[],
            intent="conversational",
            detected_language="en",
            operators=operators,
            sub_tasks=[],
        )

    system_prompt = (
        "You are an expert search query planner. Analyze the user's query and conversation context.\n"
        "Return JSON with:\n"
        '{"intent":"factual|comparison|academic|market|coding|how_to|current_events|media",'
        '"detected_language":"iso2",'
        '"rewritten_queries":["2 to 4 distinct search-engine-ready queries preserving operators if relevant"],'
        '"sub_tasks":["1 to 4 concise research sub-questions"]}'
    )
    user_prompt = (
        f"Conversation Context:\n{conversation_context or 'None'}\n\n"
        f"User Query: {query}\n"
        f"Clean Query: {clean_query}\n"
        f"Target Language: {target_language}\n"
    )

    try:
        data, _ = await llm_router.generate_json(
            system_prompt=system_prompt,
            user_prompt=user_prompt,
            task_tier="fast",
            provider_override=provider_override,
        )
        rewrites = [str(q).strip() for q in data.get("rewritten_queries", []) if str(q).strip()]
        if not rewrites:
            rewrites = [query]
        # Re-attach site: filters to rewritten queries when specified
        if operators.get("sites"):
            site_prefix = " ".join(f"site:{s}" for s in operators["sites"])
            rewrites = [q if "site:" in q else f"{site_prefix} {q}" for q in rewrites]
        return ParsedQuery(
            original_query=query,
            rewritten_queries=rewrites[:4],
            intent=str(data.get("intent", "informational")),
            detected_language=str(data.get("detected_language", "en")),
            operators=operators,
            sub_tasks=[str(t).strip() for t in data.get("sub_tasks", []) if str(t).strip()][:4] or [clean_query],
        )
    except Exception as exc:
        logger.warning("Query rewriting fallback triggered: %s", exc)
        return ParsedQuery(
            original_query=query,
            rewritten_queries=[query],
            intent="informational",
            detected_language="en",
            operators=operators,
            sub_tasks=[clean_query],
        )


async def generate_autocomplete_suggestions(prefix: str, history_queries: list[str] | None = None) -> list[str]:
    """Generate instant search autocomplete suggestions blending history and query completion."""
    trimmed = prefix.strip()
    if len(trimmed) < 2:
        return []

    matches: list[str] = []
    seen = set()
    for hist in history_queries or []:
        if trimmed.lower() in hist.lower() and hist.lower() not in seen:
            seen.add(hist.lower())
            matches.append(hist)
        if len(matches) >= 3:
            break

    if len(matches) >= 5:
        return matches[:5]

    try:
        data, _ = await llm_router.generate_json(
            system_prompt='Return JSON {"suggestions":["up to 5 concise realistic search query completions"]}.',
            user_prompt=f"Autocomplete prefix: {trimmed}",
            task_tier="fast",
        )
        for item in data.get("suggestions", []):
            val = str(item).strip()
            if val and val.lower() not in seen:
                seen.add(val.lower())
                matches.append(val)
    except Exception:
        templates = [
            f"{trimmed} explained",
            f"{trimmed} latest research 2026",
            f"{trimmed} pros and cons",
            f"compare {trimmed} alternatives",
        ]
        for t in templates:
            if t.lower() not in seen:
                matches.append(t)

    return matches[:6]
