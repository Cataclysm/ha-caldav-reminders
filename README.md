# CalDAV-Erinnerungen

Home Assistant's core CalDAV integration ignores the reminders (VALARM) of events. This integration reads them.

- Reuses the connection of every loaded CalDAV integration entry: no extra credentials.
- Reads events from 14 days back to 14 days ahead every 5 minutes and expands recurrences
  (`recurring_ical_events`); due times come from `icalendar`'s alarm computation
  (relative, `RELATED=END`, absolute triggers, `REPEAT`). Alarms acknowledged by a client are skipped.
- Events without a reminder produce nothing.

## Entities and events

- `sensor.kalender_erinnerungen` — state: number of reminders that are due and whose event has not ended.
  Attributes `reminders` (due) and `upcoming` (due within 24 h), each item:
  `summary, location, start, end, all_day, alarm, calendar` (ISO times, calendar = entity id).
- Event `caldav_reminder` fired at each due time with the same fields.

## Install

Marketplace → custom repository `cataclysm/ha-caldav-reminders` (integration), download, restart,
then Settings → Devices & services → Add integration → CalDAV-Erinnerungen.

## Tests

`pip install icalendar recurring-ical-events pytest && pytest tests`
