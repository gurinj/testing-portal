#!/usr/bin/env node
/*
 * Testing Portal – reads the validation catalogue (Markdown) into sections, blocks and check rows.
 *
 *   node tools/update-catalogue.js            reads docs/reference/validation-catalogue.md and prints what it found
 *   node tools/update-catalogue.js <file.md>  another Markdown export of the catalogue document
 *
 * The catalogue document is the original: export it as Markdown (the document's
 * Export menu) or edit docs/reference/validation-catalogue.md, and push. Every build
 * reads it with convert() below (tools/catalogue-view.js makes the Catalogue page's
 * data, config/catalogue-view.json); nothing has to be run by hand. This script only
 * shows quickly whether the Markdown can be read: a line it cannot read is named.
 *
 * Text keeps the document's inline Markdown (links, `code`, **bold**); the page
 * turns it into HTML (js/ui/catalogue.js).
 */
'use strict';
const fs = require('fs');
const path = require('path');
const ROOT = path.resolve(__dirname, '..');
const SOURCE = 'docs/reference/validation-catalogue.md';

const MONTHS = { Jan: 1, Feb: 2, Mar: 3, Apr: 4, May: 5, Jun: 6, Jul: 7, Aug: 8, Sep: 9, Oct: 10, Nov: 11, Dec: 12 };
const SECTION_IDS = [
  [/^Validation flow/, 'flow'], [/^Decisions after confirmation/, 'decisions'], [/^Result report/, 'report'],
  [/^Out of scope/, 'scope'], [/^Open points/, 'open'], [/^Sources/, 'sources']
];
// "In the app" column → status of the check (the filter chips of the screen)
const STATUS = [
  [/^Yes\b/, 'yes'], [/^Off\b/, 'off'], [/^Built, but cannot fire\b/, 'silent'], [/^Covered by\b/, 'covered'], [/^Not built\b/, 'notbuilt']
];
const BUILT = /^(JavaScript|XML parser \(libxml2\)|XSD \(libxml2\)|Schematron|Schematron \+ JS: .+|–)$/;

const slug = s => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
// table cells: split on | that is not escaped as \|; \| in a cell is a |
const cells = line => line.trim().replace(/^\|/, '').replace(/(^|[^\\])\|$/, '$1').split(/(?<!\\)\|/).map(c => c.trim().replace(/\\\|/g, '|'));

