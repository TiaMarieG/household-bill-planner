import pytest


def record(client, amount, as_of) -> dict:
    response = client.post("/api/balances", json={"amount": amount, "as_of_date": as_of})
    assert response.status_code == 201, response.text
    return response.json()


def test_record_balance_returns_stored_values(client):
    stored = record(client, "1234.5", "2026-11-10")

    assert stored["amount"] == "1234.50"
    assert stored["as_of_date"] == "2026-11-10"
    assert stored["recorded_at"]


def test_negative_balance_is_allowed(client):
    assert record(client, "-42.17", "2026-11-10")["amount"] == "-42.17"


@pytest.mark.parametrize(("as_of", "expected"), [("2026-12-01", 201), ("2026-12-02", 422)])
def test_future_dates_allow_one_day_of_timezone_slack(client, as_of, expected):
    response = client.post("/api/balances", json={"amount": "10", "as_of_date": as_of})

    assert response.status_code == expected


def test_rejects_more_than_two_decimal_places(client):
    response = client.post("/api/balances", json={"amount": "10.001", "as_of_date": "2026-11-10"})

    assert response.status_code == 422


def test_the_latest_date_is_current_and_the_newest_entry_wins_for_the_same_date(client):
    client.put("/api/settings", json={"budget_anchor_payday": "2026-11-06", "budget_weeks_per_period": 1})
    record(client, "100.00", "2026-11-10")
    record(client, "150.00", "2026-11-10")
    record(client, "900.00", "2026-11-09")

    assert client.get("/api/summary").json()["balance"]["amount"] == "150.00"
