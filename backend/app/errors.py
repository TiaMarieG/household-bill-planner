from datetime import date, timedelta

MAX_DAYS_AHEAD = 1


class NotFound(Exception):
    """A record that doesn't exist; the API answers 404 with "<what> <id> not found"."""

    what = "Record"

    def __init__(self, item_id: object):
        super().__init__(f"{self.what} {item_id} not found")


class Invalid(Exception):
    """A change that can't be made; the API answers 422 with the message."""


def check_not_future(day: date, today: date, message: str = "The date cannot be in the future") -> None:
    """Refuse a date after tomorrow; a day of slack allows for time zones."""
    if day > today + timedelta(days=MAX_DAYS_AHEAD):
        raise Invalid(message)
