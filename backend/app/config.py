"""Centralized runtime configuration and secure settings helpers."""

from __future__ import annotations

import os
from dataclasses import dataclass, field
from pathlib import Path
from dotenv import load_dotenv

load_dotenv()

BASE_DIR = Path(__file__).resolve().parent.parent
UPLOAD_DIR = BASE_DIR / "uploads"
UPLOAD_DIR.mkdir(parents=True, exist_ok=True)


def _split_csv(value: str | None) -> list[str]:
    if not value:
        return []
    return [item.strip().lower() for item in value.split(",") if item.strip()]


@dataclass
class Settings:
    """Application settings loaded from environment variables."""

    llm_provider: str = field(default_factory=lambda: os.getenv("LLM_PROVIDER", "gemini").lower())
    llm_api_key: str = field(default_factory=lambda: os.getenv("LLM_API_KEY", ""))
    llm_model: str = field(default_factory=lambda: os.getenv("LLM_MODEL", "gemini-3-flash-preview"))
    llm_fast_model: str = field(default_factory=lambda: os.getenv("LLM_FAST_MODEL", "gemini-3.5-flash-lite"))
    embedding_model: str = field(default_factory=lambda: os.getenv("EMBEDDING_MODEL", "gemini-embedding-001"))

    openai_api_key: str = field(default_factory=lambda: os.getenv("OPENAI_API_KEY", ""))
    openai_base_url: str = field(default_factory=lambda: os.getenv("LLM_API_BASE", ""))
    openai_model: str = field(default_factory=lambda: os.getenv("OPENAI_MODEL", "gpt-4o-mini"))

    ollama_base_url: str = field(default_factory=lambda: os.getenv("OLLAMA_BASE_URL", "http://localhost:11434"))
    ollama_model: str = field(default_factory=lambda: os.getenv("OLLAMA_MODEL", "qwen2.5:3b"))
    ollama_embed_model: str = field(default_factory=lambda: os.getenv("OLLAMA_EMBED_MODEL", "nomic-embed-text"))

    tavily_api_key: str = field(default_factory=lambda: os.getenv("TAVILY_API_KEY", ""))
    brave_api_key: str = field(default_factory=lambda: os.getenv("BRAVE_SEARCH_API_KEY", ""))
    serper_api_key: str = field(default_factory=lambda: os.getenv("SERPER_API_KEY", ""))

    rime_api_key: str = field(default_factory=lambda: os.getenv("RIME_API_KEY", ""))
    rime_model: str = field(default_factory=lambda: os.getenv("RIME_MODEL", "mist"))
    rime_speaker: str = field(default_factory=lambda: os.getenv("RIME_SPEAKER", "marina"))

    smtp_host: str = field(default_factory=lambda: os.getenv("SMTP_HOST", ""))
    smtp_port: int = field(default_factory=lambda: int(os.getenv("SMTP_PORT", "587")))
    smtp_user: str = field(default_factory=lambda: os.getenv("SMTP_USER", ""))
    smtp_pass: str = field(default_factory=lambda: os.getenv("SMTP_PASS", ""))
    smtp_from: str = field(default_factory=lambda: os.getenv("SMTP_FROM", ""))

    database_url: str = field(
        default_factory=lambda: os.getenv("DATABASE_URL", "sqlite+aiosqlite:///./al_research_assistant.db")
    )
    cors_origins: list[str] = field(
        default_factory=lambda: [
            o.strip() for o in os.getenv("CORS_ORIGINS", "http://localhost:3000").split(",") if o.strip()
        ]
    )
    admin_emails: list[str] = field(default_factory=lambda: _split_csv(os.getenv("ADMIN_EMAILS", "")))
    max_upload_bytes: int = field(
        default_factory=lambda: int(os.getenv("MAX_UPLOAD_MB", "20")) * 1024 * 1024
    )
    max_zip_uncompressed_bytes: int = 80 * 1024 * 1024

    def masked_keys(self) -> dict[str, dict[str, str | bool]]:
        """Return safe masked status for API keys without leaking secrets."""
        pairs = {
            "gemini": self.llm_api_key,
            "openai": self.openai_api_key,
            "tavily": self.tavily_api_key,
            "brave": self.brave_api_key,
            "serper": self.serper_api_key,
            "rime": self.rime_api_key,
            "smtp": self.smtp_pass,
        }
        status: dict[str, dict[str, str | bool]] = {}
        for name, val in pairs.items():
            configured = bool(val and len(val.strip()) > 4)
            preview = f"{val[:4]}...{val[-4:]}" if configured and len(val) > 10 else ("configured" if configured else "not set")
            status[name] = {"configured": configured, "preview": preview}
        return status


settings = Settings()
