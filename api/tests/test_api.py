import io
from datetime import date, timedelta

from fastapi.testclient import TestClient
from openpyxl import load_workbook

from app.main import app
from tests.conftest import PASSWORD

PNG = b"\x89PNG\r\n\x1a\n" + b"\x00" * 64
TODAY = date.today()


def expense_body(**overrides: object) -> dict[str, object]:
    body: dict[str, object] = {
        "bill_date": TODAY.isoformat(),
        "paid_to": "Vaishali Restaurant",
        "lines": [{"category": "travel_meals", "amount_original": "450.00", "description": "Lunch"}],
    }
    body.update(overrides)
    return body


def upload(client: TestClient, data: bytes = PNG) -> int:
    response = client.post("/api/receipts", files={"file": ("bill.png", data, "image/png")})
    assert response.status_code == 201, response.text
    return int(response.json()["id"])


# ---------- sign in ----------


def test_wrong_password_rejected_and_throttled() -> None:
    client = TestClient(app)
    for _ in range(5):
        assert client.post("/api/auth/login", json={"email": "asha@xpns.test", "password": "nope"}).status_code == 401
    blocked = client.post("/api/auth/login", json={"email": "asha@xpns.test", "password": PASSWORD})
    assert blocked.status_code == 429


def test_no_signup_route_and_requires_login() -> None:
    client = TestClient(app)
    assert client.get("/api/expenses").status_code == 401
    assert client.post("/api/auth/signup", json={}).status_code in (404, 405)


def test_deactivated_user_is_signed_out(founder: TestClient, rohan: TestClient) -> None:
    users = founder.get("/api/users").json()
    rohan_id = next(u["id"] for u in users if u["email"] == "rohan@xpns.test")
    assert founder.patch(f"/api/users/{rohan_id}", json={"is_active": False}).status_code == 200
    assert rohan.get("/api/auth/me").status_code == 401
    again = TestClient(app).post("/api/auth/login", json={"email": "rohan@xpns.test", "password": PASSWORD})
    assert again.status_code == 401


def test_only_founder_manages_users(asha: TestClient, founder: TestClient) -> None:
    new_user = {"email": "neel@xpns.test", "full_name": "Neel", "password": "a-long-password"}
    assert asha.post("/api/users", json=new_user).status_code == 403
    assert founder.post("/api/users", json=new_user).status_code == 201
    assert (
        TestClient(app).post("/api/auth/login", json={"email": "NEEL@xpns.test", "password": "a-long-password"}).status_code
        == 200
    )


# ---------- privacy ----------


def test_employees_cannot_see_each_other(asha: TestClient, rohan: TestClient, founder: TestClient) -> None:
    receipt_id = upload(asha)
    created = asha.post("/api/expenses", json=expense_body(receipt_id=receipt_id, submit=True)).json()
    expense_id = created["expenses"][0]["id"]

    assert rohan.get(f"/api/expenses/{expense_id}").status_code == 404
    assert rohan.get(f"/api/receipts/{receipt_id}/file").status_code == 404
    assert rohan.get("/api/expenses").json() == []
    asha_id = created["expenses"][0]["user_id"]
    assert rohan.get(f"/api/expenses?user_id={asha_id}").status_code == 404
    assert rohan.get(f"/api/exports/excel?year={TODAY.year}&user_id={asha_id}").status_code == 404

    assert founder.get(f"/api/expenses/{expense_id}").status_code == 200
    assert founder.get(f"/api/receipts/{receipt_id}/file").status_code == 200


def test_founder_queue_hides_drafts(asha: TestClient, founder: TestClient) -> None:
    asha.post("/api/expenses", json=expense_body())
    assert founder.get("/api/expenses").json() == []


# ---------- workflow ----------


