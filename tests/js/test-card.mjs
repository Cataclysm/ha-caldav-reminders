// The card and the chips in jsdom, with a fake Home Assistant and a fixed clock
process.env.TZ = 'Europe/Berlin';
import {JSDOM} from 'jsdom';

let now = Date.parse('2027-03-17T10:00:00+01:00');       // a Wednesday
Date.now = () => now;
const w = new JSDOM('<!doctype html><html><body></body></html>', {url: 'http://ha.test/lovelace/home', pretendToBeVisual: true}).window;
Object.assign(globalThis, {window: w, document: w.document, HTMLElement: w.HTMLElement, customElements: w.customElements, CustomEvent: w.CustomEvent});
console.info = () => {};
let failed = 0, passed = 0;
const ok = (c, name, detail) => { if (c) { passed++; return; } failed++; console.log(`FAIL ${name}`, detail === undefined ? '' : JSON.stringify(detail)); };
const eq = (a, b, name) => ok(JSON.stringify(a) === JSON.stringify(b), name, a);
await import('../../custom_components/caldav_reminders/www/caldav-reminders-card.js');

const ID = 'sensor.any_name';
const rem = (summary, start, end, extra = {}) => ({summary, location: null, start, end, all_day: false, alarm: '2027-03-17T09:45:00+01:00', calendar: 'calendar.a', ...extra});
const at = (h, d = 17) => `2027-03-${d}T${h}:00+01:00`;
const hassOf = (reminders, upcoming = [], lang = 'de', locale = {}) => ({
  states: {[ID]: {state: String(reminders.length), attributes: {reminders, upcoming}}},
  entities: {'sensor.other': {platform: 'x'}, [ID]: {platform: 'caldav_reminders'}},
  config: {time_zone: 'Europe/Berlin'}, locale: {language: lang, time_format: 'language', time_zone: 'local', ...locale}});
const mount = (hass, config = {}, parent = document.body) => {
  const c = document.createElement('caldav-reminders-card'); c.setConfig({type: 'custom:caldav-reminders-card', ...config}); c.hass = hass; parent.append(c); return c; };
const rows = c => [...c.shadowRoot.querySelectorAll('.r')].map(r => [r.className, r.querySelector('.n').firstChild.textContent, r.querySelector('small')?.textContent ?? '', r.querySelector('.w').textContent]);
const whens = (list, lang, locale) => rows(mount(hassOf(list, [], lang, locale))).map(r => r[3]);

const LIST = [rem('Läuft', at('09:30'), at('10:45')), rem('Bald', at('10:10'), at('11:00'), {location: 'Praxis, Hauptstr. 1'}), rem('Gleich', at('10:45'), at('11:45')),
  rem('Später', at('14:00'), at('15:00')), rem('Morgen', at('08:30', 18), at('09:00', 18)), rem('Freitag', at('08:30', 19), at('09:00', 19)),
  rem('Vorbei', at('08:00'), at('09:59')), rem('Ohne Ende', at('09:55'), at('09:55'))];
eq(whens(LIST, 'de'), ['läuft bis 10:45', 'in 10 min', 'in 45 min', 'um 14:00', 'morgen 08:30', 'Fr., 19.3. 08:30', 'jetzt'], 'German times; an ended event is gone');
eq(whens(LIST, 'en-GB').slice(0, 5), ['until 10:45', 'in 10 min', 'in 45 min', 'at 14:00', 'tomorrow 08:30'], 'English times');
eq(whens(LIST, 'fr')[1], 'in 10 min', 'other languages use English');
eq(whens(LIST, 'en', {time_format: '12'})[3].replace(/\s/g, ' '), 'at 2:00 PM', 'the 12-hour profile setting');
eq(whens(LIST, 'de', {time_format: '24', time_zone: 'server'})[3], 'um 14:00', 'server time zone');
{ const h = hassOf(LIST, [], 'de', {time_zone: 'server'}); h.config.time_zone = 'America/New_York';
  eq(rows(mount(h))[3][3], 'um 09:00', 'another server zone counts when the profile says so'); }
eq(rows(mount(hassOf(LIST))).slice(0, 4).map(r => r[0]), ['r go soon', 'r go soon', 'r go', 'r go'], 'highlighted from 15 minutes before the start');
eq(rows(mount(hassOf(LIST)))[1], ['r go soon', 'Bald', 'Praxis', 'in 10 min'], 'the first part of the place');

const day = (from, to) => rem('Tag', `2027-03-${from}T00:00:00+01:00`, `2027-03-${to}T00:00:00+01:00`, {all_day: true});
eq(whens([day(17, 18), day(18, 19), day(16, 19), day(16, 17), day(16, 18), day(17, 17)], 'de'),
  ['heute', 'morgen', 'läuft bis morgen', 'heute', 'heute'], 'whole days: the end day is exclusive, a past day is gone');
ok(rows(mount(hassOf([day(17, 18)])))[0][0] === 'r go', 'whole days are never highlighted');

