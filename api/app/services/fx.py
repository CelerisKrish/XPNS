"""Exchange rates on the bill date (ECB reference rates). Only the currency and date are sent."""

from datetime import date
from decimal import Decimal

import httpx

from app.core.config import get_settings

_cache: dict[tuple[str, date], tuple[Decimal, date]] = {}


class RateUnavailable(Exception):
    pass


def rate_to_inr(currency: str, on: date) -> tuple[Decimal, date]:
    """Returns (rate, the date the rate is for). Weekends fall back to the previous working day."""
    currency = currency.upper()
    if currency == "INR":
        return Decimal("1"), on
    key = (currency, on)
    if key in _cache:
        return _cache[key]
    url = f"{get_settings().fx_api_url}/{on.isoformat()}"
    try:
        response = httpx.get(url, params={"from": currency, "to": "INR"}, timeout=10, follow_redirects=True)
        response.raise_for_status()
        payload = response.json()
        result = Decimal(str(payload["rates"]["INR"])).quantize(Decimal("0.000001")), date.fromisoformat(payload["date"])
    except (httpx.HTTPError, KeyError, ValueError) as exc:
        raise RateUnavailable(f"No exchange rate found for {currency}. Please enter it by hand.") from exc
    _cache[key] = result
    return result
