def setup_household(client):
    client.put("/api/settings", json={"budget_anchor_payday": "2026-11-27", "budget_weeks_per_period": 1})


def enter_balance(client, amount="1840.00"):
    response = client.post("/api/balances", json={"amount": amount, "as_of_date": "2026-11-30"})
    assert response.status_code == 201, response.text


def add_bill(client, name, amount, anchor="2026-12-01", **extra) -> dict:
    payload = {"name": name, "amount": amount, "frequency": "once", "anchor_date": anchor} | extra
    response = client.post("/api/bills", json=payload)
    assert response.status_code == 201, response.text
    return response.json()


def set_status(client, bill, status, due_date="2026-12-01", amount_override=None):
    response = client.put(
        f"/api/bills/{bill['id']}/occurrences/{due_date}",
        json={"status": status, "amount_override": amount_override},
    )
    assert response.status_code == 200, response.text


def summary(client) -> dict:
    response = client.get("/api/summary", params={"windows": 1})
    assert response.status_code == 200, response.text
    return response.json()


def balances(client) -> tuple[str, str, int, str]:
    result = summary(client)
    window = result["windows"][0]
    return (
        result["current_balance"],
        result["cleared_since_balance"],
        result["cleared_since_count"],
        window["remaining"],
    )


def test_unpaid_and_processing_bills_leave_the_bank_balance_alone(client):
    setup_household(client)
    rent = add_bill(client, "Rent", "1450.00")
    add_bill(client, "Water", "40.00")
    enter_balance(client)

    set_status(client, rent, "paid_pending")

    result = summary(client)
    assert result["current_balance"] == result["windows"][0]["starting_balance"] == "1840.00"
    assert result["windows"][0]["remaining"] == "350.00"


def test_marking_a_bill_cleared_after_entering_the_balance_takes_it_off_the_balance(client):
    setup_household(client)
    rent = add_bill(client, "Rent", "1450.00")
    add_bill(client, "Water", "40.00")
    enter_balance(client)
    before = summary(client)["windows"][0]["remaining"]

    set_status(client, rent, "paid_cleared")

    assert balances(client) == ("390.00", "1450.00", 1, before)
    assert summary(client)["balance"]["amount"] == "1840.00"


def test_bills_cleared_before_the_balance_was_entered_are_already_in_it(client):
    setup_household(client)
    rent = add_bill(client, "Rent", "1450.00")
    set_status(client, rent, "paid_cleared")

    enter_balance(client, "390.00")

    assert balances(client) == ("390.00", "0.00", 0, "390.00")


def test_a_new_balance_starts_the_count_again(client):
    setup_household(client)
    rent = add_bill(client, "Rent", "1450.00")
    enter_balance(client)
    set_status(client, rent, "paid_cleared")

    enter_balance(client, "400.00")

    assert balances(client) == ("400.00", "0.00", 0, "400.00")


def test_a_one_off_amount_comes_off_instead_of_the_usual_amount(client):
    setup_household(client)
    water = add_bill(client, "Water", "40.00")
    enter_balance(client)

    set_status(client, water, "paid_cleared", amount_override="52.10")

    assert balances(client)[:2] == ("1787.90", "52.10")


def test_editing_a_bill_already_cleared_keeps_when_it_was_cleared(client):
    setup_household(client)
    water = add_bill(client, "Water", "40.00")
    set_status(client, water, "paid_cleared")
    enter_balance(client)

    set_status(client, water, "paid_cleared", amount_override="52.10")

    assert balances(client)[:2] == ("1840.00", "0.00")


def test_undoing_and_redoing_cleared_counts_from_the_new_time(client):
    setup_household(client)
    water = add_bill(client, "Water", "40.00")
    set_status(client, water, "paid_cleared")
    enter_balance(client)

    set_status(client, water, "unpaid")
    assert balances(client) == ("1840.00", "0.00", 0, "1800.00")

    set_status(client, water, "paid_cleared")
    assert balances(client) == ("1800.00", "40.00", 1, "1800.00")


def test_archiving_a_bill_cleared_since_still_counts_the_money_that_left(client):
    setup_household(client)
    water = add_bill(client, "Water", "40.00")
    enter_balance(client)
    set_status(client, water, "paid_cleared")

    assert client.patch(f"/api/bills/{water['id']}", json={"is_active": False}).status_code == 200

    assert balances(client)[:3] == ("1800.00", "40.00", 1)
