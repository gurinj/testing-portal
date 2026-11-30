#!/usr/bin/env node
/*
 * Testing Portal – the data of the Catalogue page (js/ui/catalogue.js), made on every build.
 *
 *   node tools/catalogue-view.js            → config/catalogue-view.json (not in git: the build makes it)
 *   node tools/catalogue-view.js --summary  prints the counts and anything that does not fit
 *
 * It joins two sources:
 *   docs/reference/validation-catalogue.md  the catalogue document (Markdown export), read by tools/update-catalogue.js:
 *                                           every validation with check, severity, code, "In the app", "Built in",
 *                                           and the texts of the sections
 *   the app                                 config/catalogue.json (finding title and hint, parts), config/settings.json
 *                                           (changes to severity, code, on/off; the values the rules read),
 *                                           config/fixes.json with js/fix/actions (what Fix the errors proposes),
 *                                           rules/stages/*.sch (context, test, message, settings and functions of each rule),
 *                                           the stage scripts (messages of stages 0–2), config/countries/*.json
 * config/catalogue-page.json says which parts of the document stay off the page (they stay in the repository).
 * The tests (tests/features/catalogue.test.js) stop the build when the document says something the app contradicts.
 * No network, no new packages: saxes from tools/vendor parses the rule files.
 */
'use strict';
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const OUT = 'config/catalogue-view.json';
const rd = p => fs.readFileSync(path.join(ROOT, p), 'utf8');
const json = p => JSON.parse(rd(p));
const { SaxesParser } = require(path.join(ROOT, 'tools/vendor/node_modules/saxes'));
const conv = require('./update-catalogue.js');

/* fix kinds: the actions as the page loads them */
const G = typeof globalThis !== 'undefined' ? globalThis : global;
const savedTP = G.TP;
G.self = G.self || G;
G.TP = G.TP || {};
for (const f of ['locate', 'edit', 'checks', 'propose', 'session']) require(path.join(ROOT, 'js/fix', f + '.js'));
for (const f of fs.readdirSync(path.join(ROOT, 'js/fix/actions')).filter(f => f.endsWith('.js')).sort()) require(path.join(ROOT, 'js/fix/actions', f));
const KIND_OF = Object.fromEntries(Object.entries(G.TP.fix.actions).map(([n, a]) => [n, a.kind || 'calculated']));
if (savedTP === undefined) delete G.TP;

/* ---------- helpers ---------- */
const idCmp = (a, b) => {
  const pa = String(a).split(/[.-]/), pb = String(b).split(/[.-]/);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const x = pa[i], y = pb[i];
    if (x === undefined) return -1; if (y === undefined) return 1;
    const nx = /^\d+$/.test(x), ny = /^\d+$/.test(y);
    if (nx && ny && +x !== +y) return +x - +y;
    if (nx !== ny) return nx ? -1 : 1;
    if (x !== y) return x < y ? -1 : 1;
  }
  return 0;
};
const getPath = (obj, p) => p.split('.').reduce((o, k) => (o && typeof o === 'object' && k in o ? o[k] : undefined), obj);
const showValue = v => {
  if (v === null) return 'not set (check off)';
  if (Array.isArray(v)) return v.length ? (v.length > 12 ? `${v.slice(0, 12).join(', ')} … (${v.length} in all)` : v.join(', ')) : '(empty list)';
  if (typeof v === 'object') {
    const s = Object.entries(v).filter(([k]) => !k.startsWith('_')).map(([k, x]) => `${k}: ${Array.isArray(x) ? (x.length > 8 ? x.slice(0, 8).join(', ') + ` … (${x.length})` : x.join(', ')) : typeof x === 'object' && x ? '{…}' : x}`).join(' · ');
    return s.length > 420 ? s.slice(0, 420) + ' …' : s;
  }
  return String(v);
};
const TYPES = { SEPA: 'SEPA credit transfer', SEPA_INST: 'SEPA Instant', DOMESTIC: 'Domestic', DOMESTIC_URGENT: 'Domestic urgent', CROSS_BORDER: 'Cross-border', INTRA_BANK: 'Intra-bank', BUDGET: 'Budget / tax' };

