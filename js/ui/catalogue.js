/*
 * Testing Portal – Catalogue (#catalogue): every check of the app, as the validation
 * catalogue describes it, with what the app does for it (0.4.2-m3, docs/specs/catalogue-page.md).
 *
 * Data: config/catalogue-view.json, made on every build from the catalogue document
 * (docs/reference/validation-catalogue.md) and the app's configuration by
 * tools/catalogue-view.js; read when the page or a rule pop-up is first opened.
 *
 * Page: tiles, a submenu that stays at the top (sections, search, Filters), the
 * sections of the document the page shows (config/catalogue-page.json) and a card
 * per check. A card opens to the catalogue's text, the app's details for each part,
 * the settings it reads with their values in use, and, folded, how it is checked
 * (Schematron rule, JavaScript functions, fix action).
 * Live: severities, codes and on/off follow the settings in use (built-in, or a
 * settings file loaded on About for this session).
 *
 * Addresses: #catalogue, #catalogue/<section> (overview, stage-4, scope, countries),
 * #catalogue/<check> (4.28) and #catalogue/<check>-<part> (4.2-age). The submenu
 * changes the address without a new history entry.
 *
 * The card's body is also the content of the rule pop-up of the results
 * (js/ui/rule-popup.js): TP.ui.catalogue.cardBody.
 */
