"""Constants for CalDAV Reminders."""

from datetime import timedelta

DOMAIN = "caldav_reminders"
EVENT_REMINDER = "caldav_reminder"

UPDATE_INTERVAL = timedelta(minutes=5)
# Events are read this far ahead, so a reminder up to this long before its event is seen.
EVENT_HORIZON = timedelta(days=14)
# An event without a duration stays visible this long after its start.
ZERO_LENGTH_SHOWN = timedelta(minutes=15)
# Pending reminders due within this window are listed in the sensor's "upcoming" attribute.
UPCOMING_WINDOW = timedelta(hours=24)
