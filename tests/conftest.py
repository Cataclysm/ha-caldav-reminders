"""A Home Assistant with fake CalDAV calendars."""

from datetime import datetime, timedelta
from pathlib import Path
import shutil
from types import SimpleNamespace

from homeassistant.config_entries import ConfigEntryState
from homeassistant.setup import async_setup_component
import pytest
from pytest_homeassistant_custom_component.common import MockConfigEntry

import custom_components.caldav_reminders  # noqa: F401 - before the test plugin's own custom_components is on the path

ROOT = Path(__file__).resolve().parents[1]
BLUEPRINT = "caldav_reminders/alexa_announcement.yaml"


@pytest.fixture(autouse=True)
def _custom_integrations(enable_custom_integrations):
    """Load custom_components/ of this repository."""


class FakeCalendar:
    """One calendar as the CalDAV library hands it out: search() returns raw event objects."""

    def __init__(self, cal_id: str) -> None:
        self.id, self.blobs, self.error = cal_id, [], None

    def search(self, **_kwargs):
        if self.error:
            raise self.error
        return [SimpleNamespace(data=b) for b in self.blobs]


def event(summary: str, start: datetime, minutes: int = 60, alarm: str = "-PT15M", uid: str | None = None) -> str:
    def utc(d):
        return d.astimezone(tz=None).strftime("%Y%m%dT%H%M%S") if d.tzinfo is None else d.strftime("%Y%m%dT%H%M%SZ")

    return "\r\n".join([
        "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:test", "BEGIN:VEVENT", f"UID:{uid or summary}", "DTSTAMP:20261201T000000Z",
        f"DTSTART:{utc(start)}", f"DTEND:{utc(start + timedelta(minutes=minutes))}", f"SUMMARY:{summary}",
        "LOCATION:Practice\\, Main Street 1", "BEGIN:VALARM", "ACTION:DISPLAY", "DESCRIPTION:x", f"TRIGGER:{alarm}",
        "END:VALARM", "END:VEVENT", "END:VCALENDAR", ""])


@pytest.fixture
def calendars() -> list[FakeCalendar]:
    return [FakeCalendar("one"), FakeCalendar("two")]


@pytest.fixture
def caldav_entry(hass, calendars) -> MockConfigEntry:
    entry = MockConfigEntry(domain="caldav", title="Fake")
    entry.add_to_hass(hass)
    entry.runtime_data = SimpleNamespace(
        calendars=[SimpleNamespace(components=["VEVENT"], calendar=c, name=c.id) for c in calendars])
    entry.mock_state(hass, ConfigEntryState.LOADED)
    return entry


@pytest.fixture
async def setup(hass, caldav_entry):
    """Returns a function that sets the integration up."""

    async def _setup() -> MockConfigEntry:
        entry = MockConfigEntry(domain="caldav_reminders", title="CalDAV Reminders")
        entry.add_to_hass(hass)
        assert await hass.config_entries.async_setup(entry.entry_id)
        await hass.async_block_till_done()
        return entry

    return _setup


@pytest.fixture
def blueprint(hass, tmp_path):
    """The blueprint in the config folder of this Home Assistant; returns a function that makes an automation from it."""
    hass.config.config_dir = str(tmp_path)
    target = tmp_path / "blueprints" / "automation" / BLUEPRINT
    target.parent.mkdir(parents=True)
    shutil.copy(ROOT / "blueprints" / "automation" / BLUEPRINT, target)

    async def _automation(**inputs) -> None:
        assert await async_setup_component(hass, "automation", {
            "automation": {"alias": "test", "use_blueprint": {"path": BLUEPRINT, "input": inputs}}})
        await hass.async_block_till_done()
        assert hass.states.get("automation.test").state == "on"

    return _automation
