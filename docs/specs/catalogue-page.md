# 0.4.2-m3 – Catalogue page from the Markdown, rule pop-up, publishing at work

**Status:** done · green light 2026-11-30
**Version:** 0.4.2-m3, on the branch `next` (main stays at 0.4.1-m3 until the merge)
**Replaces:** the Catalogue page of 0.4.1-m3 (`docs/specs/M3-catalogue.md`, sections 2–5)

## 1. Decisions (2026-11-30)

| # | Decision |
|---|---|
| 1 | The Catalogue page is built into the app and made by every build from `docs/reference/validation-catalogue.md`. The only thing to do for a new catalogue: edit or replace the Markdown and push. No standalone checks page. |
| 2 | The Markdown stays whole. `config/catalogue-page.json` says which parts stay off the page (they stay in the repository): open points, decisions after confirmation, sources, the stage 8 categories and illustrative country examples, the intro with the build counts (tiles instead), the stage 6 design note, report features that are not built (PART, pain.002 XML, translations). |
| 3 | On the page: Overview (validation flow and what ACTC, ACWC and RJCT mean), stages 0–10 with their checks and notes (order of the payment types, unstructured addresses), stage 8 "no country rules yet", What the app does not check, Countries (11, with currency, SEPA, versions, IBAN length, character set). |
| 4 | A card per check: the catalogue's text and the app's details (status, Built in, severity and code in the catalogue and in the app with the settings in use, finding title, hint, message, the settings it reads with their values, Fix the errors), per part. Folded "How it is checked": the Schematron condition, the JavaScript function names and the fix action. |
| 5 | A submenu that stays at the top (the main menu scrolls away): Overview, 0–10, Out of scope, Countries, search, Filters. The current section is marked. Phone: one row that scrolls sideways. |
| 6 | Filters: in the app (status), severity, built in (JavaScript, XML parser, XSD, Schematron, Schematron + JS, none), fix type. Several values in a group add up, groups narrow each other. Removable tags, Clear filters. Search also finds function names, settings and rule ids. |
| 7 | An address per check and part: `#catalogue/4.28`, `#catalogue/4.2-age`; per section `#catalogue/stage-4`. |
| 8 | Each finding of the report, the fix screen and the comparison has a "Rule … in the catalogue" button that opens a pop-up with the check's card, the finding's part first, values of that run's settings. "Show in the Catalogue" opens the page in the same tab; Back returns to the same place of the results. Not in the printable report, CSV or email. |
| 9 | The single file opened from a web address says "Runs as: Single web page". |
| 10 | Publishing at work (GitHub Enterprise Server without Actions, Copilot builds on Windows, Node 22+): `node tools/release.js` puts the single file as `index.html` on the branch `pages` (root, with `.nojekyll`); `--next` puts it at `next/index.html`. It refuses after a failed build, and after a build that warned about the Catalogue page unless `--allow-warnings` (review point 3). With `--push` it fetches `pages` first and builds on the newer of the local and remote branch; it refuses when they have gone apart (never force-push). Steps for Copilot in `.github/copilot-instructions.md`. The old `release/testing-portal.html` link is dropped. |
| 11 | github.com: work goes to `next`; the workflow builds and tests `main` and `next`, but publishes only `main`. Merge to `main` only when Jaroslav says so. |
| 12 | Markdown edits: wording flows through to the page and to the "Check" line of the findings. Severity, reason code, status or Built in that contradict the app stop the build (nothing is published). A new check marked "Not built" or "Covered by" is fine. Status: Not built and Covered by are checked against `config/catalogue.json`; Yes or Cannot fire for a check whose parts all read only empty settings stops the build. Off for other reasons (country files, settings that allow everything) cannot be checked from the code and is taken from the document. |

## 2. Data

`tools/catalogue-view.js` (run by `tools/build.js` before the site is copied) writes `config/catalogue-view.json` (not in git):

