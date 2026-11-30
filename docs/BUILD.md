# Building the Testing Portal

Needs Node.js 18 or newer. Nothing is downloaded: the build tools are in `tools/vendor/`.

```
node tools/build.js             # compile rules, run tests, build dist/
node tools/build.js --no-tests  # the same without the tests
node tests/run-tests.js         # only the tests (needs a build first)
node tools/release.js --push    # publish without GitHub Actions (at work), see below
```

**The Catalogue page** is made by every build from `docs/reference/validation-catalogue.md` (`tools/catalogue-view.js` → `config/catalogue-view.json`, not in git). To change it, edit the Markdown or save a new Markdown export of the catalogue document over it, and push; nothing else to run. Wording flows through to the page and to the "Check" line of the findings. The build stops if the document contradicts the app (status, Built in, severity, reason code); a new check marked "Not built" or "Covered by" is fine. `config/catalogue-page.json` keeps parts of the document off the page (open points, decisions, sources, …); `[build] WARNING` lines say when one of its entries no longer matches the document. `node tools/update-catalogue.js` only reads the Markdown and prints what it found (a quick check while editing).

Output:
- `dist/site/` – the separate files, for GitHub Pages or `python -m http.server`.
- `dist/testing-portal.html` – the same app as one file, for offline use, and the page `tools/release.js` publishes.
- `dist/build-info.json` – version and time of a build whose tests passed.

The build stops with an error if a test fails, and then writes no `dist/build-info.json`.

## Publishing on GitHub Pages (github.com, with Actions)

`.github/workflows/build-and-deploy.yml` runs the same build on every push to `main` and `next`. It publishes `dist/site/` to GitHub Pages only from `main`, and only if the tests pass (about 5 minutes). A push to `next` is a try-out: the run's offline file is under Artifacts (`testing-portal-offline-next`), the site does not change.

1. Repository `testing-portal` in the organisation, **private** (only the people given access can open the site) or internal (everyone in the enterprise).
2. Push the source folder to `main` (`.gitattributes` keeps every file as it is; `.gitignore` keeps `dist/` and `tests/files/bank/` out). Check that `tools/vendor/node_modules` is committed (about 640 files): a global gitignore can leave it out, then `git add -f tools/vendor/node_modules`.
3. Settings › Pages: Source **GitHub Actions**, visibility **Private**. Then Settings › Secrets and variables › Actions › Variables: add `DEPLOY_PAGES` = `true`, and Actions › Build and deploy › Run workflow. Without the variable every push still builds and tests, and the offline file can be downloaded from the run (Artifacts: `testing-portal-offline`), but nothing is published.
4. Open the address shown under Settings › Pages, then About › Technical check: "Runs as: Web server", 10 of 10 checks.
5. Access: give the service desk team Read access to the repository.

**An update:** remove the tracked files with `git rm -r -q .` (untracked and ignored files stay, among them the bank's test files in `tests/files/bank/`), unzip the new source zip into the folder, then `git add -A`, `git commit`, `git push`. Do not delete the whole folder: the bank's test files exist only there.

## Publishing without Actions (at work: GitHub Enterprise Server)

Where Actions are not allowed, the build runs on a PC (Node.js 18 or newer, git) and `tools/release.js` puts the single file on the branch `pages`:

```
node tools/build.js
node tools/release.js --push          # index.html of the branch pages: <site>/
node tools/release.js --next --push   # next/index.html: <site>/next/ (to try a version first)
```

- Once: Settings › Pages › Deploy from a branch › branch `pages`, folder `/ (root)`.
- The page is the offline file, opened from the site's address; About says "Runs as: Single web page".
- `tools/release.js` refuses without a finished build (no `dist/build-info.json`, a build without tests, or another version) and, unless `--allow-warnings`, after a build that warned about the Catalogue page. It adds `.nojekyll` and makes one commit on `pages` without touching the working folder or the current branch. With `--push` it fetches `pages` first, builds on the newer of the local and the remote branch (a release from another PC stays), refuses when they have gone apart, and pushes. Never force-push `pages`. An unknown argument (a typo) stops it.
- The steps for GitHub Copilot are in `.github/copilot-instructions.md`, including the move from the old `release/testing-portal.html`.

**Updating a third-party library** (rare): `lib/libxml2/libxml2-wasm.esm.js` and `lib/saxes/saxes.bundle.js` were made with esbuild from the npm packages in `tools/vendor/node_modules`; `lib/saxon/SaxonJS2N.js` is a copy of the npm package `saxon-js` 2.7.0, unchanged. See `docs/ARCHITECTURE.md`, section 8.
