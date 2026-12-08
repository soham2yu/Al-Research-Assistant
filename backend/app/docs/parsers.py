"""
Unified multi-format document parser preserving page/slide/sheet numbers for page-level citations.
Supports PDF, DOCX, TXT/MD, CSV, XLSX/XLS, PPTX/PPT, and Images (OCR).
"""

from __future__ import annotations

import asyncio
import io
import logging
from dataclasses import dataclass
from typing import Optional

import pymupdf as fitz
import pandas as pd
from docx import Document as DocxDocument
from pptx import Presentation

from app.ai.router import llm_router
from app.core.security import sanitize_untrusted_text

logger = logging.getLogger(__name__)


@dataclass
class ParsedPage:
    page_num: int
    text: str


async def parse_document_bytes(
    data: bytes,
    ext: str,
    filename: str,
    provider_override: Optional[str] = None,
) -> tuple[list[ParsedPage], str]:
    """
    Parse uploaded bytes into page-attributed text chunks.
    Returns (pages, normalized_file_type).
    """
    ext = ext.lower()

    if ext == ".pdf":
        try:
            pages = await asyncio.to_thread(_parse_pdf, data)
            return pages, "pdf"
        except Exception as exc:
            raise ValueError(f"Corrupted or unreadable PDF file: {exc}") from exc

    if ext == ".docx":
        try:
            pages = await asyncio.to_thread(_parse_docx, data)
            return pages, "docx"
        except Exception as exc:
            raise ValueError(f"Corrupted or unreadable DOCX file: {exc}") from exc

    if ext in (".txt", ".md"):
        text = data.decode("utf-8", errors="replace")
        cleaned, _ = sanitize_untrusted_text(text, max_chars=250_000)
        return _split_virtual_pages(cleaned), ext.lstrip(".")

    if ext in (".csv", ".xlsx", ".xls"):
        try:
            pages = await asyncio.to_thread(_parse_tabular, data, ext, filename)
            return pages, ext.lstrip(".")
        except Exception as exc:
            raise ValueError(f"Corrupted or unreadable spreadsheet: {exc}") from exc

    if ext in (".pptx", ".ppt"):
        try:
            pages = await asyncio.to_thread(_parse_pptx, data)
            return pages, "pptx"
        except Exception as exc:
            raise ValueError(f"Corrupted or unreadable presentation: {exc}") from exc

    if ext in (".png", ".jpg", ".jpeg", ".webp"):
        mime_map = {
            ".png": "image/png",
            ".jpg": "image/jpeg",
            ".jpeg": "image/jpeg",
            ".webp": "image/webp",
        }
        prompt = (
            "Extract ALL readable text verbatim from this image (OCR), and also describe any charts, "
            "tables, diagrams, or visual data accurately."
        )
        extracted, _ = await llm_router.analyze_image(
            data, mime_map.get(ext, "image/png"), prompt, provider_override=provider_override
        )
        cleaned, _ = sanitize_untrusted_text(extracted, max_chars=40_000)
        return [ParsedPage(page_num=1, text=cleaned)], "image"

    raise ValueError(f"Unsupported extension: {ext}")


def _parse_pdf(data: bytes) -> list[ParsedPage]:
    pages: list[ParsedPage] = []
    with fitz.open(stream=data, filetype="pdf") as doc:
        for idx, page in enumerate(doc, start=1):
            text = page.get_text("text") or ""
            cleaned, _ = sanitize_untrusted_text(text, max_chars=40_000)
            if cleaned.strip():
                pages.append(ParsedPage(page_num=idx, text=cleaned.strip()))
    return pages or [ParsedPage(page_num=1, text="(Empty or scanned PDF — upload page image for OCR)")]


def _parse_docx(data: bytes) -> list[ParsedPage]:
    doc = DocxDocument(io.BytesIO(data))
    blocks: list[str] = []
    for p in doc.paragraphs:
        if p.text.strip():
            blocks.append(p.text.strip())
    for tbl in doc.tables:
        for row in tbl.rows:
            row_txt = " | ".join(cell.text.strip() for cell in row.cells if cell.text.strip())
            if row_txt:
                blocks.append(row_txt)
    full = "\n".join(blocks)
    cleaned, _ = sanitize_untrusted_text(full, max_chars=250_000)
    return _split_virtual_pages(cleaned)


def _parse_tabular(data: bytes, ext: str, filename: str) -> list[ParsedPage]:
    pages: list[ParsedPage] = []
    if ext == ".csv":
        df = pd.read_csv(io.BytesIO(data))
        pages.append(ParsedPage(page_num=1, text=_summarize_dataframe(df, filename)))
        return pages

    excel_file = pd.ExcelFile(io.BytesIO(data))
    for idx, sheet in enumerate(excel_file.sheet_names[:15], start=1):
        df = excel_file.parse(sheet)
        pages.append(ParsedPage(page_num=idx, text=_summarize_dataframe(df, f"{filename} — Sheet: {sheet}")))
    return pages or [ParsedPage(page_num=1, text="(Empty workbook)")]


def _summarize_dataframe(df: pd.DataFrame, label: str) -> str:
    lines = [
        f"Dataset: {label}",
        f"Rows: {len(df)}, Columns ({len(df.columns)}): {', '.join(map(str, df.columns[:40]))}",
    ]
    numeric_cols = df.select_dtypes(include="number")
    if not numeric_cols.empty:
        desc = numeric_cols.describe().round(3).to_string()
        lines.append("\nNumeric Summary:\n" + desc[:4000])
    preview = df.head(40).to_string(index=False)
    lines.append("\nSample Rows:\n" + preview[:8000])
    if len(df) > 40:
        lines.append("\nTail Rows:\n" + df.tail(15).to_string(index=False)[:3000])
    cleaned, _ = sanitize_untrusted_text("\n".join(lines), max_chars=40_000)
    return cleaned


def _parse_pptx(data: bytes) -> list[ParsedPage]:
    prs = Presentation(io.BytesIO(data))
    pages: list[ParsedPage] = []
    for idx, slide in enumerate(prs.slides, start=1):
        parts: list[str] = []
        for shape in slide.shapes:
            if getattr(shape, "has_text_frame", False) and shape.text_frame:
                txt = shape.text_frame.text.strip()
                if txt:
                    parts.append(txt)
            if getattr(shape, "has_table", False) and shape.table:
                for row in shape.table.rows:
                    row_txt = " | ".join(c.text.strip() for c in row.cells if c.text.strip())
                    if row_txt:
                        parts.append(row_txt)
        if slide.has_notes_slide and slide.notes_slide.notes_text_frame:
            notes = slide.notes_slide.notes_text_frame.text.strip()
            if notes:
                parts.append(f"[Speaker Notes] {notes}")
        cleaned, _ = sanitize_untrusted_text("\n".join(parts), max_chars=25_000)
        if cleaned.strip():
            pages.append(ParsedPage(page_num=idx, text=cleaned))
    return pages or [ParsedPage(page_num=1, text="(Empty presentation)")]


def _split_virtual_pages(text: str, chars_per_page: int = 2800) -> list[ParsedPage]:
    if not text.strip():
        return [ParsedPage(page_num=1, text="(Empty document)")]
    pages: list[ParsedPage] = []
    for i in range(0, len(text), chars_per_page):
        pages.append(ParsedPage(page_num=(i // chars_per_page) + 1, text=text[i : i + chars_per_page]))
    return pages
