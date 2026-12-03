import pytest


def set_payday(client, weeks=1):
    response = client.put("/api/settings", json={"budget_anchor_payday": "2026-11-27", "budget_weeks_per_period": weeks})
    assert response.status_code == 200, response.text


def add_goal(client, name="Emergency fund", per_payday="100.00", balance="1000.00", as_of="2026-11-30", **extra):
    payload = {"name": name, "per_payday": per_payday, "balance": balance, "balance_as_of": as_of} | extra
    return client.post("/api/savings", json=payload)


def created(response) -> dict:
    assert response.status_code == 201, response.text
    return response.json()


def overview(client) -> dict:
    response = client.get("/api/savings")
    assert response.status_code == 200, response.text
    return response.json()


def goal_status(client, goal_id) -> dict:
    result = overview(client)
    return next(goal for goal in result["goals"] + result["archived"] if goal["id"] == goal_id)


def mark(client, bill_id, due_date, status="paid_cleared"):
    response = client.put(f"/api/bills/{bill_id}/occurrences/{due_date}", json={"status": status, "amount_override": None})
    assert response.status_code == 200, response.text


@pytest.fixture
def household(client):
    set_payday(client)
    return client


def test_a_goal_needs_the_household_payday_first(client):
    response = add_goal(client)

    assert response.status_code == 409


def test_a_goal_gets_a_transfer_bill_every_payday_from_the_next_one(household):
    goal = created(add_goal(household))

    bill = household.get(f"/api/bills/{goal['bill_id']}").json()

    assert (bill["name"], bill["amount"], bill["frequency"], bill["interval_count"], bill["anchor_date"]) == (
        "Savings: Emergency fund",
        "100.00",
        "weeks",
        1,
        "2026-12-04",
    )
    assert bill["savings_goal_id"] == goal["id"]


def test_two_week_paydays_make_a_transfer_every_two_weeks(client):
    set_payday(client, weeks=2)
    goal = created(add_goal(client))

    assert client.get(f"/api/bills/{goal['bill_id']}").json()["interval_count"] == 2
    assert goal_status(client, goal["id"])["per_month"] == "216.67"


def test_status_shows_the_amount_per_payday_and_month_and_the_next_transfer(household):
    goal = created(add_goal(household))

    item = goal_status(household, goal["id"])

    assert (item["per_payday"], item["per_month"], item["next_transfer_on"], item["current_balance"]) == (
        "100.00",
        "433.33",
        "2026-12-04",
        "1000.00",
    )


def test_transfers_marked_cleared_after_the_balance_add_to_it(household):
    goal = created(add_goal(household))

    mark(household, goal["bill_id"], "2026-12-04")
    item = goal_status(household, goal["id"])

    assert (item["moved_since_statement"], item["current_balance"]) == ("100.00", "1100.00")


def test_a_processing_transfer_does_not_count_until_cleared(household):
    goal = created(add_goal(household))

    mark(household, goal["bill_id"], "2026-12-04", status="paid_pending")

    assert goal_status(household, goal["id"])["current_balance"] == "1000.00"


def test_a_new_balance_starts_the_count_again(household):
    goal = created(add_goal(household))
    mark(household, goal["bill_id"], "2026-12-04")

    response = household.post(f"/api/savings/{goal['id']}/balances", json={"amount": "1105.00", "as_of_date": "2026-11-30"})

    assert response.status_code == 204
    assert goal_status(household, goal["id"])["current_balance"] == "1105.00"


def test_when_a_target_is_reached_at_the_current_amount(household):
    goal = created(add_goal(household, target_amount="1300.00"))

    item = goal_status(household, goal["id"])

    assert (item["progress_percent"], item["reaches_target_on"], item["on_track"]) == ("76.9", "2026-12-18", None)


def test_what_each_payday_needs_to_be_to_hit_a_target_date(household):
    goal = created(add_goal(household, target_amount="2000.00", target_date="2026-12-31"))

    item = goal_status(household, goal["id"])

    assert (item["per_payday_to_hit_date"], item["reaches_target_on"], item["on_track"]) == ("250.00", "2027-02-05", False)


def test_a_target_already_met_is_complete_and_on_track(household):
    goal = created(add_goal(household, balance="2500.00", target_amount="2000.00", target_date="2027-06-01"))

    item = goal_status(household, goal["id"])

    assert (item["progress_percent"], item["reaches_target_on"], item["on_track"]) == ("100.0", "2026-11-30", True)


def test_renaming_and_changing_the_amount_update_the_transfer_bill(household):
    goal = created(add_goal(household))

    response = household.patch(f"/api/savings/{goal['id']}", json={"name": "Rainy day", "per_payday": "150.00"})

    assert response.status_code == 204
    bill = household.get(f"/api/bills/{goal['bill_id']}").json()
    assert (bill["name"], bill["amount"]) == ("Savings: Rainy day", "150.00")


def test_archiving_a_goal_archives_its_transfers(household):
    goal = created(add_goal(household))

    household.patch(f"/api/savings/{goal['id']}", json={"is_active": False})

    assert household.get(f"/api/bills/{goal['bill_id']}").json()["is_active"] is False
    result = overview(household)
    assert (result["goals"], [item["id"] for item in result["archived"]], result["per_payday"]) == ([], [goal["id"]], "0.00")


def test_deleting_a_goal_removes_its_transfer_bill(household):
    goal = created(add_goal(household))

    assert household.delete(f"/api/savings/{goal['id']}").status_code == 204

    assert household.get(f"/api/bills/{goal['bill_id']}").status_code == 404
    assert overview(household)["goals"] == []


