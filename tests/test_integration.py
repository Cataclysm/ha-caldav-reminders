"""The integration in a real Home Assistant: sensor, event, card resource."""

from datetime import datetime, timedelta, timezone
import json
from pathlib import Path
import re

from homeassistant.components.lovelace.const import LOVELACE_DATA
from homeassistant.config_entries import ConfigEntryState
from homeassistant.helpers import entity_registry as er
from homeassistant.setup import async_setup_component
from pytest_homeassistant_custom_component.common import async_capture_events, async_fire_time_changed

from tests.conftest import event

COMPONENT = Path(__file__).resolve().parents[1] / "custom_components" / "caldav_reminders"
CARD = "/caldav_reminders/caldav-reminders-card.js"
VERSION = json.loads((COMPONENT / "manifest.json").read_text())["version"]
NOW = datetime(2026, 12, 22, 9, 0, tzinfo=timezone.utc)


async def tick(hass, freezer, delta: timedelta) -> None:
    freezer.tick(delta)
    async_fire_time_changed(hass)
    await hass.async_block_till_done(wait_background_tasks=True)


def sensor(hass):
    ids = [e.entity_id for e in er.async_get(hass).entities.values() if e.platform == "caldav_reminders"]
    assert len(ids) == 1
    return hass.states.get(ids[0])


async def test_reminder_fires_and_shows(hass, calendars, setup, freezer):
    freezer.move_to(NOW)
    calendars[0].blobs = [event("Dentist", NOW + timedelta(minutes=30))]
    fired = async_capture_events(hass, "caldav_reminder")
    await setup()
    assert sensor(hass).state == "0"
    assert [r["summary"] for r in sensor(hass).attributes["upcoming"]] == ["Dentist"]
    await tick(hass, freezer, timedelta(minutes=16))
    assert [(e.data["summary"], e.data["location"]) for e in fired] == [("Dentist", "Practice, Main Street 1")]
    assert sensor(hass).state == "1" and sensor(hass).attributes["upcoming"] == []
    await tick(hass, freezer, timedelta(minutes=80))
    assert sensor(hass).state == "0" and len(fired) == 1


async def test_changed_title_is_announced(hass, calendars, setup, freezer):
    freezer.move_to(NOW)
    calendars[0].blobs = [event("Old", NOW + timedelta(minutes=30), uid="a")]
    fired = async_capture_events(hass, "caldav_reminder")
    await setup()
    calendars[0].blobs = [event("New", NOW + timedelta(minutes=30), uid="a")]
    await tick(hass, freezer, timedelta(minutes=6))
    await tick(hass, freezer, timedelta(minutes=10))
    assert [e.data["summary"] for e in fired] == ["New"]


async def test_due_while_reading_fires_once(hass, calendars, setup, freezer):
    freezer.move_to(NOW)
    calendars[0].blobs = [event("A", NOW + timedelta(minutes=30))]
    fired = async_capture_events(hass, "caldav_reminder")
    entry = await setup()
    coordinator, search = entry.runtime_data, calendars[0].search

    def slow_search(**kwargs):
        """The reminder comes due while the server answers."""
        freezer.move_to(NOW + timedelta(minutes=15, seconds=2))
        hass.loop.call_soon_threadsafe(async_fire_time_changed, hass)
        return search(**kwargs)

    freezer.move_to(NOW + timedelta(minutes=14, seconds=59))
    calendars[0].search = slow_search
    await coordinator.async_refresh()
    await hass.async_block_till_done()
    calendars[0].search = search
    await tick(hass, freezer, timedelta(minutes=6))
    assert len(fired) == 1


async def test_failing_calendar_keeps_its_reminders(hass, calendars, setup, freezer):
    freezer.move_to(NOW)
    calendars[0].blobs = [event("A", NOW + timedelta(minutes=30))]
    calendars[1].blobs = [event("B", NOW + timedelta(minutes=30))]
    fired = async_capture_events(hass, "caldav_reminder")
    await setup()
    calendars[0].error = OSError("server away")
    calendars[1].blobs = []  # deleted by the user
    await tick(hass, freezer, timedelta(minutes=6))
    await tick(hass, freezer, timedelta(minutes=10))
    assert [e.data["summary"] for e in fired] == ["A"]


async def test_unloaded_caldav_keeps_the_reminders(hass, calendars, caldav_entry, setup, freezer):
    freezer.move_to(NOW)
    calendars[0].blobs = [event("A", NOW + timedelta(minutes=30))]
    fired = async_capture_events(hass, "caldav_reminder")
    await setup()
    caldav_entry.mock_state(hass, ConfigEntryState.SETUP_RETRY)
    await tick(hass, freezer, timedelta(minutes=6))
    await tick(hass, freezer, timedelta(minutes=10))
    assert [e.data["summary"] for e in fired] == ["A"]


async def test_card_resource_is_added_updated_and_removed(hass, setup, hass_client):
    assert await async_setup_component(hass, "lovelace", {})
    resources = hass.data[LOVELACE_DATA].resources
    await resources.async_create_item({"res_type": "module", "url": "/local/other.js"})
    await resources.async_create_item({"res_type": "module", "url": f"{CARD}?v=1.0.0"})
    entry = await setup()
    assert [r["url"] for r in resources.async_items()] == ["/local/other.js", f"{CARD}?v={VERSION}"]
    response = await (await hass_client()).get(CARD)
    assert response.status == 200 and "caldav-reminders-card" in await response.text()
    await hass.config_entries.async_reload(entry.entry_id)
    await hass.async_block_till_done()
    assert len(resources.async_items()) == 2
    await hass.config_entries.async_remove(entry.entry_id)
    assert [r["url"] for r in resources.async_items()] == ["/local/other.js"]


async def test_new_install_adds_the_resource_once(hass, setup):
    await setup()
    assert [r["url"] for r in hass.data[LOVELACE_DATA].resources.async_items()] == [f"{CARD}?v={VERSION}"]


async def test_yaml_resources_load_the_card_with_the_frontend(hass, setup):
    assert await async_setup_component(hass, "lovelace", {"lovelace": {"mode": "yaml", "resources": []}})
    await setup()
    assert f"{CARD}?v={VERSION}" in hass.data["frontend_extra_module_url"].urls


def test_one_version_everywhere():
    root = COMPONENT.parents[1]
    card = (COMPONENT / "www" / "caldav-reminders-card.js").read_text()
    assert json.loads((root / "package.json").read_text())["version"] == VERSION
    assert re.search(r"VERSION = '([\d.]+)'", card)[1] == VERSION and f"Card {VERSION} |" in card
