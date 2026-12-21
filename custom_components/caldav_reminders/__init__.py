"""CalDAV-Erinnerungen: the reminders (VALARM) of CalDAV events, which the core CalDAV integration drops."""

from __future__ import annotations

from homeassistant.config_entries import ConfigEntry
from homeassistant.const import Platform
from homeassistant.core import HomeAssistant

from .coordinator import ReminderCoordinator

PLATFORMS = [Platform.SENSOR]

type ReminderConfigEntry = ConfigEntry[ReminderCoordinator]


async def async_setup_entry(hass: HomeAssistant, entry: ReminderConfigEntry) -> bool:
    coordinator = ReminderCoordinator(hass, entry)
    entry.async_on_unload(coordinator.async_cancel_timers)
    await coordinator.async_config_entry_first_refresh()
    entry.runtime_data = coordinator
    await hass.config_entries.async_forward_entry_setups(entry, PLATFORMS)
    return True


async def async_unload_entry(hass: HomeAssistant, entry: ReminderConfigEntry) -> bool:
    return await hass.config_entries.async_unload_platforms(entry, PLATFORMS)
