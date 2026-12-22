from datetime import datetime, timedelta
from pathlib import Path
import sys
from zoneinfo import ZoneInfo

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "custom_components" / "caldav_reminders"))
from reminders import reminders_from_ics  # noqa: E402

TZ = ZoneInfo("Europe/Berlin")
HEAD = "BEGIN:VCALENDAR\r\nVERSION:2.0\r\nPRODID:test\r\n"
TAIL = "END:VCALENDAR\r\n"


def ev(body: str) -> str:
    return HEAD + "BEGIN:VEVENT\r\nDTSTAMP:20261201T000000Z\r\n" + body + "END:VEVENT\r\n" + TAIL


def alarm(trigger: str, extra: str = "") -> str:
    return f"BEGIN:VALARM\r\nACTION:DISPLAY\r\nDESCRIPTION:x\r\nTRIGGER{trigger}\r\n{extra}END:VALARM\r\n"


def run(ics: str):
    return reminders_from_ics(ics, datetime(2026, 12, 21, tzinfo=TZ), datetime(2027, 1, 1, tzinfo=TZ), TZ)


def test_no_alarm_no_reminder():
    assert run(ev("UID:a\r\nDTSTART;TZID=Europe/Berlin:20261222T100000\r\nSUMMARY:Ohne\r\n")) == []


def test_relative_alarm_before_start():
    (r,) = run(ev("UID:a\r\nDTSTART;TZID=Europe/Berlin:20261222T100000\r\nDTEND;TZID=Europe/Berlin:20261222T110000\r\n"
                  "SUMMARY:Zahnarzt\r\nLOCATION:Praxis\r\n" + alarm(":-PT15M")))
    assert r.alarm == datetime(2026, 12, 22, 9, 45, tzinfo=TZ)
    assert (r.summary, r.location, r.all_day) == ("Zahnarzt", "Praxis", False)
    assert r.end == datetime(2026, 12, 22, 11, tzinfo=TZ)


def test_related_end_and_absolute_trigger():
    rs = run(ev("UID:a\r\nDTSTART;TZID=Europe/Berlin:20261222T100000\r\nDTEND;TZID=Europe/Berlin:20261222T110000\r\nSUMMARY:X\r\n"
                + alarm(";RELATED=END:-PT5M") + alarm(";VALUE=DATE-TIME:20261221T180000Z")))
    assert sorted(r.alarm for r in rs) == [datetime(2026, 12, 21, 19, tzinfo=TZ), datetime(2026, 12, 22, 10, 55, tzinfo=TZ)]


def test_recurring_event_gets_one_reminder_per_occurrence():
    rs = run(ev("UID:a\r\nDTSTART;TZID=Europe/Berlin:20261222T100000\r\nRRULE:FREQ=DAILY;COUNT=3\r\nSUMMARY:X\r\n" + alarm(":-PT1H")))
    assert [r.alarm.day for r in rs] == [22, 23, 24]
    assert len({r.key for r in rs}) == 3


def test_all_day_event_uses_local_midnight():
    (r,) = run(ev("UID:a\r\nDTSTART;VALUE=DATE:20261223\r\nDTEND;VALUE=DATE:20261224\r\nSUMMARY:Ganztag\r\n" + alarm(":-PT6H")))
    assert r.all_day and r.start == datetime(2026, 12, 23, tzinfo=TZ)
    assert r.alarm == datetime(2026, 12, 22, 18, tzinfo=TZ)


def test_cancelled_and_acknowledged_are_skipped():
    assert run(ev("UID:a\r\nDTSTART;TZID=Europe/Berlin:20261222T100000\r\nSTATUS:CANCELLED\r\nSUMMARY:X\r\n" + alarm(":-PT15M"))) == []
    assert run(ev("UID:a\r\nDTSTART;TZID=Europe/Berlin:20261222T100000\r\nSUMMARY:X\r\n"
                  + alarm(":-PT15M", "ACKNOWLEDGED:20261222T085000Z\r\n"))) == []


def test_event_without_end():
    (r,) = run(ev("UID:a\r\nDTSTART;VALUE=DATE:20261223\r\nSUMMARY:X\r\n" + alarm(":-PT6H")))
    assert r.end == datetime(2026, 12, 24, tzinfo=TZ)  # a date without an end lasts that day
    (r,) = run(ev("UID:a\r\nDTSTART;TZID=Europe/Berlin:20261222T100000\r\nSUMMARY:X\r\n" + alarm(":PT0S")))
    assert r.end == r.start and r.shown_until(timedelta(minutes=15)) == datetime(2026, 12, 22, 10, 15, tzinfo=TZ)
