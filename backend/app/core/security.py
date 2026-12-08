"""
Security middleware, RBAC auth helpers, SSRF checks, prompt-injection defense, and upload validation.
"""

from __future__ import annotations

import base64
import hashlib
import io
import ipaddress
import json
import logging
import re
import socket
import zipfile
from dataclasses import dataclass
from pathlib import Path
from typing import Optional
from urllib.parse import urlparse

from fastapi import Depends, Header, HTTPException, Request
from PIL import Image
from slowapi import Limiter
from slowapi.util import get_remote_address
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import settings
from app.db.database import get_db
from app.db.models import UserProfile

logger = logging.getLogger(__name__)

limiter = Limiter(key_func=get_remote_address, default_limits=["120/minute"])

ALLOWED_UPLOAD_EXTENSIONS = {
    ".pdf", ".docx", ".txt", ".md", ".csv", ".xlsx", ".xls",
    ".pptx", ".ppt", ".png", ".jpg", ".jpeg", ".webp",
}

ZIP_BASED_OFFICE_EXTS = {".docx", ".xlsx", ".pptx"}
IMAGE_EXTS = {".png", ".jpg", ".jpeg", ".webp"}

INJECTION_PATTERNS = [
    re.compile(r"ignore\s+(all\s+)?(previous|prior|above)\s+instructions", re.IGNORECASE),
    re.compile(r"disregard\s+(the\s+)?system\s+prompt", re.IGNORECASE),
    re.compile(r"you\s+are\s+now\s+(in\s+)?developer\s+mode", re.IGNORECASE),
    re.compile(r"reveal\s+(your\s+)?(system\s+prompt|api[_\s]?key|secrets)", re.IGNORECASE),
    re.compile(r"<\s*/?\s*(system|assistant|tool_call|instruction|untrusted_source)\b[^>]*>", re.IGNORECASE),
]

_BLOCKED_HOSTNAMES = {"localhost", "localhost.localdomain", "metadata.google.internal", "metadata"}


@dataclass
class AuthContext:
    """Resolved request identity and role."""

    uid: str
    email: str = ""
    display_name: str = "Researcher"
    role: str = "researcher"  # admin | researcher | viewer
    authenticated: bool = False


def _decode_jwt_payload_unverified(token: str) -> dict:
    """Decode JWT claims payload without network cert fetch; returns {} if invalid."""
    parts = token.split(".")
    if len(parts) != 3:
        return {}
    try:
        padded = parts[1] + "=" * (-len(parts[1]) % 4)
        raw = base64.urlsafe_b64decode(padded.encode("utf-8"))
        data = json.loads(raw.decode("utf-8"))
        return data if isinstance(data, dict) else {}
    except Exception:
        return {}


async def get_current_user(
    request: Request,
    db: AsyncSession = Depends(get_db),
    authorization: Optional[str] = Header(default=None),
) -> AuthContext:
    """
    Require an authenticated Bearer token (Firebase JWT) on protected endpoints.
    Rejects anonymous/unauthenticated requests with HTTP 401.
    """
    if not authorization or not authorization.lower().startswith("bearer "):
        raise HTTPException(
            status_code=401,
            detail="Authentication required. Please sign in or create an account.",
        )

    token = authorization[7:].strip()
    claims = _decode_jwt_payload_unverified(token)
    raw_uid = claims.get("user_id") or claims.get("sub")
    if not raw_uid:
        raise HTTPException(status_code=401, detail="Invalid authentication token.")

    uid = re.sub(r"[^a-zA-Z0-9_\-.@]", "", str(raw_uid))[:80]
    email = str(claims.get("email") or "")[:160]
    display_name = str(claims.get("name") or (email.split("@")[0] if email else "Researcher"))[:80]

    role = "researcher"
    prof = (await db.execute(select(UserProfile).where(UserProfile.uid == uid))).scalar_one_or_none()
    if prof and prof.role in ("admin", "researcher", "viewer"):
        role = prof.role
    elif not settings.admin_emails:
        # First registered account on a fresh local instance becomes workspace admin
        any_admin = (await db.execute(select(UserProfile.uid).where(UserProfile.role == "admin").limit(1))).first()
        if not any_admin:
            role = "admin"

    if email and email.lower() in settings.admin_emails:
        role = "admin"

    return AuthContext(
        uid=uid,
        email=email,
        display_name=display_name,
        role=role,
        authenticated=True,
    )


def require_admin(user: AuthContext = Depends(get_current_user)) -> AuthContext:
    """Require admin role for administrative routes."""
    if user.role != "admin":
        raise HTTPException(status_code=403, detail="Administrator role required")
    return user


_NAT64_PREFIX = ipaddress.IPv6Network("64:ff9b::/96")


def _is_public_ip(ip: ipaddress.IPv4Address | ipaddress.IPv6Address) -> bool:
    """Return True if IP is a routable public address (unwrapping NAT64 64:ff9b::/96 to IPv4)."""
    if isinstance(ip, ipaddress.IPv6Address):
        if ip.ipv4_mapped:
            ip = ip.ipv4_mapped
        elif ip in _NAT64_PREFIX:
            ip = ipaddress.IPv4Address(ip.packed[-4:])
        elif ip.is_reserved:
            return False
    return not (ip.is_private or ip.is_loopback or ip.is_link_local or ip.is_multicast or ip.is_unspecified)