def test_totals_across_goals(household):
    created(add_goal(household))
    created(add_goal(household, name="Vacation", per_payday="50.00", balance="320.00"))

    result = overview(household)

    assert (result["total_saved"], result["per_payday"], result["per_month"]) == ("1320.00", "150.00", "650.00")


def test_transfers_come_out_of_the_weekly_budget_and_are_shown_apart(household):
    household.post("/api/balances", json={"amount": "1000.00", "as_of_date": "2026-11-30"})
    goal = created(add_goal(household))
    household.post("/api/bills", json={"name": "Water", "amount": "40.00", "frequency": "once", "anchor_date": "2026-12-05"})

    window = household.get("/api/summary", params={"windows": 2}).json()["windows"][1]

    assert (window["unpaid"], window["savings"], window["remaining"]) == ("140.00", "100.00", "860.00")
    transfer = next(item for item in window["bills"] if item["bill_id"] == goal["bill_id"])
    assert transfer["savings_goal_id"] == goal["id"]


def test_a_savings_transfer_bill_cannot_pay_a_debt(household):
    goal = created(add_goal(household))

    response = household.post(
        "/api/debts",
        json={"name": "Visa", "kind": "credit_card", "apr": "20", "balance": "100", "balance_as_of": "2026-11-30", "bill_id": goal["bill_id"]},
    )

    assert response.status_code == 422
    assert "savings" in response.json()["detail"]


def test_balance_dates_cannot_be_in_the_future_and_unknown_goals_are_404(household):
    assert add_goal(household, as_of="2026-12-05").status_code == 422
    assert household.patch("/api/savings/999", json={"name": "x"}).status_code == 404
    assert household.post("/api/savings/999/balances", json={"amount": "1", "as_of_date": "2026-11-30"}).status_code == 404


class TestFollowingPaydayChanges:
    def bill(self, client, goal) -> dict:
        return client.get(f"/api/bills/{goal['bill_id']}").json()

    def test_moving_payday_to_another_weekday_moves_transfers_to_the_next_new_payday(self, household):
        goal = created(add_goal(household))

        household.put("/api/settings", json={"budget_anchor_payday": "2026-11-26", "budget_weeks_per_period": 1})

        bill = self.bill(household, goal)
        assert (bill["anchor_date"], bill["interval_count"], bill["next_due_date"]) == ("2026-12-03", 1, "2026-12-03")

    def test_going_to_every_two_weeks_keeps_the_first_date_when_it_is_still_a_payday(self, household):
        goal = created(add_goal(household))

        household.put("/api/settings", json={"budget_anchor_payday": "2026-12-04", "budget_weeks_per_period": 2})

        bill = self.bill(household, goal)
        assert (bill["anchor_date"], bill["interval_count"]) == ("2026-12-04", 2)
        assert goal_status(household, goal["id"])["per_month"] == "216.67"

    def test_going_to_every_two_weeks_on_the_other_week_moves_to_the_next_payday(self, household):
        goal = created(add_goal(household))

        household.put("/api/settings", json={"budget_anchor_payday": "2026-11-27", "budget_weeks_per_period": 2})

        assert (self.bill(household, goal)["anchor_date"], self.bill(household, goal)["interval_count"]) == ("2026-12-11", 2)

    def test_saving_the_same_schedule_changes_nothing(self, household):
        goal = created(add_goal(household))

        household.put("/api/settings", json={"budget_anchor_payday": "2026-12-11", "budget_weeks_per_period": 1})

        assert self.bill(household, goal)["anchor_date"] == "2026-12-04"

    def test_transfers_already_moved_still_count_after_the_payday_changes(self, household):
        goal = created(add_goal(household))
        mark(household, goal["bill_id"], "2026-12-04")

        household.put("/api/settings", json={"budget_anchor_payday": "2026-11-26", "budget_weeks_per_period": 1})

        assert goal_status(household, goal["id"])["current_balance"] == "1100.00"

    def test_archived_goals_follow_too_so_restoring_them_is_right(self, household):
        goal = created(add_goal(household))
        household.patch(f"/api/savings/{goal['id']}", json={"is_active": False})

        household.put("/api/settings", json={"budget_anchor_payday": "2026-11-26", "budget_weeks_per_period": 1})

        assert self.bill(household, goal)["anchor_date"] == "2026-12-03"

    def test_ordinary_bills_are_left_alone(self, household):
        rent = household.post(
            "/api/bills", json={"name": "Rent", "amount": "1000.00", "frequency": "months", "anchor_date": "2026-12-01"}
        ).json()

        household.put("/api/settings", json={"budget_anchor_payday": "2026-11-26", "budget_weeks_per_period": 2})

        assert household.get(f"/api/bills/{rent['id']}").json()["anchor_date"] == "2026-12-01"


class TestTransferScheduleIsLocked:
    def test_its_schedule_cannot_be_edited_on_the_bill(self, household):
        goal = created(add_goal(household))

        for change in ({"frequency": "months"}, {"interval_count": 2}, {"anchor_date": "2026-12-11"}, {"until_date": "2027-01-01"}):
            response = household.patch(f"/api/bills/{goal['bill_id']}", json=change)
            assert response.status_code == 422, change
            assert "follows your payday" in response.json()["detail"]

    def test_its_amount_can_change_and_an_unchanged_schedule_can_be_sent_back(self, household):
        goal = created(add_goal(household))
        bill = household.get(f"/api/bills/{goal['bill_id']}").json()

        response = household.patch(
            f"/api/bills/{goal['bill_id']}",
            json={"amount": "125.00", "frequency": bill["frequency"], "interval_count": bill["interval_count"],
                  "anchor_date": bill["anchor_date"], "until_date": bill["until_date"]},
        )

        assert response.status_code == 200, response.text
        assert goal_status(household, goal["id"])["per_payday"] == "125.00"