function convert(md) {
  const lines = md.replace(/\r\n?/g, '\n').split('\n');
  let i = 0;
  const next = () => lines[i++];
  const skipBlank = () => { while (i < lines.length && !lines[i].trim()) i++; };

  skipBlank();
  const title = (/^# (.+)$/.exec(next()) || [])[1];
  if (!title) throw new Error('line 1: the title (# …) is missing');
  skipBlank();
  const by = /^([A-Z][a-z]{2}) (\d{1,2}), (\d{4}) · @(.+)$/.exec(next() || '');
  if (!by || !MONTHS[by[1]]) throw new Error('the byline (date · @owner) is missing under the title');
  const date = `${by[3]}-${String(MONTHS[by[1]]).padStart(2, '0')}-${by[2].padStart(2, '0')}`;
  // the intro: every paragraph before the first section
  const intro = [];
  while (i < lines.length && !/^## /.test(lines[i])) { if (lines[i].trim()) intro.push(lines[i].trim()); i++; }
  const lead = intro.join(' ');

  const sections = [];
  let sec = null;
  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim()) { i++; continue; }
    let m;
    if ((m = /^## (.+)$/.exec(line))) {
      i++;
      const head = m[1].trim();
      const st = /^Stage (\d+) – (.+?)(?: \((.+)\))?$/.exec(head);
      sec = st
        ? { id: `stage-${st[1]}`, stage: +st[1], title: st[2], note: st[3] || null, blocks: [] }
        : { id: (SECTION_IDS.find(([re]) => re.test(head)) || [null, slug(head)])[1], title: head, blocks: [] };
      sections.push(sec);
      continue;
    }
    if (!sec) throw new Error(`line ${i + 1}: text before the first section`);
    if ((m = /^### (.+)$/.exec(line))) { i++; sec.blocks.push({ h3: m[1].trim() }); continue; }
    if (line.startsWith('|')) {
      const rows = [], at = [];
      while (i < lines.length && lines[i].startsWith('|')) { at.push(i + 1); rows.push(cells(next())); }
      if (rows.length < 2 || !rows[1].every(c => /^:?-{3,}:?$/.test(c))) throw new Error(`line ${at[0]}: a table without its separator row (| --- | --- |) under its header`);
      const head = rows[0], body = rows.slice(2);
      body.forEach((r, k) => {
        if (r.length !== head.length) throw new Error(`line ${at[k + 2]}${r[0] ? ` (${r[0]})` : ''}: ${r.length} cells instead of ${head.length} (${head.join(' | ')}); write a | inside a cell as \\|`);
      });
      sec.blocks.push(head[0] === 'ID' && head[head.length - 1] === 'Built in' ? checkTable(head, body, at.slice(2)) : { table: { head, rows: body } });
      continue;
    }
    if (/^- \[[ x]\] /.test(line)) {
      const items = [];
      while (i < lines.length && (m = /^- \[([ x])\] (.+)$/.exec(lines[i]))) { items.push({ done: m[1] === 'x', text: m[2].trim() }); i++; }
      sec.blocks.push({ tasks: items });
      continue;
    }
    if (/^- /.test(line)) {
      const items = [];
      while (i < lines.length && /^- /.test(lines[i])) items.push(next().slice(2).trim());
      sec.blocks.push({ ul: items });
      continue;
    }
    if (/^\d+\. /.test(line)) {
      const items = [];
      while (i < lines.length && /^\d+\. /.test(lines[i])) items.push(next().replace(/^\d+\. /, '').trim());
      sec.blocks.push({ ol: items });
      continue;
    }
    sec.blocks.push({ p: next().trim() });
  }

  return {
    _about: `Generated by tools/update-catalogue.js from ${SOURCE}, the Markdown export of the catalogue document. Do not edit: change the document, export it again and run the script.`,
    title, date, owner: by[4].trim(), lead, sections
  };
}

function checkTable(head, body, at = []) {
  const col = name => head.indexOf(name);
  const [cId, cCheck, cSev, cCode, cApp, cBuilt] = [col('ID'), Math.max(col('Check'), col('Hint')), col('Sev'), col('Code'), col('In the app'), col('Built in')];
  if ([cId, cCheck, cSev, cApp, cBuilt].some(c => c < 0)) throw new Error(`check table "${head.join(' | ')}": a column is missing`);
  const rows = body.map((r, k) => {
    const app = r[cApp], built = r[cBuilt], where = `${at[k] ? `line ${at[k]}, ` : ''}${r[cId]}`;
    const status = (STATUS.find(([re]) => re.test(app)) || [])[1];
    if (!status) throw new Error(`${where}: "In the app" does not start with Yes, Off, Built but cannot fire, Covered by or Not built: ${app}`);
    if (!BUILT.test(built)) throw new Error(`${where}: unknown "Built in" value: ${built} (JavaScript, XML parser (libxml2), XSD (libxml2), Schematron, Schematron + JS: …, or –)`);
    return { id: r[cId], check: r[cCheck], sev: r[cSev], code: cCode < 0 ? null : r[cCode], app, status, built };
  });
  return { checks: { label: head[cCheck], rows } };
}

/* every check row of the converted document, in document order */
const checkRows = doc => doc.sections.flatMap(s => s.blocks.filter(b => b.checks).flatMap(b => b.checks.rows.map(r => ({ ...r, stage: s.stage }))));

const text = doc => JSON.stringify(doc, null, 1) + '\n';

if (require.main === module) {
  const src = path.resolve(ROOT, process.argv.slice(2).find(a => !a.startsWith('--')) || SOURCE);
  try {
    const doc = convert(fs.readFileSync(src, 'utf8'));
    const rows = checkRows(doc);
    const by = s => rows.filter(r => r.status === s).length;
    console.log(`${path.relative(ROOT, src)}: ${doc.title}, ${doc.date}\n${doc.sections.length} sections, ${rows.length} checks: ${by('yes')} yes, ${by('off')} off, ${by('silent')} cannot fire, ${by('covered')} covered by, ${by('notbuilt')} not built`);
  } catch (err) { console.error(`The Markdown cannot be read: ${err.message}`); process.exit(1); }
}

module.exports = { convert, checkRows, text, SOURCE };