/* ---------- functions the rules call (js/validation/functions) ---------- */
const FN = {
  tpIbanProblem: 'IBAN: country, length (IBAN registry), mod-97 check digits, BBAN structure',
  tpIbanUsed: 'IBAN of the account',
  tpBicCountryValid: 'country code inside the BIC is an ISO country',
  tpPaymentType: 'payment type of the transaction', tpBlockType: 'payment type of the block', tpPaymentTypeLabel: 'name of the payment type',
  tpTypeAllowed: 'payment types allowed for the country',
  tpCountry: 'country configuration', tpSelectedCountry: 'selected country', tpCountryListed: 'ISO country list', tpCountryAllows: 'country configuration allows',
  tpCurrenciesFor: 'currencies of the country', tpCcyDecimals: 'decimals of the currency (ISO 4217)',
  tpNonBusinessDay: 'business days (TARGET closing days, country holidays)', tpCutOff: 'cut-off time of the country',
  tpToday: 'today', tpNow: 'now', tpShiftNow: 'now ± a setting', tpShiftToday: 'today ± a setting',
  tpLeiValid: 'LEI check digits (ISO 17442)', tpRfValid: 'RF creditor reference check digits (ISO 11649)', tpClearingProblem: 'clearing system member id format',
  tpBadChars: 'characters outside the character set', tpCharsetChars: 'characters of the character set', tpCharsetLabel: 'name of the character set',
  tpTextSet: 'character set of the text', tpTextFlag: 'text checks', tpTranslitChars: 'letters that have a plain form', tpControlChars: 'control characters', tpWithoutControls: 'text without control characters',
  tpDuplicateOf: 'duplicates in the file', tpAddressRepeats: 'repeated address parts', tpRemittanceCovered: 'remittance limits',
  tpIn: 'value in a list', tpSubset: 'values within a list', tpAllowed: 'allowed values', tpPresent: 'elements present', tpMissing: 'elements missing', tpOccursBelow: 'occurrences below an element',
  tpLimit: 'a limit of the settings', tpMinLimit: 'the smallest of several limits', tpLimitNames: 'names of the limits', tpLengthFlag: 'maximum lengths', tpLengthCovered: 'length covered by another check',
  tpTruncated: 'text that CMIplus would cut', tpTxFlag: 'transaction flags', tpPatternProblem: 'pattern of the settings', tpCheckOn: 'check switched on in the settings', tpSetting: 'a value of the settings'
};