- `sections`: the page's sections after `config/catalogue-page.json`; blocks `p`, `h3`, `ul`, `ol`, `table`, `checks { label, ids }`, `countries`.
- `checks`: every check row of the document in its order: `id, stage, sec, group, label, check, sev, code, app, status, built` from the Markdown; `appTitle, coveredBy, notBuiltWhy, impl` from the app; `variants` (parts) for checks that are built: `key, part, title, hint, sev, code, msgs, levels, types, neg, fns, keys, offKeys, fix, asserts` (from `config/catalogue.json`, `config/fixes.json` with `js/fix/actions`, `rules/stages/*.sch`, the stage 0–2 scripts). `offKeys`: the settings the part reads that are empty in `config/settings.json`; `emptySettings` on the check when every part has some (6.1, 6.2, 6.5, 6.9, 6.10, 7.12, 7.22, 10.9).
- "An empty setting switches its check off": with the settings in use (or the run's), a part waits while all its `offKeys` are empty or another setting it reads has been emptied. A check with `emptySettings` whose part gets a value shows as Runs; a running check whose parts all wait shows as Off.
- `countries`, `fns` (what each JavaScript function does), `types` (payment type names), `version`, `date`, `owner`.

Severity, code and on/off with the settings are worked out in the page (settings in use, or the run's settings in the pop-up), so a settings file loaded on About shows on the page.

The build also writes the document's check texts (plain text) into the built `config/catalogue.json` (`dist/site`, and so the offline file): the "Check" line of a finding is the catalogue's wording. The `check` texts in the repository's `config/catalogue.json` are only the fallback.

### config/catalogue-page.json

| Entry | Meaning |
|---|---|
| `sections` | The page's sections in order: `{ id, title, from: [section ids, or { id, h3 }] }`, `{ stages: true }` for stages 0–10, `{ id, title, countries: true, lead }`. |
| `repoOnly` | Sections of the document that are not on the page. A new section of the document that is neither on the page nor here is put on the page (before Countries) with a warning. |
| `remove` | `{ section }` the whole section; `{ section, block }` blocks starting with that text (a table: its header row joined with " \| "); `{ section, column }` a table column; `{ section, text }` that text inside paragraphs and list items. |
| `replace` | `{ section, text, with }`. |

An entry that no longer matches the document is printed as `WARNING` by the build and as `WARN` by the tests; the build goes on, and that text is on the page until the entry is fixed.

## 3. Page

| Part | Contents |
|---|---|
| Head | Title, lead, six tiles (checks, run, off, cannot fire, covered by others, not built; a click filters by that status), source line (catalogue date and owner, app version, settings in use). |
| Submenu | Sticky. Section links (`aria-current` on the section at the top; replaceState, no history entries), search (Escape clears it), Filters button with the number of active filters. Filter panel (chips with counts), then tags + "N of 147 checks" + Clear filters. |
| Sections | As in the data. Stage headings with the number of checks. Check groups (`h3`) hide with their list when a filter leaves it empty; with any filter on, sections without matching checks hide. |
| Cards | Head: severity, check text, app title or the "In the app" text, id, parts, reason codes, status. Body made when opened (and before printing). Copy link button. |

## 4. Tests

`tests/features/catalogue.test.js`: the document against the app (every check once, status, Built in, severity, parts, reason codes), what a Markdown change does (wording flows, contradictions stop the build, new Not built is fine, CRLF), the page data (sections, what is off the page, notes, parts, rules, functions, countries, check texts in the built catalogue), the page in Node (cards, counts, tiles, submenu, addresses, filters and search, cards with parts, settings, folded technical part, pop-up order and run settings, session settings), addresses and pop-up wiring, Runs as, menu, About, version.
Expected numbers come from the document itself (number of checks, statuses, Built in), so a new check or a reworded note does not break the tests; the Markdown changes they try use an id the document does not have.
`tests/features/release.test.js`: refusals (no build, failed build, no tests, other version, warnings, the checked-out branch, an invalid branch name, a typo in the arguments), branch content byte for byte with `core.autocrlf=true`, working folder untouched, no empty commits, `--next`, `--push`, a second PC without a local `pages` (path with a space), a PC that is behind, branches that have gone apart, no shell.

## 5. Review (2026-11-30)

An independent review agent (it did not write the code) checked the change in its own copy, with headless Chrome and scratch git repositories. 10 points, all handled:

| # | Point | Done |
|---|---|---|
| 1 | Blocker: the tests hard-coded the document (147 checks, counts, wording of notes, section list), so a new Not built check or a reworded note stopped the build. | Expected values come from the document; notes are checked by block; the synthetic rows use a free id; a new section only warns. Tried on a copy with a new Not built check, a reworded note, a new section and a reworded off-page sentence: build passes with 2 warnings. |
| 2 | Yes / Off not compared with the app. | Off because of empty settings is now known (`offKeys`); Yes for such a check stops the build; the page shows it running once a settings file sets a value. Other Off reasons are taken from the document (decision 12). |
| 3 | A reworded off-page sentence is published with only a warning. | `tools/release.js` refuses a build with warnings unless `--allow-warnings`; on github.com the warnings are annotations on the run. The leak test runs when there are no warnings. |
| 4 | `release.js` on a PC without the latest `pages`; checked-out branch; typos; new branch race. | Fetch and newest-of-local-and-remote, refusal when gone apart, never force-push in the instructions; refuses the checked-out branch, invalid names and unknown arguments; `update-ref` with the old value (empty for a new branch). |
| 5 | Copilot steps deleted the bank's test files and put try-outs on `main`. | `git rm -r -q .` (tracked files only), try-outs on `next` at work, `main` only when Jaroslav says. Same in `docs/BUILD.md`. |
| 6 | The Markdown reader rejected `\|` in a cell and a second intro paragraph; errors without line. | Escaped pipes, several intro paragraphs, line number and check id in errors. |
| 7 | Submenu marked "Out of scope" after clicking "Countries" at the end of the page. | At the end of the page: the section chosen in the submenu if it is in view, else the last. |
| 8 | A link inside a card's head button (7.23). | The head shows plain text; the link is in the body. |
| 9 | Focus on `<body>` after Back. | The rule button gets the focus again. |
| 10 | Wiring tests check text only. | Left to the Chrome checks (section 6). |

## 6. Chrome checks

`/home/claude/devtools/cat-check.mjs` and `cmp-pop.mjs` (outside the repository) in headless Chrome, for the offline file (file://), the site (`dist/site` on a local web server) and the single file on a web server (as on the branch `pages`), at 1366 px and 390 px: runs as Offline file / Web server / Single web page; tiles and 14 sections; submenu sticky with the current section; filters and tags; search for a function name; deep link `#catalogue/4.2-age` opens the card with the part highlighted under the submenu; rule pop-up from the report, the fix screen and the comparison (run number and its settings), Escape closes it and the focus returns; "Show in the Catalogue" and Back to the same scroll position; printing fills every card; no horizontal overflow at 390 px.

## 7. Checklist

- [x] Branch `next` from main 4b8e095
- [x] `tools/catalogue-view.js`, `config/catalogue-page.json`, build step, `config/catalogue-doc.json` removed from git
- [x] `js/ui/catalogue.js`, `css/catalogue.css`: tiles, submenu, filters, cards, addresses, print
- [x] `js/ui/rule-popup.js`, buttons on report, fix and comparison; Back to the same place
- [x] Runs as: Single web page
- [x] `tools/release.js`, `.github/copilot-instructions.md`, workflow on main and next (publishes main only)
- [x] Tests, docs, changelog, version 0.4.2-m3
- [x] Chrome: offline file and site, desktop and 390 px
- [x] Independent review and fixes
- [ ] Push to `next`; GitHub run green
