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

  const { release, parseArgs } = require(path.join(ROOT, 'tools/release.js'));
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
    w('dist/build-info.json', JSON.stringify({ version: '9.9.9-t', built: '2026-11-30T10:00:00Z', tests: 'passed', warnings: ['remove {"section":"open"}: matches nothing'] }));
    ok(fails({}, /warned about the Catalogue page[^]*matches nothing[^]*--allow-warnings/), 'a build that warned about the Catalogue page: refused unless --allow-warnings');
    w('dist/build-info.json', JSON.stringify({ version: '9.9.9-t', built: '2026-11-30T10:00:00Z', tests: 'passed', warnings: [] }));
    ok(fails({ branch: 'main' }, /checked out here/), 'the branch checked out here: refused');
    ok(fails({ branch: 'bad..name' }, /not a valid branch name/), 'an invalid branch name: refused');
    let typo = '';
    try { parseArgs(['--nxt', '--push']); } catch (err) { typo = err.message; }
    ok(/unknown or incomplete argument "--nxt"/.test(typo) && parseArgs(['--next', '--push', '--branch', 'site']).branch === 'site', 'an unknown argument (a typo) stops the command line');

    git('config', 'core.autocrlf', 'true');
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
    const remoteTip = () => execFileSync('git', ['--git-dir', path.join(dir, 'remote.git'), 'rev-parse', 'refs/heads/pages'], { encoding: 'utf8' }).trim();
    ok(remoteTip() === git('rev-parse', 'pages'), '--push: the branch is pushed to origin');

    // another PC: a clone without a local pages builds on origin/pages and keeps its index.html
    const pc2 = path.join(dir, 'pc 2');
    execFileSync('git', ['clone', '-q', path.join(dir, 'remote.git'), pc2], { env: { ...process.env, ...env }, stdio: 'ignore' });
    for (const f of ['dist/testing-portal.html', 'dist/build-info.json', 'config/app.json']) { fs.mkdirSync(path.dirname(path.join(pc2, f)), { recursive: true }); fs.copyFileSync(path.join(dir, f), path.join(pc2, f)); }
    fs.writeFileSync(path.join(pc2, 'dist/testing-portal.html'), '<p>three</p>');
    const r3 = release({ ...quiet, root: pc2, next: true, push: true });
    const show = (where, what) => execFileSync('git', ['show', what], { cwd: where, encoding: 'utf8' });
    ok(r3.changed && remoteTip() === r3.commit && show(pc2, 'pages:index.html').trim() === git('show', 'pages:index.html') && show(pc2, 'pages:next/index.html').includes('three'), 'another PC (path with a space): builds on origin/pages, the main page stays');
    // the first PC is behind now: it builds on the newer remote branch
    fs.writeFileSync(path.join(dir, 'dist/testing-portal.html'), '<p>four</p>');
    const r4 = release({ ...quiet, push: true });
    ok(r4.changed && git('rev-parse', 'pages~1') === r3.commit && git('show', 'pages:next/index.html').includes('three') && git('show', 'pages:index.html').includes('four'), 'a PC that is behind builds on the newer remote branch');
    // gone apart: refused, nothing pushed
    git('update-ref', 'refs/heads/pages', r1.commit);
    const side = git('commit-tree', '-p', r1.commit, '-m', 'elsewhere', git('rev-parse', 'pages^{tree}'));
    git('update-ref', 'refs/heads/pages', side);
    fs.writeFileSync(path.join(dir, 'dist/testing-portal.html'), '<p>five</p>');
    ok(fails({ push: true }, /gone apart[^]*Do not force-push/) && remoteTip() === r4.commit, 'a local branch that has gone apart from the remote one: refused, nothing pushed');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
  const src = fs.readFileSync(path.join(ROOT, 'tools/release.js'), 'utf8');
  ok(!/\bexec\(|execSync\(|spawn\(|shell: true/.test(src) && /execFileSync\('git'/.test(src), 'no shell: git is called with its arguments (paths with spaces, Windows)');
};
