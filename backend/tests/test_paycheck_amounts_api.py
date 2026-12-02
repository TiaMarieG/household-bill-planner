from datetime import date

from sqlalchemy import func, select

from app.models import PaycheckAmount

ALEX = {
    "name": "Alex",
    "pay_type": "hourly",
    "hourly_rate": "20.00",
    "withholding_percent": "20.00",
    "anchor_payday": "2026-11-06",
}


def setup(client) -> dict:
    client.put("/api/settings", json={"budget_anchor_payday": "2026-11-06", "budget_weeks_per_period": 1})
    client.post("/api/balances", json={"amount": "100.00", "as_of_date": "2026-11-07"})
    return client.post("/api/earners", json=ALEX).json()


def paycheck(client, payday) -> dict:
    windows = client.get("/api/summary", params={"windows": 4}).json()["windows"]
    return next(p for w in windows for p in w["paychecks"] if p["payday"] == payday)


def window_for(client, payday) -> dict:
    windows = client.get("/api/summary", params={"windows": 4}).json()["windows"]
    return next(w for w in windows if w["start"] <= payday <= w["end"])


def stored(db_session) -> int:
    return db_session.scalar(select(func.count()).select_from(PaycheckAmount))


def test_an_expected_amount_replaces_the_calculated_one(client):
    alex = setup(client)

    response = client.put(f"/api/earners/{alex['id']}/paychecks/2026-11-13", json={"net": "900.00"})

    assert response.status_code == 200
    assert response.json() == {"earner_id": alex["id"], "payday": "2026-11-13", "net": "900.00"}
    check = paycheck(client, "2026-11-13")
    assert (check["net"], check["calculated_net"], check["net_overridden"]) == ("900.00", "640.00", True)
    assert window_for(client, "2026-11-13")["incoming"] == "900.00"
    assert paycheck(client, "2026-11-20")["net_overridden"] is False


def test_the_amount_wins_over_entered_hours_but_both_are_kept(client):
    alex = setup(client)
    client.put(f"/api/earners/{alex['id']}/hours/2026-11-01", json={"hours": "45"})
    client.put(f"/api/earners/{alex['id']}/paychecks/2026-11-13", json={"net": "700.00"})

    check = paycheck(client, "2026-11-13")

    assert (check["net"], check["calculated_net"]) == ("700.00", "760.00")
    assert check["weeks"][0]["hours"] == "45.00"


def test_clearing_goes_back_to_the_calculation(client, db_session):
    alex = setup(client)
    client.put(f"/api/earners/{alex['id']}/paychecks/2026-11-13", json={"net": "900.00"})

    assert client.delete(f"/api/earners/{alex['id']}/paychecks/2026-11-13").status_code == 204

    assert paycheck(client, "2026-11-13")["net"] == "640.00"
    assert stored(db_session) == 0


def test_zero_is_allowed_for_a_week_with_no_pay(client):
    alex = setup(client)

    assert client.put(f"/api/earners/{alex['id']}/paychecks/2026-11-13", json={"net": "0"}).status_code == 200
    assert paycheck(client, "2026-11-13")["net"] == "0.00"


def test_negative_amounts_and_extra_decimals_are_rejected(client):
    alex = setup(client)

    for net in ("-5.00", "10.001"):
        assert client.put(f"/api/earners/{alex['id']}/paychecks/2026-11-13", json={"net": net}).status_code == 422


def test_only_real_paydays_can_have_an_amount(client):
    alex = setup(client)

    response = client.put(f"/api/earners/{alex['id']}/paychecks/2026-11-12", json={"net": "900.00"})

    assert response.status_code == 422
    assert response.json() == {"detail": "2026-11-12 is not a payday for Alex"}


def test_unknown_person_is_not_found(client):
    setup(client)

    assert client.put("/api/earners/999/paychecks/2026-11-13", json={"net": "1.00"}).status_code == 404
    assert client.delete("/api/earners/999/paychecks/2026-11-13").status_code == 404


def test_a_schedule_change_drops_amounts_for_paydays_that_no_longer_exist(client, db_session):
    alex = setup(client)
    client.put(f"/api/earners/{alex['id']}/paychecks/2026-11-13", json={"net": "900.00"})
    client.put(f"/api/earners/{alex['id']}/paychecks/2026-11-20", json={"net": "950.00"})

    response = client.patch(f"/api/earners/{alex['id']}", json={"weeks_per_period": 2})

    assert response.status_code == 200
    assert db_session.scalars(select(PaycheckAmount.payday)).all() == [date(2026, 11, 20)]


def test_deleting_a_person_deletes_their_amounts(client, db_session):
    alex = setup(client)
    client.put(f"/api/earners/{alex['id']}/paychecks/2026-11-13", json={"net": "900.00"})

    client.delete(f"/api/earners/{alex['id']}")

    assert stored(db_session) == 0
