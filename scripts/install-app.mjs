#!/usr/bin/env node
/**
 * Build the Windows installer and then install it on this machine, so the copy the Start Menu
 * opens is the code in this folder.
 *
 *   node scripts/install-app.mjs              check, build the installer, install it, verify
 *   node scripts/install-app.mjs --no-check   the same without the tests and window checks first
 *   node scripts/install-app.mjs --plan       say what it would do, change nothing
 *
 * It is `npm run install-app`, not `npm run install`: npm runs a script named `install` by itself
 * every time `npm install` or `npm ci` is used, which would build and run the installer on every
 * machine that only wanted the project's packages, the release workflow's among them.
 *
 * What it does to this machine is what running the Setup file by hand does: it replaces the copy
 * under the user's own programs folder, rewrites the Start Menu entry and the uninstall record,
 * closes the installed app if it is open and opens the new one when it is done. Designs in
 * Documents\Cutting Boards are left alone. It is for the person whose machine it is: nothing
 * automatic runs it, and `make-installer.mjs` still builds an installer without installing it.
 *
 * The installed copy is then checked against what was packed: the archive that holds the app's
 * files must be the same, byte for byte, as the one the installer was made from.
 */
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const plan = process.argv.includes('--plan');
const unchecked = process.argv.includes('--no-check');
// A mistyped --plan must not become the real install: anything not understood stops it here.
const unknown = process.argv.slice(2).filter((a) => a !== '--plan' && a !== '--no-check');
if (unknown.length) {
  console.error(`Not understood: ${unknown.join(' ')}. Use --plan, --no-check, or nothing. Nothing was built or installed.`);
  process.exit(2);
}
const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
const config = JSON.parse(readFileSync(join(root, 'electron-builder.json'), 'utf8'));
/** The installer's file name, as `artifactName` in electron-builder.json gives it. */
const installer = join(root, 'release', config.nsis.artifactName.replace('${version}', pkg.version).replace('${ext}', 'exe'));
/** The app's files as they were packed, and as a per-user install lays them down: under the user's programs folder, in a folder named for the package. */
const packedArchive = join(root, 'release', 'win-unpacked', 'resources', 'app.asar');
const installedDir = join(process.env.LOCALAPPDATA ?? '', 'Programs', pkg.name);
const installedArchive = join(installedDir, 'resources', 'app.asar');
const timings = [];
const started = performance.now();

/** Run one named phase, timing it on a monotonic clock whether it passes or fails. */
async function phase(name, fn) {
  const t = performance.now();
  try {
    return await fn();
  } finally {
    const s = (performance.now() - t) / 1000;
    timings.push([name, s]);
    console.log(`  ${name}: ${s.toFixed(1)} s`);
  }
}

/** The SHA-256 of a file, in hex. */
const hashOf = (file) => createHash('sha256').update(readFileSync(file)).digest('hex');

/**
 * Start a program itself, with no shell, show what it prints, wait for it, and throw if it cannot
 * be started or exits non-zero.
 */
function run(program, args) {
  // Editors built on Electron export this, and it makes Electron start as plain Node: the app
  // the installer opens when it is done must not inherit it.
  const env = { ...process.env };
  delete env.ELECTRON_RUN_AS_NODE;
  const r = spawnSync(program, args, { cwd: root, stdio: 'inherit', env });
  if (r.error) throw new Error(`${program} could not be run: ${r.error.message}`);
  if (r.status !== 0) throw new Error(`${program} exited with ${r.status}`);
}

/** Build the installer, run it, and check the installed copy is the one that was packed. */
async function main() {
  if (process.platform !== 'win32') throw new Error('this installs the Windows app, and has to be run on Windows.');
  if (!process.env.LOCALAPPDATA) throw new Error('LOCALAPPDATA is not set, so there is no telling where the app is installed.');
  console.log(`Installer: ${installer}`);
  console.log(`Installs to: ${installedDir}`);
  console.log(`Version: ${pkg.version}`);
  if (plan) {
    console.log(`Plan: build the installer with scripts/make-installer.mjs${unchecked ? ' --no-check (no tests or window checks)' : ' (tests and window checks first, stopping on any failure)'}; run it, which replaces the installed copy, rewrites its Start Menu entry and uninstall record, closes the installed app if it is open and opens the new one; then compare the installed app's archive with the packed one by SHA-256.`);
    return;
  }
  await phase('installer', () => run(process.execPath, [join(root, 'scripts', 'make-installer.mjs'), ...(unchecked ? ['--no-check'] : [])]));
  await phase('install', () => run(installer, []));
  await phase('verify', () => {
    if (!existsSync(installedArchive)) throw new Error(`the installer finished but ${installedArchive} is not there.`);
    const [packed, installed] = [hashOf(packedArchive), hashOf(installedArchive)];
    if (packed !== installed) throw new Error(`the installed app is not the one that was packed: SHA-256 ${installed}, packed ${packed}.`);
    console.log(`  the installed app is the one that was packed: SHA-256 ${installed}`);
  });
  console.log(`Installed: ${config.productName} ${pkg.version}, from this folder's code. It is in the Start Menu as ${config.nsis.shortcutName}.`);
}

main()
  .catch((err) => {
    console.error(`FAILED: ${err.message}`);
    process.exitCode = 1;
  })
  .finally(() => {
    const total = (performance.now() - started) / 1000;
    console.log(`Total: ${total.toFixed(1)} s${timings.length ? ` (${timings.map(([n, s]) => `${n} ${s.toFixed(1)}`).join(', ')})` : ''}`);
  });
