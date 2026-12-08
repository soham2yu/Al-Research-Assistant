"""Text-to-Speech endpoint supporting Rime AI neural voices with Edge-TTS fallback."""

from __future__ import annotations

import io
import logging

import edge_tts
import httpx
from fastapi import APIRouter
from fastapi.responses import Response

from app.config import settings

logger = logging.getLogger(__name__)
router = APIRouter()


@router.get("/")
async def get_tts(text: str, voice: str = "en-US-AriaNeural", engine: str = "auto"):
    """Generate spoken audio for research briefings using Rime AI (if configured) or Edge-TTS."""
    clean_text = (text or "").strip()[:1500]
    if not clean_text:
        return Response(content=b"", media_type="audio/mpeg")

    if engine in ("auto", "rime") and settings.rime_api_key:
        try:
            async with httpx.AsyncClient(timeout=15.0) as client:
                resp = await client.post(
                    "https://users.rime.ai/v1/rime-tts",
                    headers={
                        "Authorization": f"Bearer {settings.rime_api_key}",
                        "Accept": "audio/mp3",
                        "Content-Type": "application/json",
                    },
                    json={
                        "speaker": settings.rime_speaker or "marina",
                        "text": clean_text,
                        "modelId": settings.rime_model or "mist",
                    },
                )
                if resp.status_code == 200 and resp.content:
                    return Response(content=resp.content, media_type="audio/mpeg")
                logger.warning("Rime TTS returned %s; falling back to Edge-TTS", resp.status_code)
        except Exception as exc:
            logger.warning("Rime TTS failed (%s); falling back to Edge-TTS", exc)

    communicate = edge_tts.Communicate(clean_text, voice)
    audio_data = io.BytesIO()
    async for chunk in communicate.stream():
        if chunk["type"] == "audio":
            audio_data.write(chunk["data"])
    return Response(content=audio_data.getvalue(), media_type="audio/mpeg")
