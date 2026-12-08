"""
Multi-LLM Router supporting Google Gemini, OpenAI-compatible endpoints, and local Ollama.
Provides automatic model tier selection, rate-limit fallback, streaming, vision OCR, and embeddings.
"""

from __future__ import annotations

import asyncio
import json
import logging
import re
from dataclasses import dataclass
from typing import AsyncGenerator, Optional

import httpx
from google import genai
from google.genai import types as genai_types
from openai import AsyncOpenAI

from app.config import settings

logger = logging.getLogger(__name__)


@dataclass
class LLMUsage:
    model_used: str = ""
    prompt_tokens: int = 0
    completion_tokens: int = 0


def _strip_code_fences(text: str) -> str:
    cleaned = text.strip()
    if cleaned.startswith("```"):
        cleaned = re.sub(r"^```[a-zA-Z0-9_-]*\s*", "", cleaned)
        cleaned = re.sub(r"\s*```$", "", cleaned)
    return cleaned.strip()


def _safe_json_loads(raw: str) -> dict:
    cleaned = _strip_code_fences(raw)
    try:
        parsed = json.loads(cleaned)
        return parsed if isinstance(parsed, dict) else {"data": parsed}
    except json.JSONDecodeError:
        match = re.search(r"\{.*\}", cleaned, re.DOTALL)
        if match:
            try:
                parsed = json.loads(match.group(0))
                return parsed if isinstance(parsed, dict) else {"data": parsed}
            except json.JSONDecodeError:
                pass
        raise