def test_full_workflow_and_excel(asha: TestClient, founder: TestClient) -> None:
    trip = asha.post(
        "/api/trips",
        json={
            "name": "Pune visit",
            "project_client": "Flowgenix",
            "start_date": TODAY.isoformat(),
            "end_date": TODAY.isoformat(),
        },
    ).json()
    receipt_id = upload(asha)
    body = expense_body(
        trip_id=trip["id"],
        receipt_id=receipt_id,
        paid_to="Hotel Saffron",
        lines=[
            {"category": "hotel", "amount_original": "4000.00", "description": "Room"},
            {"category": "travel_meals", "amount_original": "720.00", "description": "Food on hotel bill"},
        ],
        gstin="27AAPFU0939F1ZV",
        cgst="360.00",
        sgst="360.00",
        submit=True,
    )
    created = asha.post("/api/expenses", json=body)
    assert created.status_code == 201, created.text
    rows = created.json()["expenses"]
    assert len(rows) == 2 and rows[0]["split_group"] == rows[1]["split_group"]
    assert rows[0]["project_client"] == "Flowgenix"
    assert all(r["status"] == "submitted" for r in rows)

    assert asha.post(f"/api/expenses/{rows[0]['id']}/review", json={"action": "approve"}).status_code == 403
    assert founder.post(f"/api/expenses/{rows[0]['id']}/review", json={"action": "reject"}).status_code == 422  # note needed
    for r in rows:
        assert founder.post(f"/api/expenses/{r['id']}/review", json={"action": "approve"}).status_code == 200
    paid = founder.post(f"/api/expenses/{rows[0]['id']}/paid", json={"paid_at": TODAY.isoformat(), "payment_reference": "UTR1"})
    assert paid.json()["status"] == "paid"

    advance = {"user_id": rows[0]["user_id"], "trip_id": trip["id"], "amount_inr": "1000", "given_on": TODAY.isoformat()}
    assert founder.post("/api/advances", json=advance).status_code == 201

    export = asha.get(f"/api/exports/excel?year={TODAY.year}")
    assert export.status_code == 200
    wb = load_workbook(io.BytesIO(export.content))
    sheet = wb.worksheets[TODAY.month - 1]
    assert sheet["F9"].value == 4000.0
    assert sheet["G10"].value == 720.0
    assert sheet["W27"].value == 1000.0

    data = asha.get(f"/api/exports/json?year={TODAY.year}").json()
    assert data["count"] == 2
    assert data["expenses"][0]["gstin"] == "27AAPFU0939F1ZV"
    history = asha.get(f"/api/expenses/{rows[0]['id']}/history").json()
    assert [h["to"] for h in history] == ["submitted", "approved", "paid"]


def test_send_back_then_edit_and_resubmit(asha: TestClient, founder: TestClient) -> None:
    expense = asha.post("/api/expenses", json=expense_body(submit=True)).json()["expenses"][0]
    founder.post(f"/api/expenses/{expense['id']}/review", json={"action": "send_back", "note": "Wrong amount"})
    update = {
        "bill_date": TODAY.isoformat(),
        "paid_to": "Vaishali Restaurant",
        "category": "travel_meals",
        "amount_original": "400.00",
        "description": "Lunch",
    }
    assert asha.put(f"/api/expenses/{expense['id']}", json=update).status_code == 200
    assert asha.post(f"/api/expenses/{expense['id']}/submit").json()["expenses"][0]["status"] == "submitted"


def test_no_receipt_means_bill_not_available(asha: TestClient) -> None:
    expense = asha.post("/api/expenses", json=expense_body(paid_to="Auto rickshaw")).json()["expenses"][0]
    assert expense["bill_available"] is False


def test_future_date_rejected(asha: TestClient) -> None:
    body = expense_body(bill_date=(TODAY + timedelta(days=2)).isoformat())
    assert asha.post("/api/expenses", json=body).status_code == 422


def test_foreign_currency_converted(asha: TestClient) -> None:
    body = expense_body(
        currency="usd", fx_rate="83.250000", lines=[{"category": "travel_international", "amount_original": "10.00"}]
    )
    expense = asha.post("/api/expenses", json=body).json()["expenses"][0]
    assert expense["currency"] == "USD"
    assert expense["amount_inr"] == "832.50"


# ---------- duplicates ----------


def test_same_file_cannot_be_claimed_twice(asha: TestClient, rohan: TestClient) -> None:
    first = upload(asha)
    asha.post("/api/expenses", json=expense_body(receipt_id=first, submit=True))
    second = rohan.post("/api/receipts", files={"file": ("bill.png", PNG, "image/png")}).json()
    assert second["duplicate_warning"]
    assert rohan.post("/api/expenses", json=expense_body(receipt_id=second["id"], submit=True)).status_code == 409


def test_similar_bill_is_flagged(asha: TestClient) -> None:
    asha.post("/api/expenses", json=expense_body(submit=True))
    again = asha.post("/api/expenses", json=expense_body(submit=True)).json()
    assert again["expenses"][0]["possible_duplicate_of"] is not None
    assert any("already claimed" in w for w in again["warnings"])


def test_upload_rejects_fake_image(asha: TestClient) -> None:
    response = asha.post("/api/receipts", files={"file": ("bill.png", b"not an image", "image/png")})
    assert response.status_code == 415


def test_cloud_extract_off_by_default(asha: TestClient) -> None:
    receipt_id = upload(asha)
    response = asha.post(f"/api/receipts/{receipt_id}/cloud-extract")
    assert response.status_code == 503
    assert "switched off" in response.json()["detail"]


def test_deleting_a_draft_clears_duplicate_flag(asha: TestClient) -> None:
    draft = asha.post("/api/expenses", json=expense_body()).json()["expenses"][0]
    flagged = asha.post("/api/expenses", json=expense_body(submit=True)).json()["expenses"][0]
    assert flagged["possible_duplicate_of"] == draft["id"]
    assert asha.delete(f"/api/expenses/{draft['id']}").status_code == 204
    assert asha.get(f"/api/expenses/{flagged['id']}").json()["possible_duplicate_of"] is None
