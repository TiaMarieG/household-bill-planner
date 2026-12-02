def add_bill(client, name, amount, anchor, frequency="once", **extra) -> dict:
    payload = {"name": name, "amount": amount, "frequency": frequency, "anchor_date": anchor} | extra
    response = client.post("/api/bills", json=payload)
    assert response.status_code == 201, response.text
    return response.json()


def set_status(client, bill, due_date, status, amount_override=None):
    response = client.put(
        f"/api/bills/{bill['id']}/occurrences/{due_date}",
        json={"status": status, "amount_override": amount_override},
    )
    assert response.status_code == 200, response.text


def alerts(client) -> dict:
    response = client.get("/api/alerts")
    assert response.status_code == 200, response.text
    return response.json()


def dates(items) -> list[tuple[str, str]]:
    return [(item["name"], item["due_date"]) for item in items]


def test_nothing_to_report(client):
    assert alerts(client) == {
        "today": "2026-11-30",
        "due_soon_days": 3,
        "overdue": [],
        "due_soon": [],
        "pending": [],
    }


def test_due_soon_covers_today_through_three_days_ahead(client):
    for name, anchor in [("Today", "2026-11-30"), ("Third day", "2026-12-03"), ("Fourth day", "2026-12-04")]:
        add_bill(client, name, "10.00", anchor)

    result = alerts(client)

    assert dates(result["due_soon"]) == [("Today", "2026-11-30"), ("Third day", "2026-12-03")]
    assert result["overdue"] == []


def test_overdue_looks_back_sixty_days(client):
    add_bill(client, "Yesterday", "10.00", "2026-11-29")
    add_bill(client, "Sixty days", "10.00", "2026-10-01")
    add_bill(client, "Sixty-one days", "10.00", "2026-09-30")

    assert dates(alerts(client)["overdue"]) == [("Sixty days", "2026-10-01"), ("Yesterday", "2026-11-29")]


def test_each_missed_due_date_of_a_recurring_bill_is_listed(client):
    add_bill(client, "Gym", "25.00", "2026-11-02", frequency="weeks")

    result = alerts(client)

    assert dates(result["overdue"]) == [
        ("Gym", "2026-11-02"),
        ("Gym", "2026-11-09"),
        ("Gym", "2026-11-16"),
        ("Gym", "2026-11-23"),
    ]
    assert dates(result["due_soon"]) == [("Gym", "2026-11-30")]


def test_paid_bills_are_not_overdue_or_due_soon(client):
    cleared = add_bill(client, "Cleared", "10.00", "2026-11-28")
    pending = add_bill(client, "Pending", "10.00", "2026-12-01")
    set_status(client, cleared, "2026-11-28", "paid_cleared")
    set_status(client, pending, "2026-12-01", "paid_pending")

    result = alerts(client)

    assert result["overdue"] == []
    assert result["due_soon"] == []
    assert dates(result["pending"]) == [("Pending", "2026-12-01")]


def test_pending_includes_every_date_and_sorts_oldest_first(client):
    early = add_bill(client, "Car insurance", "142.50", "2027-02-15")
    old = add_bill(client, "Water", "45.00", "2026-06-10")
    monthly = add_bill(client, "Internet", "80.00", "2026-11-05", frequency="months")
    set_status(client, early, "2027-02-15", "paid_pending")
    set_status(client, old, "2026-06-10", "paid_pending")
    set_status(client, monthly, "2026-11-05", "paid_pending", amount_override="95.00")

    pending = alerts(client)["pending"]

    assert dates(pending) == [
        ("Water", "2026-06-10"),
        ("Internet", "2026-11-05"),
        ("Car insurance", "2027-02-15"),
    ]
    assert pending[1]["amount"] == "95.00"
    assert pending[1]["amount_overridden"] is True


def test_archived_bills_raise_no_alerts(client):
    bill = add_bill(client, "Old phone", "60.00", "2026-11-25")
    other = add_bill(client, "Old phone deposit", "20.00", "2026-11-20")
    set_status(client, other, "2026-11-20", "paid_pending")
    for archived in (bill, other):
        assert client.patch(f"/api/bills/{archived['id']}", json={"is_active": False}).status_code == 200

    result = alerts(client)
    assert result["overdue"] == result["due_soon"] == result["pending"] == []


def test_clearing_a_payment_removes_its_alert(client):
    bill = add_bill(client, "Rent", "1000.00", "2026-12-01")
    set_status(client, bill, "2026-12-01", "paid_pending")
    assert dates(alerts(client)["pending"]) == [("Rent", "2026-12-01")]

    set_status(client, bill, "2026-12-01", "paid_cleared")

    result = alerts(client)
    assert result["pending"] == []
    assert result["due_soon"] == []
