/*! CalDAV Reminders Card 1.2.0 | MIT License | https://github.com/Cataclysm/ha-caldav-reminders */
// The reminders of the CalDAV Reminders integration: a card (custom:caldav-reminders-card) and a chip type for the
// Status Chips Card (custom:caldav-reminders). The integration serves this file and adds it to the dashboard resources.
// One file, no build step, no dependencies.
(() => {
  const VERSION = '1.2.0';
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
    },
    de: {
      title: 'Erinnerungen', none: 'Keine Erinnerungen', upcoming: 'Demnächst', missing: 'Entität nicht verfügbar: {id}',
      noEntity: 'Kein Erinnerungssensor gefunden. Bitte die Integration CalDAV-Erinnerungen einrichten.',
      now: 'jetzt', today: 'heute', tomorrow: 'morgen', inMin: 'in {n} min', at: 'um {t}', until: 'läuft bis {t}', reminder: 'Erinnerung {t}',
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

  // ==== visual editor: the kit =========================================================================
  // The same text in all cards of https://github.com/Cataclysm; change it in one, copy it to all.
  // It draws an option editor from a list of parts, with Home Assistant's own elements (ha-form and its selectors, ha-expansion-panel,
  // the card editors). A part is a field, {grid: fields}, {panel, icon, parts}, {list, …}, {object, parts}, {cards}, {badges} or {visibility}.
  const EditorKit = (() => {
    const isMap = v => !!v && typeof v === 'object' && !Array.isArray(v), same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
    const blank = v => v == null || v === '' || (Array.isArray(v) ? !v.length : isMap(v) && !Object.values(v).some(x => x !== undefined));
    const node = (tag, props = {}, ...children) => { const e = Object.assign(document.createElement(tag), props); e.append(...children); return e; };
    const without = (o, ...keys) => Object.fromEntries(Object.entries(o).filter(([k]) => !keys.includes(k)));

    // ---- fields: an option, the form fields that edit it (`form`), and the way from one to the other (`read`, `write`)
    const field = (key, selector, o = {}) => ({key, keep: o.keep, form: () => [{name: key, selector, ...o}], read: v => ({[key]: v}), write: f => f[key]});
    const F = {
      field,
      text: (key, o) => field(key, {text: {}}, o),
      texts: (key, o) => F.list(field(key, {text: {multiple: true}}, o)),
      icon: (key = 'icon', o) => field(key, {icon: {}}, o),
      bool: (key, on = false, o) => field(key, {boolean: {}}, {default: on, ...o}),
      number: (key, min, max, o = {}) => field(key, {number: {min, max, mode: 'box', step: o.step ?? 1, ...(o.unit ? {unit_of_measurement: o.unit} : {})}}, o),
      entity: (key, filter, o = {}) => field(key, {entity: {...(filter ? {filter} : {}), ...(o.multiple ? {multiple: true, reorder: true} : {})}}, o),
      entities: (key, filter, o) => F.list(F.entity(key, filter, {multiple: true, ...o})),
      color: (key = 'color', o = {}) => field(key, {ui_color: {...(o.extra ? {extra_options: o.extra} : {})}}, o),
      select: (key, options, o = {}) => field(key, {select: {mode: 'dropdown', options, ...(o.multiple ? {multiple: true} : {}), ...(o.custom ? {custom_value: true} : {})}}, o),
      // states of the entity in the same form
      states: (key, o) => F.list(field(key, {state: {multiple: true}}, {context: {filter_entity: 'entity', filter_attribute: 'attribute'}, ...o})),
      // one switch for one value of an option
      only: (key, value, label = key) => ({key, form: () => [{name: key, label, selector: {boolean: {}}}], read: v => ({[key]: v === value}), write: x => (x[key] ? value : undefined)}),
      action: (key = 'tap_action', o = {}) => field(key, {ui_action: o.preset ? {default_action: o.preset} : {}}, o),
      // an entity that goes under one of several keys, by its domain: {entity: 'sensor', calendar: 'calendar'}
      source: (label, keys, o = {}) => ({key: null, form: () => [{name: 'source', label, selector: {entity: {filter: Object.values(keys).map(domain => ({domain}))}}, ...o}], read: (_, all) => ({source: Object.keys(keys).map(k => all[k]).find(Boolean)}),
        apply: (x, all) => { const k = Object.keys(keys).find(k => x.source?.startsWith(`${keys[k]}.`)); return {...(k ? {[k]: x.source} : {}), ...without(all, ...Object.keys(keys))}; }}),
      // the header options most cards share: `title: false` hides title and icon
      head: (c, ...more) => ({panel: 'header', icon: 'mdi:page-layout-header', parts: [F.off(F.text('title'), 'show_title'), ...(c.title === false ? [] : [F.icon()]), ...more]}),
      // the question before an action runs; Home Assistant's action selector has no field for it
      confirm: (key = 'tap_action') => { const id = `${key}?`; return {key, form: v => (isMap(v) && v.action && v.action !== 'none' ? [{name: id, label: 'confirm', helper: 'h_confirm', selector: {text: {}}}] : []),
        read: v => ({[id]: isMap(v?.confirmation) ? v.confirmation.text : undefined}), write: (x, old) => (x[id] ? {...old, confirmation: {...(isMap(old.confirmation) ? old.confirmation : {}), text: x[id]}} : without(old, 'confirmation'))}; },
      // an option that takes one value or a list
      list: f => ({...f, read: v => f.read(v == null ? undefined : [].concat(v)), write: (x, old) => { const v = f.write(x, old); return Array.isArray(v) && v.length === 1 && typeof old === 'string' ? v[0] : v; }}),
      // two numbers, [low, high]; the second one follows while only one is given
      pair: (key, labels, o = {}) => { const [a, b] = [0, 1].map(i => `${key}${i}`); return {key, form: () => [{grid: [a, b].map((name, i) => ({name, label: labels[i], selector: {number: {mode: 'box', step: 'any', ...o}}}))}],
        read: v => ({[a]: v?.[0], [b]: v?.[1]}), write: x => (x[a] == null && x[b] == null ? undefined : [x[a] ?? x[b], x[b] ?? x[a]])}; },
      // an option that `false` (or another value) turns off: a switch in front of it
      off: (f, label, none = false) => { const on = `${f.key}?`; return {...f,
        form: v => [{name: on, label, selector: {boolean: {}}}, ...(v === none ? [] : f.form(v))], read: v => ({...f.read(v === none ? undefined : v), [on]: v !== none}), write: (x, old) => (x[on] ? f.write(x, old) : {exact: none})}; },
      // true or false, where true is "as if not set"
      flag: (key, label) => ({key, form: () => [{name: key, label: label || key, selector: {boolean: {}}}], read: v => ({[key]: v !== false}), write: x => (x[key] ? undefined : false)}),
      // a number or an entity: two fields, the one filled last counts
      either: (key, number, filter) => { const id = `${key}@`; return {key,
        form: () => [{grid: [{name: key, selector: {number: {min: 0, mode: 'box', step: 'any', ...number}}}, {name: id, label: `${key}_entity`, selector: {entity: filter ? {filter} : {}}}]}],
        read: v => (typeof v === 'string' && isNaN(v) ? {[id]: v} : {[key]: v == null ? undefined : +v}), write: (x, old) => (x[id] && (x[key] == null || typeof old !== 'string') ? x[id] : x[key])}; },
      // entity ids and patterns (`sensor.*_battery`, `/…/`): a picker and a list of texts
      patterns: (key, filter, helper = 'h_patterns') => { const more = `${key}*`, id = /^[a-z_]+\.[a-z0-9_]+$/; return {key,
        form: () => [{name: key, selector: {entity: {multiple: true, ...(filter ? {filter} : {})}}}, {name: more, label: `${key}_patterns`, helper, selector: {text: {multiple: true}}}],
        read: v => { const L = [].concat(v ?? []).map(String); return {[key]: L.filter(x => id.test(x)), [more]: L.filter(x => !id.test(x))}; }, write: x => [...(x[key] || []), ...(x[more] || []).filter(Boolean)]}; },
      // what no other field covers, as YAML
      rest: (label, ...known) => ({key: null, form: () => [{name: '*', label, selector: {object: {}}}], read: (_, all) => ({'*': without(all, ...known)}),
        apply: (x, all) => ({...Object.fromEntries(Object.entries(all).filter(([k]) => known.includes(k))), ...(isMap(x['*']) ? x['*'] : {})})}),
    };
    const flat = fields => fields.flatMap(f => f.grid || [f]);

    // ---- views: each has an element, update(part, value, set), and passes on Home Assistant's state
    const VIEWS = {
      fields(ed) {
        let fields, value, data, set;
        const el = node('ha-form', {computeLabel: s => s.label ?? '', computeHelper: s => s.helper});
        const labelled = s => (s.grid ? {type: 'grid', name: '', schema: s.grid.map(labelled)} : {...s, label: ed.t(s.label || s.name), helper: s.helper ? ed.t(s.helper) : ed.has(`h_${s.label || s.name}`) ? ed.t(`h_${s.label || s.name}`) : undefined});
        const names = f => f.form(value[f.key]).flatMap(s => s.grid || [s]).map(s => s.name);
        el.addEventListener('value-changed', ev => {
          ev.stopPropagation();
          const now = ev.detail.value; let out = {...value};
          for (const f of flat(fields)) {
            if (names(f).every(n => same(now[n], data[n]))) continue;
            if (f.apply) { out = f.apply(now, out); continue; }
            const v = f.write(now, value[f.key]), s = f.form(value[f.key])[0];
            // a switch or choice back at its default needs no line in the configuration
            if (isMap(v) && 'exact' in v) out[f.key] = v.exact;
            else if ((blank(v) && !f.keep) || (typeof v !== 'number' && v === s.default)) delete out[f.key]; else out[f.key] = v;
          }
          set(out);
        });
        return {el, hass: h => { el.hass = h; }, update(part, v, s) {
          fields = part.fields; value = v; set = s;
          data = Object.assign({}, ...flat(fields).map(f => f.read(v[f.key], v)));
          el.schema = fields.flatMap(f => (f.grid ? [{type: 'grid', name: '', schema: f.grid.flatMap(g => g.form(v[g.key])).map(labelled)}] : f.form(v[f.key]).map(labelled)));
          el.data = data; el.hass = ed.hass;
        }};
      },
      // a panel to unfold; what is in it is made when it opens
      panel(ed) {
        const box = node('div', {className: 'in'}), icon = node('ha-icon', {slot: 'leading-icon'}), el = node('ha-expansion-panel', {outlined: true}, icon, box);
        let inner, args;
        const fill = () => { inner ||= group(ed, box); inner.update(...args); };
        el.addEventListener('expanded-will-change', ev => { if (ev.target === el && ev.detail.expanded) fill(); });
        return {el, icon, hass: h => inner?.hass(h), update(part, value, set) {
          el.header = part.title ?? ed.t(part.panel); el.secondary = part.secondary || ''; icon.icon = part.icon; icon.hidden = !part.icon;
          args = [part.parts, value, set];
          if (part.open && !inner) { el.expanded = true; fill(); } else if (inner) fill();
        }};
      },
      // an option that holds options of its own
      object(ed) { const el = node('div', {className: 'in'}), inner = group(ed, el);
        return {el, hass: inner.hass, update(part, value, set) { inner.update(part.parts, isMap(value[part.object]) ? value[part.object] : {}, v => set(blank(v) ? without(value, part.object) : {...value, [part.object]: v})); }}; },
      // a list of entries, each a panel; also for maps ({id: options}), where `id` names the field with the key.
      // A new entry that is not complete yet (`need`) stays here and out of the configuration; `found`: incomplete ones that were in it already stay
      list(ed) {
        const label = node('div', {className: 'label'}), help = node('div', {className: 'help'}), rows = node('div', {className: 'rows'}), adder = node('div');
        const sort = node('ha-sortable', {handleSelector: '.handle', draggableSelector: '.row'}, rows), el = node('div', {className: 'list'}, label, help, sort, adder);
        let part, value, set, items = null, sent, panels = [], open = -1, add, found = new WeakSet();
        const wide = x => (isMap(x) ? x : {[part.main]: x}), narrow = x => (part.main && !part.id && isMap(x) && Object.keys(x).length === 1 && x[part.main] !== undefined ? x[part.main] : x);
        const load = v => (v == null ? (part.preset?.() ?? []) : part.id ? Object.entries(v).map(([k, o]) => ({[part.id]: k, ...(part.scalar ? {[part.scalar]: o} : o)})) : [].concat(v)).map(wide);
        const save = () => { const done = items.filter(x => !part.need || part.need(x) || found.has(x));
          return !part.id ? done.map(narrow) : Object.fromEntries(done.filter(x => !blank(x[part.id])).map(x => [x[part.id], part.scalar ? x[part.scalar] : without(x, part.id)])); };
        const commit = () => { const all = save(), old = value[part.list], single = !part.id && all.length === 1 && old != null && !Array.isArray(old), v = blank(all) && !part.keep ? undefined : single ? all[0] : all; sent = JSON.stringify(v); draw();
          if (!same(v, value[part.list])) set(v === undefined ? without(value, part.list) : {...value, [part.list]: v}); };
        const insert = x => { items = [...items, x]; open = items.length - 1; panels.forEach(p => { p.el.expanded = false; }); commit(); };
        sort.addEventListener('item-moved', ev => { ev.stopPropagation(); const {oldIndex, newIndex} = ev.detail, L = [...items]; L.splice(newIndex, 0, ...L.splice(oldIndex, 1)); items = L; reset(); commit(); });
        const reset = () => { panels = []; rows.replaceChildren(); open = -1; };
        function draw() {
          while (panels.length > items.length) panels.pop().row.remove();
          items.forEach((x, i) => {
            let p = panels[i];
            if (!p) {
              p = VIEWS.panel(ed);
              const drop = node('ha-icon-button', {slot: 'icons', label: ed.t('remove')}, node('ha-icon', {icon: 'mdi:delete'}));
              drop.addEventListener('click', ev => { ev.stopPropagation(); items = items.filter((_, k) => k !== i); reset(); commit(); });
              p.el.prepend(node('ha-icon', {slot: 'leading-icon', className: 'handle', icon: 'mdi:drag', title: ed.t('move')})); p.el.append(drop);
              p.row = node('div', {className: 'row'}, p.el);
              panels.push(p); rows.append(p.row);
            }
            p.update({title: part.title(x, ed.hass) || ed.t('new_entry'), secondary: part.secondary?.(x, ed.hass), icon: part.icon?.(x, ed.hass), parts: part.parts, open: i === open}, x, v => { if (found.has(x) && !part.need(v)) found.add(v); items = items.map((y, k) => (k === i ? v : y)); commit(); });
          });
          sort.disabled = items.length < 2 || !!part.id;
          rows.classList.toggle('fixed', sort.disabled);
        }
        return {el, hass: h => { for (const p of panels) p.hass(h); add?.hass(h); }, update(p, v, s) {
          part = p; value = v; set = s;
          label.textContent = ed.t(p.label || p.list); help.textContent = p.help ? ed.t(p.help) : ''; help.hidden = !p.help;
          const now = JSON.stringify(v[p.list]);
          if (!items || now !== sent || (now === undefined && p.preset && !items.length)) { const L = load(v[p.list]); if (items?.length !== L.length) reset(); items = L; sent = now; for (const x of L) if (part.need && !part.need(x)) found.add(x); }
          draw();
          if (p.types) { add ||= VIEWS.fields(ed); if (!add.el.isConnected) adder.replaceChildren(add.el); const pick = () => add.update({fields: [F.select('add', part.types, {label: part.add || 'add'})]}, {}, x => { if (x.add) { insert(part.make(x.add)); pick(); } }); pick(); }
          else if (!adder.firstChild) { const b = node('ha-button', {appearance: 'filled', size: 's'}, node('ha-icon', {slot: 'start', icon: 'mdi:plus'}), ed.t(p.add || 'add')); b.addEventListener('click', () => insert(part.make?.() ?? {})); adder.append(b); }
        }};
      },
      // cards in this card: Home Assistant's editor of the vertical stack. `single`: one card, which becomes a row when a second is added
      cards(ed) {
        const label = node('div', {className: 'label'}), el = node('div', {className: 'list'}, label);
        let part, value, set, stack;
        const cards = () => { const c = value[part.cards]; return part.single ? (c ? [c] : []) : c || []; };
        const feed = () => { if (!stack) return; stack.hass = ed.hass; stack.lovelace = ed.lovelace; if (!same(cards(), stack._shown)) { stack._shown = cards(); if (stack._selectedCard >= cards().length) stack._selectedCard = 0; stack.setConfig({type: 'vertical-stack', cards: cards()}); } };
        haEditor('vertical-stack', {cards: []}).then(e => { if (!e) return;
          stack = e; stack._schema = [];                           // without the stack's own title
          stack.addEventListener('config-changed', ev => { ev.stopPropagation(); const L = ev.detail.config.cards || [];
            if (same(L, cards())) return;
            stack._shown = part.single && L.length > 1 ? null : L;
            const v = !part.single ? L : L.length > 1 ? {type: 'horizontal-stack', cards: L} : L[0];
            set(v === undefined ? without(value, part.cards) : {...value, [part.cards]: v}); });
          el.append(stack); feed(); });
        return {el, hass: () => feed(), update(p, v, s) { part = p; value = v; set = s; label.textContent = ed.t(p.label || p.cards); feed(); }};
      },
      // the badges of Home Assistant's heading card
      badges(ed) {
        const label = node('div', {className: 'label'}), list = node('hui-heading-badges-editor'), el = node('div', {className: 'list'}, label, list);
        let part, value, set;
        const put = L => set(L.length ? {...value, [part.badges]: L} : without(value, part.badges));
        list.addEventListener('heading-badges-changed', ev => { ev.stopPropagation(); put(ev.detail.badges); });
        list.addEventListener('edit-heading-badge', ev => { ev.stopPropagation(); const i = ev.detail.index;
          el.dispatchEvent(new CustomEvent('edit-sub-element', {bubbles: true, composed: true, detail: {type: 'heading-badge', config: value[part.badges][i], saveConfig: c => put(value[part.badges].map((b, k) => (k === i ? c : b)))}})); });
        return {el, hass: h => { list.hass = h; }, update(p, v, s) { part = p; value = v; set = s; label.textContent = ed.t(p.label || p.badges); list.hass = ed.hass; if (!same(list.badges, v[p.badges] || [])) list.badges = v[p.badges] || []; }};
      },
      // conditions, as on any card
      visibility(ed) {
        const v = node('hui-card-visibility-editor'), el = node('div', {}, v);
        let set;
        v.addEventListener('value-changed', ev => { ev.stopPropagation(); set(ev.detail.value); });
        return {el, hass: h => { v.hass = h; }, update(p, x, s) { set = s; v.hass = ed.hass; v.config = x; }};
      },
    };
    const kindOf = p => ['panel', 'object', 'list', 'cards', 'badges', 'visibility'].find(k => p[k] !== undefined) || 'fields';
    // several parts below each other; fields that follow each other share a form
    function group(ed, box) {
      let views = [];
      return {hass: h => { for (const v of views) v.hass(h); }, update(parts, value, set) {
        const runs = [];
        for (const p of (typeof parts === 'function' ? parts(value) : parts).filter(Boolean)) {
          const kind = kindOf(p), last = runs[runs.length - 1];
          if (kind !== 'fields') runs.push({kind, id: `${kind}:${p[kind]}`, part: p}); else if (last?.kind === 'fields') last.part.fields.push(p); else runs.push({kind, id: 'fields', part: {fields: [p]}});
        }
        views = runs.map((r, i) => (views[i]?.id === r.id ? views[i] : Object.assign(VIEWS[r.kind](ed), {id: r.id})));
        runs.forEach((r, i) => { if (r.kind !== 'fields' && r.kind !== 'panel') views[i].el.dataset.option = r.kind === 'visibility' ? r.kind : r.part[r.kind]; });
        views.forEach((v, i) => { if (box.children[i] !== v.el) box.insertBefore(v.el, box.children[i] || null); });
        while (box.children.length > views.length) box.lastElementChild.remove();
        views.forEach((v, i) => v.update(runs[i].part, value, set));
      }};
    }

    // Home Assistant loads its editors when they are needed: ask a card of its own for its editor
    async function haEditor(type, config) {
      try { const h = await window.loadCardHelpers(); h.createCardElement({type, ...config}); await customElements.whenDefined(`hui-${type}-card`);
        return await customElements.get(`hui-${type}-card`).getConfigElement(); } catch (e) { return null; }
    }
    let ready, loaded = false;
    const load = () => (ready ||= haEditor('heading', {heading: ''}).then(() => { loaded = true; }));

    const TEXT = {
      en: {add: 'Add', remove: 'Remove', move: 'Move', new_entry: 'New entry', name: 'Name', title: 'Title', icon: 'Icon', color: 'Colour', entity: 'Entity', entities: 'Entities', tap_action: 'Tap action', confirm: 'Ask first', h_confirm: 'The question shown before the action runs.', show_title: 'Show title', header: 'Header',
        h_patterns: '* stands for any text, /…/ is a regular expression.', h_wildcards: '* stands for any text.'},
      de: {add: 'Hinzufügen', remove: 'Entfernen', move: 'Verschieben', new_entry: 'Neuer Eintrag', name: 'Name', title: 'Titel', icon: 'Symbol', color: 'Farbe', entity: 'Entität', entities: 'Entitäten', tap_action: 'Aktion beim Tippen', confirm: 'Nachfrage', h_confirm: 'Diese Frage erscheint, bevor die Aktion ausgeführt wird.', show_title: 'Titel anzeigen', header: 'Kopf',
        h_patterns: '* steht für beliebigen Text, /…/ ist ein regulärer Ausdruck.', h_wildcards: '* steht für beliebigen Text.'},
    };
    const CSS = `:host, .in, .list { display:flex; flex-direction:column; } :host, .in { gap:24px; } .in { padding:12px 0; } .list { gap:8px; }
.label { font-size:14px; font-weight:500; color:var(--primary-text-color); } .help { font-size:12px; color:var(--secondary-text-color); } [hidden] { display:none !important; }
.rows { display:flex; flex-direction:column; gap:8px; } .handle { cursor:grab; color:var(--secondary-text-color); } .fixed .handle { display:none; } ha-icon[slot=leading-icon] { margin-inline-end:8px; color:var(--secondary-text-color); }
ha-expansion-panel { --expansion-panel-summary-padding:0 8px; --expansion-panel-content-padding:0 12px; } ha-icon-button { color:var(--secondary-text-color); } ha-icon-button ha-icon { display:flex; }`;

    // defines the editor element of a card. parts(config, t, hass) lists what it shows; texts: {en: {…}, de: {…}}
    function define(tag, parts, texts) {
      class CardEditor extends HTMLElement {
        static texts = {en: {...TEXT.en, ...texts.en}, de: {...TEXT.de, ...texts.de}};
        constructor() { super(); this.attachShadow({mode: 'open'}).append(node('style', {textContent: CSS})); this._box = this.shadowRoot; }
        has(k) { return k in texts.en || k in TEXT.en; }
        t(k) { const l = String(this._hass?.locale?.language || this._hass?.language || 'en').toLowerCase().split(/[-_]/)[0]; return texts[l]?.[k] ?? TEXT[l]?.[k] ?? texts.en[k] ?? TEXT.en[k] ?? k; }
        setConfig(c) { this._config = c; this._draw(); }
        set hass(h) { const first = !this._hass; this._hass = h; if (first) this._draw(); else this._group?.hass(h); }
        get hass() { return this._hass; }
        set lovelace(l) { this._lovelace = l; this._group?.hass(this._hass); }
        get lovelace() { return this._lovelace; }
        _draw() {
          if (!loaded) { load().then(() => this._draw()); return; }
          if (!this._config || !this._hass) return;
          if (!this._group) { const box = node('div', {className: 'in'}); box.style.padding = 0; this._box.append(box); this._group = group(this, box); }
          this._group.update(parts(this._config, k => this.t(k), this._hass), this._config, c => {
            this._config = c;
            this.dispatchEvent(new CustomEvent('config-changed', {bubbles: true, composed: true, detail: {config: c}}));
            this._draw();
          });
        }
      }
      if (!customElements.get(tag)) customElements.define(tag, CardEditor);
      return () => document.createElement(tag);
    }
    // a colour as Home Assistant's colour picker writes it ("deep-purple") or any CSS colour
    const NAMED = /^(primary|accent|red|pink|(deep-)?purple|indigo|(light-)?blue|cyan|teal|(light-)?green|lime|yellow|amber|(deep-)?orange|brown|(light-|dark-|blue-)?grey|black|white)$/;
    const color = c => (NAMED.test(c) ? `var(--${c}-color, ${c})` : c);
    return {F, define, color};
  })();
  const SENSOR = {entity: {filter: {domain: 'sensor', integration: PLATFORM}}}, LABEL = {en: 'Reminder sensor', de: 'Erinnerungssensor'};
  const editor = (() => {
    const {F, define} = EditorKit;
    return define(`${TAG}-editor`, c => [F.field('entity', SENSOR, {helper: 'h_entity'}), F.flag('show_upcoming'), F.off(F.text('title'), 'show_header'), ...(c.title === false ? [] : [F.icon()]), F.action('tap_action', {preset: 'navigate'}), F.confirm()], {
      en: {entity: LABEL.en, h_entity: 'Empty: found by itself.', show_upcoming: 'Show the reminders of the next 24 hours', show_header: 'Show the header', h_tap_action: 'Default: opens the calendar.'},
      de: {entity: LABEL.de, h_entity: 'Leer: findet sich selbst.', show_upcoming: 'Erinnerungen der nächsten 24 Stunden anzeigen', show_header: 'Kopf anzeigen', h_tap_action: 'Standard: öffnet den Kalender.'},
    });
  })();
=======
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
    static getConfigElement() { return editor(); }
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
    window.statusChips.push({type: 'caldav-reminders', name: 'Calendar reminders', schema: [{name: 'entity', label: LABEL, selector: SENSOR}], chips});
  }
  // exported for the tests
  window.CaldavRemindersCard = Object.assign(CaldavRemindersCard, {VERSION, when, chips});
})();