/* ---------- Schematron rule files ---------- */
function parseSch(file) {
  const text = rd(file);
  const p = new SaxesParser({ xmlns: false, position: false });
  const stack = [], out = [], schemaLets = {};
  let pattern = null, rule = null, cur = null;
  p.on('opentag', t => {
    const n = t.name.replace(/^sch:/, ''), a = t.attributes;
    stack.push(n);
    if (n === 'pattern') pattern = { id: a.id || '', lets: {} };
    else if (n === 'rule') rule = { context: a.context || '', lets: {} };
    else if (n === 'let') (rule || pattern || { lets: schemaLets }).lets[a.name] = a.value || '';
    else if (n === 'assert' || n === 'report') cur = { kind: n, id: a.id, role: a.role, flag: a.flag || null, subject: a.subject || null, test: a.test || '', msg: '', context: rule ? rule.context : '', ruleLets: rule ? rule.lets : {}, patternLets: pattern ? pattern.lets : {}, pattern: pattern ? pattern.id : '' };
    else if (n === 'value-of' && cur) {
      const s = (a.select || '').trim();
      cur.msg += s === '.' ? '‹value›' : /^\$[\w-]+$/.test(s) ? `‹${s.slice(1)}›` : '‹…›';
    }
  });
  p.on('text', t => { if (cur && stack[stack.length - 1] !== 'value-of') cur.msg += t; });
  p.on('closetag', t => {
    const n = t.name.replace(/^sch:/, '');
    stack.pop();
    if ((n === 'assert' || n === 'report') && cur) { cur.msg = cur.msg.replace(/\s+/g, ' ').trim(); cur.file = path.basename(file); out.push(cur); cur = null; }
    else if (n === 'rule') rule = null;
    else if (n === 'pattern') pattern = null;
  });
  p.write(text).close();
  for (const x of out) x.schemaLets = schemaLets;
  return out;
}
const asserts = fs.readdirSync(path.join(ROOT, 'rules/stages')).filter(f => f.endsWith('.sch')).sort().flatMap(f => parseSch('rules/stages/' + f));
const byVariant = new Map(); // "4.2-age" → [assert]
for (const a of asserts) {
  const key = String(a.id || '').replace(/^R/, '');
  if (!byVariant.has(key)) byVariant.set(key, []);
  byVariant.get(key).push(a);
}
// what an assert reads: its test, message and context, and the lets they use (rule, pattern, schema), recursively
function depsOf(a) {
  const seen = new Set(), codes = [];
  const lets = name => (name in a.ruleLets ? a.ruleLets[name] : name in a.patternLets ? a.patternLets[name] : a.schemaLets[name]);
  const walk = expr => {
    codes.push(expr);
    for (const m of expr.matchAll(/\$([\w-]+)/g)) {
      if (seen.has(m[1])) continue;
      seen.add(m[1]);
      const v = lets(m[1]);
      if (v != null) walk(v);
    }
  };
  walk(a.test); walk(a.context); walk(a.subject || '');
  const all = codes.join(' ');
  const fns = [...new Set([...all.matchAll(/js:(tp\w+)/g)].map(m => m[1]))].filter(f => !['tpSetting', 'tpShiftNow', 'tpShiftToday', 'tpLimit', 'tpIn'].includes(f));
  const keys = [...new Set([...all.matchAll(/'((?:limits|guideline|hints|crossBorder|paymentTypes|charsets|checks)\.[\w.\-/]+)'/g)].map(m => m[1]))];
  const types = [...new Set([...a.context.matchAll(/tp(?:Payment|Block)Type\(\.\)\s*(?:=|!=)\s*\(?([^)\]]+)\)?/g)].flatMap(m => m[1].split(',').map(s => s.trim().replace(/'/g, ''))))].filter(t => TYPES[t]);
  const neg = /tp(?:Payment|Block)Type\(\.\)\s*!=/.test(a.context);
  return { fns, keys, types, neg };
}
function levelOf(context) {
  const c = context.replace(/\[[^\]]*\]/g, '');
  const last = c.split('|').map(s => s.trim().split('/').pop().replace(/^p:/, ''));
  if (last.every(x => x === 'GrpHdr' || x === 'CstmrCdtTrfInitn' || x === 'Document')) return 'File (group header)';
  if (last.every(x => x === 'PmtInf')) return 'Payment block';
  if (last.every(x => x === 'CdtTrfTxInf')) return 'Transaction';
  return `Element: ${c.split('|').map(s => s.trim().replace(/p:/g, '')).join(', ')}`;
}

/* ---------- JavaScript stages 0–2: the messages ---------- */
// a JS string literal at s[i] (quote or backtick); ${…} becomes ‹…›
function jsString(s, i) {
  const q = s[i];
  if (!q || !'\'"`'.includes(q)) return null;
  let out = '', j = i + 1;
  while (j < s.length) {
    const c = s[j];
    if (c === '\\') { out += s[j + 1]; j += 2; continue; }
    if (c === q) return { text: out, end: j + 1 };
    if (q === '`' && c === '$' && s[j + 1] === '{') {
      let depth = 1; j += 2;
      while (j < s.length && depth) {
        const d = s[j];
        if (d === '{') depth++;
        else if (d === '}') depth--;
        else if (d === '`' || d === "'" || d === '"') { const inner = jsString(s, j); if (inner) { j = inner.end; continue; } }
        j++;
      }
      out += '‹…›';
      continue;
    }
    out += c; j++;
  }
  return null;
}
const jsMessages = {};
const addMsg = (id, m) => { if (!m) return; (jsMessages[id] = jsMessages[id] || []); if (!jsMessages[id].includes(m)) jsMessages[id].push(m); };
{
  const s0 = rd('js/validation/stages/stage0-intake.js');
  for (const m of s0.matchAll(/f\('(\d\.\d+)',\s*/g)) { const st = jsString(s0, m.index + m[0].length); if (st) addMsg(m[1], st.text); }
  const s1 = rd('js/validation/stages/stage1-identify.js');
  for (const m of s1.matchAll(/stop\('(\d\.\d+)',\s*/g)) {
    const i = m.index + m[0].length;
    const st = jsString(s1, i);
    if (st) addMsg(m[1], st.text);
    else { const t = /^(\w+)\s*\?\s*/.exec(s1.slice(i)); if (t) { const a1 = jsString(s1, i + t[0].length); if (a1) { addMsg(m[1], a1.text); const r = /^\s*:\s*/.exec(s1.slice(a1.end)); if (r) { const a2 = jsString(s1, a1.end + r[0].length); if (a2) addMsg(m[1], a2.text); } } } }
  }
  const xw = rd('js/validation/xsd-worker.mjs');
  for (const m of xw.matchAll(/rule:\s*'([\d.x]+)',\s*message:\s*/g)) { const st = jsString(xw, m.index + m[0].length); if (st) addMsg(m[1], st.text); }
  addMsg('0.9', 'There is content after the end of the message, for example a second message.');
  addMsg('0.7', '‹the parser message of libxml2, with line and column›');
}
const JS_IMPL = {
  0: { how: 'JavaScript on the bytes of the file (js/validation/stages/stage0-intake.js), before anything else. A failure stops the run with one finding.', file: 'stage0-intake.js' },
  '0.7': { how: 'libxml2 (WebAssembly) parses the file in the XSD worker (js/validation/xsd-worker.mjs) and gives the line and column. A failure stops the run.', file: 'xsd-worker.mjs' },
  '0.9': { how: 'libxml2 (WebAssembly) in the XSD worker: content after the end of the root element. A failure stops the run.', file: 'xsd-worker.mjs' },
  1: { how: 'JavaScript on the root element and its namespace (js/validation/stages/stage1-identify.js). Selects the schema and the rule variant (.03 or .09). A failure stops the run with one finding.', file: 'stage1-identify.js' },
  2: { how: 'libxml2 (WebAssembly) validates against the official ISO schema of the version (schemas/pain.001.001.03.xsd or .09.xsd) and collects every error. js/validation/xsd-worker.mjs sorts each error into 2.1–2.11; after a structural error the element is checked again, so later errors in it are still found. The rules of stages 3–10 still run.', file: 'xsd-worker.mjs' }
};


/* ---------- the app's checks: config/catalogue.json with parts, rules, messages and fixes ---------- */
function fixInfo(fixes, key, base, stage) {
  if (stage <= 1) return { kind: 'stop', text: 'The run stops at this stage, so Fix the errors is not offered: the file has to be created again in the system that makes it.' };
  const f = fixes[key] || (base ? fixes[base] : null);
  if (!f) return { kind: 'none' };
  if (f.manual) return { kind: 'manual', text: f.manual };
  const kind = KIND_OF[f.action] || 'calculated';
  const out = { kind, ticked: kind === 'calculated' && !f.changesPayment, changes: !!f.changesPayment, action: f.action };
  for (const [k, from] of [['field', 'field'], ['note', 'note'], ['sample', 'sample'], ['options', 'options'], ['def', 'default'], ['check', 'check'], ['element', 'element']]) if (f[from] != null) out[k] = f[from];
  return out;
}

function variantsOf(id, r, fixes) {
  const parts = new Set(Object.keys(r.parts || {}));
  for (const k of byVariant.keys()) if (k.startsWith(id + '-')) parts.add(k.slice(id.length + 1));
  for (const k of Object.keys(fixes)) if (k.startsWith(id + '-')) parts.add(k.slice(id.length + 1));
  const hasBase = byVariant.has(id) || !parts.size || fixes[id];
  // the base first, then parts that use the base title (4.2-future), then the catalogue's parts in its order
  const catParts = Object.keys(r.parts || {});
  const order = [...[...parts].filter(p => !catParts.includes(p)).sort(), ...catParts.filter(p => parts.has(p))];
  return [...(hasBase ? [null] : []), ...order].map(part => {
    const key = part ? `${id}-${part}` : id;
    const cp = (part && r.parts && r.parts[part]) || {};
    const as = byVariant.get(key) || [];
    const deps = as.map(depsOf);
    const keys = [...new Set(deps.flatMap(d => d.keys))];
    if (id === '0.2') keys.push('app.maxFileMB');
    const v = {
      key, part, title: cp.title || r.title || null, hint: cp.hint || r.hint || null,
      sev: cp.sev || r.sev, code: cp.code !== undefined ? cp.code : (r.code || null),
      msgs: r.stage <= 2 ? (jsMessages[id] || []) : [...new Set(as.map(a => a.msg))],
      levels: [...new Set(as.map(a => levelOf(a.context)))],
      types: [...new Set(deps.flatMap(d => d.types))], neg: deps.some(d => d.neg),
      fns: [...new Set(deps.flatMap(d => d.fns))], keys,
      fix: fixInfo(fixes, key, part ? id : null, r.stage),
      asserts: as.map(a => ({ file: a.file, kind: a.kind, id: a.id, flag: a.flag, context: a.context, test: a.test.replace(/\s+/g, ' ').trim(), subject: a.subject }))
    };
    if (!v.asserts.length) delete v.asserts;
    return v;
  });
}

/* ---------- the page: which parts of the document it shows (config/catalogue-page.json) ---------- */
const blockText = b => (b.p != null ? b.p : b.h3 != null ? b.h3 : b.ul ? b.ul[0] : b.ol ? b.ol[0] : b.tasks ? (b.tasks[0] || {}).text : b.table ? b.table.head.join(' | ') : '') || '';
const textsOf = b => (b.p != null ? [['p']] : b.ul ? b.ul.map((x, i) => ['ul', i]) : b.ol ? b.ol.map((x, i) => ['ol', i]) : []);
const getT = (b, [k, i]) => (i == null ? b[k] : b[k][i]);
const setT = (b, [k, i], v) => { if (i == null) b[k] = v; else b[k][i] = v; };

function applyPage(doc, cfg, warn) {
  const secs = doc.sections.map(s => ({ ...s, blocks: JSON.parse(JSON.stringify(s.blocks)) }));
  const byId = new Map(secs.map(s => [s.id, s]));
  const off = new Set();
  for (const e of cfg.remove || []) {
    const s = byId.get(e.section);
    const where = `remove ${JSON.stringify(e)}`;
    if (!s) { warn(`${where}: the document has no section "${e.section}"`); continue; }
    let n = 0;
    if (e.block) {
      const before = s.blocks.length;
      s.blocks = s.blocks.filter(b => !blockText(b).startsWith(e.block));
      n = before - s.blocks.length;
    } else if (e.column) {
      for (const b of s.blocks) if (b.table) {
        const j = b.table.head.indexOf(e.column);
        if (j < 0) continue;
        b.table.head.splice(j, 1);
        for (const r of b.table.rows) r.splice(j, 1);
        n++;
      }
    } else if (e.text) {
      for (const b of s.blocks) for (const t of textsOf(b)) {
        const x = getT(b, t);
        if (x.includes(e.text)) { setT(b, t, x.split(e.text).join('').replace(/\s{2,}/g, ' ').trim()); n++; }
      }
    } else { off.add(s.id); n = 1; }
    if (!n) warn(`${where}: matches nothing in the document any more, so that text is on the page`);
  }
  for (const e of cfg.replace || []) {
    const s = byId.get(e.section);
    let n = 0;
    if (s) for (const b of s.blocks) for (const t of textsOf(b)) {
      const x = getT(b, t);
      if (x.includes(e.text)) { setT(b, t, x.split(e.text).join(e.with)); n++; }
    }
    if (!n) warn(`replace ${JSON.stringify(e.text)} in "${e.section}": matches nothing in the document any more`);
  }
  for (const s of secs) s.blocks = s.blocks.filter(b => !(b.p != null && !b.p) && !(b.ul && !b.ul.length));

  const page = [], placed = new Set();
  const stageSecs = secs.filter(s => s.stage != null);
  for (const c of cfg.sections) {
    if (c.stages) {
      for (const s of stageSecs) { placed.add(s.id); page.push({ id: s.id, stage: s.stage, title: s.title, note: s.note, blocks: s.blocks }); }
      continue;
    }
    if (c.countries) { page.push({ id: c.id, title: c.title, blocks: [...(c.lead ? [{ p: c.lead }] : []), { countries: true }] }); continue; }
    const blocks = [];
    for (const f of c.from || []) {
      const id = typeof f === 'string' ? f : f.id;
      const s = byId.get(id);
      if (!s) { warn(`section "${c.id}": the document has no section "${id}"`); continue; }
      placed.add(id);
      if (off.has(id)) continue;
      if (f.h3) blocks.push({ h3: f.h3 });
      blocks.push(...s.blocks);
    }
    page.push({ id: c.id, title: c.title, blocks });
  }
  // a new section of the document: on the page (before the countries), until it is listed in repoOnly
  const repoOnly = new Set(cfg.repoOnly || []);
  const newSecs = secs.filter(s => !placed.has(s.id) && !repoOnly.has(s.id) && !off.has(s.id));
  for (const s of newSecs) warn(`the document has a new section "${s.title}" (${s.id}): it is on the page; add "${s.id}" to repoOnly in ${PAGE_CFG} to keep it in the repository only`);
  const at = page.findIndex(p => p.blocks.some(b => b.countries));
  page.splice(at < 0 ? page.length : at, 0, ...newSecs.map(s => ({ id: s.id, title: s.title, blocks: s.blocks })));
  for (const id of repoOnly) if (!byId.has(id)) warn(`repoOnly: the document has no section "${id}"`);
  return page;
}

/* ---------- build ---------- */
const PAGE_CFG = 'config/catalogue-page.json';

/*
 * "An empty setting switches its check off" (catalogue, decisions). offKeys of a part: the
 * settings it reads that are empty (null, '', [] or {}) in config/settings.json; a part whose
 * offKeys are all still empty finds nothing (6.5, 7.12, 10.9 …). The page applies the same rule
 * to the settings in use (js/ui/catalogue.js isOff), so a settings file that fills one shows it running.
 */
const isEmpty = x => x == null || x === '' || (Array.isArray(x) && !x.length) || (typeof x === 'object' && !Array.isArray(x) && !Object.keys(x).some(k => !k.startsWith('_')));
const emptyKeys = (v, st) => v.keys.filter(k => k !== 'app.maxFileMB' && isEmpty(getPath(st, k)));

function build({ md } = {}) {
  const warnings = [];
  const warn = w => warnings.push(w);
  const app = json('config/app.json');
  const cat = json('config/catalogue.json');
  const fixes = json('config/fixes.json').fixes;
  const settings = json('config/settings.json');
  const cfg = json(PAGE_CFG);
  const doc = conv.convert(md != null ? md : rd(conv.SOURCE));

  const checks = [];
  for (const s of doc.sections) {
    let group = null;
    for (const b of s.blocks) {
      if (b.h3 != null) group = b.h3;
      if (!b.checks) continue;
      for (const row of b.checks.rows) {
        const r = cat.rules[row.id];
        const built = row.status === 'yes' || row.status === 'off' || row.status === 'silent';
        const c = { id: row.id, stage: s.stage, sec: s.id, group, label: b.checks.label || 'Check', check: row.check, sev: row.sev, code: row.code, app: row.app, status: row.status, built: row.built };
        if (r) {
          c.appTitle = r.title || null;
          if (r.coveredBy) c.coveredBy = r.coveredBy;
          if (built) {
            c.variants = variantsOf(row.id, r, fixes);
            for (const v of c.variants) { const e = emptyKeys(v, settings); if (e.length) v.offKeys = e; }
            // off because every part waits for a setting: runs once one is set
            if (c.variants.every(v => v.offKeys)) c.emptySettings = true;
          }
          if (s.stage <= 2) { const im = JS_IMPL[row.id] || JS_IMPL[s.stage]; if (im) c.impl = im.how; }
        }
        if (cat.notImplemented && cat.notImplemented[row.id]) c.notBuiltWhy = cat.notImplemented[row.id];
        checks.push(c);
      }
      b.checks = { label: b.checks.label, ids: b.checks.rows.map(r => r.id) };
    }
  }

  const sections = applyPage(doc, cfg, warn);
  const used = new Set(checks.flatMap(c => (c.variants || []).flatMap(v => v.fns)));
  const countries = (app.countries || []).map(code => {
    const c = json(`config/countries/${code}.json`);
    return { code: c.code, name: c.name, currency: c.currency, sepa: c.sepa, versions: c.versions || [], ibanLength: c.ibanLength || null, charset: c.characterSet || null };
  });
  const view = {
    _about: `Made by tools/catalogue-view.js on every build from ${conv.SOURCE} and the app's configuration. Not in git: edit the Markdown, not this file.`,
    version: app.version, title: doc.title, date: doc.date, owner: doc.owner,
    sections, checks, countries,
    fns: Object.fromEntries([...used].sort().map(f => [f, FN[f] || null])),
    types: TYPES
  };
  return { view, warnings, doc };
}

/* the check texts of the document, as plain text: they replace the "check" of config/catalogue.json in the built site */
const plainText = s => String(s || '').replace(/\[([^\]]+)\]\([^)]+\)/g, '$1').replace(/`([^`]*)`/g, '$1').replace(/\*\*([^*]+)\*\*/g, '$1');
function checkTexts(view) {
  return Object.fromEntries(view.checks.map(c => [c.id, plainText(c.check)]));
}
function withCheckTexts(catalogue, view) {
  const t = checkTexts(view), out = JSON.parse(JSON.stringify(catalogue));
  for (const [id, r] of Object.entries(out.rules || {})) if (t[id]) r.check = t[id];
  return out;
}

if (require.main === module) {
  const { view, warnings } = build();
  const text = JSON.stringify(view) + '\n';
  fs.writeFileSync(path.join(ROOT, OUT), text);
  const n = s => view.checks.filter(c => c.status === s).length;
  console.log(`wrote ${OUT} (${(text.length / 1024).toFixed(0)} KB): ${view.checks.length} checks (${n('yes')} run, ${n('off')} off, ${n('silent')} cannot fire, ${n('covered')} covered, ${n('notbuilt')} not built), ${view.sections.length} sections on the page`);
  for (const w of warnings) console.log(`WARNING ${w}`);
}

module.exports = { build, checkTexts, withCheckTexts, plainText, isEmpty, OUT, PAGE_CFG };
