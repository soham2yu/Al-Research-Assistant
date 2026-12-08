"""Pydantic contracts for the Agentic AI Research Assistant, Epistemic Verifier, and Knowledge Graph."""

from __future__ import annotations

from typing import Optional
from pydantic import BaseModel, Field


class SearchFilters(BaseModel):
    date_range: str = Field(default="any", description="any | day | week | month | year")
    source_type: str = Field(default="all", description="all | web | academic | video | docs")
    domains: list[str] = Field(default_factory=list)
    language: str = Field(default="auto")
    min_credibility: float = Field(default=0.0)


class ParsedQuery(BaseModel):
    original_query: str
    rewritten_queries: list[str] = Field(default_factory=list)
    intent: str = "informational"
    detected_language: str = "en"
    operators: dict = Field(default_factory=dict)
    sub_tasks: list[str] = Field(default_factory=list)


class SourceItem(BaseModel):
    id: int
    title: str
    url: str
    domain: str
    source_type: str = "web"  # web | academic | video | document | image
    snippet: str = ""
    extracted_content: str = ""
    supporting_passages: list[str] = Field(default_factory=list)
    published_date: Optional[str] = None
    credibility_score: float = 0.7
    citation_quality_score: float = 0.7
    relevance_score: float = 0.8
    rank_explanation: str = ""
    page_num: Optional[int] = None
    document_id: Optional[str] = None


class VerifiedClaim(BaseModel):
    statement: str
    category: str = "fact"  # fact | opinion | hypothesis
    confidence: str = "verified"  # verified | reported | uncertain | disputed
    supporting_source_ids: list[int] = Field(default_factory=list)


class ContradictionItem(BaseModel):
    topic: str
    description: str
    side_a: str
    side_a_sources: list[int] = Field(default_factory=list)
    side_b: str
    side_b_sources: list[int] = Field(default_factory=list)
    severity: str = "moderate"


class ResearchTimelineEvent(BaseModel):
    date_or_step: str
    event: str
    source_ids: list[int] = Field(default_factory=list)


class EpistemicReport(BaseModel):
    facts: list[VerifiedClaim] = Field(default_factory=list)
    hypotheses: list[VerifiedClaim] = Field(default_factory=list)
    opinions: list[VerifiedClaim] = Field(default_factory=list)
    contradictions: list[ContradictionItem] = Field(default_factory=list)
    timeline: list[ResearchTimelineEvent] = Field(default_factory=list)
    overall_confidence: float = 0.82
    hallucination_risk: str = "low"  # low | medium | high
    uncertainty_notes: list[str] = Field(default_factory=list)
    verification_summary: str = ""


class GraphNode(BaseModel):
    id: str
    label: str
    node_type: str = "concept"  # query | concept | fact | source | contradiction | entity


class GraphEdge(BaseModel):
    source: str
    target: str
    relation: str = "related_to"


class KnowledgeGraphData(BaseModel):
    nodes: list[GraphNode] = Field(default_factory=list)
    edges: list[GraphEdge] = Field(default_factory=list)


class ChartSeriesPoint(BaseModel):
    label: str
    value: float
    secondary_value: Optional[float] = None


class ChartArtifact(BaseModel):
    title: str = ""
    chart_type: str = "bar"  # bar | comparison | none
    unit: str = ""
    points: list[ChartSeriesPoint] = Field(default_factory=list)


class AgentStepTrace(BaseModel):
    step: int
    phase: str  # planning | searching | reading | verifying | correcting | synthesizing
    tool: str = ""
    detail: str = ""
    status: str = "done"


class ResearchRequest(BaseModel):
    query: str = Field(min_length=1, max_length=4000)
    thread_id: Optional[str] = None
    research_mode: str = Field(
        default="standard",
        description="standard | deep_research | literature_review | market_research | competitor_analysis | swot | pros_cons | timeline | trend_analysis | website_compare",
    )
    answer_style: str = Field(
        default="balanced",
        description="balanced | short | detailed | bullets | step_by_step | summary | compare | table | code | math | simplify | eli5",
    )
    filters: SearchFilters = Field(default_factory=SearchFilters)
    document_ids: list[str] = Field(default_factory=list)
    provider_override: Optional[str] = None  # auto | gemini | openai | ollama
    tone: Optional[str] = None
    response_length: Optional[str] = None
    language: Optional[str] = None
    urls_to_compare: list[str] = Field(default_factory=list)
    require_human_approval_for_deep_crawl: bool = False