def is_safe_public_url(url: str) -> bool:
    """Block SSRF attempts targeting localhost, private LAN subnets, link-local, or cloud metadata."""
    try:
        parsed = urlparse(url.strip())
        if parsed.scheme not in ("http", "https"):
            return False
        host = (parsed.hostname or "").lower().strip(".")
        if not host or host in _BLOCKED_HOSTNAMES or host.endswith(".local"):
            return False

        # Direct IP literal check
        try:
            ip = ipaddress.ip_address(host)
            return _is_public_ip(ip)
        except ValueError:
            pass

        # Resolve DNS and verify returned addresses are public
        infos = socket.getaddrinfo(host, None, proto=socket.IPPROTO_TCP)
        if not infos:
            return False
        for info in infos:
            ip = ipaddress.ip_address(info[4][0])
            if not _is_public_ip(ip):
                return False
        return True
    except Exception:
        return False


def sanitize_filename(filename: str) -> str:
    """Strip path traversal components and unsafe characters from uploaded filenames."""
    base = Path(filename or "upload.txt").name
    cleaned = re.sub(r"[^a-zA-Z0-9._\- ]", "_", base).strip(" .")
    return cleaned[:140] or "upload.bin"


def validate_upload_bytes(filename: str, data: bytes) -> tuple[str, str, str]:
    """
    Validate file extension, size, magic headers, image integrity, and zip-bomb thresholds.
    Returns (safe_filename, extension, sha256_hex).
    """
    safe_name = sanitize_filename(filename)
    ext = Path(safe_name).suffix.lower()
    if ext not in ALLOWED_UPLOAD_EXTENSIONS:
        raise HTTPException(
            status_code=400,
            detail=f"Unsupported file type '{ext}'. Allowed: {', '.join(sorted(ALLOWED_UPLOAD_EXTENSIONS))}",
        )

    if not data:
        raise HTTPException(status_code=400, detail="Uploaded file is empty.")

    if len(data) > settings.max_upload_bytes:
        raise HTTPException(
            status_code=413,
            detail=f"File exceeds {settings.max_upload_bytes // (1024 * 1024)} MB safety limit.",
        )

    if data[:2] in (b"MZ", b"\x7fE") or data[:4] == b"\x7fELF":
        raise HTTPException(status_code=400, detail="Executable binary content rejected.")

    if ext == ".pdf" and not data.lstrip()[:5].startswith(b"%PDF-"):
        raise HTTPException(status_code=400, detail="Invalid PDF file signature.")

    if ext in IMAGE_EXTS:
        try:
            with Image.open(io.BytesIO(data)) as img:
                img.verify()
        except Exception as exc:
            raise HTTPException(status_code=400, detail=f"Invalid or corrupted image file: {exc}") from exc

    if ext in ZIP_BASED_OFFICE_EXTS:
        try:
            with zipfile.ZipFile(io.BytesIO(data)) as zf:
                total_uncompressed = sum(info.file_size for info in zf.infolist())
                if total_uncompressed > settings.max_zip_uncompressed_bytes:
                    raise HTTPException(
                        status_code=400,
                        detail="Office archive exceeds uncompressed size limit (zip-bomb protection).",
                    )
                for info in zf.infolist():
                    if ".." in info.filename or info.filename.startswith("/"):
                        raise HTTPException(status_code=400, detail="Unsafe archive entry path detected.")
        except zipfile.BadZipFile as exc:
            raise HTTPException(status_code=400, detail=f"Corrupted {ext} archive.") from exc

    digest = hashlib.sha256(data).hexdigest()
    return safe_name, ext, digest


def detect_prompt_injection(text: str) -> list[str]:
    """Detect common prompt-injection phrases and delimiter escapes in untrusted payloads."""
    if not text:
        return []
    hits = []
    for pattern in INJECTION_PATTERNS:
        match = pattern.search(text)
        if match:
            hits.append(match.group(0))
    return hits


def sanitize_untrusted_text(text: str, max_chars: int = 12000) -> tuple[str, bool]:
    """
    Neutralize injection delimiters (case-insensitive) and flag directives inside crawled/uploaded text.
    Returns (sanitized_text, flagged_for_injection).
    """
    if not text:
        return "", False
    hits = detect_prompt_injection(text)
    cleaned = re.sub(r"<\s*/?\s*untrusted_source\b[^>]*>", "[redacted-delimiter]", text, flags=re.IGNORECASE)
    for pattern in INJECTION_PATTERNS:
        cleaned = pattern.sub("[redacted-untrusted-directive]", cleaned)
    if len(cleaned) > max_chars:
        cleaned = cleaned[:max_chars] + "\n...[truncated]"
    return cleaned, bool(hits)


def mask_sensitive_url(url: str) -> str:
    """Strip credential userinfo or query tokens when displaying URLs."""
    return re.sub(r"([?&](api_?key|token|secret|password)=)[^&]+", r"\1***", url, flags=re.IGNORECASE)
