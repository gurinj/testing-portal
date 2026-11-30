#!/usr/bin/env node
/*
 * Testing Portal – publish the built app for GitHub Pages without GitHub Actions
 * (GitHub Enterprise Server at work: Pages "Deploy from a branch", branch pages, folder / (root)).
 *
 *   node tools/release.js                 dist/testing-portal.html → index.html of the branch "pages"
 *   node tools/release.js --next          → next/index.html of the same branch (a try-out at <site>/next/)
 *   node tools/release.js --push          fetch the branch first, then push it: git push origin pages
 *   options: --branch <name> (pages), --remote <name> (origin),
 *            --allow-warnings (publish although the build warned about the Catalogue page)
 *
 * The page is the single file of the build (the offline file): one file, nothing to
 * fetch, so it works at the site's own address; About says "Runs as: Single web page".
 * A .nojekyll file tells Pages to serve it as it is.
 *
 * It refuses when there is no finished build: node tools/build.js writes
 * dist/build-info.json only after the tests passed and the offline file was made;
 * and when that build warned that text meant to stay in the repository would be on
 * the Catalogue page (config/catalogue-page.json), unless --allow-warnings.
 * It builds on the newest of the local branch and the remote one (origin/pages, fetched
 * with --push), so a release from another PC is kept; it refuses when they have gone
 * apart. Never force-push the branch: that would remove the other releases.
 * It does not touch the working folder or the current branch: the branch is written
 * with git's own commands and a temporary index in build-tmp/. Works on Windows,
 * macOS and Linux with Node.js 18 or newer and git.
 */
'use strict';
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..');

