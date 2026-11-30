/*
 * Testing Portal – tests of tools/release.js (0.4.2-m3): publishing the built single
 * file on the branch "pages" for GitHub Pages without Actions. Runs in a throw-away
 * git repository in the system's temporary folder; skipped when git is not installed.
 */
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');

module.exports = async t => {
  const { ok, head, ROOT } = t;
  head('release: the branch pages (tools/release.js)');
  try { execFileSync('git', ['--version'], { stdio: 'ignore' }); }
  catch (e) { ok(true, 'git is not installed here: release tests skipped'); return; }

  const { release } = require(path.join(ROOT, 'tools/release.js'));
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tp-release-'));
  const env = { GIT_AUTHOR_NAME: 'Test', GIT_AUTHOR_EMAIL: 'test@example.invalid', GIT_COMMITTER_NAME: 'Test', GIT_COMMITTER_EMAIL: 'test@example.invalid', GIT_CONFIG_NOSYSTEM: '1', HOME: dir };
  const git = (...a) => execFileSync('git', a, { cwd: dir, encoding: 'utf8', env: { ...process.env, ...env }, stdio: ['pipe', 'pipe', 'pipe'] }).trim();
  const w = (p, s) => { fs.mkdirSync(path.dirname(path.join(dir, p)), { recursive: true }); fs.writeFileSync(path.join(dir, p), s); };
  const quiet = { root: dir, env, log: () => {}, pushOutput: 'pipe' };
  const fails = (o, re) => { try { release({ ...quiet, ...o }); return false; } catch (err) { return re.test(err.message); } };
  try {
    git('init', '-q');
    git('checkout', '-q', '-b', 'main');
    w('config/app.json', JSON.stringify({ version: '9.9.9-t' }));
    w('README.md', 'source\n');
    git('add', '.');
    git('commit', '-q', '-m', 'source');

    ok(fails({}, /no finished build/), 'no build: refused');
    w('dist/testing-portal.html', '<!DOCTYPE html>\r\n<p>one</p>\n');
    ok(fails({}, /no finished build/), 'an offline file without build-info.json (a build that failed): refused');
    w('dist/build-info.json', JSON.stringify({ version: '9.9.9-t', built: '2026-11-30T10:00:00Z', tests: 'skipped' }));
    ok(fails({}, /without its tests/), 'a build without its tests: refused');
    w('dist/build-info.json', JSON.stringify({ version: '9.9.0-t', built: '2026-11-30T10:00:00Z', tests: 'passed' }));
    ok(fails({}, /version 9\.9\.0-t, the source is 9\.9\.9-t/), 'a build of another version: refused');
    w('dist/build-info.json', JSON.stringify({ version: '9.9.9-t', built: '2026-11-30T10:00:00Z', tests: 'passed' }));

    const before = git('status', '--porcelain');
    const r1 = release(quiet);
    ok(r1.changed && git('ls-tree', '-r', '--name-only', 'pages') === '.nojekyll\nindex.html', 'the branch pages is made with index.html and .nojekyll at its root');
    ok(execFileSync('git', ['show', 'pages:index.html'], { cwd: dir }).equals(fs.readFileSync(path.join(dir, 'dist/testing-portal.html'))), 'index.html is the offline file, byte for byte (CRLF kept)');
    ok(git('rev-parse', '--abbrev-ref', 'HEAD') === 'main' && git('status', '--porcelain') === before && !fs.existsSync(path.join(dir, 'build-tmp/release.index')), 'the current branch, the working folder and the index stay as they were');
    ok(/^Release 9\.9\.9-t: index\.html/.test(git('log', '-1', '--format=%B', 'pages')), 'commit message with the version');
    ok(!release(quiet).changed && git('rev-list', '--count', 'pages') === '1', 'the same build again: no new commit');

    w('dist/testing-portal.html', '<!DOCTYPE html>\n<p>two</p>\n');
    const r2 = release({ ...quiet, next: true });
    ok(r2.changed && git('ls-tree', '-r', '--name-only', 'pages') === '.nojekyll\nindex.html\nnext/index.html' && git('show', 'pages:index.html').includes('one') && git('show', 'pages:next/index.html').includes('two'),
      '--next: next/index.html beside the main page, which stays as it was');
    ok(git('rev-list', '--count', 'pages') === '2' && git('rev-parse', 'pages~1') === r1.commit, 'each release is a new commit on top of the last one');

    git('init', '-q', '--bare', path.join(dir, 'remote.git'));
    git('remote', 'add', 'origin', path.join(dir, 'remote.git'));
    release({ ...quiet, push: true });
    ok(execFileSync('git', ['--git-dir', path.join(dir, 'remote.git'), 'rev-parse', 'refs/heads/pages'], { encoding: 'utf8' }).trim() === git('rev-parse', 'pages'), '--push: the branch is pushed to origin');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
  const src = fs.readFileSync(path.join(ROOT, 'tools/release.js'), 'utf8');
  ok(!/\bexec\(|execSync\(|spawn\(|shell: true/.test(src) && /execFileSync\('git'/.test(src), 'no shell: git is called with its arguments (paths with spaces, Windows)');
};
