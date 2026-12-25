// The visual editor: every option of the README, both languages, and nothing changes that you did not change
import {JSDOM} from 'jsdom';
import {check, documented, open, same} from './editor-check.mjs';
const w = new JSDOM('<!doctype html><html><body></body></html>', {url: 'http://ha.test/lovelace/home'}).window;
Object.assign(globalThis, {window: w, document: w.document, HTMLElement: w.HTMLElement, customElements: w.customElements, CustomEvent: w.CustomEvent});
console.info = () => {};
let failed = 0, passed = 0;
const ok = (c, name, detail) => { if (c) { passed++; return; } failed++; console.log(`FAIL ${name}`, detail === undefined ? '' : JSON.stringify(detail)); };
await import('../../custom_components/caldav_reminders/www/caldav-reminders-card.js');

const tag = 'caldav-reminders-card', type = `custom:${tag}`, hass = {states: {'sensor.r': {state: '0', attributes: {}}}, entities: {'sensor.r': {platform: 'caldav_reminders'}}, locale: {language: 'en'}};
const names = await check(ok, [{tag, config: {type, entity: 'sensor.r', title: 'R', icon: 'mdi:bell', show_upcoming: false, tap_action: {action: 'more-info', confirmation: {text: 'Sure?'}}}}, {tag, config: {type, title: false}}], hass);
const all = documented([], /^\| Option /);
ok(all.length === 5 && !all.some(n => !names.has(n)), 'the editor has every option of the README', all.filter(n => !names.has(n)));
const e = await open(tag, {type, title: false}, hass);
ok(same(e.set('title?', true), {type}), 'the header back on');
for (const c of window.statusChips) ok(c.schema.every(f => f.selector && f.label.en && f.label.de), 'the chip brings its fields for the editor of the status chips card');
console.log(`test-editor.mjs: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
