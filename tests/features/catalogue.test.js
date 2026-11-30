/*
 * Testing Portal – tests of the Catalogue page (0.4.2-m3, docs/specs/catalogue-page.md).
 *
 * The page is made on every build from docs/reference/validation-catalogue.md
 * (tools/catalogue-view.js). Wording changes in the Markdown flow through; a
 * document that says something the app contradicts (status, Built in, severity,
 * reason code) stops the build here, so nothing is published. A new check marked
 * "Not built" or "Covered by" is fine. Entries of config/catalogue-page.json that
 * no longer match the document are printed as warnings (WARN), not failures.
 */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');

module.exports = async t => {
  const { ok, head, catalogue, TP, ROOT } = t;
  const read = p => fs.readFileSync(path.join(ROOT, p), 'utf8');
  const conv = require(path.join(ROOT, 'tools/update-catalogue.js'));
  const cv = require(path.join(ROOT, 'tools/catalogue-view.js'));
  const settings = JSON.parse(read('config/settings.json'));
  const md = read(conv.SOURCE);
  const doc = conv.convert(md);
  const rows = conv.checkRows(doc);

  /* ---------- what the document says against the app ---------- */
  const sch = fs.readdirSync(path.join(ROOT, 'rules/stages')).filter(f => f.endsWith('.sch')).map(f => read(`rules/stages/${f}`));
  const intake = read('js/validation/stages/stage0-intake.js') + read('js/validation/stages/stage1-identify.js');
  const xsdw = read('js/validation/xsd-worker.mjs');
  const inSch = id => sch.find(s => new RegExp(`<sch:(assert|report) id="R${id.replace('.', '\\.')}(-[a-z]+)?"`).test(s));
  const WHERE = {
    JavaScript: id => intake.includes(`('${id}'`),
    'XML parser (libxml2)': id => xsdw.includes(`'${id}'`) && !inSch(id),
    'XSD (libxml2)': id => xsdw.includes(`rule: '${id}'`),
    Schematron: id => !!inSch(id),
    'Schematron + JS': id => !!inSch(id) && /js:tp(?!Setting|In\b|Country|Today|Now|Shift|Allowed|CheckOn|SelectedCountry|Limit|PaymentTypeLabel|CharsetLabel|CcyDecimals)[A-Z]\w*\(/.test(inSch(id))
  };
  const sevOf = (id, part) => {
    const r = catalogue.rules[id], s = (settings.checks || {})[part ? `${id}-${part}` : id] || {};
    return s.severity || (part ? ((r.parts || {})[part] || {}).sev : null) || (part ? null : r.sev);
  };
  // every contradiction between the check rows of a document and the app: ["id: what"]
  // view: the page data of the same document (parts and the settings they need)
  function contradictions(list, view) {
    const out = [], bad = (id, what) => out.push(`${id}: ${what}`);
    const ids = list.map(r => r.id);
    for (const id of ids.filter((x, i) => ids.indexOf(x) !== i)) bad(id, 'listed twice');
    for (const id of [...Object.keys(catalogue.rules), ...Object.keys(catalogue.notImplemented || {})]) if (!ids.includes(id)) bad(id, 'a check of the app that the document does not list');
    for (const r of list) {
      const c = catalogue.rules[r.id], notBuilt = r.id in (catalogue.notImplemented || {});
      if (!c && !notBuilt) {
        // a check only in the document: fine while the app does not have it
        if (r.status !== 'notbuilt' && r.status !== 'covered') bad(r.id, `"${r.app.split(/[:;,.]/)[0]}" in the document, but the app has no such check: mark it Not built or Covered by`);
        else if (r.built !== '–') bad(r.id, `"Built in" is ${r.built}, but the app has no such check: use –`);
        continue;
      }
      const covered = !!(c || {}).coveredBy;
      if ((r.status === 'notbuilt') !== notBuilt) bad(r.id, notBuilt ? `"${r.app.split(/[:;,.]/)[0]}" in the document, but the app does not build it` : 'Not built in the document, but the app builds it');
      if ((r.status === 'covered') !== covered) bad(r.id, covered ? `the app reports it under ${c.coveredBy}: the document should say Covered by` : 'Covered by in the document, but the app reports it itself');
      if ((r.built === '–') !== (notBuilt || covered)) bad(r.id, `"Built in" is ${r.built}`);
      if (r.built !== '–') {
        const engine = r.built.split(': ')[0];
        if (!WHERE[engine] || !WHERE[engine](r.id) || (r.built.endsWith('payment type') && !/js:tp(PaymentType|BlockType)\(/.test(inSch(r.id) || ''))) bad(r.id, `"Built in" ${r.built} does not match where the app checks it`);
      }
      if (!c) continue;
      const m = /^([EWI])(?:\/([EWI]))?(?: \((?:.*? ([EWI])|([EWI]) .*?)\))?$/.exec(r.sev);
      if (!m) { bad(r.id, `severity "${r.sev}" is not E, W or I`); continue; }
      if (m[1] !== sevOf(r.id)) bad(r.id, `severity ${m[1]} in the document, ${sevOf(r.id)} in the app`);
      const second = m[2] || m[3] || m[4];
      if (second && !Object.keys(c.parts || {}).some(p => sevOf(r.id, p) === second)) bad(r.id, `no part of the app is reported as ${second}`);
      const code = r.code == null || r.code === '–' ? null : r.code;
      if (r.code !== null && code !== (c.code || null)) bad(r.id, `reason code ${code || '–'} in the document, ${c.code || '–'} in the app`);
      // "an empty setting switches its check off": Yes, but every part waits for an empty setting
      const vc = view && view.checks.find(x => x.id === r.id);
      if (vc && (r.status === 'yes' || r.status === 'silent') && vc.emptySettings) bad(r.id, `"${r.app.split(/[:;,.]/)[0]}" in the document, but every part reads only empty settings (${[...new Set(vc.variants.flatMap(v => v.offKeys))].join(', ')}): it is Off`);
    }
    return out;
  }
  const check = text => { const d = conv.convert(text); return contradictions(conv.checkRows(d), cv.build({ md: text }).view); };
  const withRow = (after, row) => md.replace(new RegExp(`(\\n\\| ${after.replace('.', '\\.')} \\|[^\\n]*)`), `$1\n${row}`);
  // an id the document does not use yet, after the last check of stage 4
  const last4 = rows.filter(r => /^4\.\d+$/.test(r.id)).map(r => r.id).pop();
  let newId = 90; while (rows.some(r => r.id === `4.${newId}`) || (catalogue.rules[`4.${newId}`])) newId++;
  newId = `4.${newId}`;

  head('catalogue: the document against the app');
  ok(doc.title && /^\d{4}-\d{2}-\d{2}$/.test(doc.date) && doc.owner, 'title, date and owner of the document', `${doc.title} · ${doc.date} · ${doc.owner}`);
  const need = ['flow', ...Array.from({ length: 11 }, (_, i) => `stage-${i}`), 'report', 'scope'];
  const secIds = doc.sections.map(s => s.id);
  ok(need.every(id => secIds.includes(id)), 'the sections the page is made of: flow, stages 0–10, result report, out of scope', secIds.join(' '));
  const { view: view0 } = cv.build();
  const found = contradictions(rows, view0);
  ok(!found.length, `the document and the app agree on all ${rows.length} checks: every check listed once, status, Built in, severity, parts and reason codes`, found.join('\n       '));

  // what a change of the Markdown does (the rows changed here exist in the document of 2026-11-28; skipped when they are gone)
  const sevChanged = md.replace(/\n\| 4\.28 \| ([^|]*)\| E \|/, '\n| 4.28 | $1| W |');
  if (sevChanged !== md) ok(check(sevChanged).some(x => /^4\.28: severity W in the document, E in the app/.test(x)), 'a severity the app does not report stops the build');
  const yesNew = withRow(last4, `| ${newId} | A check the app does not have | W | – | Yes | Schematron |`);
  ok(check(yesNew).some(x => x.startsWith(`${newId}: "Yes" in the document, but the app has no such check`)), 'a new check marked Yes that the app does not have stops the build');
  const nbNew = withRow(last4, `| ${newId} | A check for later | W | – | Not built: needs the bank's confirmation | – |`);
  ok(nbNew !== md && !check(nbNew).length, 'a new check marked Not built is fine');
  const statusBad = md.replace(/\n\| 5\.9 \| ([^|]*\|[^|]*\|[^|]*\|) Not built: needs the licensed BIC directory \| – \|/, '\n| 5.9 | $1 Yes | Schematron |');
  if (statusBad !== md) ok(check(statusBad).some(x => /^5\.9: "Yes" in the document, but the app does not build it/.test(x)), 'a check the app does not build, marked Yes, stops the build');
  const offToYes = md.replace(/\n\| 6\.5 \| ([^|]*\|[^|]*\|[^|]*\|) Off: no limits set yet \|/, '\n| 6.5 | $1 Yes |');
  if (offToYes !== md) ok(check(offToYes).some(x => /^6\.5: "Yes" in the document, but every part reads only empty settings/.test(x)), 'Yes for a check whose settings are all empty (6.5) stops the build');

  head('catalogue: the page data (tools/catalogue-view.js)');
  const { view, warnings } = cv.build();
  for (const w of warnings) console.log(`  WARN ${w}`);
  ok(true, warnings.length ? `config/catalogue-page.json: ${warnings.length} warning(s) above; the build goes on, tools/release.js asks first` : 'every entry of config/catalogue-page.json matches the document');
  const ids = view.sections.map(s => s.id);
  const order = ['overview', ...Array.from({ length: 11 }, (_, i) => `stage-${i}`), 'scope', 'countries'];
  ok(order.every((id, i) => ids.indexOf(id) >= 0 && (i === 0 || ids.indexOf(id) > ids.indexOf(order[i - 1]))) && ids[ids.length - 1] === 'countries' && !ids.some(id => ['decisions', 'open', 'sources'].includes(id)),
    'the page: Overview, stages 0–10, out of scope, countries (a new section of the document before the countries); not decisions, open points, sources', ids.join(' '));
  const pageText = JSON.stringify(view.sections);
  // the parts config/catalogue-page.json keeps off, as worded on 2026-11-28; when an entry warns, its text is on the page and only the warning says so
  if (!warnings.length) {
    const offPage = [['open points', /Confirm per country whether CMIplus accepts files partially/], ['decisions after confirmation', /Warning instead of error: a payment between two accounts|Decisions made since/], ['sources', /Testing Portal source, commit/],
      ['stage 8 categories', /Typical checks/], ['illustrative country examples', /Illustrative examples|prefix-number\/bank code|The country list itself needs confirming/], ['the counts of the intro', /Of the 145 checks|Updated on 28 Nov 2026/],
      ['stage 6 design note', /separate module from the ISO rules/], ['PART status', /"PART"|PART status|accepts partially|partially or rejects/], ['pain.002 XML and translations', /pain\.002-like XML|translation catalogue/]];
    const leaked = offPage.filter(([, re]) => re.test(pageText)).map(([w]) => w);
    ok(!leaked.length, 'off the page (in the repository only): open points, decisions, sources, stage 8 categories and examples, intro counts, stage 6 note, PART, pain.002 XML, translations', leaked.join(', '));
  }
  const sec = id => view.sections.find(s => s.id === id) || { blocks: [] };
  const statusTable = sec('overview').blocks.find(b => b.table && b.table.head.includes('ACTC'));
  ok(sec('overview').blocks.some(b => b.table && b.table.head[0] === 'Stage') && statusTable && statusTable.table.head.includes('RJCT') && !statusTable.table.head.includes('PART'), 'Overview: the validation flow and what ACTC, ACWC and RJCT mean (no PART)');
  ok(sec('stage-3').blocks.some(b => b.ol) && sec('stage-7').blocks.some(b => b.p != null) && sec('stage-8').blocks.some(b => b.p != null) && !sec('stage-8').blocks.some(b => b.table),
    'stage notes: the order of the payment types (stage 3), stage 7 and stage 8 without its tables');
  ok(view.checks.length === rows.length && view.checks.every((c, i) => c.id === rows[i].id), `every check of the document, in its order (${rows.length})`);
  const waiting = view.checks.filter(c => c.emptySettings).map(c => c.id);
  ok(waiting.length && waiting.every(id => view.checks.find(c => c.id === id).status === 'off'), 'checks off because their settings are empty are Off in the document', waiting.join(' '));
  const noParts = view.checks.filter(c => ['yes', 'off', 'silent'].includes(c.status) && !(c.variants || []).length).map(c => c.id);
  const noRule = view.checks.filter(c => c.stage > 2).flatMap(c => (c.variants || []).filter(v => !(v.asserts || []).length).map(v => v.key));
  ok(!noParts.length && !noRule.length, 'every check that is built has its parts, and every part of stages 3–10 its Schematron rule', `${noParts.join(' ')} | ${noRule.join(' ')}`);
  const app = JSON.parse(read('config/app.json'));
  ok(JSON.stringify(view.countries.map(c => c.code)) === JSON.stringify(app.countries) && view.countries.every(c => c.currency && typeof c.sepa === 'boolean' && c.versions.length), `${app.countries.length} countries with currency, SEPA and versions`);
  const v42 = view.checks.find(c => c.id === '4.2');
  ok(v42.variants.map(v => v.key).join(' ') === '4.2-future 4.2-age' && v42.variants[1].keys.includes('limits.creationDateMaxAge') && v42.variants[0].asserts[0].id === 'R4.2-future' && v42.variants[1].fix.kind === 'manual',
    'a check with parts: rules, settings and fix per part (4.2)');
  const v518 = view.checks.find(c => c.id === '4.18');
  ok(v518.variants.some(v => v.fns.includes('tpIbanProblem')) && view.fns.tpIbanProblem, 'the JavaScript functions a rule calls, with what they do');

  // the Markdown with Windows line ends, a changed wording, a new check
  ok(JSON.stringify(cv.build({ md: md.replace(/\n/g, '\r\n') }).view) === JSON.stringify(view), 'the Markdown with Windows line ends (CRLF) gives the same page');
  const worded = md.replace('| 4.28 | ', '| 4.28 | Reworded: ');
  const wv = cv.build({ md: worded }).view;
  const cat2 = cv.withCheckTexts(catalogue, wv);
  ok(/^Reworded: /.test(wv.checks.find(c => c.id === '4.28').check) && /^Reworded: /.test(cat2.rules['4.28'].check) && cat2.rules['4.27'].check === cv.plainText(view.checks.find(c => c.id === '4.27').check),
    'a changed wording flows to the page and to the "Check" line of the findings');
  ok(cv.build({ md: nbNew }).view.checks.some(c => c.id === newId && c.status === 'notbuilt'), 'a new Not built check is on the page');
  const glossary = cv.build({ md: md.replace('\n## Out of scope', '\n## Glossary\n\nA new section.\n\n## Out of scope') });
  ok(glossary.view.sections.some(s => s.id === 'glossary') && glossary.warnings.some(w => /new section "Glossary"/.test(w)), 'a new section of the document is on the page, with a warning');
  const reworded = cv.build({ md: md.replace('Keep these rules in a separate module', 'Keep the guideline rules in a separate module') });
  ok(reworded.warnings.some(w => /stage-6/.test(w) && /matches nothing/.test(w)), 'off-page text that was reworded: a warning names the entry');
  ok(cv.plainText('[EPC](https://x.y/z) `Ctry` **must**') === 'EPC Ctry must', 'check texts for the findings: links, code and bold as plain text');
  const site = path.join(ROOT, 'dist/site/config/catalogue.json');
  if (fs.existsSync(site)) {
    const built = JSON.parse(fs.readFileSync(site, 'utf8'));
    const t1 = cv.checkTexts(view);
    const diff = Object.keys(built.rules).filter(id => t1[id] && built.rules[id].check !== t1[id]);
    ok(!diff.length, 'the built config/catalogue.json has the document\'s check texts', diff.join(', '));
  }
  ok(/add\('config\/catalogue-view\.json'\)/.test(read('tools/build.js')) && /catalogue-view\.json/.test(read('.gitignore')) && !fs.existsSync(path.join(ROOT, 'config/catalogue-doc.json')),
    'the offline file embeds the page data; it is made by the build and not kept in git');

  head('catalogue: the page');
  require(path.join(ROOT, 'js/ui/common.js'));
  const C = require(path.join(ROOT, 'js/ui/catalogue.js'));
  const saved = TP.validation;
  try {
    TP.validation = { engines: { settings, settingsSource: { kind: 'built-in' }, config: app } };
    C.setData(view);
    const html = C.render();
    const cards = html.match(/<li class="find catcard (yes|off|silent|covered|notbuilt)[ "]/g) || [];
    ok(cards.length === rows.length, `a card per check (${cards.length})`);
    const count = st => cards.filter(x => x.includes(`catcard ${st}`)).length;
    const want = st => rows.filter(r => r.status === st).length;
    const ST = ['yes', 'off', 'covered', 'notbuilt', 'silent'];
    ok(ST.every(s => count(s) === want(s)), 'with the built-in settings each check has the document\'s status', ST.map(s => `${s} ${count(s)}/${want(s)}`).join(', '));
    ok(html.includes(`<b>${rows.length}</b><span>checks</span>`) && html.includes(`<b>${want('yes')}</b><span>run</span>`) && html.includes(`<b>${want('notbuilt')}</b><span>not built</span>`), 'tiles with the counts');
    const links = (html.match(/<a (?:class="sn" )?href="#catalogue\/([a-z0-9-]+)" data-act="cat-go"/g) || []).length;
    ok(links === view.sections.length && /id="catnav"/.test(html) && /id="cq"/.test(html) && /data-act="cat-panel"/.test(html), 'submenu: a link per section (Overview, stages 0–10, Out of scope, Countries), search and Filters', links);
    ok(!/<button class="fhead"[^>]*>(?:(?!<\/button>)[^])*<a /.test(html), 'no link inside a card\'s head (7.23 has one in its text)');
    ok(view.checks.every(c => html.includes(`id="c-${c.id}"`)) && view.sections.every(s => html.includes(`id="cat-${s.id}"`)), 'every check and section has its place in the page (#catalogue/4.28, #catalogue/stage-4)');
    ok(!/href="#(?!about"|catalogue[/"])/.test(html.replace(/href="https:[^"]+"/g, '')), 'no other #addresses in the page');
    ok(/data-g="built" data-v="schjs"[^>]*>Schematron \+ JS <b>\d+<\/b>/.test(html) && /data-g="fix" data-v="stop"/.test(html) && /data-g="sev" data-v="W"/.test(html) && /data-g="st" data-v="notbuilt"/.test(html), 'filters: in the app, severity, built in, fix');

    const c42 = C.byId('4.2'), body42 = C.cardBody(c42);
    ok(/id="cv-4\.2-future"/.test(body42) && /id="cv-4\.2-age"/.test(body42) && /limits\.creationDateMaxAge<\/span> = P1M/.test(body42) && /Changed by the settings: reported as a warning/.test(body42),
      'a card: each part with its severity in use, the settings it reads with their values, and what the settings change');
    ok(/<details class="impl">[^]*R4\.2-age[^]*xs:dateTime\(\$cre\) ge/.test(body42) && /How it is checked/.test(body42), 'folded "How it is checked": the Schematron rule (context, test)');
    const b518 = C.cardBody(C.byId('4.18'));
    ok(/tpIbanProblem<\/span> – IBAN: country, length/.test(b518) && /Fix action[^<]*: <span class="code">\w+<\/span>/.test(b518 + C.cardBody(C.byId('4.10'))), 'function and action names in the folded part');
    const b430 = C.cardBody(C.byId('4.30'));
    ok(/cvar off" id="cv-4\.30-lines"/.test(b430) && /switched off/.test(b430), 'a part switched off by the settings (4.30 lines)');
    const pop = C.cardBody(c42, { popup: true, part: 'age' });
    ok(pop.indexOf('id="rp-4.2-age"') < pop.indexOf('id="rp-4.2-future"') && /This finding/.test(pop) && /as in this run/.test(pop) && !/What is checked/.test(pop), 'pop-up: the finding\'s part first, values of the run\'s settings');
    const popCz = C.cardBody(c42, { popup: true, part: 'age', st: { ...settings, limits: { ...settings.limits, creationDateMaxAge: 'P2M' } } });
    ok(/creationDateMaxAge<\/span> = P2M/.test(popCz), 'pop-up: the settings of the run, not the ones in use now');
    const b01 = C.cardBody(C.byId('0.1'));
    ok(/Run stops/.test(b01) && /JavaScript on the bytes of the file/.test(b01), 'stages 0–1: the run stops, no fix; how the JavaScript checks it');
    ok(/Why not built[^]*licensed BIC directory/.test(C.cardBody(C.byId('5.9'))), 'a check that is not built says why');

    const F = (o = {}) => ({ st: new Set(o.st || []), sev: new Set(o.sev || []), built: new Set(o.built || []), fix: new Set(o.fix || []), q: o.q || '' });
    const L = new Map(view.checks.map(c => [c.id, C.live(c, settings)]));
    const hits = f => view.checks.filter(c => C.matches(c, L.get(c.id), f)).map(c => c.id);
    const builtAs = (...b) => rows.filter(r => b.includes(r.built.split(': ')[0])).length;
    const js = hits(F({ built: ['js'] })), jsParser = hits(F({ built: ['js', 'parser'] })), jsE = hits(F({ built: ['js'], sev: ['E'] }));
    ok(js.length === builtAs('JavaScript') && jsParser.length === builtAs('JavaScript', 'XML parser (libxml2)') && jsE.every(id => js.includes(id) && L.get(id).sevs.includes('E')) && jsE.length < jsParser.length,
      'filters: several values in a group add up, groups narrow each other', `${js.length} ${jsParser.length} ${jsE.length}`);
    ok(hits(F({ q: 'tpibanproblem' })).join(' ') === view.checks.filter(c => (c.variants || []).some(v => v.fns.includes('tpIbanProblem'))).map(c => c.id).join(' ') && hits(F({ q: 'creditor iban' })).length > 0 && hits(F({ q: 'creationdatemaxage' })).includes('4.2'),
      'search: text, function names, settings', hits(F({ q: 'tpibanproblem' })).join(' '));
    ok(hits(F({ fix: ['stop'] })).every(id => /^[01]\./.test(id)) && hits(F({ st: ['notbuilt'] })).length === rows.filter(r => r.status === 'notbuilt').length && hits(F({ built: ['none'] })).length === builtAs('–'), 'filters: fix type, status, no Built in');

    // a settings file that sets a limit: 6.5 runs; one that empties the maximum age: 4.2-age waits
    const st2 = { ...settings, limits: { ...settings.limits, maxBlocksPerFile: 50, creationDateMaxAge: null } };
    const L65 = C.live(C.byId('6.5'), st2), b42 = C.cardBody(C.byId('4.2'), { st: st2 });
    ok(C.live(C.byId('6.5'), settings).status === 'off' && L65.status === 'yes' && L65.parts.filter(p => !p.idle).length === 1, 'a check off because its settings are empty runs once a settings file sets one (6.5)');
    ok(/cvar off" id="cv-4\.2-age"/.test(b42) && /Finds nothing while this setting is empty: <span class="code">limits\.creationDateMaxAge/.test(b42) && C.live(C.byId('4.2'), st2).status === 'yes', 'a part whose setting is emptied finds nothing; the check still runs with its other part');

    // a settings file loaded for this session: 5.1 switched off, 9.3 an error
    TP.validation.engines.settings = { ...settings, checks: { ...settings.checks, '5.1': { enabled: false }, '9.3': { severity: 'E' } } };
    TP.validation.engines.settingsSource = { kind: 'session', name: 'strict.json' };
    const h2 = C.render();
    ok(/<li class="find catcard off[^"]*" id="c-5\.1"/.test(h2) && /atag off">Off<\/span><span class="atag yes was">Runs/.test(C.cardBody(C.byId('5.1'))), 'a check switched off by the settings in use is Off, with the catalogue\'s status crossed out');
    const offNow = rows.filter(r => r.status === 'off').length + 1;
    const card93 = h2.slice(h2.indexOf('id="c-9.3"'), h2.indexOf('</li>', h2.indexOf('id="c-9.3"')));
    ok(/<span class="sev E"/.test(card93) && h2.includes('<b>strict.json</b>, loaded for this session') && h2.includes(`<b>${offNow}</b><span>off</span>`), 'severity, name of the settings file and counts follow the settings in use');
    ok(C.inline('[x](javascript:alert(1)) <b>') === '[x](javascript:alert(1)) &lt;b&gt;' && C.inline('`a` **b**') === '<span class="code">a</span> <b>b</b>', 'only https links become links; text is escaped');
    // drawn before the app has read its settings: the document's status, not "Off" for every check that reads a setting
    TP.validation = { engines: { config: app } };
    const h0 = C.render();
    const cards0 = h0.match(/<li class="find catcard (yes|off|silent|covered|notbuilt)[ "]/g) || [];
    const ST0 = ['yes', 'off', 'covered', 'notbuilt', 'silent'];
    ok(ST0.every(s => cards0.filter(x => x.includes(`catcard ${s}`)).length === rows.filter(r => r.status === s).length) && /The settings are still loading/.test(h0) && /still loading/.test(C.cardBody(C.byId('4.2'))),
      'before the settings are read: the document\'s status for every check, and a note that the settings are loading');
    C.setData(null);
    ok(/Loading the catalogue/.test(C.render()), 'before the data file is read the page says it is loading');
  } finally {
    TP.validation = saved;
    C.setData(null);
  }

  head('catalogue: addresses, rule pop-up, runs as');
  const appJs = read('js/app.js');
  ok(/sc\.route\)/.test(appJs) && /route: \(state, sub\)/.test(read('js/ui/catalogue.js')) && /state\.returnTo/.test(appJs), 'addresses #catalogue/<place>, and Back returns to the same place of the results');
  ok(/data-act="rule"/.test(read('js/ui/report.js')) && /data-act="rule"/.test(read('js/ui/fix.js')) && /ruleButton\(gr/.test(read('js/ui/compare.js')), 'a "Rule … in the catalogue" button on the report, the fix screen and the comparison');
  ok(!/data-act="rule"|rulePopup/.test(read('js/ui/exports.js') + read('js/email/build.js') + read('js/ui/email.js')), 'not in the printable report, the CSV or the email');
  const index = read('index.html');
  ok(index.indexOf('js/ui/rule-popup.js') > index.indexOf('js/ui/catalogue.js') && index.indexOf('js/ui/rule-popup.js') < index.indexOf('js/app.js'), 'the pop-up is loaded after the catalogue, before the app');
  const plat = read('js/platform.js');
  const modeOf = (protocol, embedded) => { const sb = { location: { protocol }, TP_EMBEDDED: embedded ? { files: {} } : undefined }; sb.self = sb; vm.runInNewContext(plat, sb); return sb.TP.platform.modeLabel(); };
  ok(modeOf('https:', true) === 'Single web page' && modeOf('file:', true) === 'Offline file' && modeOf('https:', false) === 'Web server', 'runs as: Single web page when the single file is opened from a web address');

  head('catalogue: menu and About');
  const nav = (/<nav aria-label="Main">([^]*?)<\/nav>/.exec(index) || [])[1] || '';
  ok(JSON.stringify((nav.match(/>([A-Za-z]+)<\/a>/g) || []).map(s => s.slice(1, -4))) === '["Validate","Catalogue","About"]', 'menu: Validate · Catalogue · About', nav);
  ok(index.indexOf('js/ui/catalogue.js') > 0 && index.indexOf('js/ui/catalogue.js') < index.indexOf('js/app.js') && index.includes('css/catalogue.css'), 'the page and its styles are loaded before the app starts');
  require(path.join(ROOT, 'js/ui/about.js'));
  const platform = TP.platform;
  TP.platform = { modeLabel: () => 'Test' };
  const savedV = TP.validation;
  TP.validation = { engines: { config: { version: 'x', countries: [] }, manifest: { ruleSets: [] }, catalogue, settings, settingsSource: { kind: 'built-in' }, countries: {} } };
  try {
    const about = TP.ui.about.render({});
    ok(about.includes('href="#catalogue"') && !/Not possible yet|stagetbl|Checks in this version/.test(about), 'About links to the Catalogue page instead of listing the checks');
  } finally { TP.validation = savedV; TP.platform = platform; }
  ok(app.version === '0.4.2-m3' && /^## 0\.4\.2-m3 /m.test(read('docs/CHANGELOG.md')), 'version 0.4.2-m3 in config/app.json and the changelog');
};
