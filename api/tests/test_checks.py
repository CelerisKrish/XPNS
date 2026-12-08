from decimal import Decimal

from app.services.checks import gstin_is_valid, normalise_vendor, tax_warnings


def test_gstin_check_digit() -> None:
    assert gstin_is_valid("27AAPFU0939F1ZV")
    assert not gstin_is_valid("27AAPFU0939F1ZX")  # wrong check digit
    assert not gstin_is_valid("27AAPFU0939F1")  # too short


def test_vendor_normalisation() -> None:
    assert normalise_vendor("Hotel Saffron-Stay, Pune") == normalise_vendor("hotel saffron stay pune")


def test_tax_warnings() -> None:
    assert tax_warnings("", Decimal("9"), Decimal("9"), None) == []
    assert len(tax_warnings("", Decimal("9"), Decimal("8"), None)) == 1
    assert len(tax_warnings("BADGSTIN", None, None, None)) == 1