class LLMRouter:
    """Routes text, JSON, streaming, multimodal, and embedding tasks across configured providers."""

    def __init__(self) -> None:
        self._gemini_client: Optional[genai.Client] = None
        self._openai_client: Optional[AsyncOpenAI] = None

    def _get_gemini(self) -> genai.Client:
        if not settings.llm_api_key:
            raise ValueError("LLM_API_KEY is not configured for Gemini.")
        if self._gemini_client is None:
            self._gemini_client = genai.Client(
                api_key=settings.llm_api_key,
                http_options=genai_types.HttpOptions(timeout=60000),
            )
        return self._gemini_client

    def _get_openai(self) -> AsyncOpenAI:
        api_key = settings.openai_api_key or settings.llm_api_key
        if not api_key:
            raise ValueError("OPENAI_API_KEY is not configured.")
        if self._openai_client is None:
            kwargs = {"api_key": api_key}
            if settings.openai_base_url:
                kwargs["base_url"] = settings.openai_base_url
            self._openai_client = AsyncOpenAI(**kwargs)
        return self._openai_client

    def resolve_provider_and_models(
        self,
        task_tier: str = "reasoning",
        provider_override: Optional[str] = None,
    ) -> tuple[str, list[str]]:
        """
        Return (provider_name, candidate_models) based on task complexity and overrides.
        task_tier: 'fast' | 'reasoning' | 'auto'
        """
        provider = (provider_override or settings.llm_provider or "gemini").lower()
        if provider == "auto":
            provider = "gemini" if settings.llm_api_key else ("openai" if settings.openai_api_key else "ollama")

        if provider == "ollama":
            return "ollama", [settings.ollama_model]
        if provider == "openai":
            return "openai", [settings.openai_model]

        # Gemini candidate fallback chain
        fast = settings.llm_fast_model or "gemini-3.5-flash-lite"
        strong = settings.llm_model or "gemini-3-flash-preview"
        if task_tier == "fast":
            return "gemini", [fast]
        return "gemini", [strong, fast] if strong != fast else [strong]

    async def generate_text(
        self,
        system_prompt: str,
        user_prompt: str,
        task_tier: str = "reasoning",
        provider_override: Optional[str] = None,
        temperature: float = 0.2,
    ) -> tuple[str, LLMUsage]:
        provider, models = self.resolve_provider_and_models(task_tier, provider_override)
        last_err: Optional[Exception] = None

        for model in models:
            try:
                if provider == "gemini":
                    return await self._gemini_generate(model, system_prompt, user_prompt, temperature, json_mode=False)
                if provider == "openai":
                    return await self._openai_generate(model, system_prompt, user_prompt, temperature, json_mode=False)
                if provider == "ollama":
                    return await self._ollama_generate(model, system_prompt, user_prompt, temperature, json_mode=False)
            except Exception as exc:
                last_err = exc
                logger.warning("Provider=%s model=%s failed: %s", provider, model, exc)
                await asyncio.sleep(0.3)

        raise RuntimeError(f"All candidate models failed ({provider}): {last_err}")

    async def generate_json(
        self,
        system_prompt: str,
        user_prompt: str,
        task_tier: str = "reasoning",
        provider_override: Optional[str] = None,
        temperature: float = 0.0,
    ) -> tuple[dict, LLMUsage]:
        provider, models = self.resolve_provider_and_models(task_tier, provider_override)
        last_err: Optional[Exception] = None

        for model in models:
            for attempt in range(2):
                try:
                    if provider == "gemini":
                        raw, usage = await self._gemini_generate(model, system_prompt, user_prompt, temperature, json_mode=True)
                    elif provider == "openai":
                        raw, usage = await self._openai_generate(model, system_prompt, user_prompt, temperature, json_mode=True)
                    else:
                        raw, usage = await self._ollama_generate(model, system_prompt, user_prompt, temperature, json_mode=True)
                    return _safe_json_loads(raw), usage
                except Exception as exc:
                    last_err = exc
                    logger.warning("JSON generation failed (%s/%s attempt %d): %s", provider, model, attempt + 1, exc)
                    await asyncio.sleep(0.4)

        raise RuntimeError(f"JSON generation failed across models: {last_err}")

    async def stream_text(
        self,
        system_prompt: str,
        user_prompt: str,
        task_tier: str = "reasoning",
        provider_override: Optional[str] = None,
        temperature: float = 0.25,
    ) -> AsyncGenerator[tuple[str, Optional[LLMUsage]], None]:
        """Yield incremental text chunks and a final LLMUsage summary."""
        provider, models = self.resolve_provider_and_models(task_tier, provider_override)
        last_err: Optional[Exception] = None

        for model in models:
            emitted = False
            try:
                if provider == "gemini":
                    client = self._get_gemini()
                    stream = await client.aio.models.generate_content_stream(
                        model=model,
                        contents=user_prompt,
                        config=genai_types.GenerateContentConfig(
                            system_instruction=system_prompt,
                            temperature=temperature,
                        ),
                    )
                    prompt_tok = 0
                    comp_tok = 0
                    async for chunk in stream:
                        if getattr(chunk, "usage_metadata", None):
                            prompt_tok = getattr(chunk.usage_metadata, "prompt_token_count", prompt_tok) or prompt_tok
                            comp_tok = getattr(chunk.usage_metadata, "candidates_token_count", comp_tok) or comp_tok
                        txt = getattr(chunk, "text", None) or ""
                        if txt:
                            emitted = True
                            yield txt, None
                    yield "", LLMUsage(model_used=model, prompt_tokens=prompt_tok, completion_tokens=comp_tok)
                    return

                if provider == "openai":
                    client = self._get_openai()
                    stream = await client.chat.completions.create(
                        model=model,
                        messages=[
                            {"role": "system", "content": system_prompt},
                            {"role": "user", "content": user_prompt},
                        ],
                        temperature=temperature,
                        stream=True,
                    )
                    collected = 0
                    async for chunk in stream:
                        delta = chunk.choices[0].delta.content if chunk.choices else ""
                        if delta:
                            emitted = True
                            collected += max(1, len(delta) // 4)
                            yield delta, None
                    yield "", LLMUsage(model_used=model, prompt_tokens=max(1, len(user_prompt) // 4), completion_tokens=collected)
                    return

                if provider == "ollama":
                    async with httpx.AsyncClient(timeout=90.0) as client:
                        async with client.stream(
                            "POST",
                            f"{settings.ollama_base_url.rstrip('/')}/api/chat",
                            json={
                                "model": model,
                                "messages": [
                                    {"role": "system", "content": system_prompt},
                                    {"role": "user", "content": user_prompt},
                                ],
                                "stream": True,
                                "options": {"temperature": temperature},
                            },
                        ) as resp:
                            resp.raise_for_status()
                            comp_tok = 0
                            async for line in resp.aiter_lines():
                                if not line:
                                    continue
                                data = json.loads(line)
                                piece = data.get("message", {}).get("content", "")
                                if piece:
                                    emitted = True
                                    comp_tok += max(1, len(piece) // 4)
                                    yield piece, None
                                if data.get("done"):
                                    yield "", LLMUsage(
                                        model_used=f"ollama/{model}",
                                        prompt_tokens=data.get("prompt_eval_count", len(user_prompt) // 4),
                                        completion_tokens=data.get("eval_count", comp_tok),
                                    )
                                    return
                    return
            except Exception as exc:
                last_err = exc
                logger.warning("Stream failed on %s/%s: %s", provider, model, exc)
                if emitted:
                    raise

        raise RuntimeError(f"Streaming failed across all providers: {last_err}")

    async def analyze_image(
        self,
        image_bytes: bytes,
        mime_type: str,
        prompt: str,
        provider_override: Optional[str] = None,
    ) -> tuple[str, LLMUsage]:
        """Extract OCR text and visual insights from an uploaded image."""
        provider, models = self.resolve_provider_and_models("fast", provider_override)
        if provider == "gemini" and settings.llm_api_key:
            client = self._get_gemini()
            model = settings.llm_fast_model or "gemini-3.5-flash-lite"
            resp = await client.aio.models.generate_content(
                model=model,
                contents=[
                    genai_types.Part.from_bytes(data=image_bytes, mime_type=mime_type),
                    prompt,
                ],
            )
            usage = self._extract_gemini_usage(model, resp, prompt)
            return (resp.text or "").strip(), usage

        # Local OCR fallback via pytesseract + Pillow
        import io
        from PIL import Image
        import pytesseract

        img = Image.open(io.BytesIO(image_bytes))
        text = pytesseract.image_to_string(img)
        return text.strip() or "No readable text detected via local OCR.", LLMUsage(model_used="pytesseract-ocr")

    async def embed_texts(
        self,
        texts: list[str],
        provider_override: Optional[str] = None,
    ) -> list[list[float]]:
        """Generate compact 768-dim embeddings with graceful fallback."""
        if not texts:
            return []
        provider = (provider_override or settings.llm_provider or "gemini").lower()

        if provider == "ollama":
            vectors = []
            try:
                async with httpx.AsyncClient(timeout=30.0) as client:
                    for txt in texts:
                        resp = await client.post(
                            f"{settings.ollama_base_url.rstrip('/')}/api/embeddings",
                            json={"model": settings.ollama_embed_model, "prompt": txt[:4000]},
                        )
                        resp.raise_for_status()
                        vectors.append(resp.json()["embedding"])
                return vectors
            except Exception as exc:
                logger.warning("Ollama embedding failed: %s", exc)
                return []

        if settings.llm_api_key:
            try:
                client = self._get_gemini()
                resp = await client.aio.models.embed_content(
                    model=settings.embedding_model or "gemini-embedding-001",
                    contents=[t[:4000] for t in texts],
                    config=genai_types.EmbedContentConfig(output_dimensionality=768),
                )
                return [list(e.values) for e in resp.embeddings]
            except Exception as exc:
                logger.warning("Gemini embedding failed (falling back to BM25/TF-IDF): %s", exc)
                return []

        return []

    async def _gemini_generate(
        self, model: str, system_prompt: str, user_prompt: str, temperature: float, json_mode: bool
    ) -> tuple[str, LLMUsage]:
        client = self._get_gemini()
        cfg_kwargs = {
            "system_instruction": system_prompt,
            "temperature": temperature,
        }
        if json_mode:
            cfg_kwargs["response_mime_type"] = "application/json"
        resp = await client.aio.models.generate_content(
            model=model,
            contents=user_prompt,
            config=genai_types.GenerateContentConfig(**cfg_kwargs),
        )
        content = (resp.text or "").strip()
        if not content:
            raise ValueError(f"Gemini model {model} returned empty text")
        return content, self._extract_gemini_usage(model, resp, user_prompt)

    async def _openai_generate(
        self, model: str, system_prompt: str, user_prompt: str, temperature: float, json_mode: bool
    ) -> tuple[str, LLMUsage]:
        client = self._get_openai()
        kwargs = {
            "model": model,
            "messages": [
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": user_prompt},
            ],
            "temperature": temperature,
        }
        if json_mode:
            kwargs["response_format"] = {"type": "json_object"}
        resp = await client.chat.completions.create(**kwargs)
        content = resp.choices[0].message.content or ""
        usage = LLMUsage(
            model_used=model,
            prompt_tokens=getattr(resp.usage, "prompt_tokens", 0) or 0,
            completion_tokens=getattr(resp.usage, "completion_tokens", 0) or 0,
        )
        return content, usage

    async def _ollama_generate(
        self, model: str, system_prompt: str, user_prompt: str, temperature: float, json_mode: bool
    ) -> tuple[str, LLMUsage]:
        payload: dict = {
            "model": model,
            "messages": [
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": user_prompt},
            ],
            "stream": False,
            "options": {"temperature": temperature},
        }
        if json_mode:
            payload["format"] = "json"
        async with httpx.AsyncClient(timeout=90.0) as client:
            resp = await client.post(f"{settings.ollama_base_url.rstrip('/')}/api/chat", json=payload)
            resp.raise_for_status()
            data = resp.json()
            content = data.get("message", {}).get("content", "")
            if not content:
                raise ValueError("Ollama returned empty content")
            usage = LLMUsage(
                model_used=f"ollama/{model}",
                prompt_tokens=data.get("prompt_eval_count", 0),
                completion_tokens=data.get("eval_count", 0),
            )
            return content, usage

    @staticmethod
    def _extract_gemini_usage(model: str, resp: object, user_prompt: str) -> LLMUsage:
        meta = getattr(resp, "usage_metadata", None)
        p_tok = getattr(meta, "prompt_token_count", None) or max(1, len(user_prompt) // 4)
        c_tok = getattr(meta, "candidates_token_count", None) or max(1, len(getattr(resp, "text", "") or "") // 4)
        return LLMUsage(model_used=model, prompt_tokens=int(p_tok), completion_tokens=int(c_tok))


llm_router = LLMRouter()
