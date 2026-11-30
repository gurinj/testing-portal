# Testing Portal – instructions for building and publishing at work

This repository is the source of the Testing Portal, a static web app that checks pain.001
payment files in the browser. At work it lives on the company's GitHub Enterprise Server,
**without GitHub Actions**. You (Copilot) build it on a Windows PC with Node.js 22 or newer
and publish it with git. Read `docs/README.md` and `docs/BUILD.md` for the rest.

## Rules

- Never commit `dist/`, `build-tmp/`, `config/catalogue-view.json` or anything in `tests/files/bank/` to `main`
  (`.gitignore` keeps them out). The bank's test files stay on this PC: never copy, zip, upload or quote them.
- Payment files never leave the PC. Do not paste their content into a chat, an issue or a commit.
- Do not publish a build whose tests failed. `tools/release.js` refuses anyway; do not work around it
  (no `--no-tests` build for publishing, no hand-made `dist/build-info.json`).
- `.github/workflows/` is for github.com only. Do not try to run it here.
- Do not change the app's checks, severities or codes to make a test pass unless the user asks for it.

## Build

```
node tools/build.js
```

It compiles the rules, makes the Catalogue page from `docs/reference/validation-catalogue.md`,
runs about 1,650 tests (several minutes) and writes `dist/testing-portal.html` (one file, about 11 MB)
and `dist/build-info.json`. It ends with `[build] done` when everything passed.

- If it fails, show the user the lines with `FAIL` and stop. A failure under
  "catalogue: the document against the app" means the Markdown says something the app does not do
  (status, Built in, severity or reason code): the user decides whether the document or the app changes.
- Lines starting with `[build] WARNING` do not stop the build. They say that an entry of
  `config/catalogue-page.json` no longer matches the catalogue document, so a part meant to stay off
  the Catalogue page is now on it. Tell the user which entry; fix it only if asked.

## Publish

GitHub Pages serves the branch `pages` (Settings › Pages › Build and deployment › Source:
**Deploy from a branch**, branch **pages**, folder **/ (root)**; set this once). The branch holds only
the built page: `index.html` (the single file) and `.nojekyll`.

```
node tools/release.js --push          # the app for everyone:   <site>/
node tools/release.js --next --push   # a version to try first:  <site>/next/
```

`tools/release.js` writes a new commit on the branch `pages` without touching the working folder or
the current branch, then pushes it. Without `--push` it only prints the push command. If it says
`NOT PUBLISHED`, show the user the reason. After a push, Pages needs a minute or two; then open the
site and check About › This version (the version number) and "Runs as: Single web page".

## Updating from a new export of github.com

The user exports the repository from github.com as a zip (branch `main`, or `next` for a try-out).

1. In the work repository, on `main`: delete everything except the `.git` folder, unzip the export into it.
2. `git add -A`, `git commit -m "Testing Portal <version>"`, `git push`.
3. `node tools/build.js`, then `node tools/release.js --push` (or `--next --push` for a try-out).

## Moving from the old way (once)

Before 0.4.2-m3 the app was published from `main` as `release/testing-portal.html`, with a redirect
from the site's address to it. That is replaced by the branch `pages`:

1. On `main`, delete the folder `release/` and undo the redirect: `index.html` at the root must be the
   app's own `index.html` from the export (it loads `js/app.js`), not a redirect page. Commit and push.
2. `node tools/build.js`, then `node tools/release.js --push`.
3. Settings › Pages: Deploy from a branch, branch `pages`, folder `/ (root)`. The address of the site
   stays the same; `/release/testing-portal.html` no longer exists.

## The catalogue

The Catalogue page comes from `docs/reference/validation-catalogue.md` on every build. To change it,
edit that file (or replace it with a new Markdown export of the catalogue document) and build. Which
parts of the document stay off the page is in `config/catalogue-page.json`
(`docs/specs/catalogue-page.md` explains the entries).
