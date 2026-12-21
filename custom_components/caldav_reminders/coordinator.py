"""Polls the CalDAV calendars, keeps the reminders and fires an event when one is due."""

from __future__ import annotations

from collections.abc import Callable
from datetime import datetime
import logging
from typing import Any

from homeassistant.config_entries import ConfigEntry
from homeassistant.core import HomeAssistant, callback
from homeassistant.helpers import entity_registry as er
from homeassistant.helpers.event import async_track_point_in_time
from homeassistant.helpers.update_coordinator import DataUpdateCoordinator, UpdateFailed
from homeassistant.util import dt as dt_util

from .const import DOMAIN, EVENT_HORIZON, EVENT_REMINDER, UPDATE_INTERVAL
from .reminders import Reminder, reminders_from_ics

_LOGGER = logging.getLogger(__name__)


class CalendarReminder:
    """A reminder plus the calendar entity it belongs to."""

    __slots__ = ("calendar", "reminder")

    def __init__(self, reminder: Reminder, calendar: str | None) -> None:
        self.reminder = reminder
        self.calendar = calendar

    def as_dict(self) -> dict[str, Any]:
        r = self.reminder
        return {
            "summary": r.summary,
            "location": r.location,
            "start": r.start.isoformat(),
            "end": r.end.isoformat(),
            "all_day": r.all_day,
            "alarm": r.alarm.isoformat(),
            "calendar": self.calendar,
        }


def _fetch(calendar: Any, start: datetime, end: datetime) -> list[str]:
    """Blocking: the raw iCalendar data of every event object that overlaps [start, end)."""
    objects = calendar.search(start=start, end=end, event=True, expand=False)
    return [obj.data for obj in objects if obj.data]


class ReminderCoordinator(DataUpdateCoordinator[list[CalendarReminder]]):
    """Holds the reminders of all CalDAV calendars, sorted by due time."""

    config_entry: ConfigEntry

    def __init__(self, hass: HomeAssistant, entry: ConfigEntry) -> None:
        super().__init__(hass, _LOGGER, config_entry=entry, name=DOMAIN, update_interval=UPDATE_INTERVAL)
        self._timers: dict[str, Callable[[], None]] = {}

    async def _async_update_data(self) -> list[CalendarReminder]:
        now = dt_util.now()
        start, end = now - EVENT_HORIZON, now + EVENT_HORIZON
        tz = dt_util.get_default_time_zone()
        registry = er.async_get(self.hass)
        found: list[CalendarReminder] = []
        failures = 0
        entries = self.hass.config_entries.async_loaded_entries("caldav")
        for caldav_entry in entries:
            for cal in getattr(caldav_entry.runtime_data, "calendars", []):
                if "VEVENT" not in cal.components:
                    continue
                entity_id = registry.async_get_entity_id(
                    "calendar", "caldav", f"{caldav_entry.entry_id}-{cal.calendar.id}"
                )
                try:
                    blobs = await self.hass.async_add_executor_job(_fetch, cal.calendar, start, end)
                except Exception as err:  # noqa: BLE001 - caldav raises requests and DAV errors alike
                    failures += 1
                    _LOGGER.warning("Reading calendar %s failed: %s", cal.name, err)
                    continue
                for blob in blobs:
                    try:
                        rems = reminders_from_ics(blob, start, end, tz)
                    except Exception as err:  # noqa: BLE001 - one broken object must not hide the rest
                        _LOGGER.warning("Skipped an unreadable event in %s: %s", cal.name, err)
                        continue
                    found.extend(CalendarReminder(r, entity_id) for r in rems)
        if failures and not found and self.data is not None:
            raise UpdateFailed("No CalDAV calendar could be read")
        found = [c for c in found if c.reminder.end > now or c.reminder.alarm > now]
        found.sort(key=lambda c: (c.reminder.alarm, c.reminder.start))
        self._schedule(found, now)
        return found

    @callback
    def _schedule(self, reminders: list[CalendarReminder], now: datetime) -> None:
        """One timer per pending reminder; timers of reminders that are gone or moved are cancelled."""
        wanted = {c.reminder.key: c for c in reminders if c.reminder.alarm > now}
        for key in list(self._timers):
            if key not in wanted:
                self._timers.pop(key)()
        for key, item in wanted.items():
            if key not in self._timers:
                self._timers[key] = async_track_point_in_time(
                    self.hass, self._fire_factory(key, item), item.reminder.alarm
                )

    def _fire_factory(self, key: str, item: CalendarReminder) -> Callable[[datetime], None]:
        @callback
        def _fire(_: datetime) -> None:
            self._timers.pop(key, None)
            self.hass.bus.async_fire(EVENT_REMINDER, item.as_dict())
            self.async_update_listeners()

        return _fire

    @callback
    def async_cancel_timers(self) -> None:
        for cancel in self._timers.values():
            cancel()
        self._timers.clear()
