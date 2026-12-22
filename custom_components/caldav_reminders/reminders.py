"""Reminder extraction from iCalendar data. Pure Python, no Home Assistant imports."""

from __future__ import annotations

from dataclasses import dataclass
from datetime import date, datetime, time, timedelta, tzinfo

import icalendar
import recurring_ical_events


@dataclass(frozen=True, slots=True)
class Reminder:
    """One due time (VALARM trigger) of one event occurrence."""

    key: str
    summary: str
    location: str | None
    start: datetime
    end: datetime
    all_day: bool
    alarm: datetime

    def shown_until(self, zero_length: timedelta) -> datetime:
        """The end of the event; an event without a duration counts for zero_length."""
        return self.end if self.end > self.start else self.start + zero_length


def _as_local(value: date | datetime, tz: tzinfo) -> datetime:
    if isinstance(value, datetime):
        return value.replace(tzinfo=tz) if value.tzinfo is None else value.astimezone(tz)
    return datetime.combine(value, time.min, tz)


def reminders_from_ics(
    ics: str | bytes, start: datetime, end: datetime, tz: tzinfo
) -> list[Reminder]:
    """Return every reminder of the event occurrences that overlap [start, end).

    Events without a VALARM yield nothing. Cancelled occurrences and alarms that a
    client has acknowledged (dismissed) are skipped. Naive times (floating times,
    all-day dates) are taken as local time in tz.
    """
    calendar = icalendar.Calendar.from_ical(ics)
    result: list[Reminder] = []
    for event in recurring_ical_events.of(calendar).between(start, end):
        if str(event.get("STATUS", "")).upper() == "CANCELLED":
            continue
        alarms = event.alarms
        if not alarms.times:
            continue
        alarms.set_local_timezone(tz)
        ev_start = _as_local(event.start, tz)
        all_day = not isinstance(event.start, datetime)
        if event.get("DTEND") or event.get("DURATION"):
            ev_end = _as_local(event.end, tz)
        else:  # RFC 5545 3.6.1: a date without an end lasts that day, a time without an end has no duration
            ev_end = _as_local(event.start + timedelta(days=1), tz) if all_day else ev_start
        uid = str(event.get("UID", ""))
        for alarm_time in alarms.active:
            when = _as_local(alarm_time.trigger, tz)
            result.append(
                Reminder(
                    key=f"{uid}|{ev_start.isoformat()}|{when.isoformat()}",
                    summary=str(event.get("SUMMARY", "")).strip() or "Termin",
                    location=str(event.get("LOCATION", "")).strip() or None,
                    start=ev_start,
                    end=ev_end,
                    all_day=all_day,
                    alarm=when,
                )
            )
    return result
