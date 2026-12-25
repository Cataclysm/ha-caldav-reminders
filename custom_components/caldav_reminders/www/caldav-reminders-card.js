/*! CalDAV Reminders Card 1.1.0 | MIT License | https://github.com/Cataclysm/ha-caldav-reminders */
// The reminders of the CalDAV Reminders integration: a card (custom:caldav-reminders-card) and a chip type for the
// Status Chips Card (custom:caldav-reminders). The integration serves this file and adds it to the dashboard resources.
// One file, no build step, no dependencies.
(() => {
  const VERSION = '1.1.0';
  const TAG = 'caldav-reminders-card';
  const PLATFORM = 'caldav_reminders';
  const SOON = 15;                         // minutes before the start from which a reminder is highlighted
  const CALENDAR = {action: 'navigate', navigation_path: '/calendar'};

  // ---- texts: English and German built in, every other language uses English ---------------------------------
  const TEXT = {
    en: {
      title: 'Reminders', none: 'No reminders', upcoming: 'Upcoming', missing: 'Entity not available: {id}',
      noEntity: 'No reminder sensor found. Set up the CalDAV Reminders integration.',
      now: 'now', today: 'today', tomorrow: 'tomorrow', inMin: 'in {n} min', at: 'at {t}', until: 'until {t}', reminder: 'reminder {t}',
      f_entity: 'Reminder sensor', f_title: 'Title', f_icon: 'Icon', f_show_upcoming: 'Show the reminders of the next 24 hours',
      f_tap_action: 'Tap action',
    },
    de: {
      title: 'Erinnerungen', none: 'Keine Erinnerungen', upcoming: 'Demnächst', missing: 'Entität nicht verfügbar: {id}',
      noEntity: 'Kein Erinnerungssensor gefunden. Bitte die Integration CalDAV-Erinnerungen einrichten.',
      now: 'jetzt', today: 'heute', tomorrow: 'morgen', inMin: 'in {n} min', at: 'um {t}', until: 'läuft bis {t}', reminder: 'Erinnerung {t}',
      f_entity: 'Erinnerungssensor', f_title: 'Titel', f_icon: 'Symbol', f_show_upcoming: 'Erinnerungen der nächsten 24 Stunden zeigen',
      f_tap_action: 'Aktion beim Tippen',
    },
  };
  const baseLang = l => String(l || 'en').toLowerCase().split(/[-_]/)[0];
  const tr = (lang, key, vars = {}) => (TEXT[baseLang(lang)] || TEXT.en)[key].replace(/\{(\w+)\}/g, (_, k) => vars[k] ?? '');
  const langOf = hass => hass?.locale?.language || hass?.language || 'en';
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));

  // ---- time: in the profile's time zone and format -----------------------------------------------------------
  // the profile says "server" or "local" (the browser's zone)
  const zoneOf = hass => (hass?.locale?.time_zone === 'server' && hass?.config?.time_zone) || undefined;
  function clock(hass, date) {
    const tf = hass?.locale?.time_format, o = {hour: '2-digit', minute: '2-digit', timeZone: zoneOf(hass)};
    if (tf === '12') { o.hour = 'numeric'; o.hour12 = true; } else if (tf === '24') o.hourCycle = 'h23';
    return new Intl.DateTimeFormat(tf === 'system' ? undefined : langOf(hass), o).format(date);
  }
  // a calendar day as a number that can be subtracted (days since 1970), of a moment or of "2027-03-17..."
  const dayNo = (hass, date) => {
    const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', {year: 'numeric', month: 'numeric', day: 'numeric', timeZone: zoneOf(hass)})
      .formatToParts(date).map(x => [x.type, +x.value]));
    return Date.UTC(p.year, p.month - 1, p.day) / 864e5;
  };
  const isoDay = s => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s || ''); return m ? Date.UTC(+m[1], +m[2] - 1, +m[3]) / 864e5 : NaN; };
  const dayText = (hass, n, today) => n === today ? tr(langOf(hass), 'today') : n === today + 1 ? tr(langOf(hass), 'tomorrow')
    : new Intl.DateTimeFormat(langOf(hass), {weekday: 'short', day: 'numeric', month: 'numeric', timeZone: 'UTC'}).format(new Date(n * 864e5));

  // a moment: the time, with the day in front unless it is today
  const moment = (hass, d, today, time) => { const n = dayNo(hass, d); return n === today ? time(d) : `${dayText(hass, n, today)} ${time(d)}`; };

  // When a reminder's event is: {over, soon, text}. `time` formats a clock time (the chip card brings its own).
  function when(hass, r, now, time = d => clock(hass, d)) {
    const T = (k, v) => tr(langOf(hass), k, v), today = dayNo(hass, now);
    if (r.all_day) {                       // whole days carry no time zone: the date in the text counts. The end day is exclusive
      const from = isoDay(r.start), last = Math.max(from, isoDay(r.end) - 1 || from);
      return {over: today > last, soon: false, text: from > today ? dayText(hass, from, today)
        : last > today ? T('until', {t: dayText(hass, last, today)}) : T('today')};
    }
    const s = new Date(r.start), e = new Date(r.end), timed = e > s, min = Math.ceil((s - now) / 60e3);
    const at = d => moment(hass, d, today, time);
    return {over: timed && e <= now, soon: min <= SOON, text: min <= 0 ? (timed ? T('until', {t: at(e)}) : T('now'))
      : min < 60 ? T('inMin', {n: min}) : dayNo(hass, s) === today ? T('at', {t: time(s)}) : at(s)};
  }
  const place = r => String(r.location || '').split(',')[0].trim();
  const listOf = (so, key) => { const l = so?.attributes?.[key]; return (Array.isArray(l) ? l : []).filter(r => r && !isNaN(new Date(r.start))); };
  // the sensor belongs to this integration whatever its entity id is: the id depends on Home Assistant's language
  const findEntity = hass => Object.keys(hass?.entities || {}).find(id => hass.entities[id].platform === PLATFORM && id.startsWith('sensor.')) || null;

  // ---- styles ------------------------------------------------------------------------------------------------
  const CSS = `
:host { display:block; }
ha-card { padding:14px 16px; -webkit-backdrop-filter:var(--ha-card-backdrop-filter, none); backdrop-filter:var(--ha-card-backdrop-filter, none); }
ha-card.in-box { padding-top:10px; }                                                    /* the header is the box's */
.hdr { display:flex; align-items:center; gap:10px; margin-bottom:6px; min-height:32px; font-size:18px; color:var(--primary-text-color); }
.hdr ha-icon { --mdc-icon-size:22px; display:flex; color:var(--secondary-text-color); }
.r { display:flex; align-items:center; gap:10px; min-height:36px; padding:3px 8px; margin:0 -8px; border-radius:8px; }
.r.go { cursor:pointer; transition:background .15s; }
.r.go:hover, .r.go:focus-visible { background:color-mix(in srgb, var(--primary-text-color) 7%, transparent); outline:none; }
.r > ha-icon { --mdc-icon-size:20px; display:flex; flex:none; color:var(--info-color, #039be5); }
.r.soon > ha-icon, .r.soon .w { color:var(--warning-color, #ffa600); }
.r.next > ha-icon { color:var(--secondary-text-color); }
.n { flex:1 1 auto; min-width:0; font-size:14px; line-height:18px; color:var(--primary-text-color); overflow-wrap:anywhere; }
.n small { display:block; font-size:12px; line-height:16px; color:var(--secondary-text-color); }
.w { flex:none; max-width:50%; text-align:right; font-size:13px; line-height:18px; color:var(--secondary-text-color); font-variant-numeric:tabular-nums; }
.lb { display:flex; align-items:center; gap:10px; margin:8px 0 4px; font-size:11px; font-weight:700; letter-spacing:.1em; line-height:13px;
      text-transform:uppercase; color:color-mix(in srgb, var(--primary-text-color) 78%, transparent); }
.lb::after { content:''; flex:1; border-top:1px solid var(--divider-color); }
.none { font-size:14px; line-height:36px; color:var(--secondary-text-color); }
.warn { font-size:12px; line-height:16px; color:var(--warning-color, #ffa600); }
`;

  // bring the DOM below `a` in line with `b`, touching only what differs
  function morph(a, b) {
    const A = [...a.childNodes], B = [...b.childNodes];
    B.forEach((n, i) => {
      const o = A[i];
      if (!o) { a.appendChild(n); return; }
      if (o.nodeType !== n.nodeType || o.nodeName !== n.nodeName) { a.replaceChild(n, o); return; }
      if (o.nodeType !== 1) { if (o.nodeValue !== n.nodeValue) o.nodeValue = n.nodeValue; return; }
      for (const {name} of [...o.attributes]) if (!n.hasAttribute(name)) o.removeAttribute(name);
      for (const {name, value} of [...n.attributes]) if (o.getAttribute(name) !== value) o.setAttribute(name, value);
      morph(o, n);
    });
    for (const o of A.slice(B.length)) o.remove();
  }

  class CaldavRemindersCard extends HTMLElement {
    constructor() {
      super();
      this.attachShadow({mode: 'open'});
      this._timer = null;
      const act = ev => {
        if (!ev.target.closest?.('.r.go')) return;
        if (ev.type === 'keydown') { if (ev.key !== 'Enter' && ev.key !== ' ') return; ev.preventDefault(); }
        ev.stopPropagation();
        // Home Assistant runs the action
        this.dispatchEvent(new CustomEvent('hass-action', {bubbles: true, composed: true,
          detail: {config: {entity: this._entity(), tap_action: this._cfg.tap_action}, action: 'tap'}}));
      };
      this.shadowRoot.addEventListener('click', act);
      this.shadowRoot.addEventListener('keydown', act);
    }

    setConfig(config) {
      if (!config || typeof config !== 'object') throw new Error(`${TAG}: invalid configuration`);
      if (config.entity != null && typeof config.entity !== 'string') throw new Error(`${TAG}: "entity" must be an entity id`);
      this._cfg = {
        entity: config.entity || null, title: config.title === false ? false : config.title ? String(config.title) : null,
        icon: typeof config.icon === 'string' && config.icon ? config.icon : 'mdi:calendar-clock',
        show_upcoming: config.show_upcoming !== false, tap_action: config.tap_action || CALENDAR,
      };
      this._seen = null;
      if (this._hass) this._render();
    }

    set hass(hass) {
      this._hass = hass;
      if (!this._cfg) return;
      // a new hass comes with every state change of the house: go on only when something this card shows is new
      const id = this._entity(), seen = [id, id && hass.states[id], hass.locale, hass.language];
      if (this._seen && seen.every((v, i) => v === this._seen[i])) return;
      this._seen = seen;
      this._render();
    }
    get hass() { return this._hass; }

    connectedCallback() { if (this._cfg && this._hass) this._render(); this._tick(); }
    disconnectedCallback() { clearTimeout(this._timer); this._timer = null; }
    // the texts are relative ("in 5 min"): draw again at every full minute
    _tick() {
      clearTimeout(this._timer);
      this._timer = setTimeout(() => { if (!this.isConnected) return; if (this._cfg && this._hass) this._render(); this._tick(); },
        60e3 - Date.now() % 60e3 + 50);
    }

    _entity() { return this._cfg.entity || findEntity(this._hass); }

    _render() {
      const cfg = this._cfg, h = this._hass, lang = langOf(h), now = new Date(Date.now()), T = (k, v) => tr(lang, k, v);
      const id = this._entity(), so = id && h.states[id];
      const title = cfg.title ?? T('title'), go = cfg.tap_action.action !== 'none';
      const row = (r, next) => {
        const w = when(h, r, now);
        if (w.over) return '';
        const alarm = new Date(r.alarm), soon = w.soon && !next;
        const sub = [place(r), next && !isNaN(alarm) ? T('reminder', {t: moment(h, alarm, dayNo(h, now), d => clock(h, d))}) : ''].filter(Boolean).map(esc).join(' · ');
        return `<div class="r${go ? ' go' : ''}${soon ? ' soon' : ''}${next ? ' next' : ''}"${go ? ' role="button" tabindex="0"' : ''}>`
          + `<ha-icon icon="mdi:${soon ? 'calendar-alert' : 'calendar-clock'}"></ha-icon>`
          + `<div class="n">${esc(r.summary)}${sub ? `<small>${sub}</small>` : ''}</div><div class="w">${esc(w.text)}</div></div>`;
      };
      const due = listOf(so, 'reminders'), key = r => `${r.calendar}|${r.start}|${r.summary}`;
      // an event with several reminders is listed once: with the due one, else with the next one
      const known = new Set(due.map(key)), next = [];
      for (const r of cfg.show_upcoming ? listOf(so, 'upcoming') : []) if (!known.has(key(r))) { known.add(key(r)); next.push(r); }
      const a = due.map(r => row(r, false)).join(''), b = next.map(r => row(r, true)).join('');
      const bad = !id ? T('noEntity') : !so || so.state === 'unavailable' ? T('missing', {id}) : '';
      const body = bad ? `<div class="warn">${esc(bad)}</div>`
        : (a || (b ? '' : `<div class="none">${T('none')}</div>`)) + (b ? `<div class="lb">${T('upcoming')}</div>${b}` : '');
      // inside a box with a header of its own (custom:dash-stack, https://github.com/Cataclysm/dash-popup) the box shows it: it
      // answers the event with preventDefault(). Without a box nobody answers, and the card draws the header itself
      const boxed = this.isConnected && !this.dispatchEvent(new CustomEvent('dash-header', {bubbles: true, composed: true, cancelable: true,
        detail: cfg.title === false ? {} : {name: title, icon: cfg.icon}}));
      const hdr = boxed || cfg.title === false ? '' : `<div class="hdr"><ha-icon icon="${esc(cfg.icon)}"></ha-icon><span>${esc(title)}</span></div>`;
      const html = `<style>${CSS}</style><ha-card class="${boxed ? 'in-box' : ''}">${hdr}${body}</ha-card>`;
      if (html !== this._html) { this._html = html; const t = document.createElement('template'); t.innerHTML = html; morph(this.shadowRoot, t.content); }      // the icons do not blink
    }

    getCardSize() {
      const so = this._cfg && this._hass && this._hass.states[this._entity()];
      return 1 + Math.max(1, listOf(so, 'reminders').length + (this._cfg?.show_upcoming ? listOf(so, 'upcoming').length : 0));
    }
    getGridOptions() { return {columns: 6, min_columns: 4}; }

    static getStubConfig(hass) { const entity = findEntity(hass); return entity ? {entity} : {}; }
    static getConfigForm() {
      const lang = langOf(document.querySelector('home-assistant')?.hass);
      return {
        schema: [
          {name: 'entity', selector: {entity: {filter: {domain: 'sensor', integration: PLATFORM}}}},
          {name: 'title', selector: {text: {}}},
          {name: 'icon', selector: {icon: {}}},
          {name: 'show_upcoming', default: true, selector: {boolean: {}}},
          {name: 'tap_action', selector: {ui_action: {default_action: 'navigate'}}},
        ],
        computeLabel: s => TEXT.en[`f_${s.name}`] ? tr(lang, `f_${s.name}`) : undefined,
      };
    }
  }

  // ---- chips for the Status Chips Card (https://github.com/Cataclysm/status-chips-card): one per due reminder -----------
  // ctx: hass, config, now, state(id), time(date). Plain data goes back, the chip card draws it
  function chips(ctx) {
    const id = ctx.config?.entity || findEntity(ctx.hass), so = id && ctx.state(id);
    return listOf(so, 'reminders').map(r => ({r, w: when(ctx.hass, r, ctx.now, ctx.time)})).filter(({w}) => !w.over).map(({r, w}) => ({
      section: 'today', key: `${r.calendar}|${r.start}|${r.summary}`, color: w.soon ? 'warning' : 'info',
      icon: w.soon ? 'mdi:calendar-alert' : 'mdi:calendar-clock', text: String(r.summary ?? ''),
      detail: [w.text, place(r)].filter(Boolean).join(' · '), tap_action: ctx.config?.tap_action || CALENDAR,
    }));
  }

  if (!customElements.get(TAG)) customElements.define(TAG, CaldavRemindersCard);
  window.customCards = window.customCards || [];
  if (!window.customCards.some(c => c.type === TAG)) {
    window.customCards.push({type: TAG, name: 'CalDAV Reminders Card', preview: true,
      description: 'The due and upcoming reminders of your CalDAV calendars.',
      documentationURL: 'https://github.com/Cataclysm/ha-caldav-reminders'});
  }
  window.statusChips = window.statusChips || [];
  if (![...window.statusChips].some(c => c.type === 'caldav-reminders')) {
    window.statusChips.push({type: 'caldav-reminders', name: 'Calendar reminders', chips});
  }
  // exported for the tests
  window.CaldavRemindersCard = Object.assign(CaldavRemindersCard, {VERSION, when, chips});
})();
