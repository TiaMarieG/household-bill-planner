from decimal import Decimal

import pytest


def add_bill(client, name="Card payment", amount="100.00", frequency="months", anchor="2026-12-15", **extra) -> dict:
    payload = {"name": name, "amount": amount, "frequency": frequency, "anchor_date": anchor} | extra
    response = client.post("/api/bills", json=payload)
    assert response.status_code == 201, response.text
    return response.json()


def add_debt(client, name="Visa", kind="credit_card", apr="24.00", balance="1200.00", as_of="2026-11-30", **extra):
    payload = {"name": name, "kind": kind, "apr": apr, "balance": balance, "balance_as_of": as_of} | extra
    return client.post("/api/debts", json=payload)


def created(response) -> dict:
    assert response.status_code == 201, response.text
    return response.json()


def overview(client) -> dict:
    response = client.get("/api/debts/overview")
    assert response.status_code == 200, response.text
    return response.json()


def status_of(client, debt_id) -> dict:
    return next(item for item in overview(client)["debts"] if item["id"] == debt_id)


def clear(client, bill, due_date, amount=None):
    url = f"/api/bills/{bill['id']}/occurrences/{due_date}"
    if amount is not None:
        adjusted = client.put(f"{url}/adjustment", json={"amount_override": amount, "moved_to": None})
        assert adjusted.status_code == 200, adjusted.text
    response = client.put(url, json={"status": "paid_cleared"})
    assert response.status_code == 200, response.text


class TestRules:
    def test_a_card_with_a_fee_and_limit(self, client):
        debt = created(add_debt(client, annual_fee="95.00", annual_fee_month=3, credit_limit="5000.00"))

        assert (debt["kind"], debt["annual_fee"], debt["annual_fee_month"], debt["credit_limit"]) == (
            "credit_card",
            "95.00",
            3,
            "5000.00",
        )

    def test_a_fee_needs_its_month(self, client):
        response = add_debt(client, annual_fee="95.00")

        assert response.status_code == 422
        assert "month" in response.json()["detail"]

    def test_loans_have_no_annual_fee_or_credit_limit(self, client):
        response = add_debt(client, kind="loan", credit_limit="5000.00")

        assert response.status_code == 422
        assert "only apply to credit cards" in response.json()["detail"]

    @pytest.mark.parametrize("apr", ["-1", "100.01", "12.345"])
    def test_apr_must_be_a_sensible_percentage(self, client, apr):
        assert add_debt(client, apr=apr).status_code == 422

    def test_a_bill_can_pay_only_one_debt(self, client):
        bill = add_bill(client)
        created(add_debt(client, bill_id=bill["id"]))

        response = add_debt(client, name="Other", bill_id=bill["id"])

        assert response.status_code == 422
        assert response.json()["detail"] == "That bill already pays another debt"

    def test_an_unknown_bill_is_refused(self, client):
        assert add_debt(client, bill_id=999).status_code == 422

    def test_statement_dates_cannot_be_in_the_future(self, client):
        assert add_debt(client, as_of="2026-12-05").status_code == 422

    def test_updating_can_unlink_a_bill_but_not_clear_required_fields(self, client):
        bill = add_bill(client)
        debt = created(add_debt(client, bill_id=bill["id"]))

        assert client.patch(f"/api/debts/{debt['id']}", json={"bill_id": None}).json()["bill_id"] is None
        assert client.patch(f"/api/debts/{debt['id']}", json={"apr": None}).status_code == 422

    def test_deleting_the_linked_bill_unlinks_it(self, client):
        bill = add_bill(client)
        debt = created(add_debt(client, bill_id=bill["id"]))

        assert client.delete(f"/api/bills/{bill['id']}").status_code == 204

        assert status_of(client, debt["id"])["bill_id"] is None

    def test_unknown_debts_are_404(self, client):
        assert client.patch("/api/debts/999", json={"name": "Visa"}).status_code == 404
        assert client.post("/api/debts/999/payments", json={"amount": "5.00", "paid_on": "2026-11-30"}).status_code == 404


