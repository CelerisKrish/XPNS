"""Checks on extracted bill data. Shared rules with the web app's local OCR gate."""

import re
from decimal import Decimal

GSTIN_PATTERN = re.compile(r"^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$")
_GSTIN_CHARS = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ"


def gstin_is_valid(gstin: str) -> bool:
    """Format plus the official mod-36 check digit."""
    gstin = gstin.strip().upper()
    if not GSTIN_PATTERN.match(gstin):
        return False
    total = 0
    for index, char in enumerate(gstin[:14]):
        product = _GSTIN_CHARS.index(char) * (1 if index % 2 == 0 else 2)
        total += product // 36 + product % 36
    check = (36 - total % 36) % 36
    return _GSTIN_CHARS[check] == gstin[14]


def normalise_vendor(name: str) -> str:
    return re.sub(r"[^a-z0-9]", "", name.lower())


def tax_warnings(gstin: str, cgst: Decimal | None, sgst: Decimal | None, igst: Decimal | None) -> list[str]:
    warnings: list[str] = []
    if gstin and not gstin_is_valid(gstin):
        warnings.append("The GSTIN does not pass its check digit. Please compare it with the bill.")
    if cgst is not None and sgst is not None and cgst != sgst:
        warnings.append("CGST and SGST are usually equal. Please check both amounts.")
    if igst and (cgst or sgst):
        warnings.append("A bill normally has either IGST or CGST + SGST, not both.")
    return warnings
