"""CalDAV Reminders: the reminders (VALARM) of CalDAV events, which the core CalDAV integration drops."""

from __future__ import annotations

from homeassistant.config_entries import ConfigEntry
from homeassistant.const import Platform
from homeassistant.core import HomeAssistant
from homeassistant.helpers import config_validation as cv
from homeassistant.helpers.typing import ConfigType

from .card import async_add_resource, async_remove_resource, async_serve_card
from .const import DOMAIN
from .coordinator import ReminderCoordinator

PLATFORMS = [Platform.SENSOR]
CONFIG_SCHEMA = cv.config_entry_only_config_schema(DOMAIN)

type ReminderConfigEntry = ConfigEntry[ReminderCoordinator]


async def async_setup(hass: HomeAssistant, config: ConfigType) -> bool:
    await async_serve_card(hass)
    return True


async def async_setup_entry(hass: HomeAssistant, entry: ReminderConfigEntry) -> bool:
    coordinator = ReminderCoordinator(hass, entry)
    entry.async_on_unload(coordinator.async_cancel_timers)
    await coordinator.async_config_entry_first_refresh()
    entry.runtime_data = coordinator
    await hass.config_entries.async_forward_entry_setups(entry, PLATFORMS)
    await async_add_resource(hass)
    return True


async def async_unload_entry(hass: HomeAssistant, entry: ReminderConfigEntry) -> bool:
    return await hass.config_entries.async_unload_platforms(entry, PLATFORMS)


async def async_remove_entry(hass: HomeAssistant, entry: ReminderConfigEntry) -> None:
    await async_remove_resource(hass)
