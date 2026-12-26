import pytest

RENT = {"name": "Rent", "amount": "1200.00", "frequency": "months", "anchor_date": "2026-10-01"}


def create(client, **changes) -> str:
    """Add a bill and return its address."""
    response = client.post("/api/bills", json=RENT | changes)
    assert response.status_code == 201, response.text
    return f"/api/bills/{response.json()['id']}"


def mark(client, bill, day, status="paid_cleared"):
    response = client.put(f"{bill}/occurrences/{day}", json={"status": status})
    assert response.status_code == 200, response.text


def change(client, bill, **changes):
    response = client.patch(bill, json=changes)
    assert response.status_code == 200, response.text


def due(client, start="2026-10-01", end="2027-01-31") -> list[tuple[str, str, str]]:
    """(due date, amount, status) of every due date in the range. Today is Nov 30, 2026."""
    items = client.get("/api/occurrences", params={"start": start, "end": end}).json()
    return [(item["due_date"][5:], item["amount"], item["status"]) for item in items]


def test_a_new_amount_changes_only_unpaid_dates(client):
    bill = create(client)
    mark(client, bill, "2026-10-01")
    mark(client, bill, "2026-12-01", "paid_pending")

    change(client, bill, amount="1300.00")

    assert due(client) == [
        ("10-01", "1200.00", "paid_cleared"),
        ("11-01", "1300.00", "unpaid"),
        ("12-01", "1200.00", "paid_pending"),
        ("01-01", "1300.00", "unpaid"),
    ]


def test_a_second_change_still_leaves_the_first_amount_alone(client):
    bill = create(client)
    mark(client, bill, "2026-10-01")
    change(client, bill, amount="1300.00")
    mark(client, bill, "2026-11-01")

    change(client, bill, amount="1400.00")

    assert [amount for _, amount, _ in due(client)] == ["1200.00", "1300.00", "1400.00", "1400.00"]


def test_moving_the_due_day_keeps_paid_dates_and_does_not_ask_for_the_same_month_twice(client):
    bill = create(client)
    for day in ("2026-10-01", "2026-11-01"):
        mark(client, bill, day)

    change(client, bill, anchor_date="2026-10-05")

    assert due(client) == [
        ("10-01", "1200.00", "paid_cleared"),
        ("11-01", "1200.00", "paid_cleared"),
        ("12-05", "1200.00", "unpaid"),
        ("01-05", "1200.00", "unpaid"),
    ]


def test_moving_the_due_day_earlier_does_not_skip_a_month(client):
    bill = create(client, anchor_date="2026-10-30")
    mark(client, bill, "2026-10-30")

    change(client, bill, anchor_date="2026-10-20")

    assert [day for day, _, _ in due(client)] == ["10-30", "11-20", "12-20", "01-20"]


def test_a_new_repeat_starts_from_today_without_past_dates(client):
    bill = create(client)
    mark(client, bill, "2026-11-01")

    change(client, bill, frequency="weeks", anchor_date="2026-10-02")

    assert [day for day, _, _ in due(client, end="2026-12-11")] == ["10-01", "11-01", "12-04", "12-11"]


def test_an_unpaid_date_before_the_last_paid_one_is_not_lost(client):
    bill = create(client)
    mark(client, bill, "2026-11-01")

    change(client, bill, anchor_date="2026-10-05")

    assert due(client)[0] == ("10-01", "1200.00", "unpaid")


def test_correcting_a_bill_nobody_has_paid_changes_every_date(client):
    bill = create(client, anchor_date="2026-10-03")

    change(client, bill, anchor_date="2026-11-10", amount="99.00")

    assert due(client) == [("11-10", "99.00", "unpaid"), ("12-10", "99.00", "unpaid"), ("01-10", "99.00", "unpaid")]


@pytest.mark.parametrize("change_to", [{"autopay": False}, {"amount": "1300.00"}, {"anchor_date": "2026-10-05"}])
def test_past_autopay_dates_stay_processing(client, change_to):
    bill = create(client, autopay=True)

    change(client, bill, **change_to)

    assert due(client, end="2026-11-02") == [
        ("10-01", "1200.00", "paid_pending"),
        ("11-01", "1200.00", "paid_pending"),
    ]
    assert client.get("/api/overdue").json() == []


def test_a_kept_date_can_still_be_adjusted_and_unmarked_on_its_own(client):
    bill = create(client)
    mark(client, bill, "2026-11-01")
    change(client, bill, anchor_date="2026-10-05", amount="1300.00")

    mark(client, bill, "2026-11-01", "unpaid")
    assert ("11-01", "1200.00", "unpaid") in due(client)

    adjusted = client.put(
        f"{bill}/occurrences/2026-11-01/adjustment", json={"amount_override": "1150.00", "moved_to": None}
    ).json()
    assert (adjusted["amount"], adjusted["usual_amount"]) == ("1150.00", "1200.00")


def test_a_one_time_bill_keeps_its_status_when_its_day_or_amount_changes(client):
    bill = create(client, frequency="once", anchor_date="2026-12-10")
    mark(client, bill, "2026-12-10")

    change(client, bill, anchor_date="2026-12-12", amount="80.00")

    assert due(client) == [("12-12", "80.00", "paid_cleared")]


@pytest.mark.parametrize(("due_day", "status"), [("2026-11-20", "paid_pending"), ("2026-12-10", "unpaid")])
def test_turning_autopay_off_keeps_a_one_time_payment_already_sent(client, due_day, status):
    bill = create(client, frequency="once", anchor_date=due_day, autopay=True)

    change(client, bill, autopay=False)

    assert due(client) == [(due_day[5:], "1200.00", status)]


def test_weeks_ahead_keeps_a_processing_bill_at_the_amount_that_was_sent(client):
    client.put("/api/settings", json={"budget_anchor_payday": "2026-11-27", "budget_weeks_per_period": 1})
    client.post("/api/balances", json={"amount": "2000.00", "as_of_date": "2026-11-30"})
    bill = create(client, anchor_date="2026-12-01")
    mark(client, bill, "2026-12-01", "paid_pending")

    change(client, bill, amount="1300.00")

    window = client.get("/api/summary", params={"windows": 1}).json()["windows"][0]
    assert (window["pending_withdrawal"], window["remaining"]) == ("1200.00", "800.00")


def test_changing_a_savings_amount_does_not_rewrite_transfers_already_made(client):
    client.put("/api/settings", json={"budget_anchor_payday": "2026-11-27", "budget_weeks_per_period": 1})
    goal = client.post(
        "/api/savings",
        json={"name": "Trip", "per_payday": "100.00", "balance": "0", "balance_as_of": "2026-11-30"},
    ).json()
    mark(client, f"/api/bills/{goal['bill_id']}", "2026-12-04")

    client.patch(f"/api/savings/{goal['id']}", json={"per_payday": "150.00"})
    client.put("/api/settings", json={"budget_anchor_payday": "2026-12-03", "budget_weeks_per_period": 1})

    status = client.get("/api/savings").json()["goals"][0]
    assert (status["current_balance"], status["per_payday"]) == ("100.00", "150.00")
    assert ("12-04", "100.00", "paid_cleared") in due(client)