(function (g) {
  'use strict';
  const TP = g.TP = g.TP || {};
  const { ic, esc, dateLabel } = TP.ui.h;

  const FILE = 'config/catalogue-view.json';
  let data = null, byId = new Map(), qOf = new Map(), loading = null, loadError = null;

  // kept while the app is open
  const filt = { st: new Set(), sev: new Set(), built: new Set(), fix: new Set(), q: '' };
  const ui = { panel: false, open: new Set(), target: null, live: new Map() };

  const STATUS = [['yes', 'Runs'], ['off', 'Off'], ['silent', 'Cannot fire'], ['covered', 'Covered by'], ['notbuilt', 'Not built']];
  const TAG = Object.fromEntries(STATUS);
  const PREFIX = { yes: /^Yes\b[,;:]?\s*/, off: /^Off\b:?\s*/, silent: /^Built, but cannot fire:?\s*/, covered: /^Covered by\s*/, notbuilt: /^Not built:?\s*/ };
  // the catalogue's legend: E = Error, W = Warning, I = Info (the report calls I a hint)
  const SEVW = { E: 'Error', W: 'Warning', I: 'Info' };
  const SEVIC = { E: 'x', W: 'warn', I: 'info' };
  const SEV_SETTING = { E: 'an error', W: 'a warning', I: 'information' };
  const BUILT = [['js', 'JavaScript'], ['parser', 'XML parser (libxml2)'], ['xsd', 'XSD (libxml2)'], ['sch', 'Schematron'], ['schjs', 'Schematron + JS'], ['none', 'None']];
  const BUILT_KEY = { JavaScript: 'js', 'XML parser (libxml2)': 'parser', 'XSD (libxml2)': 'xsd', Schematron: 'sch', 'Schematron + JS': 'schjs' };
  const BTAG = { js: 'js', parser: 'xsd', xsd: 'xsd', sch: 'sch', schjs: 'schjs' };
  const FIX = [['ticked', 'Corrected, ticked'], ['calc', 'Corrected, not ticked'], ['sample', 'Sample value'], ['entry', 'To enter'], ['choice', 'Chosen'], ['manual', 'Manual'], ['stop', 'Run stops'], ['none', 'No fix']];
  const FIXW = Object.fromEntries(FIX);
  const FIXCLS = { ticked: 'corr', calc: 'corr', sample: 'smp', entry: 'ent', choice: 'cho', manual: 'todo', stop: 'cho', none: 'todo' };
  const GROUPS = [['st', 'In the app', STATUS], ['sev', 'Severity', [['E', 'Error'], ['W', 'Warning'], ['I', 'Info']]], ['built', 'Built in', BUILT], ['fix', 'Fix the errors', FIX]];
  const builtKey = b => (!b || b === '–' ? 'none' : BUILT_KEY[b.split(': ')[0]] || 'schjs');
  const fixKey = f => (!f ? 'none' : f.kind === 'calculated' ? (f.ticked ? 'ticked' : 'calc') : f.kind);

  /* ---------------- data ---------------- */
  function load() {
    if (data) return Promise.resolve(data);
    if (loading) return loading;
    loading = TP.assets.json(FILE)
      .then(d => { setData(d); return d; })
      .catch(err => { loadError = String(err && err.message || err); throw err; })
      .finally(() => { loading = null; });
    return loading;
  }
  function setData(d) {
    data = d; loadError = null;
    byId = new Map(d ? d.checks.map(c => [c.id, c]) : []);
    qOf = new Map(d ? d.checks.map(c => [c.id, searchText(c, d)]) : []);
  }
  const plain = s => String(s == null ? '' : s).replace(/\[([^\]]+)\]\([^)]+\)/g, '$1').replace(/[`*]/g, '');
  function searchText(c, d) {
    const vs = c.variants || [];
    return [c.id, plain(c.check), c.sev, c.code, plain(c.app), c.built, c.group, c.appTitle, c.notBuiltWhy,
      ...vs.flatMap(v => [v.key, v.title, v.hint, v.code, ...v.msgs, ...v.keys, ...v.fns, ...v.fns.map(f => (d.fns || {})[f]),
        v.fix.field, v.fix.note, v.fix.text, v.fix.action, ...(v.asserts || []).flatMap(a => [a.id, a.context, a.test, a.subject])])]
      .filter(Boolean).join(' ').toLowerCase();
  }

  const engines = () => (TP.validation && TP.validation.engines) || {};
  // null until the app has read its settings (the page can be drawn before): then the document's status is shown
  const settingsInUse = () => engines().settings || null;
  const sourceInUse = () => engines().settingsSource || { kind: 'built-in' };

  /* severity cell of the catalogue: "E", "E/W", "E (age W)", "E (W without service level)" */
  function sevParse(sev) {
    const m = /^([EWI])(?:\/([EWI]))?(?: \((?:(.*?) ([EWI])|([EWI]) (.*?))\))?$/.exec(sev || '');
    if (!m) return { main: null, sevs: [], part: null };
    const [, a, b, note1, s1, s2, note2] = m;
    const ps = s1 || s2;
    return { main: a, second: b || null, part: ps ? { sev: ps, note: s1 ? note1 : note2 } : null, sevs: [...new Set([a, b, ps].filter(Boolean))] };
  }

  /* settings.checks for one part, as TP.report.build applies them: the check's entry, then the part's (stages 2–10) */
  function overrideOf(st, c, v) {
    if (!(c.stage >= 2 && c.stage <= 10)) return null;
    const ch = (st && st.checks) || {};
    const obj = o => (o && typeof o === 'object' && !Array.isArray(o) ? o : null);
    const a = obj(ch[c.id]), b = v && v.part ? obj(ch[v.key]) : null;
    return a || b ? { ...(a || {}), ...(b || {}) } : null;
  }

  /*
   * "An empty setting switches its check off": a part waits while the settings it needs are empty
   * (offKeys, empty in the built-in settings; tools/catalogue-view.js), or when another setting it
   * reads has been emptied.
   */
  const isEmpty = x => x == null || x === '' || (Array.isArray(x) && !x.length) || (typeof x === 'object' && !Array.isArray(x) && !Object.keys(x).some(k => !k.startsWith('_')));
  const waits = (v, st) => (!!v.offKeys && v.offKeys.every(k => isEmpty(getPath(st, k))))
    || v.keys.some(k => k !== 'app.maxFileMB' && !(v.offKeys || []).includes(k) && isEmpty(getPath(st, k)));

  /* a check with the settings st: parts with their severity, code and on/off; status, severities, fix kinds */
  function live(c, st) {
    const parts = (c.variants || []).map(v => {
      const o = st ? overrideOf(st, c, v) : null;
      const changed = !!(o && (o.severity || o.enabled === false || o.code !== undefined));
      return { v, sev: (o && o.severity) || v.sev, code: o && o.code !== undefined ? (o.code || null) : v.code, on: !(o && o.enabled === false), idle: st ? waits(v, st) : false, changed, o: changed ? o : null };
    });
    let status = c.status;
    // off in the catalogue because its settings are empty, and a value is set now: it runs
    if (st && status === 'off' && c.emptySettings && parts.some(p => p.on && !p.idle)) status = 'yes';
    if ((status === 'yes' || status === 'silent') && parts.length && parts.every(p => !p.on || p.idle)) status = 'off';
    const doc = sevParse(c.sev);
    const onParts = parts.filter(p => p.on);
    const sevs = parts.length ? [...new Set((onParts.length ? onParts : parts).map(p => p.sev))] : doc.sevs;
    const main = parts.length ? (onParts[0] || parts[0]).sev : doc.main || 'I';
    const codes = parts.length ? [...new Set(onParts.map(p => p.code).filter(Boolean))] : (c.code && c.code !== '–' ? [c.code] : []);
    return { status, parts, sevs, main, codes, built: builtKey(c.built), fixes: [...new Set(parts.map(p => fixKey(p.v.fix)))], changed: parts.some(p => p.changed) };
  }

  /* ---------------- text ---------------- */
  // the document's inline Markdown: [text](https://…), `code`, **bold**
  function inline(s) {
    return esc(s)
      .replace(/\[([^\]]+)\]\((https:\/\/[^)\s]+)\)/g, (m, t, u) => `<a class="link" href="${u}" target="_blank" rel="noopener">${t}</a>`)
      .replace(/`([^`]+)`/g, '<span class="code">$1</span>')
      .replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>');
  }
  const msgHtml = m => esc(m).replace(/‹([^›]*)›/g, '<span class="ph">$1</span>');
  const sevDot = (s, small) => `<span class="sev ${s}${small ? ' sm' : ''}" title="${SEVW[s]}">${ic(SEVIC[s], small ? 13 : 18)}</span>`;
  const getPath = (obj, p) => p.split('.').reduce((o, k) => (o && typeof o === 'object' && k in o ? o[k] : undefined), obj);
  function showValue(v) {
    if (v === undefined) return 'not set';
    if (v === null) return 'not set (the check is off)';
    if (Array.isArray(v)) return v.length ? (v.length > 12 ? `${v.slice(0, 12).join(', ')} … (${v.length} in all)` : v.join(', ')) : '(empty list: the check is off)';
    if (typeof v === 'object') {
      const s = Object.entries(v).filter(([k]) => !k.startsWith('_')).map(([k, x]) => `${k}: ${Array.isArray(x) ? (x.length > 8 ? x.slice(0, 8).join(', ') + ` … (${x.length})` : x.join(', ')) : x && typeof x === 'object' ? '{…}' : x}`).join(' · ');
      return s.length > 420 ? s.slice(0, 420) + ' …' : s;
    }
    return String(v);
  }

  function sevCell(sev) {
    const p = sevParse(sev);
    if (!p.main) return esc(sev);
    let h = `${sevDot(p.main, true)} ${SEVW[p.main]}`;
    if (p.second) h += ` / ${sevDot(p.second, true)} ${SEVW[p.second]}`;
    if (p.part) h += ` <span class="muted">(${esc(p.part.note)}: ${SEVW[p.part.sev].toLowerCase()})</span>`;
    return h;
  }
  function builtCell(b) {
    if (!b || b === '–') return '<span class="muted">–</span>';
    const i = b.indexOf(': '), engine = i < 0 ? b : b.slice(0, i), detail = i < 0 ? '' : b.slice(i + 2);
    return `<span class="btag ${BTAG[builtKey(b)] || 'sch'}">${esc(engine)}</span>${detail ? `<span class="brest">JavaScript: ${esc(detail)}</span>` : ''}`;
  }
  const changeText = o => {
    const w = [];
    if (o.enabled === false) w.push('switched off');
    if (o.severity) w.push(`reported as ${SEV_SETTING[o.severity] || o.severity}`);
    if (o.code !== undefined) w.push(`reason code ${o.code || 'none'}`);
    return w.join(', ');
  };
  function appCell(c, L) {
    const rest = (c.app || '').replace(PREFIX[c.status], '');
    const restText = rest && c.status !== 'covered' ? rest[0].toUpperCase() + rest.slice(1) : rest;
    const liveTag = L.status !== c.status ? `<span class="atag ${L.status}">${TAG[L.status]}</span>` : '';
    return `${liveTag}<span class="atag ${c.status}${liveTag ? ' was' : ''}">${TAG[c.status]}</span>${restText ? ` <span class="arest">${inline(restText)}</span>` : ''}`;
  }
  function fixHtml(f) {
    const k = fixKey(f);
    const tag = `<span class="ctag ${FIXCLS[k]}">${FIXW[k]}</span>`;
    if (k === 'none') return `${tag} <span class="muted">Fix the errors proposes nothing for it.</span>`;
    if (k === 'manual' || k === 'stop') return `${tag}<p class="fx">${esc(f.text)}</p>`;
    const more = [];
    if (f.sample) more.push(`sample value <span class="code">${esc(f.sample)}</span>`);
    if (f.options) more.push(`options ${f.options.map(o => `<span class="code">${esc(o)}</span>`).join(', ')}${f.def ? `, default <span class="code">${esc(f.def)}</span>` : ''}`);
    if (f.check) more.push(`the typed value is checked as <span class="code">${esc(f.check)}</span>`);
    return `${tag}${f.field ? ` <b>${esc(f.field)}</b>` : ''}${f.changes ? ' <span class="chg">Changes the payment</span>' : ''}${f.note ? `<p class="fx">${esc(f.note)}</p>` : ''}${more.length ? `<p class="fx muted">${more.join(' · ')}</p>` : ''}`;
  }

  /* ---------------- a card's body (also the rule pop-up) ---------------- */
  const kvList = rows => `<dl class="kv2">${rows.map(([k, x, full]) => `<div class="${full ? 'full' : ''}"><dt>${k}</dt><dd>${x}</dd></div>`).join('')}</dl>`;
  const valueOf = (st, k) => (k === 'app.maxFileMB' ? `${(engines().config || {}).maxFileMB || 20} MB` : !st ? '(the settings are still loading)' : showValue(getPath(st, k)));

  function partBlock(c, P, L, opts) {
    const v = P.v, multi = L.parts.length > 1, rows = [];
    const sevNow = P.on ? `${sevDot(P.sev, true)} ${SEVW[P.sev]}` : '<span class="atag off">Off</span>';
    const emptyNow = P.on && P.idle && opts.st ? v.keys.filter(k => k !== 'app.maxFileMB' && isEmpty(getPath(opts.st, k))) : [];
    const idle = emptyNow.length ? `<span class="setnote">${ic('info', 16)}<span>Finds nothing while ${emptyNow.length > 1 ? 'these settings are' : 'this setting is'} empty: ${emptyNow.map(k => `<span class="code">${esc(k)}</span>`).join(', ')}.</span></span>` : '';
    if (multi) rows.push(['Finding title in the report', esc(v.title || '–'), true]);
    rows.push([opts.popup ? 'Severity and code in this run' : 'Severity and code in the app', `${sevNow} · ${v.code || P.code ? `<span class="code">${esc(P.code || '–')}</span>` : '<span class="muted">no reason code</span>'}`
      + (P.changed ? `<span class="setnote">${ic('info', 16)}<span>Changed by the settings: ${esc(changeText(P.o))}${P.o._why ? `. ${esc(P.o._why)}` : ''}</span></span>` : '') + idle]);
    if (v.levels.length || c.stage <= 2) rows.push(['Reported at', esc(v.levels.length ? v.levels.join(' · ') : c.stage <= 1 ? 'The file (the run stops)' : 'The element with the schema error')]);
    if (v.types.length) rows.push([v.neg ? 'Not for payment types' : 'Payment types', esc(v.types.map(t => (data.types || {})[t] || t).join(', '))]);
    if (v.hint) rows.push(['How to fix (hint)', esc(v.hint), true]);
    if (v.msgs.length) rows.push(['Message in the report', `<ul class="msgs">${v.msgs.map(m => `<li>${msgHtml(m)}</li>`).join('')}</ul>`, true]);
    if (v.keys.length) {
      rows.push([opts.popup ? 'Settings it reads, as in this run' : 'Settings it reads, as in use', `<ul class="sets">${v.keys.map(k => `<li><span class="code">${esc(k)}</span> = ${esc(valueOf(opts.st, k))}</li>`).join('')}</ul>`, true]);
    }
    rows.push(['Fix the errors', fixHtml(v.fix), true]);
    const head = multi ? `<h4><span class="code">${esc(v.key)}</span> ${esc(v.title || '')}${opts.part === (v.part || '') && opts.popup ? ' <span class="atag here">This finding</span>' : ''}</h4>` : '';
    return `<div class="cvar${P.on && !P.idle ? '' : ' off'}" id="${opts.popup ? 'rp' : 'cv'}-${esc(v.key)}" data-key="${esc(v.key)}">${head}${kvList(rows)}</div>`;
  }

  function techBlock(c, L) {
    const fns = [...new Set(L.parts.flatMap(P => P.v.fns))];
    let h = '';
    if (c.impl) h += `<p>${esc(c.impl)}</p>`;
    for (const P of L.parts) {
      const v = P.v;
      if (c.stage > 2) {
        if (!(v.asserts || []).length) h += `<p class="muted">${L.parts.length > 1 ? `<span class="code">${esc(v.key)}</span>: ` : ''}no Schematron rule in the rule files.</p>`;
        for (const a of v.asserts || []) {
          h += `<div class="crule"><div class="rmeta"><span class="code">${esc(a.file)}</span> · <span class="code">${esc(a.kind)} ${esc(a.id)}</span>${a.flag ? ` · flag <span class="code">${esc(a.flag)}</span>` : ''}</div>`
            + `<div class="src"><div><i>context</i><code>${esc(a.context)}</code></div><div><i>${a.kind === 'report' ? 'fires if' : 'test'}</i><code>${esc(a.test)}</code></div>${a.subject ? `<div><i>points at</i><code>${esc(a.subject)}</code></div>` : ''}</div></div>`;
        }
      }
      if (v.fix && v.fix.action) h += `<p class="fx">Fix action${L.parts.length > 1 ? ` of <span class="code">${esc(v.key)}</span>` : ''}: <span class="code">${esc(v.fix.action)}</span> (js/fix/actions)${v.fix.element ? `, element <span class="code">${esc(v.fix.element)}</span>` : ''}</p>`;
    }
    if (fns.length) h += `<h5>JavaScript functions it calls</h5><ul class="sets">${fns.map(f => `<li><span class="code">${esc(f)}</span>${(data.fns || {})[f] ? ` – ${esc(data.fns[f])}` : ''}</li>`).join('')}</ul>`;
    return h ? `<details class="impl"><summary>${ic('chev', 18)}How it is checked</summary>${h}</details>` : '';
  }

  /*
   * The body of a check. opts: { st: settings (default: in use), popup: true in the rule pop-up,
   * part: the finding's part ('' for the check itself) – that part comes first }
   */
  function cardBody(c, opts = {}) {
    opts = { ...opts, st: opts.st || settingsInUse() };
    const L = live(c, opts.st);
    const rows = [];
    if (!opts.popup) rows.push([`What is checked${c.label === 'Hint' ? ' (hint)' : ''}`, inline(c.check), true]);
    rows.push(['In the app', appCell(c, L), true]);
    rows.push(['Built in', builtCell(c.built)]);
    rows.push(['Stage', `${c.stage} · ${esc(stageTitle(c.sec))}${c.group ? ` <span class="muted">· ${esc(c.group)}</span>` : ''}`]);
    rows.push(['Severity in the catalogue', sevCell(c.sev)]);
    rows.push(['Reason code in the catalogue', c.code && c.code !== '–' ? `<span class="code">${esc(c.code)}</span>` : '<span class="muted">–</span>']);
    if (c.notBuiltWhy && c.status === 'notbuilt') rows.push(['Why not built', esc(c.notBuiltWhy), true]);
    if (L.parts.length === 1 && c.appTitle) rows.push(['Finding title in the report', esc(L.parts[0].v.title || c.appTitle), true]);
    let parts = L.parts;
    if (opts.part != null) {
      const i = parts.findIndex(P => (P.v.part || '') === opts.part);
      if (i > 0) parts = [parts[i], ...parts.slice(0, i), ...parts.slice(i + 1)];
    }
    const L2 = { ...L, parts };
    const many = parts.length > 1;
    return kvList(rows)
      + (parts.length ? `${many ? `<h4 class="parts-h">${parts.length} parts</h4>` : ''}${parts.map(P => partBlock(c, P, L2, opts)).join('')}` : '')
      + techBlock(c, L2);
  }
  function stageTitle(secId) {
    const s = data && data.sections.find(x => x.id === secId);
    return s ? s.title : secId;
  }

  /* ---------------- the page ---------------- */
  function card(c, L) {
    const open = ui.open.has(c.id);
    const sub = c.status === 'yes' || c.status === 'off' || c.status === 'silent' ? (c.appTitle ? `In the report: ${c.appTitle}` : '') : plain(c.app);
    const nParts = (c.variants || []).length;
    return `<li class="find catcard ${L.status}${open ? ' open' : ''}" id="c-${esc(c.id)}" data-id="${esc(c.id)}">
  <button class="fhead" data-act="cat-card" data-id="${esc(c.id)}" aria-expanded="${open}" data-fid="cc-${esc(c.id)}">${sevDot(L.main)}<span class="ftxt"><b>${esc(plain(c.check))}</b>${sub ? `<small>${esc(sub)}</small>` : ''}</span><span class="fmeta"><span class="rid">${esc(c.id)}${nParts > 1 ? ` · ${nParts} parts` : ''}${L.codes.length ? ` · <span class="code">${esc(L.codes.join(', '))}</span>` : ''}</span><span class="atag ${L.status}">${TAG[L.status]}</span></span>${ic('chev')}</button>
  <div class="fbody"${open ? '' : ' hidden'}>${open ? cardBody(c) + cardFoot(c) : ''}</div></li>`;
  }
  const cardFoot = c => `<div class="factions"><button class="btn sec sm" data-act="cat-link" data-id="${esc(c.id)}">${ic('copy', 18)}Copy the link to ${esc(c.id)}</button></div>`;

  function plainTable(t) {
    const stageCol = t.head[0] === 'Stage';
    const th = t.head.map(h => `<th>${esc(h)}</th>`).join('');
    const trs = t.rows.map(r => `<tr>${r.map((cell, j) => {
      const m = stageCol && j === 0 ? /^(\d+) (.+)$/.exec(cell) : null;
      const x = m ? `<button class="link" data-act="cat-go" data-id="stage-${m[1]}">${esc(m[1])} ${esc(m[2])}</button>` : inline(cell);
      return `<td data-l="${esc(t.head[j])}">${x}</td>`;
    }).join('')}</tr>`).join('\n');
    return `<div class="tblwrap"><table class="tbl stack"><thead><tr>${th}</tr></thead><tbody>${trs}</tbody></table></div>`;
  }
  function countriesTable() {
    const yes = b => (b === true ? 'Yes' : b === false ? 'No' : '–');
    const rows = (data.countries || []).map(c => `<tr><td data-l="Country">${esc(c.name)} <span class="code muted">${esc(c.code)}</span></td><td data-l="Currency" class="code">${esc(c.currency || '–')}</td><td data-l="SEPA">${yes(c.sepa)}</td>`
      + `<td data-l="Versions">${esc((c.versions || []).map(v => 'pain.001.001.' + v).join(', ') || '–')}</td><td data-l="IBAN length" class="num">${esc(c.ibanLength || '–')}</td><td data-l="Character set">${esc(c.charset === 'basic-latin' ? 'Basic Latin' : c.charset || '–')}</td></tr>`).join('\n');
    return `<div class="tblwrap"><table class="tbl stack"><thead><tr><th>Country</th><th>Currency</th><th>SEPA</th><th>Accepted versions</th><th class="num">IBAN length</th><th>Character set</th></tr></thead><tbody>${rows}</tbody></table></div>`;
  }
  function block(b) {
    if (b.p != null) return `<p>${inline(b.p)}</p>`;
    if (b.h3 != null) return `<h3 class="lvl">${esc(b.h3)}</h3>`;
    if (b.ul) return `<ul class="catul">${b.ul.map(x => `<li>${inline(x)}</li>`).join('')}</ul>`;
    if (b.ol) return `<ol class="catol">${b.ol.map(x => `<li>${inline(x)}</li>`).join('')}</ol>`;
    if (b.tasks) return `<ul class="catul">${b.tasks.map(t => `<li>${inline(t.text)}</li>`).join('')}</ul>`;
    if (b.table) return plainTable(b.table);
    if (b.countries) return countriesTable();
    if (b.checks) return `<ul class="finds catfinds">${b.checks.ids.map(id => byId.get(id)).filter(Boolean).map(c => card(c, ui.live.get(c.id))).join('\n')}</ul>`;
    return '';
  }
  function section(s) {
    const n = s.stage != null ? data.checks.filter(c => c.sec === s.id).length : 0;
    const head = s.stage != null
      ? `<h2 class="sec-h stage-h" tabindex="-1"><span class="n">${s.stage}</span><span>${esc(s.title)}${s.note ? ` <span class="muted">(${esc(s.note)})</span>` : ''}</span>${n ? `<span class="cnt">${n} check${n > 1 ? 's' : ''}</span>` : ''}</h2>`
      : `<h2 class="sec-h" tabindex="-1">${esc(s.title)}</h2>`;
    // group headings belong to the list after them (hidden with it when a filter leaves it empty)
    let html = '', pendingH3 = '';
    for (const b of s.blocks) {
      if (b.h3 != null) { pendingH3 = block(b); continue; }
      if (b.checks) { html += `<div class="catgroup">${pendingH3}${block(b)}</div>`; pendingH3 = ''; continue; }
      html += pendingH3 + block(b); pendingH3 = '';
    }
    return `<section class="catsec${s.stage != null ? ' stage' : ''}" id="cat-${esc(s.id)}" data-sec="${esc(s.id)}">${head}\n${html + pendingH3}</section>`;
  }

  const NAV_LABEL = { overview: 'Overview', scope: 'Out of scope', countries: 'Countries' };
  function submenu() {
    const links = data.sections.map(s => s.stage != null
      ? `<a class="sn" href="#catalogue/${esc(s.id)}" data-act="cat-go" data-id="${esc(s.id)}" title="Stage ${s.stage} · ${esc(s.title)}"><span class="vh">Stage </span>${s.stage}</a>`
      : `<a href="#catalogue/${esc(s.id)}" data-act="cat-go" data-id="${esc(s.id)}">${esc(NAV_LABEL[s.id] || s.title)}</a>`).join('');
    const chips = GROUPS.map(([g, label, vals]) => `<div class="fgrp" role="group" aria-label="${esc(label)}"><b>${esc(label)}</b><div class="chips">${vals.map(([v, w]) => {
      const n = data.checks.filter(c => has(g, ui.live.get(c.id), v)).length;
      return `<button class="fchip f-${g} v-${v}" data-act="cat-f" data-g="${g}" data-v="${v}" aria-pressed="false" data-fid="cf-${g}-${v}"${n ? '' : ' disabled'}>${esc(w)} <b>${n}</b></button>`;
    }).join('')}</div></div>`).join('');
    return `<div class="catnav" id="catnav">
      <div class="catnav-row">
        <nav class="catnav-links" id="catlinks" aria-label="Catalogue sections">${links}</nav>
        <div class="catnav-tools">
          <label class="search">${ic('search', 18)}<input type="search" id="cq" placeholder="Search checks" aria-label="Search checks: ID, text, code, setting or function" data-fid="cq"></label>
          <button class="btn sec sm catfbtn" data-act="cat-panel" aria-expanded="${ui.panel}" aria-controls="catfp" data-fid="cfb">${ic('table', 18)}Filters<b class="fcount" id="cfn" hidden></b></button>
        </div>
      </div>
      <div class="catfp" id="catfp"${ui.panel ? '' : ' hidden'}>${chips}</div>
      <div class="cattags" id="cattags" hidden><span class="shown" id="cshown" aria-live="polite"></span><span class="tags" id="ctags"></span><button class="link" data-act="cat-clear" data-fid="cclr">Clear filters</button></div>
    </div>`;
  }
  // does the check have the value v in the filter group g
  function has(g, L, v) {
    if (g === 'st') return L.status === v;
    if (g === 'sev') return L.sevs.includes(v);
    if (g === 'built') return L.built === v;
    return L.fixes.includes(v);
  }

  function counts() {
    const n = { all: data.checks.length, app: 0 };
    for (const [k] of STATUS) n[k] = 0;
    for (const c of data.checks) { n[ui.live.get(c.id).status]++; if (/added in the app/i.test(c.app)) n.app++; }
    return n;
  }

  function render() {
    if (!data) {
      return `<section class="wrap catalogue"><h1 tabindex="-1">Validation catalogue</h1>
        ${loadError ? `<p class="boot bad">The catalogue could not be loaded: ${esc(loadError)}</p>` : '<p class="boot">Loading the catalogue…</p>'}</section>`;
    }
    const st = settingsInUse(), src = sourceInUse();
    ui.live = new Map(data.checks.map(c => [c.id, live(c, st)]));
    const n = counts();
    const tile = (k, w, v) => `<button class="tile${k ? ` st-${k}` : ''}" data-act="cat-tile" data-v="${k || ''}"><b>${v}</b><span>${w}</span></button>`;
    return `<section class="wrap catalogue">
      <h1 tabindex="-1">Validation catalogue</h1>
      <p class="lead">Every check the Testing Portal runs on a pain.001 file, stage by stage: what the catalogue says, and what the app does with it. Open a check for its details.</p>
      <div class="tiles" role="group" aria-label="Checks by status in the app">
        ${tile('', 'checks', n.all)}${tile('yes', 'run', n.yes)}${tile('off', 'off', n.off)}${tile('silent', 'cannot fire', n.silent)}${tile('covered', 'covered by others', n.covered)}${tile('notbuilt', 'not built', n.notbuilt)}
      </div>
      <p class="catsrc">${ic('info', 18)}<span>Catalogue of ${esc(dateLabel(data.date))} (${esc(data.owner)}), app version ${esc(data.version)}${n.app ? `; ${n.app} checks are added in the app` : ''}.
        ${st ? `Severity, code and on/off follow the settings in use: ${src.kind === 'session' ? `<b>${esc(src.name)}</b>, loaded for this session` : 'the built-in settings'}. A country may change them in its file.` : 'The settings are still loading: until then the page shows what the catalogue says.'} <a class="link" href="#about">About › Settings</a></span></p>
      ${submenu()}
      <p class="catnone" id="cnone" hidden>No checks match these filters.</p>
      ${data.sections.map(section).join('\n')}
    </section>`;
  }

  /* ---------------- filters (in the page, no re-render) ---------------- */
  const active = () => filt.st.size + filt.sev.size + filt.built.size + filt.fix.size + (filt.q ? 1 : 0);
  function matches(c, L, f = filt) {
    const words = f.q ? f.q.split(/\s+/).filter(Boolean) : [];
    return (!f.st.size || f.st.has(L.status)) && (!f.sev.size || L.sevs.some(s => f.sev.has(s)))
      && (!f.built.size || f.built.has(L.built)) && (!f.fix.size || L.fixes.some(k => f.fix.has(k)))
      && (!words.length || words.every(w => (qOf.get(c.id) || '').includes(w)));
  }
  function apply() {
    const $ = id => document.getElementById(id);
    if (!$('catnav')) return;
    const on = active() > 0;
    let shown = 0;
    for (const li of document.querySelectorAll('.catcard')) {
      const c = byId.get(li.dataset.id), ok = matches(c, ui.live.get(c.id));
      li.hidden = !ok; if (ok) shown++;
    }
    for (const gr of document.querySelectorAll('.catgroup')) gr.hidden = !gr.querySelector('.catcard:not([hidden])');
    for (const sec of document.querySelectorAll('.catalogue .catsec')) sec.hidden = on && !sec.querySelector('.catcard:not([hidden])');
    for (const b of document.querySelectorAll('.catfp .fchip')) {
      const p = filt[b.dataset.g].has(b.dataset.v);
      b.classList.toggle('on', p); b.setAttribute('aria-pressed', String(p));
    }
    const nf = filt.st.size + filt.sev.size + filt.built.size + filt.fix.size;
    $('cfn').hidden = !nf; $('cfn').textContent = nf;
    $('cattags').hidden = !on;
    $('cshown').textContent = `${shown} of ${data.checks.length} checks`;
    const tags = [];
    for (const [g, , vals] of GROUPS) for (const [v, w] of vals) if (filt[g].has(v)) tags.push(`<button class="ftag" data-act="cat-untag" data-g="${g}" data-v="${v}" aria-label="Remove the filter ${esc(w)}" data-fid="ct-${g}-${v}">${esc(w)}${ic('x', 15)}</button>`);
    if (filt.q) tags.push(`<button class="ftag" data-act="cat-untag" data-g="q" aria-label="Remove the search" data-fid="ct-q">“${esc(filt.q)}”${ic('x', 15)}</button>`);
    $('ctags').innerHTML = tags.join('');
    $('cnone').hidden = !on || shown > 0;
    for (const t of document.querySelectorAll('.catalogue .tile')) {
      const v = t.dataset.v, p = v ? filt.st.size === 1 && filt.st.has(v) : false;
      t.classList.toggle('on', p); t.setAttribute('aria-pressed', String(p));
    }
    navHeight();
    spy();
  }
  function clearFilters() {
    for (const k of ['st', 'sev', 'built', 'fix']) filt[k].clear();
    filt.q = '';
    const q = document.getElementById('cq'); if (q) q.value = '';
  }

  /* ---------------- moving in the page ---------------- */
  function navHeight() {
    const nav = document.getElementById('catnav'), page = document.querySelector('.catalogue');
    if (nav && page) page.style.setProperty('--catnav-h', `${nav.offsetHeight}px`);
  }
  // the section at the top of the window is the current one in the submenu
  let spyQueued = false;
  function spy() {
    spyQueued = false;
    const nav = document.getElementById('catnav');
    if (!nav) return;
    const y = nav.getBoundingClientRect().bottom + 24;
    const secs = [...document.querySelectorAll('.catalogue .catsec:not([hidden])')];
    let cur = null;
    for (const s of secs) { if (s.getBoundingClientRect().top <= y) cur = s.dataset.sec; else break; }
    // at the end of the page the last sections cannot reach the top: the one chosen in the submenu, if it is in view, else the last
    if (secs.length && window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 2) {
      const chosen = ui.chosen && secs.find(s => s.dataset.sec === ui.chosen);
      cur = chosen && chosen.getBoundingClientRect().top < window.innerHeight ? ui.chosen : secs[secs.length - 1].dataset.sec;
    }
    for (const a of document.querySelectorAll('#catlinks a')) {
      const here = a.dataset.id === cur;
      if (here === (a.getAttribute('aria-current') === 'location')) continue;
      if (here) {
        a.setAttribute('aria-current', 'location');
        const box = document.getElementById('catlinks');
        if (box && box.scrollWidth > box.clientWidth) box.scrollLeft = Math.max(0, a.offsetLeft - box.clientWidth / 2 + a.offsetWidth / 2);
      } else a.removeAttribute('aria-current');
    }
  }
  if (typeof window !== 'undefined') {
    window.addEventListener('scroll', () => { if (!spyQueued && document.getElementById('catnav')) { spyQueued = true; requestAnimationFrame(spy); } }, { passive: true });
    window.addEventListener('resize', () => { if (document.getElementById('catnav')) { navHeight(); spy(); } });
    // printing: every card open, with its body
    window.addEventListener('beforeprint', () => {
      for (const li of document.querySelectorAll('.catcard')) { const b = li.querySelector('.fbody'); if (b && !b.innerHTML) b.innerHTML = cardBody(byId.get(li.dataset.id)); }
    });
  }
  const address = sub => { try { history.replaceState(null, '', `#catalogue${sub ? '/' + sub : ''}`); } catch (e) { /* the address stays */ } };

  function openCard(id, on = true) {
    const li = document.getElementById(`c-${id}`);
    if (!li) return null;
    const body = li.querySelector('.fbody'), btn = li.querySelector('.fhead');
    if (on) { if (!body.innerHTML) body.innerHTML = cardBody(byId.get(id)) + cardFoot(byId.get(id)); ui.open.add(id); }
    else ui.open.delete(id);
    body.hidden = !on; li.classList.toggle('open', on); btn.setAttribute('aria-expanded', String(on));
    return li;
  }
  function scrollToEl(el, focusEl) {
    navHeight();
    el.scrollIntoView({ block: 'start' });
    if (focusEl) focusEl.focus({ preventScroll: true });
  }
  /* a section, a check or a part of a check; filters that hide it are cleared */
  function goTo(sub) {
    if (!sub) return false;
    const sec = document.getElementById(`cat-${sub}`);
    if (sec) {
      if (sec.hidden) { clearFilters(); apply(); }
      scrollToEl(sec, sec.querySelector('h2'));
      return true;
    }
    const m = /^((?:\d+|X)\.(?:\d+|x))(?:-([a-z]+))?$/.exec(sub);
    const c = m && byId.get(m[1]);
    if (!c) return false;
    let li = document.getElementById(`c-${c.id}`);
    if (li && li.hidden) { clearFilters(); apply(); }
    li = openCard(c.id);
    if (!li) return false;
    const part = m[2] ? li.querySelector(`.cvar[data-key="${c.id}-${m[2]}"]`) : null;
    const target = part || li;
    for (const x of document.querySelectorAll('.catalogue .hl')) x.classList.remove('hl');
    target.classList.add('hl');
    scrollToEl(target, li.querySelector('.fhead'));
    return true;
  }

  let qTimer = null;
  function mount(state) {
    if (!data) {
      const again = () => { if (TP.app && TP.app.state.screen === 'catalogue') TP.app.render(); };
      load().then(again, again);
      return;
    }
    // opened before the settings were read: draw the page again as soon as they are (they come before the engines)
    if (!settingsInUse()) {
      let tries = 0;
      const check = () => {
        if (!TP.app || TP.app.state.screen !== 'catalogue') return;
        if (settingsInUse()) TP.app.render();
        else if (tries++ < 300) setTimeout(check, 100);
      };
      setTimeout(check, 100);
    }
    const q = document.getElementById('cq');
    if (q) {
      q.value = filt.q;
      q.addEventListener('input', () => { clearTimeout(qTimer); qTimer = setTimeout(() => { filt.q = q.value.trim().toLowerCase(); apply(); }, 80); });
      q.addEventListener('keydown', e => { if (e.key === 'Escape' && q.value) { q.value = ''; filt.q = ''; apply(); } });
    }
    apply();
    const sub = state && state.catSub;
    if (sub) {
      if (state) state.catSub = null;
      // after the page has its height (fonts, tables)
      requestAnimationFrame(() => { if (!goTo(sub)) address(''); });
    }
  }

  TP.ui.actions = TP.ui.actions || {};
  Object.assign(TP.ui.actions, {
    'cat-card': d => { const on = !ui.open.has(d.id); openCard(d.id, on); if (on) address(d.id); },
    'cat-go': d => { ui.chosen = d.id; if (goTo(d.id)) address(d.id); },
    'cat-f': d => { const s = filt[d.g]; s.has(d.v) ? s.delete(d.v) : s.add(d.v); apply(); },
    'cat-untag': d => { if (d.g === 'q') { filt.q = ''; const q = document.getElementById('cq'); if (q) q.value = ''; } else filt[d.g].delete(d.v); apply(); },
    'cat-clear': () => { clearFilters(); apply(); const q = document.getElementById('cq'); if (q) q.focus(); },
    'cat-tile': d => {
      const only = d.v && filt.st.size === 1 && filt.st.has(d.v);
      filt.st.clear(); if (d.v && !only) filt.st.add(d.v);
      apply();
      const nav = document.getElementById('catnav'); if (nav && nav.getBoundingClientRect().top > 0) nav.scrollIntoView({ block: 'start' });
    },
    'cat-panel': () => {
      ui.panel = !ui.panel;
      const p = document.getElementById('catfp'), b = document.querySelector('[data-act="cat-panel"]');
      if (p) p.hidden = !ui.panel; if (b) b.setAttribute('aria-expanded', String(ui.panel));
      navHeight();
    },
    'cat-link': async d => {
      const url = `${location.href.split('#')[0]}#catalogue/${d.id}`;
      const ok = TP.platform && await TP.platform.copyText(url);
      TP.ui.h.toast(ok ? `Link to ${d.id} copied` : `Could not copy: ${url}`, !ok);
    }
  });

  TP.ui.screens = TP.ui.screens || {};
  TP.ui.screens.catalogue = {
    view: render, mount, nav: 'catalogue', title: () => 'Catalogue', hash: '#catalogue',
    // #catalogue/<section or check>: the page, then the place (mount)
    route: (state, sub) => { state.catSub = sub || null; }
  };
  TP.ui.catalogue = { render, load, setData, live, cardBody, matches, inline, sevParse, overrideOf, FILE, filters: filt, data: () => data, byId: id => byId.get(id) };
  if (typeof process === 'object' && process.versions && process.versions.node && typeof module === 'object' && module.exports) module.exports = TP.ui.catalogue;
})(typeof self !== 'undefined' ? self : globalThis);
