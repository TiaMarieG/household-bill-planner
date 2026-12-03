import pytest
from sqlalchemy import text

FRIDAY = "2026-11-27"


def person(name, anchor, weeks=1, active=True) -> dict:
    return {"name": name, "anchor": anchor, "weeks": weeks, "active": active}


@pytest.mark.parametrize(
    ("budget_payday", "budget_weeks", "people", "expected"),
    [
        (FRIDAY, 1, [person("Alex", "2026-10-02")], "Alex"),
        ("2026-12-11", 2, [person("Alex", FRIDAY), person("Sam", "2026-11-13", weeks=2)], "Sam"),
        ("2026-12-04", 2, [person("Sam", "2026-11-13", weeks=2)], None),
        (FRIDAY, 1, [person("Alex", FRIDAY, active=False)], None),
        ("2026-12-01", 1, [person("Alex", FRIDAY)], None),
    ],
    ids=["same weekday", "same two-week cycle", "other week of the cycle", "archived", "no one paid that day"],
)
def test_upgrading_follows_an_active_person_whose_paydays_match(
    db_engine, migrate_to, budget_payday, budget_weeks, people, expected
):
    migrate_to("0009")
    with db_engine.begin() as connection:
        for row in people:
            connection.execute(
                text(
                    "INSERT INTO earners (name, pay_type, hourly_rate, withholding_percent, anchor_payday,"
                    " weeks_per_period, is_active) VALUES (:name, 'hourly', 20, 18, :anchor, :weeks, :active)"
                ),
                row,
            )
        connection.execute(
            text("INSERT INTO household_settings (id, budget_anchor_payday, budget_weeks_per_period) VALUES (1, :day, :weeks)"),
            {"day": budget_payday, "weeks": budget_weeks},
        )

    migrate_to("head")

    with db_engine.begin() as connection:
        followed = connection.execute(
            text(
                "SELECT earners.name FROM household_settings"
                " LEFT JOIN earners ON earners.id = household_settings.follows_earner_id"
            )
        ).scalar()
        connection.execute(text("DELETE FROM household_settings"))
        connection.execute(text("DELETE FROM earners"))
    assert followed == expected
