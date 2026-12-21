"""Config flow: one entry, nothing to enter. It reads every CalDAV integration entry."""

from typing import Any

from homeassistant.config_entries import ConfigFlow, ConfigFlowResult

from .const import DOMAIN


class CaldavRemindersConfigFlow(ConfigFlow, domain=DOMAIN):
    """Handle the setup."""

    VERSION = 1

    async def async_step_user(self, user_input: dict[str, Any] | None = None) -> ConfigFlowResult:
        if not self.hass.config_entries.async_loaded_entries("caldav"):
            return self.async_abort(reason="no_caldav")
        if user_input is not None:
            return self.async_create_entry(title="CalDAV-Erinnerungen", data={})
        return self.async_show_form(step_id="user")
