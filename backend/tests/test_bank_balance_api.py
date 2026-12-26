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


def set_status(client, bill, status, due_date="2026-12-01", amount=None):
    url = f"/api/bills/{bill['id']}/occurrences/{due_date}"
    if amount is not None:
        adjusted = client.put(f"{url}/adjustment", json={"amount_override": amount, "moved_to": None})
        assert adjusted.status_code == 200, adjusted.text
    response = client.put(url, json={"status": status})
    assert response.status_code == 200, response.text


def summary(client) -> dict:
    response = client.get("/api/summary", params={"windows": 1})
    assert response.status_code == 200, response.text
    return response.json()


def view(client) -> tuple[str, str, list[tuple[str, str]], str]:
    """(balance as entered, first week's starting balance, [(name, amount)] paid since, first week's remaining)."""
    result = summary(client)
    window = result["windows"][0]
    paid = [(item["name"], item["amount"]) for item in result["paid_since_balance"]]
    return result["balance"]["amount"], window["starting_balance"], paid, window["remaining"]


def test_unpaid_and_processing_bills_come_out_of_what_is_left_not_the_balance(client):
    setup_household(client)
    rent = add_bill(client, "Rent", "1450.00")
    add_bill(client, "Water", "40.00")
    enter_balance(client)

    set_status(client, rent, "paid_pending")

    assert view(client) == ("1840.00", "1840.00", [], "350.00")


def test_a_paid_bill_is_ignored_and_never_comes_off_the_balance(client):
    setup_household(client)
    rent = add_bill(client, "Rent", "1450.00")
    add_bill(client, "Water", "40.00")
    set_status(client, rent, "paid_cleared")

    enter_balance(client, "390.00")

    assert view(client) == ("390.00", "390.00", [], "350.00")


def test_marking_paid_after_entering_the_balance_lists_it_without_taking_it_off_again(client):
    setup_household(client)
    rent = add_bill(client, "Rent", "1450.00")
    add_bill(client, "Water", "40.00")
    enter_balance(client, "390.00")

    set_status(client, rent, "paid_cleared")

    assert view(client) == ("390.00", "390.00", [("Rent", "1450.00")], "350.00")


def test_the_list_shows_a_one_off_amount_and_the_due_date(client):
    setup_household(client)
    water = add_bill(client, "Water", "40.00")
    enter_balance(client)

    set_status(client, water, "paid_cleared", amount="52.10")

    item = summary(client)["paid_since_balance"][0]
    assert (item["bill_id"], item["due_date"], item["amount"]) == (water["id"], "2026-12-01", "52.10")


def test_saying_the_balance_includes_them_clears_the_list(client):
    setup_household(client)
    rent = add_bill(client, "Rent", "1450.00")
    enter_balance(client, "390.00")
    set_status(client, rent, "paid_cleared")
    balance_id = summary(client)["balance"]["id"]

    response = client.post(f"/api/balances/{balance_id}/confirm")

    assert response.status_code == 200, response.text
    assert response.json()["checked_at"] is not None
    assert view(client) == ("390.00", "390.00", [], "390.00")


def test_bills_marked_paid_after_confirming_are_listed_again(client):
    setup_household(client)
    rent = add_bill(client, "Rent", "1450.00")
    water = add_bill(client, "Water", "40.00")
    enter_balance(client)
    set_status(client, rent, "paid_cleared")
    client.post(f"/api/balances/{summary(client)['balance']['id']}/confirm")

    set_status(client, water, "paid_cleared")

    assert view(client)[2] == [("Water", "40.00")]


def test_confirming_an_unknown_balance_is_not_found(client):
    assert client.post("/api/balances/999999/confirm").status_code == 404


def test_a_new_balance_starts_the_list_again(client):
    setup_household(client)
    rent = add_bill(client, "Rent", "1450.00")
    enter_balance(client)
    set_status(client, rent, "paid_cleared")

    enter_balance(client, "400.00")

    assert view(client) == ("400.00", "400.00", [], "400.00")


def test_editing_a_bill_already_paid_keeps_when_it_was_paid(client):
    setup_household(client)
    water = add_bill(client, "Water", "40.00")
    set_status(client, water, "paid_cleared")
    enter_balance(client)

    set_status(client, water, "paid_cleared", amount="52.10")

    assert view(client)[2] == []


def test_undoing_paid_takes_it_off_the_list_and_counts_it_again(client):
    setup_household(client)
    water = add_bill(client, "Water", "40.00")
    enter_balance(client)
    set_status(client, water, "paid_cleared")

    set_status(client, water, "unpaid")

    assert view(client) == ("1840.00", "1840.00", [], "1800.00")


def test_an_archived_bill_paid_since_is_still_listed(client):
    setup_household(client)
    water = add_bill(client, "Water", "40.00")
    enter_balance(client)
    set_status(client, water, "paid_cleared")

    assert client.patch(f"/api/bills/{water['id']}", json={"is_active": False}).status_code == 200

    assert view(client)[2] == [("Water", "40.00")]
