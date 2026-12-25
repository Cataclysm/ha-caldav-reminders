# CalDAV Reminders

Home Assistant's CalDAV integration shows your events but ignores their reminders. This integration reads them: from the
reminder time you set in your calendar app until the event ends, you see it on a dashboard, and an event starts your
automations, such as an Alexa announcement.

<img src="images/card-dark.png" alt="Reminders card, dark theme: two due reminders and two upcoming ones" width="380"> <img src="images/card-light.png" alt="The same card in a light theme" width="380">

<sub>The previews use made-up events.</sub>

- Uses the connection of Home Assistant's CalDAV integration: no second login, nothing to configure.
- Reads recurring events, several reminders per event, reminders relative to the start or the end, and fixed times.
- Reminders you have dismissed in your calendar app are left out, if the app stores that on the server.
- Events without a reminder stay silent.
- Comes with a **dashboard card**, a **chip** for the Status Chips Card and a **blueprint** for Alexa announcements.
- English and German; the card uses English for other languages.

<!-- ha-marketplace:exclude-start -->
## Installation

[![Open your Home Assistant instance and open a repository in the Marketplace.](https://my.home-assistant.io/badges/marketplace_repository.svg)](https://my.home-assistant.io/redirect/marketplace_repository/?owner=Cataclysm&repository=ha-caldav-reminders&category=integration)

1. Set up Home Assistant's [CalDAV](https://www.home-assistant.io/integrations/caldav) integration, if you have not yet.
2. Click the button above, or go to **Settings** → **Marketplace** → **Add from link**, enter
   `Cataclysm/ha-caldav-reminders` and select **Add**. Install **CalDAV Reminders** and restart Home Assistant.
3. Go to **Settings** → **Devices & services** → **Add integration** and choose **CalDAV Reminders**.
4. Reload the browser to use the card.

To install by hand, copy `custom_components/caldav_reminders` to `/config/custom_components/` and go on with the restart.
<!-- ha-marketplace:exclude-end -->

## The card

The integration adds the card to the dashboard resources itself. In a dashboard, choose **Add card** and search for
**CalDAV Reminders Card**; its visual editor has every option. In YAML:

```yaml
type: custom:caldav-reminders-card
```

| Option | Default | Description |
| --- | --- | --- |
| `entity` | found by itself | The reminder sensor. |
| `title` | "Reminders" | Header text. `false` hides the header. |
| `icon` | `mdi:calendar-clock` | Header icon. |
| `show_upcoming` | `true` | Also list the reminders of the next 24 hours. |
| `tap_action` | opens the calendar | A Home Assistant [action](https://www.home-assistant.io/dashboards/actions/) for a click on a row. |

A reminder is highlighted from 15 minutes before its event starts and disappears when the event ends. To hide the whole
card while nothing is due, use the card's **Visibility** tab with the condition "numeric state of the reminder sensor
above 0".

Inside a `custom:dash-stack` of [Dash Pop-up](https://github.com/Cataclysm/dash-popup) (1.2.0 or later) the box shows the header.

If your dashboard resources come from YAML, the integration loads the card with the frontend instead; there is nothing to add.

### As a chip

In the [Status Chips Card](https://github.com/Cataclysm/status-chips-card), this shows one chip per due reminder:

```yaml
type: custom:caldav-reminders
```

It takes the options `entity` and `tap_action`.

## Alexa announcements

[![Open your Home Assistant instance and show the blueprint import dialog.](https://my.home-assistant.io/badges/blueprint_import.svg)](https://my.home-assistant.io/redirect/blueprint_import/?blueprint_url=https%3A%2F%2Fgithub.com%2FCataclysm%2Fha-caldav-reminders%2Fblob%2Fmain%2Fblueprints%2Fautomation%2Fcaldav_reminders%2Falexa_announcement.yaml)

The blueprint makes Alexa say, for example, "Reminder: Dentist today at 10:00 AM, Market Street Practice."

- Works with Home Assistant's [Alexa Devices](https://www.home-assistant.io/integrations/alexa_devices) integration and with
  the custom integration [Alexa Media Player](https://github.com/alandtse/alexa_media_player), where it can also send the
  reminder to the Alexa app.
- Announces only during the hours you choose (07:00 to 22:00 unless you change it).
- Limited to certain calendars if you like, in English, in German or with your own text.
- **More actions** runs anything else for every reminder, such as a phone notification with the text in `{{ message }}`.

## For your own automations

**Event `caldav_reminder`**, fired when a reminder is due:

| Field | Example |
| --- | --- |
| `summary`, `location` | `Dentist`, `Market Street Practice` (or `null`) |
| `start`, `end`, `alarm` | ISO times, such as `2027-03-17T10:10:00+01:00` |
| `all_day` | `false` |
| `calendar` | the calendar's entity id, such as `calendar.personal` |

**One sensor**: its state is the number of due reminders whose event has not ended. The attributes `reminders` (due) and
`upcoming` (due within 24 hours) are lists with the fields above.

The calendars are read every 5 minutes, for events from 14 days ago to 14 days ahead. So a reminder has to be on the server
about 5 minutes before it is due, and one set more than 14 days before its event is not seen in time. While a server does not
answer, the reminders read before stay in place.

## Development

```sh
pip install -r requirements_test.txt && ruff check . && python -m pytest
npm install && npm test
```

The tests run the integration and the blueprint in a real Home Assistant (Python 3.14) with fake calendars, and the card in
[jsdom](https://github.com/jsdom/jsdom).

`tests/js/test-design.mjs` checks the design rules these cards share with the other Cataclysm cards: one type scale, colours from
the theme with a default, clickable things that light up under the pointer, nothing nudged into place by pixels.

## Licence

[MIT](LICENSE)
