import pytest


def test_settings_404_until_saved(client):
    assert client.get("/api/settings").status_code == 404


def test_save_and_replace_settings(client):
    first = client.put(
        "/api/settings", json={"budget_anchor_payday": "2026-11-06", "budget_weeks_per_period": 1}
    )
    second = client.put(
        "/api/settings", json={"budget_anchor_payday": "2026-11-13", "budget_weeks_per_period": 2}
    )

    assert first.status_code == 200
    assert second.json() == {"budget_anchor_payday": "2026-11-13", "budget_weeks_per_period": 2, "follows_earner_id": None}
    assert client.get("/api/settings").json() == second.json()


@pytest.mark.parametrize("weeks", [0, 5])
def test_settings_reject_invalid_period(client, weeks):
    response = client.put(
        "/api/settings", json={"budget_anchor_payday": "2026-11-06", "budget_weeks_per_period": weeks}
    )

    assert response.status_code == 422


def test_settings_need_a_person_or_a_payday(client):
    assert client.put("/api/settings", json={"budget_weeks_per_period": 1}).status_code == 422


WEEKLY_FRIDAY = {
    "name": "Alex",
    "pay_type": "hourly",
    "hourly_rate": "20.00",
    "withholding_percent": "18",
    "anchor_payday": "2026-11-27",
}
EVERY_OTHER_THURSDAY = WEEKLY_FRIDAY | {"name": "Sam", "anchor_payday": "2026-12-03", "weeks_per_period": 2}


def add_person(client, payload) -> dict:
    response = client.post("/api/earners", json=payload)
    assert response.status_code == 201, response.text
    return response.json()


def settings(client) -> dict:
    return client.get("/api/settings").json()


def add_goal(client, per_payday="100.00") -> dict:
    response = client.post(
        "/api/savings",
        json={"name": "Emergency fund", "per_payday": per_payday, "balance": "0", "balance_as_of": "2026-11-30"},
    )
    assert response.status_code == 201, response.text
    return response.json()


def transfer(client, goal) -> dict:
    return client.get(f"/api/bills/{goal['bill_id']}").json()


class TestWeeksFollowAPerson:
    def test_the_first_person_added_starts_the_weeks_on_their_payday(self, client):
        alex = add_person(client, WEEKLY_FRIDAY)

        assert settings(client) == {
            "budget_anchor_payday": "2026-11-27",
            "budget_weeks_per_period": 1,
            "follows_earner_id": alex["id"],
        }

    def test_a_second_person_does_not_change_the_weeks(self, client):
        alex = add_person(client, WEEKLY_FRIDAY)
        add_person(client, EVERY_OTHER_THURSDAY)

        assert settings(client)["follows_earner_id"] == alex["id"]

    def test_following_a_person_copies_their_payday(self, client):
        add_person(client, WEEKLY_FRIDAY)
        sam = add_person(client, EVERY_OTHER_THURSDAY)

        response = client.put("/api/settings", json={"follows_earner_id": sam["id"]})

        assert response.status_code == 200, response.text
        assert response.json() == {
            "budget_anchor_payday": "2026-12-03",
            "budget_weeks_per_period": 2,
            "follows_earner_id": sam["id"],
        }

    def test_when_the_followed_person_changes_payday_the_weeks_and_transfers_follow(self, client):
        alex = add_person(client, WEEKLY_FRIDAY)
        goal = add_goal(client)

        client.patch(f"/api/earners/{alex['id']}", json={"anchor_payday": "2026-12-03"})

        assert settings(client)["budget_anchor_payday"] == "2026-12-03"
        assert transfer(client, goal)["anchor_date"] == "2026-12-03"

    def test_changes_to_someone_else_leave_the_weeks_alone(self, client):
        add_person(client, WEEKLY_FRIDAY)
        sam = add_person(client, EVERY_OTHER_THURSDAY)

        client.patch(f"/api/earners/{sam['id']}", json={"weeks_per_period": 1})

        assert settings(client)["budget_anchor_payday"] == "2026-11-27"

    def test_your_own_payday_stops_following(self, client):
        add_person(client, WEEKLY_FRIDAY)

        client.put("/api/settings", json={"budget_anchor_payday": "2026-12-01", "budget_weeks_per_period": 1})

        assert settings(client)["follows_earner_id"] is None

    def test_archiving_the_followed_person_keeps_the_weeks_but_stops_following(self, client):
        alex = add_person(client, WEEKLY_FRIDAY)

        client.patch(f"/api/earners/{alex['id']}", json={"is_active": False})

        assert settings(client) == {
            "budget_anchor_payday": "2026-11-27",
            "budget_weeks_per_period": 1,
            "follows_earner_id": None,
        }

    def test_deleting_the_followed_person_keeps_the_weeks_but_stops_following(self, client, db_session):
        alex = add_person(client, WEEKLY_FRIDAY)

        assert client.delete(f"/api/earners/{alex['id']}").status_code == 204
        db_session.expire_all()

        assert settings(client)["follows_earner_id"] is None
        assert settings(client)["budget_anchor_payday"] == "2026-11-27"

    def test_an_archived_or_unknown_person_cannot_be_followed(self, client):
        add_person(client, WEEKLY_FRIDAY)
        sam = add_person(client, EVERY_OTHER_THURSDAY)
        client.patch(f"/api/earners/{sam['id']}", json={"is_active": False})

        assert client.put("/api/settings", json={"follows_earner_id": sam["id"]}).status_code == 422
        assert client.put("/api/settings", json={"follows_earner_id": 999999}).status_code == 404


