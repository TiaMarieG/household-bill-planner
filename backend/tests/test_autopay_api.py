from sqlalchemy import func, select

from app.models import BillOccurrence


def add_bill(client, name, anchor, frequency="once", autopay=True, amount="50.00") -> dict:
    payload = {"name": name, "amount": amount, "frequency": frequency, "anchor_date": anchor, "autopay": autopay}
    response = client.post("/api/bills", json=payload)
    assert response.status_code == 201, response.text
    return response.json()


def occurrences(client, start, end) -> list[dict]:
    return client.get("/api/occurrences", params={"start": start, "end": end}).json()


def set_status(client, bill, due_date, status):
    response = client.put(
        f"/api/bills/{bill['id']}/occurrences/{due_date}", json={"status": status, "amount_override": None}
    )
    assert response.status_code == 200, response.text
    return response.json()


def stored_rows(db_session) -> int:
    return db_session.scalar(select(func.count()).select_from(BillOccurrence))


def test_bills_are_not_autopay_unless_asked(client):
    bill = add_bill(client, "Rent", "2026-12-01", autopay=False)

    assert bill["autopay"] is False
    assert client.post(
        "/api/bills", json={"name": "Gym", "amount": "30.00", "frequency": "once", "anchor_date": "2026-12-01"}
    ).json()["autopay"] is False


def test_autopay_dates_become_processing_on_the_day_they_are_due(client):
    add_bill(client, "Internet", "2026-11-05", frequency="months")
    add_bill(client, "Phone", "2026-11-30")
    add_bill(client, "Gym", "2026-12-01")

    items = occurrences(client, "2026-11-01", "2026-12-31")

    assert [(item["name"], item["due_date"], item["status"], item["autopay"]) for item in items] == [
        ("Internet", "2026-11-05", "paid_pending", True),
        ("Phone", "2026-11-30", "paid_pending", True),
        ("Gym", "2026-12-01", "unpaid", True),
        ("Internet", "2026-12-05", "unpaid", True),
    ]


def test_marking_an_upcoming_autopay_date_stores_only_what_differs_from_its_default(client, db_session):
    bill = add_bill(client, "Internet", "2026-12-05")

    assert set_status(client, bill, "2026-12-05", "paid_pending")["status"] == "paid_pending"
    assert stored_rows(db_session) == 1
    assert set_status(client, bill, "2026-12-05", "unpaid")["status"] == "unpaid"
    assert stored_rows(db_session) == 0


def test_marking_a_past_autopay_date_stores_only_what_differs_from_its_default(client, db_session):
    bill = add_bill(client, "Internet", "2026-11-05")

    assert set_status(client, bill, "2026-11-05", "paid_cleared")["status"] == "paid_cleared"
    assert stored_rows(db_session) == 1
    assert set_status(client, bill, "2026-11-05", "paid_pending")["status"] == "paid_pending"
    assert stored_rows(db_session) == 0
    assert set_status(client, bill, "2026-11-05", "unpaid")["status"] == "unpaid"
    assert stored_rows(db_session) == 1
    assert occurrences(client, "2026-11-05", "2026-11-05")[0]["status"] == "unpaid"


def test_past_and_todays_autopay_dates_are_processing_and_later_ones_unpaid(client):
    for name, anchor in [("Past", "2026-11-20"), ("Today", "2026-11-30"), ("Soon", "2026-12-02")]:
        add_bill(client, name, anchor)

    items = occurrences(client, "2026-11-01", "2026-12-31")

    assert [(item["name"], item["status"]) for item in items] == [
        ("Past", "paid_pending"),
        ("Today", "paid_pending"),
        ("Soon", "unpaid"),
    ]
    assert client.get("/api/overdue").json() == []


def test_turning_on_autopay_applies_to_dates_nobody_marked(client):
    bill = add_bill(client, "Phone", "2026-10-15", frequency="months", autopay=False)
    set_status(client, bill, "2026-10-15", "paid_cleared")

    response = client.patch(f"/api/bills/{bill['id']}", json={"autopay": True})

    assert response.status_code == 200
    assert response.json()["autopay"] is True
    assert [item["status"] for item in occurrences(client, "2026-10-01", "2026-12-31")] == [
        "paid_cleared",
        "paid_pending",
        "unpaid",
    ]


def test_autopay_cannot_be_cleared_to_null(client):
    bill = add_bill(client, "Phone", "2026-12-15")

    assert client.patch(f"/api/bills/{bill['id']}", json={"autopay": None}).status_code == 422


def test_autopay_payments_still_come_out_of_the_weekly_budget(client):
    client.put("/api/settings", json={"budget_anchor_payday": "2026-11-27", "budget_weeks_per_period": 1})
    client.post("/api/balances", json={"amount": "1000.00", "as_of_date": "2026-11-30"})
    add_bill(client, "Internet", "2026-11-30", amount="80.00")
    add_bill(client, "Phone", "2026-12-02", amount="60.00")
    add_bill(client, "Water", "2026-12-02", amount="40.00", autopay=False)

    window = client.get("/api/summary", params={"windows": 1}).json()["windows"][0]

    assert (window["unpaid"], window["pending_withdrawal"]) == ("100.00", "80.00")
    assert window["remaining"] == "820.00"
