def add_bill(client, name, amount, anchor, frequency="once", **extra) -> dict:
    payload = {"name": name, "amount": amount, "frequency": frequency, "anchor_date": anchor} | extra
    response = client.post("/api/bills", json=payload)
    assert response.status_code == 201, response.text
    return response.json()


def set_status(client, bill, due_date, status):
    response = client.put(
        f"/api/bills/{bill['id']}/occurrences/{due_date}", json={"status": status, "amount_override": None}
    )
    assert response.status_code == 200, response.text


def overdue(client) -> list[tuple[str, str]]:
    response = client.get("/api/overdue")
    assert response.status_code == 200, response.text
    return [(item["name"], item["due_date"]) for item in response.json()]


def test_nothing_overdue(client):
    assert overdue(client) == []


def test_looks_back_sixty_days_up_to_yesterday_oldest_first(client):
    add_bill(client, "Today", "10.00", "2026-11-30")
    add_bill(client, "Yesterday", "10.00", "2026-11-29")
    add_bill(client, "Sixty days", "10.00", "2026-10-01")
    add_bill(client, "Sixty-one days", "10.00", "2026-09-30")

    assert overdue(client) == [("Sixty days", "2026-10-01"), ("Yesterday", "2026-11-29")]


def test_each_missed_due_date_of_a_recurring_bill_is_listed(client):
    add_bill(client, "Gym", "25.00", "2026-11-02", frequency="weeks")

    assert overdue(client) == [
        ("Gym", "2026-11-02"),
        ("Gym", "2026-11-09"),
        ("Gym", "2026-11-16"),
        ("Gym", "2026-11-23"),
    ]


def test_paid_and_processing_bills_are_not_overdue(client):
    cleared = add_bill(client, "Cleared", "10.00", "2026-11-28")
    pending = add_bill(client, "Pending", "10.00", "2026-11-27")
    set_status(client, cleared, "2026-11-28", "paid_cleared")
    set_status(client, pending, "2026-11-27", "paid_pending")

    assert overdue(client) == []


def test_archived_bills_are_not_overdue(client):
    bill = add_bill(client, "Old phone", "60.00", "2026-11-25")

    assert client.patch(f"/api/bills/{bill['id']}", json={"is_active": False}).status_code == 200

    assert overdue(client) == []


def test_autopay_is_never_overdue_unless_marked_unpaid(client):
    bill = add_bill(client, "Internet", "80.00", "2026-11-20", autopay=True)
    assert overdue(client) == []

    set_status(client, bill, "2026-11-20", "unpaid")

    assert overdue(client) == [("Internet", "2026-11-20")]
