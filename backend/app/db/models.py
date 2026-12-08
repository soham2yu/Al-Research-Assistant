"""Database ORM models for Sutradhar Research & legacy incident compatibility."""

import datetime
from sqlalchemy import Boolean, Column, DateTime, ForeignKey, Integer, String, Text
from app.db.database import Base


def _utcnow():
    return datetime.datetime.now(datetime.timezone.utc).replace(tzinfo=None)


class IncidentRecord(Base):
    """Legacy Sutradhar incident state record."""

    __tablename__ = "incidents"

    id = Column(String, primary_key=True, index=True)
    created_at = Column(DateTime, default=_utcnow)
    updated_at = Column(DateTime, default=_utcnow, onupdate=_utcnow)
    state_json = Column(Text, default="{}")


class UserProfile(Base):
    """User preferences, role, quota, and personalization profile."""

    __tablename__ = "user_profiles"

    uid = Column(String, primary_key=True, index=True)
    email = Column(String, default="")
    display_name = Column(String, default="Researcher")
    role = Column(String, default="researcher")
    preferences_json = Column(Text, default="{}")
    token_quota = Column(Integer, default=1_000_000)
    tokens_used = Column(Integer, default=0)
    created_at = Column(DateTime, default=_utcnow)
    updated_at = Column(DateTime, default=_utcnow, onupdate=_utcnow)


class ResearchThread(Base):
    """A persistent search/research conversation thread."""

    __tablename__ = "research_threads"

    id = Column(String, primary_key=True, index=True)
    user_id = Column(String, index=True, default="local-researcher")
    title = Column(String, default="New Research")
    pinned = Column(Boolean, default=False)
    shared_slug = Column(String, nullable=True, index=True)
    mode = Column(String, default="standard")
    collection_id = Column(String, nullable=True, index=True)
    created_at = Column(DateTime, default=_utcnow)
    updated_at = Column(DateTime, default=_utcnow, onupdate=_utcnow)


class ResearchMessage(Base):
    """Individual search/answer turn with citations, epistemic analysis, and graph data."""

    __tablename__ = "research_messages"

    id = Column(String, primary_key=True, index=True)
    thread_id = Column(String, ForeignKey("research_threads.id", ondelete="CASCADE"), index=True)
    role = Column(String, default="user")  # user | assistant
    content = Column(Text, default="")
    query_metadata_json = Column(Text, default="{}")
    citations_json = Column(Text, default="[]")
    epistemic_json = Column(Text, default="{}")
    knowledge_graph_json = Column(Text, default="{}")
    agent_trace_json = Column(Text, default="[]")
    related_questions_json = Column(Text, default="[]")
    chart_data_json = Column(Text, default="{}")
    bookmarked = Column(Boolean, default=False)
    feedback = Column(String, nullable=True)  # up | down | null
    model_used = Column(String, default="")
    tokens_used = Column(Integer, default=0)
    created_at = Column(DateTime, default=_utcnow)


class UploadedDocument(Base):
    """Uploaded document metadata for RAG & multi-document intelligence."""

    __tablename__ = "uploaded_documents"

    id = Column(String, primary_key=True, index=True)
    user_id = Column(String, index=True, default="local-researcher")
    thread_id = Column(String, nullable=True, index=True)
    filename = Column(String, nullable=False)
    file_type = Column(String, nullable=False)
    file_size = Column(Integer, default=0)
    page_count = Column(Integer, default=1)
    sha256 = Column(String, index=True, default="")
    summary = Column(Text, default="")
    extracted_info_json = Column(Text, default="{}")
    created_at = Column(DateTime, default=_utcnow)


class DocumentChunk(Base):
    """Page-level indexed chunks with optional vector embeddings for hybrid RAG."""

    __tablename__ = "document_chunks"

    id = Column(String, primary_key=True, index=True)
    document_id = Column(String, ForeignKey("uploaded_documents.id", ondelete="CASCADE"), index=True)
    page_num = Column(Integer, default=1)
    chunk_index = Column(Integer, default=0)
    content = Column(Text, default="")
    embedding_json = Column(Text, nullable=True)


class ResearchCollection(Base):
    """Saved research collections bundling threads, docs, and links."""

    __tablename__ = "research_collections"

    id = Column(String, primary_key=True, index=True)
    user_id = Column(String, index=True, default="local-researcher")
    name = Column(String, nullable=False)
    description = Column(Text, default="")
    color = Column(String, default="#3b82f6")
    items_json = Column(Text, default="[]")
    created_at = Column(DateTime, default=_utcnow)
    updated_at = Column(DateTime, default=_utcnow, onupdate=_utcnow)


class SavedSearch(Base):
    """Saved queries and reusable automated research workflows."""

    __tablename__ = "saved_searches"

    id = Column(String, primary_key=True, index=True)
    user_id = Column(String, index=True, default="local-researcher")
    query = Column(String, nullable=False)
    mode = Column(String, default="deep_research")
    filters_json = Column(Text, default="{}")
    schedule_label = Column(String, default="Manual")
    last_run_at = Column(DateTime, nullable=True)
    last_summary = Column(Text, default="")
    created_at = Column(DateTime, default=_utcnow)


class AgentMemory(Base):
    """User-approved persistent research memory facts & preferences."""

    __tablename__ = "agent_memories"

    id = Column(String, primary_key=True, index=True)
    user_id = Column(String, index=True, default="local-researcher")
    category = Column(String, default="preference")
    content = Column(Text, nullable=False)
    source_thread_id = Column(String, nullable=True)
    created_at = Column(DateTime, default=_utcnow)


class PendingApproval(Base):
    """Human-in-the-loop gate for external actions (emailing reports, deep crawls, workflows)."""

    __tablename__ = "pending_approvals"

    id = Column(String, primary_key=True, index=True)
    user_id = Column(String, index=True, default="local-researcher")
    thread_id = Column(String, nullable=True)
    action_type = Column(String, nullable=False)  # email_report | deep_crawl | batch_workflow
    description = Column(Text, default="")
    payload_json = Column(Text, default="{}")
    status = Column(String, default="pending")  # pending | approved | rejected | executed
    result_json = Column(Text, default="{}")
    created_at = Column(DateTime, default=_utcnow)


class RequestAuditLog(Base):
    """Usage, token consumption, latency, and error monitoring logs."""

    __tablename__ = "request_audit_logs"

    id = Column(String, primary_key=True, index=True)
    user_id = Column(String, index=True, default="local-researcher")
    endpoint = Column(String, default="")
    query_preview = Column(String, default="")
    model_used = Column(String, default="")
    prompt_tokens = Column(Integer, default=0)
    completion_tokens = Column(Integer, default=0)
    latency_ms = Column(Integer, default=0)
    status_code = Column(Integer, default=200)
    error_message = Column(Text, default="")
    created_at = Column(DateTime, default=_utcnow)


class ResearchRoomRecord(Base):
    """Persistent collaborative Research Meet Room state."""

    __tablename__ = "research_rooms"

    id = Column(String, primary_key=True, index=True)
    title = Column(String, default="Research Meet")
    topic = Column(Text, default="")
    host_user_id = Column(String, default="local-researcher")
    state_json = Column(Text, default="{}")
    created_at = Column(DateTime, default=_utcnow)
    updated_at = Column(DateTime, default=_utcnow, onupdate=_utcnow)
