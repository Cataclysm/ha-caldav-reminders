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

from .const import DOMAIN, EVENT_HORIZON, EVENT_REMINDER, UPDATE_INTERVAL, ZERO_LENGTH_SHOWN
from .reminders import Reminder, reminders_from_ics

_LOGGER = logging.getLogger(__name__)


class CalendarReminder:
    """A reminder plus the calendar it was read from: its entity id and (CalDAV entry id, calendar id)."""

    __slots__ = ("calendar", "reminder", "source")

    def __init__(self, reminder: Reminder, calendar: str | None, source: tuple[str, str]) -> None:
        self.reminder = reminder
        self.calendar = calendar
        self.source = source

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
        self._pending: dict[str, CalendarReminder] = {}

    async def _async_update_data(self) -> list[CalendarReminder]:
        now = dt_util.now()
        start, end = now - EVENT_HORIZON, now + EVENT_HORIZON
        tz = dt_util.get_default_time_zone()
        registry = er.async_get(self.hass)
        found: list[CalendarReminder] = []
        read = False
        # Sources that can't be read right now keep the reminders of the last poll, so none is missed.
        entries = self.hass.config_entries.async_loaded_entries("caldav")
        loaded = {e.entry_id for e in entries}
        away = {e.entry_id for e in self.hass.config_entries.async_entries("caldav") if e.entry_id not in loaded and not e.disabled_by}
        failed: set[tuple[str, str]] = set()
        for caldav_entry in entries:
            for cal in getattr(caldav_entry.runtime_data, "calendars", []):
                if "VEVENT" not in cal.components:
                    continue
                source = (caldav_entry.entry_id, str(cal.calendar.id))
                entity_id = registry.async_get_entity_id(
                    "calendar", "caldav", f"{caldav_entry.entry_id}-{cal.calendar.id}"
                )
                try:
                    blobs = await self.hass.async_add_executor_job(_fetch, cal.calendar, start, end)
                except Exception as err:  # noqa: BLE001 - caldav raises requests and DAV errors alike
                    failed.add(source)
                    _LOGGER.warning("Reading calendar %s failed: %s", cal.name, err)
                    continue
                read = True
                for blob in blobs:
                    try:
                        rems = reminders_from_ics(blob, start, end, tz)
                    except Exception as err:  # noqa: BLE001 - one broken object must not hide the rest
                        _LOGGER.warning("Skipped an unreadable event in %s: %s", cal.name, err)
                        continue
                    found.extend(CalendarReminder(r, entity_id, source) for r in rems)
        if not read and (failed or away):
            raise UpdateFailed("No CalDAV calendar could be read")
        found.extend(c for c in self.data or [] if c.source in failed or c.source[0] in away)
        found = [c for c in found if c.reminder.shown_until(ZERO_LENGTH_SHOWN) > now or c.reminder.alarm > now]
        found.sort(key=lambda c: (c.reminder.alarm, c.reminder.start))
        self._schedule(found)
        return found

    @callback
    def _schedule(self, reminders: list[CalendarReminder]) -> None:
        """One timer per pending reminder; timers of reminders that are gone or moved are cancelled."""
        now = dt_util.now()  # reading the calendars took a while: reminders due in the meantime have fired
        overdue = {c.reminder.key: c for c in reminders if c.reminder.alarm <= now and c.reminder.key in self._timers}
        # the timers look their reminder up when they fire: its title or place may have changed since
        self._pending = {c.reminder.key: c for c in reminders if c.reminder.alarm > now}
        for key in list(self._timers):
            if key not in self._pending:
                self._timers.pop(key)()
        for item in overdue.values():  # due this very moment, its timer had not run yet
            self.hass.bus.async_fire(EVENT_REMINDER, item.as_dict())
        for key, item in self._pending.items():
            if key not in self._timers:
                self._timers[key] = async_track_point_in_time(self.hass, self._fire_factory(key), item.reminder.alarm)

    def _fire_factory(self, key: str) -> Callable[[datetime], None]:
        @callback
        def _fire(_: datetime) -> None:
            self._timers.pop(key, None)
            self.hass.bus.async_fire(EVENT_REMINDER, self._pending[key].as_dict())
            self.async_update_listeners()

        return _fire

    @callback
    def async_cancel_timers(self) -> None:
        for cancel in self._timers.values():
            cancel()
        self._timers.clear()