class TestSavingsWhenPaydaysChangeSpacing:
    def test_by_default_each_transfer_keeps_its_amount(self, client):
        add_person(client, WEEKLY_FRIDAY)
        sam = add_person(client, EVERY_OTHER_THURSDAY)
        goal = add_goal(client)

        client.put("/api/settings", json={"follows_earner_id": sam["id"]})

        assert (transfer(client, goal)["amount"], transfer(client, goal)["interval_count"]) == ("100.00", 2)

    def test_keeping_the_monthly_amount_doubles_transfers_that_come_half_as_often(self, client):
        add_person(client, WEEKLY_FRIDAY)
        sam = add_person(client, EVERY_OTHER_THURSDAY)
        goal = add_goal(client, per_payday="50.01")

        client.put("/api/settings", params={"savings_amounts": "per_month"}, json={"follows_earner_id": sam["id"]})

        assert transfer(client, goal)["amount"] == "100.02"

    def test_keeping_the_monthly_amount_halves_transfers_that_come_twice_as_often(self, client):
        add_person(client, EVERY_OTHER_THURSDAY)
        goal = add_goal(client, per_payday="100.01")

        client.put(
            "/api/settings",
            params={"savings_amounts": "per_month"},
            json={"budget_anchor_payday": "2026-12-03", "budget_weeks_per_period": 1},
        )

        assert transfer(client, goal)["amount"] == "50.01"

    def test_the_same_spacing_never_rescales(self, client):
        add_person(client, WEEKLY_FRIDAY)
        goal = add_goal(client)

        client.put(
            "/api/settings",
            params={"savings_amounts": "per_month"},
            json={"budget_anchor_payday": "2026-12-01", "budget_weeks_per_period": 1},
        )

        assert transfer(client, goal)["amount"] == "100.00"

    def test_the_followed_person_changing_spacing_can_keep_the_monthly_amount(self, client):
        alex = add_person(client, WEEKLY_FRIDAY)
        goal = add_goal(client)

        response = client.patch(
            f"/api/earners/{alex['id']}", params={"savings_amounts": "per_month"}, json={"weeks_per_period": 2}
        )

        assert response.status_code == 200, response.text
        assert (transfer(client, goal)["amount"], transfer(client, goal)["interval_count"]) == ("200.00", 2)