class TestCurrentBalance:
    def test_starts_at_the_statement_balance(self, client):
        debt = created(add_debt(client))

        item = status_of(client, debt["id"])

        assert (item["statement_balance"], item["current_balance"], item["balance_is_estimate"]) == (
            "1200.00",
            "1200.00",
            False,
        )

    def test_drops_when_the_linked_bill_is_cleared_after_the_statement(self, client):
        bill = add_bill(client, anchor="2026-11-25")
        debt = created(add_debt(client, bill_id=bill["id"]))

        clear(client, bill, "2026-11-25", amount="150.00")

        item = status_of(client, debt["id"])
        assert (item["payments_since_statement"], item["current_balance"]) == ("150.00", "1050.00")
        assert item["bill_name"] == "Card payment"

    def test_bill_payments_cleared_before_the_statement_are_already_in_it(self, client):
        bill = add_bill(client, anchor="2026-11-25")
        clear(client, bill, "2026-11-25")
        debt = created(add_debt(client, bill_id=bill["id"]))

        assert status_of(client, debt["id"])["current_balance"] == "1200.00"

    def test_extra_payments_come_off_and_can_be_removed(self, client):
        debt = created(add_debt(client))
        payment = created(client.post(f"/api/debts/{debt['id']}/payments", json={"amount": "200.00", "paid_on": "2026-11-30"}))

        assert status_of(client, debt["id"])["current_balance"] == "1000.00"
        assert client.delete(f"/api/debts/{debt['id']}/payments/{payment['id']}").status_code == 204
        assert status_of(client, debt["id"])["current_balance"] == "1200.00"

    def test_a_new_statement_starts_the_count_again(self, client):
        debt = created(add_debt(client))
        client.post(f"/api/debts/{debt['id']}/payments", json={"amount": "200.00", "paid_on": "2026-11-30"})

        created(client.post(f"/api/debts/{debt['id']}/balances", json={"amount": "1015.40", "as_of_date": "2026-11-30"}))

        assert status_of(client, debt["id"])["current_balance"] == "1015.40"

    def test_never_goes_below_zero(self, client):
        debt = created(add_debt(client, balance="50.00"))
        client.post(f"/api/debts/{debt['id']}/payments", json={"amount": "80.00", "paid_on": "2026-11-30"})

        assert status_of(client, debt["id"])["current_balance"] == "0.00"

    def test_loans_add_estimated_interest_since_the_statement(self, client):
        debt = created(add_debt(client, kind="loan", apr="7.30", balance="10000.00", as_of="2026-10-31"))

        item = status_of(client, debt["id"])

        assert (item["estimated_interest"], item["current_balance"], item["balance_is_estimate"]) == (
            "60.00",
            "10060.00",
            True,
        )

    def test_cards_do_not_estimate_interest(self, client):
        debt = created(add_debt(client, as_of="2026-10-31"))

        assert status_of(client, debt["id"])["estimated_interest"] == "0.00"

    def test_a_statement_older_than_45_days_is_stale(self, client):
        fresh = created(add_debt(client, name="Fresh", as_of="2026-10-16"))
        stale = created(add_debt(client, name="Stale", as_of="2026-10-15"))

        assert status_of(client, fresh["id"])["statement_is_stale"] is False
        assert status_of(client, stale["id"])["statement_is_stale"] is True

    def test_deleting_a_mistaken_statement_brings_back_the_one_before_and_its_payments(self, client):
        debt = created(add_debt(client))
        url = f"/api/debts/{debt['id']}"
        created(client.post(f"{url}/payments", json={"amount": "200.00", "paid_on": "2026-11-30"}))
        mistake = created(client.post(f"{url}/balances", json={"amount": "12000.00", "as_of_date": "2026-11-30"}))
        assert status_of(client, debt["id"])["current_balance"] == "12000.00"

        assert client.delete(f"{url}/balances/{mistake['id']}").status_code == 204

        assert status_of(client, debt["id"])["current_balance"] == "1000.00"

    def test_the_last_statement_balance_cannot_be_deleted(self, client):
        debt = created(add_debt(client))
        only = client.get(f"/api/debts/{debt['id']}/balances").json()[0]

        response = client.delete(f"/api/debts/{debt['id']}/balances/{only['id']}")

        assert response.status_code == 422


class TestProjection:
    def test_monthly_payment_comes_from_the_linked_bill_averaged_per_month(self, client):
        biweekly = add_bill(client, amount="60.00", frequency="weeks", interval_count=2)
        debt = created(add_debt(client, bill_id=biweekly["id"]))

        assert status_of(client, debt["id"])["monthly_payment"] == "130.00"

    def test_without_a_bill_there_is_no_payment(self, client):
        debt = created(add_debt(client))

        item = status_of(client, debt["id"])

        assert (item["monthly_payment"], item["payment_covers_interest"]) == (None, False)

    def test_a_payment_that_never_covers_interest_is_flagged(self, client):
        bill = add_bill(client, amount="20.00")
        debt = created(add_debt(client, bill_id=bill["id"], apr="24.00", balance="1200.00"))

        item = status_of(client, debt["id"])

        assert item["payment_covers_interest"] is False

    def test_interest_for_the_next_year(self, client):
        bill = add_bill(client, amount="1300.00")
        debt = created(add_debt(client, bill_id=bill["id"], apr="12.00", balance="1200.00"))

        item = status_of(client, debt["id"])

        assert item["interest_next_12_months"] == "12.00"

    def test_fee_cards_show_the_next_fee_and_what_it_takes_to_clear_first(self, client):
        debt = created(add_debt(client, apr="0", balance="900.00", annual_fee="95.00", annual_fee_month=3))

        item = status_of(client, debt["id"])

        assert (item["next_fee_on"], item["payment_to_clear_before_fee"]) == ("2027-03-01", "225.00")

    def test_card_utilization_and_loan_progress(self, client):
        card = created(add_debt(client, credit_limit="4800.00"))
        loan = created(add_debt(client, name="Car", kind="loan", apr="0", balance="15000.00", original_balance="20000.00"))

        assert status_of(client, card["id"])["utilization_percent"] == "25.0"
        assert status_of(client, loan["id"])["paid_off_percent"] == "25.0"

    def test_a_loan_not_yet_in_repayment(self, client):
        debt = created(add_debt(client, kind="loan", apr="5.00", payments_start="2027-06-01"))

        assert status_of(client, debt["id"])["in_repayment"] is False


