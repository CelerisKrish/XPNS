"""Cloud extraction with the Gemini API, free tier only.

Only the bill image and the instructions are sent: no employee name, trip or other bills.
A daily cap (GEMINI_DAILY_LIMIT) keeps usage inside the free tier; the key must belong to a
Google Cloud project with billing disabled so it can never be charged.
"""

import base64
import json
from datetime import date
from typing import Any

import httpx
from pydantic import ValidationError
from sqlalchemy.orm import Session

from app.categories import Category
from app.core.config import get_settings
from app.models import AiUsage
from app.schemas import Extraction


class CloudUnavailable(Exception):
    """Cloud extraction is off, over its daily cap, or failed; the user fills the form by hand."""


_CATEGORIES = ", ".join(c.value for c in Category)

PROMPT = f"""You read Indian business expense bills: printed, thermal, handwritten (kaccha),
UPI payment screenshots, in any language (English, Hindi, Gujarati, Marathi and others).
Return ONLY a JSON object with these keys; use null for anything you cannot read clearly:
vendor (string, the business paid), bill_date (YYYY-MM-DD), invoice_number (string),
currency (ISO 4217 code; INR if a rupee symbol or no symbol on an Indian bill),
total (number, the final amount paid), subtotal (number, before tax),
gstin (15-character GSTIN of the vendor), cgst, sgst, igst (numbers, tax amounts not rates),
payment_mode (one of: cash, upi, card, bank_transfer, other),
line_items (array of {{"description": string, "amount": number}}),
language (main language of the bill), is_handwritten (boolean),
suggested_category (one of: {_CATEGORIES}).
Never guess digits you cannot see. Amounts are plain numbers without currency symbols or commas."""


def remaining_today(db: Session) -> int:
    usage = db.get(AiUsage, date.today())
    used = usage.calls if usage else 0
    return max(get_settings().gemini_daily_limit - used, 0)


def _reserve_call(db: Session) -> None:
    today = date.today()
    usage = db.get(AiUsage, today)
    if usage is None:
        usage = AiUsage(day=today, calls=0)
        db.add(usage)
    if usage.calls >= get_settings().gemini_daily_limit:
        raise CloudUnavailable("Today's cloud reading limit is used up. Please fill in the details by hand.")
    usage.calls += 1
    db.commit()


def _parse(text: str) -> Extraction:
    cleaned = text.strip().removeprefix("```json").removeprefix("```").removesuffix("```").strip()
    data: Any = json.loads(cleaned)
    if not isinstance(data, dict):
        raise ValueError("Expected a JSON object")
    if data.get("suggested_category") not in {c.value for c in Category}:
        data["suggested_category"] = None
    return Extraction.model_validate(data)


def extract(db: Session, data: bytes, mime: str) -> Extraction:
    settings = get_settings()
    if not settings.gemini_enabled or not settings.gemini_api_key:
        raise CloudUnavailable("Cloud reading is switched off. Please fill in the details by hand.")
    _reserve_call(db)

    url = f"https://generativelanguage.googleapis.com/v1beta/models/{settings.gemini_model}:generateContent"
    body = {
        "contents": [
            {
                "parts": [
                    {"inline_data": {"mime_type": mime, "data": base64.b64encode(data).decode()}},
                    {"text": PROMPT},
                ]
            }
        ],
        "generationConfig": {"responseMimeType": "application/json", "temperature": 0},
    }
    try:
        response = httpx.post(url, json=body, headers={"x-goog-api-key": settings.gemini_api_key}, timeout=60)
    except httpx.HTTPError as exc:
        raise CloudUnavailable("Could not reach the cloud reader. Please try again later.") from exc
    if response.status_code == 429:
        raise CloudUnavailable("The cloud reader is busy (free-tier limit). Please try again in a minute.")
    if response.status_code >= 400:
        raise CloudUnavailable("The cloud reader could not read this bill. Please fill in the details by hand.")
    try:
        text = response.json()["candidates"][0]["content"]["parts"][0]["text"]
        return _parse(text)
    except (KeyError, IndexError, TypeError, ValueError, ValidationError) as exc:
        raise CloudUnavailable("The cloud reader returned something unreadable. Please fill in the details by hand.") from exc
