"""Sensor: number of reminders that are due and whose event has not ended."""

from __future__ import annotations

from typing import Any

from homeassistant.components.sensor import SensorEntity
from homeassistant.core import HomeAssistant
from homeassistant.helpers.entity_platform import AddConfigEntryEntitiesCallback
from homeassistant.helpers.update_coordinator import CoordinatorEntity
from homeassistant.util import dt as dt_util

from . import ReminderConfigEntry
from .const import UPCOMING_WINDOW
from .coordinator import ReminderCoordinator


async def async_setup_entry(
    hass: HomeAssistant, entry: ReminderConfigEntry, async_add_entities: AddConfigEntryEntitiesCallback
) -> None:
    async_add_entities([ReminderSensor(entry.runtime_data)])


class ReminderSensor(CoordinatorEntity[ReminderCoordinator], SensorEntity):
    """State: count of due reminders. Attributes: the due ones and the pending ones of the next 24 h."""

    _attr_has_entity_name = True
    _attr_translation_key = "reminders"
    _attr_icon = "mdi:calendar-clock"
    _attr_native_unit_of_measurement = None
    _unrecorded_attributes = frozenset({"reminders", "upcoming"})

    def __init__(self, coordinator: ReminderCoordinator) -> None:
        super().__init__(coordinator)
        self._attr_unique_id = f"{coordinator.config_entry.entry_id}-reminders"

    def _split(self) -> tuple[list[dict[str, Any]], list[dict[str, Any]]]:
        now = dt_util.now()
        due: dict[str, dict[str, Any]] = {}
        upcoming: list[dict[str, Any]] = []
        for item in self.coordinator.data or []:
            r = item.reminder
            if r.alarm <= now < r.end or (r.alarm <= now and r.end <= r.start and now < r.start + UPCOMING_WINDOW):
                # several alarms of one occurrence: show the occurrence once, with its latest due alarm
                due[f"{r.key.rsplit('|', 1)[0]}"] = item.as_dict()
            elif now < r.alarm <= now + UPCOMING_WINDOW:
                upcoming.append(item.as_dict())
        return sorted(due.values(), key=lambda d: d["start"]), upcoming

    @property
    def native_value(self) -> int:
        return len(self._split()[0])

    @property
    def extra_state_attributes(self) -> dict[str, Any]:
        due, upcoming = self._split()
        return {"reminders": due, "upcoming": upcoming}