{ const next = [rem('Bald', at('10:10'), at('11:00')), rem('Konzert', at('20:00'), at('22:00'), {alarm: at('19:00')}), rem('Konzert', at('20:00'), at('22:00'), {alarm: at('19:30')})];
  const c = mount(hassOf([LIST[1]], next));
  eq(rows(c).map(r => r.slice(1)), [['Bald', 'Praxis', 'in 10 min'], ['Konzert', 'Erinnerung 19:00', 'um 20:00']], 'upcoming: each event once, with the time of its next reminder');
  ok(c.shadowRoot.querySelector('.lb').textContent === 'Demnächst', 'section label');
  eq(rows(mount(hassOf([], [rem('Früh', at('09:00', 18), at('10:00', 18), {alarm: at('08:00', 18)})])))[0].slice(2), ['Erinnerung morgen 08:00', 'morgen 09:00'], 'a reminder of tomorrow says so');
  eq(rows(mount(hassOf([], next), {show_upcoming: false})).length, 0, 'show_upcoming: false'); }
ok(mount(hassOf([])).shadowRoot.querySelector('.none').textContent === 'Keine Erinnerungen', 'empty');
ok(mount({...hassOf([]), entities: {}}).shadowRoot.querySelector('.warn').textContent.includes('CalDAV-Erinnerungen'), 'no sensor at all');
ok(mount(hassOf([]), {entity: 'sensor.gone'}).shadowRoot.querySelector('.warn').textContent.includes('sensor.gone'), 'missing entity is named');
{ const c = mount(hassOf([rem('<b>X</b>', at('11:00'), at('12:00'), {location: '<i>'})]), {title: '<u>T</u>', icon: '"><b>'});
  ok(!c.shadowRoot.querySelector('b,i,u'), 'texts are escaped'); }

{ const c = mount(hassOf(LIST)); let act = null; c.addEventListener('hass-action', e => { act = e.detail; });
  c.shadowRoot.querySelector('.r').dispatchEvent(new w.MouseEvent('click', {bubbles: true}));
  ok(act?.action === 'tap' && act.config.tap_action.navigation_path === '/calendar' && act.config.entity === ID, 'a row opens the calendar', act);
  act = null; c.shadowRoot.querySelector('.r').dispatchEvent(new w.KeyboardEvent('keydown', {key: 'Enter', bubbles: true}));
  ok(act?.action === 'tap', 'and with the keyboard');
  const n = mount(hassOf(LIST), {tap_action: {action: 'none'}}); ok(!n.shadowRoot.querySelector('.go,[role]'), 'tap_action none: not clickable'); }

{ const h = hassOf([LIST[1]]), c = mount(h), card = c.shadowRoot.querySelector('ha-card');
  c.hass = {...h, states: {...h.states, 'light.x': {state: 'on'}}};
  ok(c.shadowRoot.querySelector('ha-card') === card, 'other entities do not redraw');
  now += 60e3; c.disconnectedCallback(); c.connectedCallback();
  eq(rows(c)[0][3], 'in 9 min', 'a later look updates the minutes'); now -= 60e3; }

{ const box = document.createElement('div'); let detail; box.addEventListener('dash-header', e => { detail = e.detail; e.preventDefault(); }); document.body.append(box);
  const c = mount(hassOf(LIST), {}, box);
  ok(detail?.name === 'Erinnerungen' && !c.shadowRoot.querySelector('.hdr') && c.shadowRoot.querySelector('.in-box'), 'in a dash-stack the box shows the header'); }

const Card = w.CaldavRemindersCard;
eq(Card.getStubConfig(hassOf([])), {entity: ID}, 'the card picker finds the sensor');
ok(Card.getConfigForm().schema.every(s => Card.getConfigForm().computeLabel(s)), 'every field of the editor has a label');
ok(mount(hassOf(LIST)).getCardSize() === 9, 'card size');

// chips, as the Status Chips Card asks for them
const type = w.statusChips.find(c => c.type === 'caldav-reminders');
const ask = (hass, config = {}) => type.chips({hass, config, lang: 'de', now: new Date(now), state: id => hass.states[id], time: d => `T${d.getHours()}`});
eq(ask(hassOf([LIST[1]]))[0], {section: 'today', key: 'calendar.a|2027-03-17T10:10:00+01:00|Bald', color: 'warning', icon: 'mdi:calendar-alert', text: 'Bald',
  detail: 'in 10 min · Praxis', tap_action: {action: 'navigate', navigation_path: '/calendar'}}, 'chip of a reminder that is about to start');
eq(ask(hassOf(LIST)).map(c => c.detail)[3], 'um T14', 'the chip card formats the time');
ok(ask(hassOf(LIST)).length === 7 && ask(hassOf([])).length === 0 && ask({states: {}, entities: {}}).length === 0, 'one chip per reminder, none without');
console.log(`test-card.mjs: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