class TestOverview:
    def test_totals_across_open_debts(self, client):
        bill = add_bill(client, amount="75.00")
        created(add_debt(client, bill_id=bill["id"], balance="1000.00", annual_fee="95.00", annual_fee_month=3))
        created(add_debt(client, name="Car", kind="loan", apr="0", balance="5000.00", as_of="2026-11-30"))

        totals = overview(client)["totals"]

        assert (totals["total_debt"], totals["monthly_payments"], totals["fees_next_12_months"]) == (
            "6000.00",
            "75.00",
            "95.00",
        )

    def test_both_payoff_orders_put_fee_cards_first(self, client):
        fee = created(add_debt(client, name="Fee card", apr="15.00", balance="2000.00", annual_fee="95.00", annual_fee_month=6))
        small = created(add_debt(client, name="Small", apr="18.00", balance="300.00"))
        costly = created(add_debt(client, name="Costly", apr="29.00", balance="5000.00"))

        plans = {plan["order"]: plan for plan in overview(client)["plans"]}

        assert plans["fees_then_balance"]["debt_ids"] == [fee["id"], small["id"], costly["id"]]
        assert plans["fees_then_apr"]["debt_ids"] == [fee["id"], costly["id"], small["id"]]

    def test_plans_report_total_cost_and_a_debt_free_date(self, client):
        bill = add_bill(client, amount="100.00")
        created(add_debt(client, bill_id=bill["id"], apr="0", balance="300.00"))

        plan = overview(client)["plans"][0]

        assert (plan["total_interest"], plan["total_fees"], plan["debt_free_on"]) == ("0.00", "0.00", "2027-02-01")

    def test_paid_off_debts_leave_the_plans_but_their_card_fee_still_counts_until_closed(self, client):
        debt = created(add_debt(client, annual_fee="95.00", annual_fee_month=3))

        client.patch(f"/api/debts/{debt['id']}", json={"paid_off_on": "2026-11-30"})
        result = overview(client)
        assert result["debts"] == []
        assert [item["id"] for item in result["paid_off"]] == [debt["id"]]
        assert result["totals"]["fees_next_12_months"] == "95.00"

        client.patch(f"/api/debts/{debt['id']}", json={"closed_on": "2026-11-30"})
        assert overview(client)["totals"]["fees_next_12_months"] == "0.00"

    def test_extra_money_each_month_finishes_sooner_and_makes_the_order_matter(self, client):
        fee_bill, small_bill, costly_bill = (add_bill(client, name=n, amount=a) for n, a in [("Fee", "40.00"), ("Small", "25.00"), ("Costly", "150.00")])
        created(add_debt(client, name="Fee card", apr="15.00", balance="800.00", annual_fee="95.00", annual_fee_month=6, bill_id=fee_bill["id"]))
        created(add_debt(client, name="Small", apr="12.00", balance="900.00", bill_id=small_bill["id"]))
        created(add_debt(client, name="Costly", apr="29.00", balance="6000.00", bill_id=costly_bill["id"]))

        without = {plan["order"]: plan for plan in overview(client)["plans"]}
        response = client.get("/api/debts/overview", params={"extra": "200.00"})
        with_extra = {plan["order"]: plan for plan in response.json()["plans"]}

        assert with_extra["fees_then_balance"]["debt_free_on"] < without["fees_then_balance"]["debt_free_on"]
        assert Decimal(with_extra["fees_then_apr"]["total_interest"]) < Decimal(with_extra["fees_then_balance"]["total_interest"])

    def test_extra_must_not_be_negative(self, client):
        assert client.get("/api/debts/overview", params={"extra": "-5"}).status_code == 422

    def test_an_empty_household_has_nothing_to_plan(self, client):
        result = overview(client)

        assert result["debts"] == []
        assert result["totals"]["total_debt"] == "0.00"
        assert [plan["debt_free_on"] for plan in result["plans"]] == ["2026-11-30", "2026-11-30"]

    def test_deleting_a_debt_removes_its_history(self, client):
        debt = created(add_debt(client))

        assert client.delete(f"/api/debts/{debt['id']}").status_code == 204
        assert Decimal(overview(client)["totals"]["total_debt"]) == 0
