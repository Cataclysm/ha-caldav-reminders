"""Reminder extraction from iCalendar data. Pure Python, no Home Assistant imports."""

from __future__ import annotations

from dataclasses import dataclass
from datetime import date, datetime, time, tzinfo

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
        ev_end = _as_local(event.end, tz) if event.get("DTEND") or event.get("DURATION") else ev_start
        all_day = not isinstance(event.start, datetime)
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
