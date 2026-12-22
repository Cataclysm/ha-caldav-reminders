"""The Alexa blueprint: real automations with recorded notify actions."""

import pytest
from pytest_homeassistant_custom_component.common import async_mock_service

DAY = "2026-12-22"
DATA = {"summary": "Zahnarzt", "location": "Praxis Dr. X, Hauptstr. 1", "start": f"{DAY}T10:00:00+01:00", "end": f"{DAY}T11:00:00+01:00",
        "all_day": False, "alarm": f"{DAY}T09:45:00+01:00", "calendar": "calendar.personal"}
ECHO = ["media_player.everywhere"]


@pytest.fixture(autouse=True)
async def _berlin(hass, freezer):
    await hass.config.async_set_time_zone("Europe/Berlin")
    freezer.move_to(f"{DAY}T08:45:00+00:00")


@pytest.fixture
def media(hass):
    return async_mock_service(hass, "notify", "alexa_media")


@pytest.fixture
def entities(hass):
    return async_mock_service(hass, "notify", "send_message")


async def fire(hass, **changes):
    hass.bus.async_fire("caldav_reminder", {**DATA, **changes})
    await hass.async_block_till_done()


async def test_german_text_announce_and_push(hass, blueprint, media, entities):
    await blueprint(media_players=ECHO, push=True, language="de")
    await fire(hass)
    assert [dict(c.data) for c in media] == [
        {"message": "Erinnerung: Zahnarzt heute um 10:00 Uhr, Praxis Dr. X.", "target": ECHO, "data": {"type": t}} for t in ("announce", "push")]
    assert not entities


@pytest.mark.parametrize(("changes", "text"), [
    ({}, "Reminder: Zahnarzt today at 10:00 AM, Praxis Dr. X."),
    ({"location": None, "start": "2026-12-23T15:30:00+01:00"}, "Reminder: Zahnarzt tomorrow at 3:30 PM."),
    ({"location": None, "start": "2027-01-05T00:00:00+01:00", "all_day": True}, "Reminder: Zahnarzt on January 5."),
    ({"location": None, "summary": "2027"}, "Reminder: 2027 today at 10:00 AM."),
])
async def test_english_texts(hass, blueprint, entities, changes, text):
    await blueprint(announce_entities=["notify.echo_announce"])
    await fire(hass, **changes)
    assert [(c.data["message"], c.data["entity_id"]) for c in entities] == [(text, ["notify.echo_announce"])]


@pytest.mark.parametrize(("start", "all_day", "text"), [
    ("2026-12-23T00:00:00+01:00", True, "Erinnerung: Zahnarzt morgen, Praxis Dr. X."),
    ("2026-12-24T09:05:00+01:00", False, "Erinnerung: Zahnarzt übermorgen um 09:05 Uhr, Praxis Dr. X."),
    ("2027-01-05T09:05:00+01:00", False, "Erinnerung: Zahnarzt am 05.01. um 09:05 Uhr, Praxis Dr. X."),
])
async def test_german_days(hass, blueprint, media, start, all_day, text):
    await blueprint(media_players=ECHO, language="de")
    await fire(hass, start=start, all_day=all_day)
    assert [c.data["message"] for c in media] == [text]


async def test_quiet_hours_only_push(hass, blueprint, media, freezer):
    freezer.move_to(f"{DAY}T21:30:00+00:00")  # 22:30 in Berlin
    await blueprint(media_players=ECHO, push=True)
    await fire(hass)
    assert [c.data["data"]["type"] for c in media] == ["push"]


async def test_calendar_filter(hass, blueprint, media):
    await blueprint(media_players=ECHO, calendars=["calendar.work"])
    await fire(hass)
    assert not media
    await fire(hass, calendar="calendar.work")
    assert len(media) == 1


async def test_own_text_and_extra_actions(hass, blueprint, media):
    extra = async_mock_service(hass, "test", "action")
    await blueprint(media_players=ECHO, custom_message="{{ summary }} {{ day }} ({{ place }})",
                    extra_actions=[{"action": "test.action", "data": {"text": "{{ message }}"}}])
    await fire(hass)
    assert media[0].data["message"] == extra[0].data["text"] == "Zahnarzt today (Praxis Dr. X)"
