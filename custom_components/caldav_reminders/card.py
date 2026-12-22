"""Serves the dashboard card and adds it to the dashboard resources."""

from __future__ import annotations

import logging
from pathlib import Path

from homeassistant.components.frontend import add_extra_js_url
from homeassistant.components.http import StaticPathConfig
from homeassistant.components.lovelace.const import LOVELACE_DATA
from homeassistant.components.lovelace.resources import ResourceStorageCollection
from homeassistant.core import HomeAssistant
from homeassistant.loader import async_get_integration

from .const import DOMAIN

_LOGGER = logging.getLogger(__name__)

CARD_FILE = "caldav-reminders-card.js"
CARD_URL = f"/{DOMAIN}/{CARD_FILE}"


async def async_serve_card(hass: HomeAssistant) -> None:
    """Make the file available. Once per start: a path can't be taken back."""
    path = str(Path(__file__).parent / "www" / CARD_FILE)
    await hass.http.async_register_static_paths([StaticPathConfig(CARD_URL, path, True)])


def _storage(hass: HomeAssistant) -> ResourceStorageCollection | None:
    """The resources managed in the UI, or None when they come from YAML."""
    data = hass.data.get(LOVELACE_DATA)
    resources = data.resources if data else None
    return resources if isinstance(resources, ResourceStorageCollection) else None


def _is_card(url: str) -> bool:
    return url.split("?", 1)[0] == CARD_URL


async def async_add_resource(hass: HomeAssistant) -> None:
    """Add the card to the dashboard resources, or move the entry to this version."""
    version = (await async_get_integration(hass, DOMAIN)).version
    url = f"{CARD_URL}?v={version}"
    if (resources := _storage(hass)) is None:
        # YAML resources are the user's file: load the card with the frontend instead
        add_extra_js_url(hass, url)
        return
    await resources.async_get_info()  # loads the collection
    own = [item for item in resources.async_items() if _is_card(item["url"])]
    if not own:
        await resources.async_create_item({"res_type": "module", "url": url})
    elif own[0]["url"] != url:
        await resources.async_update_item(own[0]["id"], {"url": url})


async def async_remove_resource(hass: HomeAssistant) -> None:
    """Take the card out of the dashboard resources."""
    if (resources := _storage(hass)) is None:
        return
    await resources.async_get_info()
    for item in list(resources.async_items()):
        if _is_card(item["url"]):
            await resources.async_delete_item(item["id"])