function release({ root = ROOT, next = false, push = false, branch = 'pages', remote = 'origin', allowWarnings = false, log = console.log, env = {}, pushOutput = 'inherit' } = {}) {
  const at = (...p) => path.join(root, ...p);
  const file = at('dist', 'testing-portal.html'), infoFile = at('dist', 'build-info.json');
  if (!fs.existsSync(infoFile) || !fs.existsSync(file)) {
    throw new Error('There is no finished build: run node tools/build.js first. It writes dist/build-info.json only when all tests pass, so a failed build is never published.');
  }
  const info = JSON.parse(fs.readFileSync(infoFile, 'utf8'));
  if (info.tests !== 'passed') throw new Error(`The last build ran without its tests (${info.tests}): run node tools/build.js without --no-tests.`);
  const version = JSON.parse(fs.readFileSync(at('config', 'app.json'), 'utf8')).version;
  if (info.version !== version) throw new Error(`The build is of version ${info.version}, the source is ${version}: run node tools/build.js again.`);
  const warnings = info.warnings || [];
  if (warnings.length && !allowWarnings) {
    throw new Error(`The build warned about the Catalogue page:\n  - ${warnings.join('\n  - ')}\nFix config/catalogue-page.json and build again, or publish anyway with --allow-warnings.`);
  }
  for (const w of warnings) log(`[release] warning (published anyway): ${w}`);

  const git = (args, o = {}) => execFileSync('git', args, {
    cwd: root, encoding: 'utf8', input: o.input, env: { ...process.env, ...env, ...(o.env || {}) },
    stdio: o.inherit ? ['ignore', 'inherit', 'inherit'] : ['pipe', 'pipe', 'pipe']
  });
  const out = (args, o) => String(git(args, o) || '').trim();
  try { out(['rev-parse', '--git-dir']); }
  catch (err) { throw new Error(`git is not installed, or ${root} is not a git repository (${String(err.message).split('\n')[0]}).`); }

  const ref = `refs/heads/${branch}`;
  try { out(['check-ref-format', ref]); } catch (e) { throw new Error(`"${branch}" is not a valid branch name.`); }
  let current = '';
  try { current = out(['symbolic-ref', '-q', 'HEAD']); } catch (e) { current = ''; }
  if (current === ref) throw new Error(`${branch} is the branch checked out here: publish to another branch (the default is pages).`);
  const commitOf = r => { try { return out(['rev-parse', '--verify', '--quiet', `${r}^{commit}`]) || null; } catch (e) { return null; } };
  const isAncestor = (a, b) => { try { git(['merge-base', '--is-ancestor', a, b]); return true; } catch (e) { return false; } };

  // the newest of the local branch and the remote one: a release made on another PC stays
  if (push) {
    try { git(['fetch', '--quiet', remote, `+${ref}:refs/remotes/${remote}/${branch}`]); }
    catch (e) { if (!/couldn't find remote ref|could not find remote ref/i.test(String(e.stderr || e.message))) throw new Error(`git fetch ${remote} ${branch} failed: ${String(e.stderr || e.message).trim().split('\n')[0]}`); }
  }
  const local = commitOf(ref), remoteTip = commitOf(`refs/remotes/${remote}/${branch}`);
  let parent = local || remoteTip;
  if (local && remoteTip && local !== remoteTip) {
    if (isAncestor(local, remoteTip)) parent = remoteTip;
    else if (!isAncestor(remoteTip, local)) throw new Error(`The local ${branch} and ${remote}/${branch} have gone apart (a release was made elsewhere). Do not force-push. Reset the local branch to the remote one (git branch -f ${branch} ${remote}/${branch}) and run this again.`);
  }

  // the branch's files, with the new page, in a temporary index (the real index and folder stay as they are)
  const tmp = at('build-tmp');
  fs.mkdirSync(tmp, { recursive: true });
  const index = path.join(tmp, 'release.index');
  fs.rmSync(index, { force: true });
  const ix = { env: { GIT_INDEX_FILE: index } };
  try {
    out(parent ? ['read-tree', parent] : ['read-tree', '--empty'], ix);
    const page = out(['hash-object', '-w', '--no-filters', file]);   // the exact bytes, whatever core.autocrlf says
    const empty = out(['hash-object', '-w', '--stdin'], { input: '' });
    const target = next ? 'next/index.html' : 'index.html';
    out(['update-index', '--add', '--cacheinfo', `100644,${page},${target}`], ix);
    out(['update-index', '--add', '--cacheinfo', `100644,${empty},.nojekyll`], ix);
    const tree = out(['write-tree'], ix);
    if (parent && out(['rev-parse', `${parent}^{tree}`]) === tree) {
      log(`[release] ${branch} already has this build of ${version} as ${target}: nothing to do.`);
      if (parent !== local) out(['update-ref', ref, parent, local || '']);
      if (push) pushBranch();
      return { branch, target, version, commit: parent, changed: false };
    }
    let head = '';
    try { head = out(['rev-parse', '--short', 'HEAD']); } catch (e) { head = ''; }
    const msg = `Release ${version}${next ? ' (next)' : ''}: ${target}\n\nBuilt ${info.built}${head ? ` from ${head}` : ''} by tools/release.js.`;
    const commit = out(['commit-tree', tree, ...(parent ? ['-p', parent] : []), '-F', '-'], { input: msg });
    // only if the branch is still where it was read (or still missing)
    out(['update-ref', '-m', `release ${version}`, ref, commit, local || '']);
    log(`[release] ${version} → ${branch}:${target} (commit ${commit.slice(0, 7)})`);
    if (push) pushBranch();
    else log(`[release] to publish it: git push ${remote} ${branch}`);
    log(`[release] Pages: Settings › Pages › Deploy from a branch › ${branch} › / (root). The page: <site>/${next ? 'next/' : ''}`);
    return { branch, target, version, commit, changed: true };
  } finally {
    fs.rmSync(index, { force: true });
  }

  function pushBranch() {
    log(`[release] git push ${remote} ${branch}`);
    git(['push', remote, `${ref}:${ref}`], { inherit: pushOutput === 'inherit' });
  }
}

/* the command line; an unknown argument (a typo such as --nxt) stops it */
function parseArgs(argv) {
  const o = { next: false, push: false, allowWarnings: false, branch: 'pages', remote: 'origin' };
  const FLAGS = { '--next': 'next', '--push': 'push', '--allow-warnings': 'allowWarnings' }, VALUES = { '--branch': 'branch', '--remote': 'remote' };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (FLAGS[a]) o[FLAGS[a]] = true;
    else if (VALUES[a] && argv[i + 1] && !argv[i + 1].startsWith('--')) o[VALUES[a]] = argv[++i];
    else throw new Error(`unknown or incomplete argument "${a}". Use: node tools/release.js [--next] [--push] [--allow-warnings] [--branch <name>] [--remote <name>]`);
  }
  return o;
}

if (require.main === module) {
  try {
    release(parseArgs(process.argv.slice(2)));
  } catch (err) {
    console.error(`[release] NOT PUBLISHED: ${err.message}`);
    process.exit(1);
  }
}

module.exports = { release, parseArgs };
