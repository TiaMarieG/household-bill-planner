import pytest

RENT = {"name": "Rent", "amount": "1200.00", "frequency": "months", "anchor_date": "2026-10-01"}


def create(client, **changes) -> dict:
    response = client.post("/api/bills", json=RENT | changes)
    assert response.status_code == 201, response.text
    return response.json()


def adjust(client, bill, scheduled, amount=None, moved_to=None):
    return client.put(
        f"/api/bills/{bill['id']}/occurrences/{scheduled}/adjustment",
        json={"amount_override": amount, "moved_to": moved_to},
    )


def set_status(client, bill, scheduled, status):
    response = client.put(f"/api/bills/{bill['id']}/occurrences/{scheduled}", json={"status": status})
    assert response.status_code == 200, response.text


def due(client, start="2026-12-01", end="2026-12-31") -> list[tuple[str, str, str]]:
    """(due date, amount, status) of every bill due in the range."""
    response = client.get("/api/occurrences", params={"start": start, "end": end})
    assert response.status_code == 200, response.text
    return [(item["due_date"], item["amount"], item["status"]) for item in response.json()]


def test_a_one_off_amount_and_day_change_only_that_date(client):
    bill = create(client)

    response = adjust(client, bill, "2026-12-01", amount="1300.00", moved_to="2026-12-04")

    assert response.status_code == 200, response.text
    assert (response.json()["due_date"], response.json()["scheduled_date"]) == ("2026-12-04", "2026-12-01")
    assert due(client, end="2027-01-31") == [
        ("2026-12-04", "1300.00", "unpaid"),
        ("2027-01-01", "1200.00", "unpaid"),
    ]


def test_a_date_moved_into_another_month_shows_only_there(client):
    bill = create(client)

    adjust(client, bill, "2027-01-01", moved_to="2026-12-30")

    assert due(client) == [("2026-12-01", "1200.00", "unpaid"), ("2026-12-30", "1200.00", "unpaid")]
    assert due(client, "2027-01-01", "2027-01-31") == []


def test_a_weekly_bill_can_have_two_due_the_same_day(client):
    bill = create(client, frequency="weeks", anchor_date="2026-12-04", until_date="2026-12-11")

    adjust(client, bill, "2026-12-04", moved_to="2026-12-11")

    assert [day for day, _, _ in due(client)] == ["2026-12-11", "2026-12-11"]


def test_changing_the_status_keeps_the_move_and_adjusting_keeps_the_status(client):
    bill = create(client)
    adjust(client, bill, "2026-12-01", moved_to="2026-12-04")

    set_status(client, bill, "2026-12-01", "paid_pending")
    assert due(client) == [("2026-12-04", "1200.00", "paid_pending")]

    adjust(client, bill, "2026-12-01", amount="1250.00", moved_to="2026-12-05")
    assert due(client) == [("2026-12-05", "1250.00", "paid_pending")]


def test_changing_the_status_keeps_an_amount_someone_else_just_set(client):
    bill = create(client)
    adjust(client, bill, "2026-12-01", amount="1300.00")

    set_status(client, bill, "2026-12-01", "paid_cleared")
    assert due(client) == [("2026-12-01", "1300.00", "paid_cleared")]

    set_status(client, bill, "2026-12-01", "unpaid")
    assert due(client) == [("2026-12-01", "1300.00", "unpaid")]


def test_nulls_and_usual_values_put_the_date_back(client):
    bill = create(client)
    adjust(client, bill, "2026-12-01", amount="1300.00", moved_to="2026-12-04")

    item = adjust(client, bill, "2026-12-01", amount="1200.00", moved_to="2026-12-01").json()

    assert (item["due_date"], item["amount"], item["amount_overridden"]) == ("2026-12-01", "1200.00", False)


def test_an_adjusted_autopay_date_still_turns_to_processing_on_its_day(client):
    """Today is Nov 30: the bill was adjusted while still ahead, and its day decides the status, not the edit."""
    bill = create(client, autopay=True, anchor_date="2026-12-01")

    adjust(client, bill, "2026-12-01", amount="1300.00")
    assert due(client) == [("2026-12-01", "1300.00", "unpaid")]

    adjust(client, bill, "2026-12-01", amount="1300.00", moved_to="2026-11-30")
    assert due(client, "2026-11-30") == [("2026-11-30", "1300.00", "paid_pending")]


def test_overdue_goes_by_the_day_it_moved_to(client):
    bill = create(client, anchor_date="2026-11-20")
    assert len(client.get("/api/overdue").json()) == 1

    adjust(client, bill, "2026-11-20", moved_to="2026-12-02")

    assert client.get("/api/overdue").json() == []


def test_weeks_ahead_counts_it_in_the_week_it_moved_to(client):
    client.put("/api/settings", json={"budget_anchor_payday": "2026-11-27", "budget_weeks_per_period": 1})
    client.post("/api/balances", json={"amount": "2000.00", "as_of_date": "2026-11-30"})
    bill = create(client, frequency="once", anchor_date="2026-12-01")

    adjust(client, bill, "2026-12-01", amount="1300.00", moved_to="2026-12-08")

    windows = client.get("/api/summary", params={"windows": 2}).json()["windows"]
    assert [window["unpaid"] for window in windows] == ["0.00", "1300.00"]


def test_next_due_date_counts_the_move(client):
    bill = create(client)
    url = f"/api/bills/{bill['id']}"

    adjust(client, bill, "2026-12-01", moved_to="2026-12-04")
    assert client.get(url).json()["next_due_date"] == "2026-12-04"

    adjust(client, bill, "2026-12-01", moved_to="2026-11-28")
    assert client.get(url).json()["next_due_date"] == "2027-01-01"


@pytest.mark.parametrize(("scheduled", "moved_to"), [("2026-12-02", "2026-12-04"), ("2026-12-01", "2027-03-01")])
def test_rejects_a_date_the_bill_is_not_due_and_a_move_too_far(client, scheduled, moved_to):
    assert adjust(client, create(client), scheduled, moved_to=moved_to).status_code == 422


def test_a_savings_transfer_can_change_amount_but_not_day(client):
    client.put("/api/settings", json={"budget_anchor_payday": "2026-11-27", "budget_weeks_per_period": 1})
    goal = client.post(
        "/api/savings",
        json={"name": "Trip", "per_payday": "100.00", "balance": "0", "balance_as_of": "2026-11-30"},
    ).json()
    bill = {"id": goal["bill_id"]}

    assert adjust(client, bill, "2026-12-04", amount="50.00").json()["amount"] == "50.00"
    assert adjust(client, bill, "2026-12-04", moved_to="2026-12-05").status_code == 422
