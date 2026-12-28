// Desktop shell. It owns the files: the page asks for designs through the narrow API in
// preload.cts and never touches the disk itself.
import { app, BrowserWindow, dialog, ipcMain, shell } from 'electron';
import * as fs from 'node:fs/promises';
import * as path from 'node:path';
import { shortcutAction } from './shortcut.cjs';

/** Value of a --name=value command-line argument, or undefined when absent. */
const arg = (name: string): string | undefined =>
  process.argv.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3);

/**
 * Value of a --name=value argument that only a copy run from the project obeys. An installed
 * copy ignores these: `--eval` runs code in the page, `--pdf` and `--screenshot` write a file
 * wherever they are told, and none of that belongs in a program on someone's computer.
 */
const devArg = (name: string): string | undefined => (app.isPackaged ? undefined : arg(name));

// Run from the project, designs live beside the source so they are versioned with it.
// A test run keeps its designs in its own throwaway settings folder: a check that saved into the
// real folder left its file there, and the next run stopped on a "replace it?" box on screen.
const designsDir = (): string => {
  if (TEST_RUN) return path.join(app.getPath('userData'), 'designs');
  return app.isPackaged ? path.join(app.getPath('documents'), 'Cutting Boards') : path.join(app.getAppPath(), 'designs');
};

/** Where the folder last saved to or opened from is kept, between one run of the app and the next. */
const lastFolderFile = (): string => path.join(app.getPath('userData'), 'last-folder.json');

/**
 * The folder a Save or Open box starts in: the one a design was last saved to or opened
 * from, with Save as or Open, if it is still there; the designs folder until then, and whenever
 * that folder has gone (a drive not plugged in, a folder renamed).
 */
async function startDir(): Promise<string> {
  try {
    const kept = (JSON.parse(await fs.readFile(lastFolderFile(), 'utf8')) as { dir?: unknown }).dir;
    if (typeof kept === 'string' && path.isAbsolute(kept) && (await fs.stat(kept)).isDirectory()) return kept;
  } catch {
    // Nothing kept yet, or it cannot be read, or the folder is gone: the designs folder.
  }
  await fs.mkdir(designsDir(), { recursive: true });
  return designsDir();
}

/** Remember the folder of a design just chosen in a Save or Open box, for `startDir`. A folder that cannot be noted is not worth stopping a save for. */
async function rememberFolder(file: string): Promise<void> {
  try {
    await fs.writeFile(lastFolderFile(), JSON.stringify({ dir: path.dirname(file) }), 'utf8');
  } catch {
    // The next box starts where this one did.
  }
}

/** Where the designs last opened or saved are listed, newest first, between one run of the app and the next: the Recent menu. */
const recentFile = (): string => path.join(app.getPath('userData'), 'recent.json');
/** How many designs the Recent menu keeps. */
const MOST_RECENT = 10;
/** Whether two paths name one file: Windows does not tell capital letters from small ones. */
const samePath = (a: string, b: string): boolean => (process.platform === 'win32' ? a.toLowerCase() === b.toLowerCase() : a === b);

/**
 * The designs last opened or saved, newest first, as they were noted: full paths of the files, whatever their names end in (the Open
 * box also takes a design in a plain `.json` file). None when nothing was noted or the note cannot be read.
 */
async function readRecent(): Promise<string[]> {
  try {
    const kept = (JSON.parse(await fs.readFile(recentFile(), 'utf8')) as { files?: unknown }).files;
    return Array.isArray(kept) ? kept.filter((f): f is string => typeof f === 'string' && path.isAbsolute(f)).slice(0, MOST_RECENT) : [];
  } catch {
    return [];
  }
}

// Changes to the recent list, one at a time: each reads the list and writes it back, and two at once would lose one of them.
let recentQueue: Promise<void> = Promise.resolve();

/**
 * Put a design at the head of the recent list, or with `off` take it off the list. The changes are made one after another, each
 * written whole (`writeWhole`), so none is lost and the list is never read half written. A list that cannot be written is not worth
 * stopping an open or a save for.
 */
function noteRecent(file: string, off = false): Promise<void> {
  recentQueue = recentQueue.then(async () => {
    try {
      const rest = (await readRecent()).filter((f) => !samePath(f, file));
      await writeWhole(recentFile(), JSON.stringify({ files: (off ? rest : [file, ...rest]).slice(0, MOST_RECENT) }));
    } catch {
      // The list stays as it was.
    }
  });
  return recentQueue;
}

/** Where the file of the design that is open is kept, between one run of the app and the next: see `designs:keep`. */
const lastFileFile = (): string => path.join(app.getPath('userData'), 'last-file.json');

/** What a design file's name ends in. */
const SUFFIX = '.board';
/** What it ended in before: such files are still listed and opened, and saving the design again replaces one with a `.board` file. */
const OLD_SUFFIX = '.board.json';
/** The ending of a design file's name, or null when the name is not a design file's. */
const suffixOf = (file: string): string | null => [SUFFIX, OLD_SUFFIX].find((s) => file.endsWith(s) && file.length > s.length) ?? null;

/** Accept a bare design file name only: no folders, no other extensions. */
function designPath(file: string): string {
  if (typeof file !== 'string' || path.basename(file) !== file || !suffixOf(file)) {
    throw new Error(`Not a design file name: ${String(file)}`);
  }
  return path.join(designsDir(), file);
}

/** Every design file in the designs folder, newest first, with the name stored inside it. An unreadable file is listed and marked, not hidden. */
async function listDesigns() {
  await fs.mkdir(designsDir(), { recursive: true });
  const out: { file: string; name: string; modified: number }[] = [];
  for (const file of await fs.readdir(designsDir())) {
    const suffix = suffixOf(file);
    if (!suffix) continue;
    const full = path.join(designsDir(), file);
    let name = file.slice(0, -suffix.length);
    try {
      const parsed = JSON.parse(await fs.readFile(full, 'utf8')) as { name?: unknown };
      if (typeof parsed.name === 'string' && parsed.name) name = parsed.name;
    } catch {
      name += ' (unreadable)';
    }
    out.push({ file, name, modified: (await fs.stat(full)).mtimeMs });
  }
  return out.sort((a, b) => b.modified - a.modified);
}

/**
 * Write the page as it prints (the cut list and order of operations, by the page's print styles)
 * to a PDF file, and return the path. Save as PDF and the `--pdf` test flag both come through
 * here, so the automated check exercises the same code the button does, less the file dialog.
 */
async function writeSheetPdf(contents: Electron.WebContents, file: string): Promise<string> {
  await fs.writeFile(file, await contents.printToPDF({ printBackground: true, pageSize: 'Letter' }));
  return file;
}

/** The kinds of file the system's Open and Save boxes offer for a design. */
const DESIGN_FILTERS = [{ name: 'Cutting board design', extensions: ['board'] }];

/**
 * The files the page may read and write by their full path: only those the person chose in a
 * system Open or Save box in this run; those picked from the recent list, each of which was
 * chosen so in this run or an earlier one (`designs:openRecent`); and the one file the design
 * that was open at the end of the last run was saved to, which was chosen so then
 * (`designs:resume`). The page never names a path of its own.
 */
const chosen = new Set<string>();

/**
 * What a test run answers the next Save box with (a file name, put in the folder the box starts
 * in; or, to try another folder, a folder's name and a file name, which is put in that folder
 * under the test run's own settings folder) and the
 * boxes it has been asked for. A test run shows no box, which would wait for a person: Save takes
 * the name the box would have offered, or `next`, and Open takes the newest design in the folder.
 */
const boxes: { next: string | null; asked: { kind: 'save' | 'open'; defaultPath: string; extensions: string[] }[] } = { next: null, asked: [] };

/**
 * Write a file whole, a design or one of the files that go with it: beside the target first, then
 * renamed over it, so a crash cannot leave half a file. When it cannot be written (a file open in
 * another program, a folder that cannot be written to) the copy beside it is taken away again, and
 * the target is as it was.
 */
async function writeWhole(full: string, text: string): Promise<void> {
  const tmp = `${full}.tmp`;
  try {
    await fs.writeFile(tmp, text, 'utf8');
    await fs.rename(tmp, full);
  } catch (e) {
    await fs.rm(tmp, { force: true }).catch(() => undefined);
    throw e;
  }
}

/**
 * Ask where to save a design, with the system's Save box, starting in the folder last used
 * (`startDir`) at `defaultName`. The folder chosen is remembered. Resolves to the path chosen, ending in `.board`, or null when the box is
 * cancelled. The box itself asks before replacing a file.
 */
async function pickSave(win: BrowserWindow, defaultName: string): Promise<string | null> {
  const from = await startDir();
  const defaultPath = path.join(from, `${path.basename(defaultName)}${SUFFIX}`);
  let file: string | undefined;
  if (TEST_RUN) {
    boxes.asked.push({ kind: 'save', defaultPath, extensions: DESIGN_FILTERS[0].extensions });
    // "folder/name" is a person browsing to another folder: one of the test run's own, never anywhere else.
    const named = boxes.next && /[\\/]/.test(boxes.next) ? path.basename(path.dirname(boxes.next)) : '';
    const other = /^[\w -]+$/.test(named) ? path.join(app.getPath('userData'), named) : null;
    if (other) await fs.mkdir(other, { recursive: true });
    file = boxes.next ? path.join(other ?? from, path.basename(boxes.next)) : defaultPath;
    boxes.next = null;
  } else {
    const pick = await dialog.showSaveDialog(win, { title: 'Save as', defaultPath, filters: DESIGN_FILTERS });
    file = pick.canceled ? undefined : pick.filePath;
  }
  if (!file) return null;
  if (!suffixOf(path.basename(file))) file += SUFFIX;
  chosen.add(file);
  await rememberFolder(file);
  return file;
}

/** Ask which design to open, with the system's Open box, starting in the folder last used (`startDir`). The folder chosen is remembered, and the design goes to the head of the recent list. Resolves to its path and text, or null when cancelled. */
async function pickOpen(win: BrowserWindow): Promise<{ path: string; text: string } | null> {
  const from = await startDir();
  // Files saved before the ending changed are `name.board.json`, which the box lists as JSON.
  const filters = [{ name: DESIGN_FILTERS[0].name, extensions: ['board', 'json'] }];
  let file: string | undefined;
  if (TEST_RUN) {
    boxes.asked.push({ kind: 'open', defaultPath: from, extensions: filters[0].extensions });
    const newest = (await listDesigns())[0];
    file = newest && path.join(designsDir(), newest.file);
  } else {
    const pick = await dialog.showOpenDialog(win, { title: 'Open', defaultPath: from, filters, properties: ['openFile'] });
    file = pick.canceled ? undefined : pick.filePaths[0];
  }
  if (!file) return null;
  const text = await fs.readFile(file, 'utf8');
  chosen.add(file);
  await rememberFolder(file);
  await noteRecent(file);
  return { path: file, text };
}

/** Register the handlers behind the page API in preload.cts. A design's file name goes through designPath, and a full path is taken only when it is one the person chose (`chosen`). */
function registerIpc() {
  ipcMain.handle('designs:pickSave', (e, defaultName: string) => {
    const win = BrowserWindow.fromWebContents(e.sender);
    return win ? pickSave(win, String(defaultName)) : null;
  });
  ipcMain.handle('designs:pickOpen', (e) => {
    const win = BrowserWindow.fromWebContents(e.sender);
    return win ? pickOpen(win) : null;
  });
  // The design the app reopens when it starts is the one that was open when it was closed: if it had a file, Save goes on writing that file.
  // The page says, each time the open design gets a file or stops having one (opened, saved, a new board started), which file that is: it is
  // noted here only when it is one the person chose, so the note can never be a path of the page's own. With it goes a mark of the page's
  // making, which the page keeps beside the design it will reopen: the note is that design's and no other's. A note that cannot be written
  // is not worth stopping for: the next run then asks where to save, as it would for a new design.
  ipcMain.handle('designs:keep', async (_e, full: string | null, mark?: string) => {
    try {
      if (typeof full === 'string' && chosen.has(full) && typeof mark === 'string' && mark) await fs.writeFile(lastFileFile(), JSON.stringify({ file: full, mark }), 'utf8');
      else if (full === null) await fs.rm(lastFileFile(), { force: true });
    } catch {
      // The next run asks where to save.
    }
  });
  // And at the start of the next run the page asks for it back: the file noted, if it is still there, which may then be written again. The
  // page gives no path here, only the mark kept with the design it has reopened: it is handed the file noted under that mark, or nothing.
  // So a design reopened by another copy of the app, which keeps its designs apart and its notes here, is not saved over this one's file.
  ipcMain.handle('designs:resume', async (_e, mark: string) => {
    try {
      const note = JSON.parse(await fs.readFile(lastFileFile(), 'utf8')) as { file?: unknown; mark?: unknown };
      const kept = note.file;
      if (typeof mark !== 'string' || !mark || note.mark !== mark) return null;
      if (typeof kept !== 'string' || !path.isAbsolute(kept) || !suffixOf(path.basename(kept)) || !(await fs.stat(kept)).isFile()) return null;
      chosen.add(kept);
      return kept;
    } catch {
      // Nothing kept, or the file has gone: Save asks where.
      return null;
    }
  });
  ipcMain.handle('designs:writeAt', async (_e, full: string, text: string) => {
    if (!chosen.has(full)) throw new Error('Not a file chosen in an Open or Save box.');
    // A design opened from a file with the old ending is saved under the new one, and the old file goes to the recycle bin (outright in a test run).
    const target = full.endsWith(OLD_SUFFIX) ? `${full.slice(0, -OLD_SUFFIX.length)}${SUFFIX}` : full;
    await writeWhole(target, text);
    // A design saved is one worked on: it goes to the head of the recent list.
    await noteRecent(target);
    if (target !== full) {
      chosen.add(target);
      await noteRecent(full, true);
      try {
        await (TEST_RUN ? fs.rm(full) : shell.trashItem(full));
      } catch {
        // It could not be moved: the design is saved all the same.
      }
    }
    return target;
  });
  // For the automated checks only: the Save and Open boxes asked for so far, and the file name the next Save box is answered with.
  ipcMain.handle('designs:boxes', (_e, next?: string) => {
    if (!TEST_RUN) return [];
    if (typeof next === 'string') boxes.next = next;
    return boxes.asked;
  });
  ipcMain.handle('designs:dir', () => designsDir());
  ipcMain.handle('designs:list', () => listDesigns());
  ipcMain.handle('designs:read', (_e, file: string) => fs.readFile(designPath(file), 'utf8'));
  ipcMain.handle('designs:write', async (_e, file: string, text: string) => {
    const full = designPath(file);
    await fs.mkdir(designsDir(), { recursive: true });
    await writeWhole(full, text);
    // The same design under the old ending is now out of date: it is replaced, not left as a second
    // copy in the list. It goes to the recycle bin, as a deleted design does (outright in a test run),
    // and the design is saved whether or not the old file could be moved: a locked one just stays listed.
    if (full.endsWith(SUFFIX)) {
      const old = `${full.slice(0, -SUFFIX.length)}${OLD_SUFFIX}`;
      try {
        if ((await fs.stat(old)).isFile()) await (TEST_RUN ? fs.rm(old) : shell.trashItem(old));
      } catch {
        // No old file, or it could not be moved.
      }
    }
    return full;
  });
  // To the recycle bin, not gone: a mis-click must be recoverable.
  // A test run deletes outright: its file is in a throwaway folder, and sending it to the recycle
  // bin would leave one more item there after every run.
  ipcMain.handle('designs:delete', (_e, file: string) => (TEST_RUN ? fs.rm(designPath(file)) : shell.trashItem(designPath(file))));
  // Show the open design's file in its folder, in the system's file manager: only a file the person chose. A test run opens nothing on
  // a screen, and answers with the folder all the same.
  ipcMain.handle('designs:reveal', (_e, full: string) => {
    if (!chosen.has(full)) throw new Error('Not a file chosen in an Open or Save box.');
    if (!TEST_RUN) shell.showItemInFolder(full);
    return path.dirname(full);
  });
  // The Recent menu: the designs last opened or saved whose files are there, newest first, each by its name and its folder. One whose
  // file is not there is left out, not forgotten: a drive plugged in again brings it back.
  ipcMain.handle('designs:recent', async () => {
    const files = await readRecent();
    const there = await Promise.all(files.map((file) => fs.stat(file).then((s) => s.isFile(), () => false)));
    return files.filter((_, i) => there[i]).map((file) => {
      const base = path.basename(file);
      return { path: file, name: base.slice(0, base.length - (suffixOf(base) ?? path.extname(base)).length), folder: path.dirname(file) };
    });
  });
  // A design picked from that menu is opened as one picked in the Open box is. Only a file on the list is read: the person put it there
  // by opening or saving it, and the page cannot put one there.
  ipcMain.handle('designs:openRecent', async (_e, file: string) => {
    const listed = (await readRecent()).find((f) => f === file);
    if (!listed) throw new Error('Not a design on the recent list.');
    const text = await fs.readFile(listed, 'utf8');
    chosen.add(listed);
    await rememberFolder(listed);
    await noteRecent(listed);
    return { path: listed, text };
  });
  // Taken off the list by the person. The file is not touched.
  ipcMain.handle('designs:forget', (_e, file: string) => noteRecent(String(file), true));
  // What is in the open design's file now, for the page to see whether another program has changed it: only a file the person chose.
  // Null when it has gone or cannot be read, which is not a change to take up.
  ipcMain.handle('designs:readAt', async (_e, full: string) => {
    if (!chosen.has(full)) throw new Error('Not a file chosen in an Open or Save box.');
    try {
      return await fs.readFile(full, 'utf8');
    } catch {
      return null;
    }
  });
  // The files that go with a design, written beside it when it is saved: the drawings and the list its steps name for the Shaper Origin.
  // Only beside a design the person chose a place for, only under a bare name, and only a drawing or a list: the page cannot have any other
  // kind of file written, or one anywhere else. A name with a character no file name holds is left out: on Windows a colon would write a
  // stream hidden behind another file. A file of the same name is replaced without asking, as the design itself is: they are made
  // from it, and one left as it was would no longer be the board that was saved. Every file is tried, so that one which cannot be
  // written (open in another program, say) does not stop the rest: the answer says which were written and which were not.
  ipcMain.handle('designs:writeBeside', async (_e, full: string, files: { name: string; text: string }[]) => {
    if (!chosen.has(full)) throw new Error('Not a file chosen in an Open or Save box.');
    const written: string[] = [], failed: string[] = [];
    for (const f of Array.isArray(files) ? files : []) {
      const name = path.basename(String(f?.name ?? ''));
      // eslint-disable-next-line no-control-regex
      if (!/\.(svg|csv)$/i.test(name) || /[<>:"/\\|?*\u0000-\u001f]/.test(name)) continue;
      try {
        await writeWhole(path.join(path.dirname(full), name), String(f?.text ?? ''));
        written.push(name);
      } catch {
        failed.push(name);
      }
    }
    return { written, failed };
  });
  // The PDF's Save box starts in the folder last used, as the others do.
  ipcMain.handle('pdf:save', async (e, defaultName: string) => {
    const win = BrowserWindow.fromWebContents(e.sender);
    if (!win) return null;
    const pick = await dialog.showSaveDialog(win, {
      defaultPath: path.join(await startDir(), `${defaultName}.pdf`),
      filters: [{ name: 'PDF', extensions: ['pdf'] }],
    });
    if (pick.canceled || !pick.filePath) return null;
    return writeSheetPdf(e.sender, pick.filePath);
  });
}

/**
 * Give the page time to settle before a test looks at it. With `--ready=<expression>` that is as
 * soon as the expression is true in the page, checked every 50 ms, and `--wait` is only the
 * longest to wait; without it, the whole of `--wait` (or `fallback` milliseconds).
 */
async function settle(win: BrowserWindow, fallback: number): Promise<void> {
  const ready = devArg('ready');
  const wait = Number(devArg('wait') ?? (ready ? 15000 : fallback));
  if (!ready) {
    await new Promise((r) => setTimeout(r, wait));
    return;
  }
  const until = Date.now() + wait;
  while (Date.now() < until) {
    if (await win.webContents.executeJavaScript(`(() => { try { return !!(${ready}); } catch { return false; } })()`)) return;
    await new Promise((r) => setTimeout(r, 50));
  }
}

/** True when a test run was asked to put its window where it can be watched. */
const ON_SCREEN = process.argv.includes('--show');

/** Open the app window and load the page. With --selftest or --screenshot, run that check and exit instead of staying open. */
async function createWindow() {
  const shot = devArg('screenshot');
  const win = new BrowserWindow({
    width: Number(devArg('width') ?? 1500),
    height: Number(devArg('height') ?? 950),
    // A test run's window is never on a screen, so it cannot land on top of someone's work: it
    // is placed far outside every monitor and kept out of the taskbar. It is still a shown
    // window, because a hidden one draws too slowly for the checks. `--show` puts it on screen
    // to watch it.
    show: !TEST_RUN,
    ...(TEST_RUN && !ON_SCREEN ? { x: -32000, y: -32000, skipTaskbar: true, focusable: false } : {}),
    title: 'Cutting Boards',
    icon: path.join(__dirname, '..', 'assets', 'icon.ico'),
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      // A test run says so to the page, through the preload script: the About box a person acknowledges the first time the app is
      // opened would otherwise lie over every check's window, each of which starts in a profile nobody has used.
      additionalArguments: TEST_RUN ? ['--cutting-boards-test-run'] : [],
      // A hidden or covered window pauses animation frames, which leaves a test run with a
      // half-drawn or empty 3D view. Keep frames running for test runs only.
      backgroundThrottling: !TEST_RUN,
    },
  });
  // Links in the page open in the real browser, never inside the app window.
  win.webContents.setWindowOpenHandler(({ url }) => {
    void shell.openExternal(url);
    return { action: 'deny' };
  });

  if (shot || devArg('eval') || devArg('pdf')) {
    win.showInactive();
    // Registered before the page loads, so errors thrown during start-up are reported too.
    win.webContents.on('console-message', (_e, level, message) => {
      if (level >= 2) console.error(`[page] ${message}`);
    });
  }

  const query = devArg('query') ?? '';
  // The address of a development server is taken from the environment only when run from the
  // project: an installed copy loads its own page and nothing else.
  const dev = app.isPackaged ? undefined : process.env.CB_DEV_URL;
  if (dev) await win.loadURL(dev + (query ? `?${query}` : ''));
  else await win.loadFile(path.join(__dirname, '..', 'dist', 'index.html'), { search: query });

  if (process.argv.includes('--selftest')) {
    // Round-trip a design through the bridge the page uses, then delete the file; and wait for
    // the page to draw a board, so a copy whose page is missing or broken fails here too.
    const result = await win.webContents.executeJavaScript(`(async () => {
      const drawn = await new Promise((done) => {
        const t0 = performance.now();
        const check = () => {
          const frames = window.boardScene ? window.boardScene.renderer.info.render.frame : 0;
          const cards = document.querySelectorAll('.card').length;
          if (frames > 5 && cards > 0) done(true);
          else if (performance.now() - t0 > 15000) done(false);
          else setTimeout(check, 100);
        };
        check();
      });
      const file = 'zz-selftest.board';
      const text = JSON.stringify({ version: 1, name: 'Self test', layup: { strips: [] }, steps: [] });
      const where = await window.boards.write(file, text);
      const listed = (await window.boards.list()).some((e) => e.file === file && e.name === 'Self test');
      const same = (await window.boards.read(file)) === text;
      await window.boards.remove(file);
      const gone = !(await window.boards.list()).some((e) => e.file === file);
      // A design saved under the old ending is still listed and read, and saving it again leaves one file, with the new ending.
      const old = 'zz-selftest.board.json';
      await window.boards.write(old, text);
      const oldListed = (await window.boards.list()).some((e) => e.file === old && e.name === 'Self test') && (await window.boards.read(old)) === text;
      await window.boards.write(file, text);
      const mine = (await window.boards.list()).filter((e) => e.file.startsWith('zz-selftest')).map((e) => e.file);
      await window.boards.remove(file);
      const replaced = oldListed && mine.length === 1 && mine[0] === file;
      let rejected = false;
      try { await window.boards.write('../escape.board', text); } catch { rejected = true; }
      try { await window.boards.write('zz-selftest.json', text); rejected = false; } catch { /* refused, as it should be */ }
      return { where, listed, same, gone, replaced, rejected, drawn };
    })()`);
    console.log(`selftest ${JSON.stringify(result)}`);
    const ok = result.listed && result.same && result.gone && result.replaced && result.rejected && result.drawn;
    app.exit(ok ? 0 : 1);
    return;
  }

  const probe = devArg('eval');
  if (probe) {
    // Diagnostic: run one expression in the page after it settles and print the result.
    await settle(win, 2500);
    console.log(`eval ${JSON.stringify(await win.webContents.executeJavaScript(probe))}`);
    // A probe on its own is a one-shot check; with --screenshot or --pdf the capture below ends the run, of the page as the probe left it.
    if (!shot && !devArg('pdf')) app.quit();
  }

  const pdfOut = devArg('pdf');
  if (pdfOut) {
    // Smoke test: `--pdf=out.pdf` does what Save as PDF does once the file has been chosen, and exits.
    await settle(win, 1500);
    console.log(`pdf written: ${await writeSheetPdf(win.webContents, pdfOut)}`);
    app.quit();
    return;
  }

  if (shot) {
    // Smoke test: `--screenshot=out.png --query=preset=brick` renders the page and exits.
    await new Promise((r) => setTimeout(r, Number(devArg('wait') ?? 2500)));
    // A window that is not in front draws slowly at first; wait until the 3D view has drawn
    // enough frames to have settled, or ten seconds, before taking the picture.
    await win.webContents.executeJavaScript(`new Promise((done) => {
      const t0 = performance.now();
      const check = () => {
        const frames = window.boardScene ? window.boardScene.renderer.info.render.frame : 0;
        if (frames > 40 || performance.now() - t0 > 10000) done(frames);
        else setTimeout(check, 100);
      };
      check();
    })`);
    const image = await win.webContents.capturePage();
    await fs.writeFile(shot, image.toPNG());
    console.log(`screenshot written: ${shot}`);
    app.quit();
  }
}

// The installer is built with this same identity (`appId` in electron-builder.json), so the
// installed app's window groups under the Start Menu entry the installer makes.
const APP_ID = 'Shop.CuttingBoards';
// The name Windows shows for the app, in the print dialog's title among other places. Changing
// the name would also move the folder Electron keeps the app's settings in, and with it the
// design left open last time, so that folder is pinned to where it has always been.
app.setName('Cutting Boards');
// Test runs get a settings folder of their own. Sharing the real one let a smoke test replace the
// design the user had left open with whichever starter design the test loaded. `--profile=<name>`
// picks a separate one again, so several test runs can be open at the same time.
// An installed copy has one test left to it, `--selftest`, which the installer's build runs: it
// touches only a throwaway folder. The other test switches are a project copy's alone (`devArg`).
const TEST_RUN = process.argv.includes('--selftest')
  || ['screenshot', 'eval', 'pdf'].some((name) => devArg(name) !== undefined);
app.setPath('userData', TEST_RUN
  ? path.join(app.getPath('temp'), `cutting-boards-test${arg('profile') ? `-${arg('profile')}` : ''}`)
  : path.join(app.getPath('appData'), 'cutting-boards'));
// Windows stops drawing a window that another covers completely. The smoke checks open several
// test windows on top of one another, so some never drew a frame and their check timed out.
// In a test run, keep every window drawing whether or not it can be seen.
if (TEST_RUN) {
  app.commandLine.appendSwitch('disable-features', 'CalculateNativeWinOcclusion');
  app.commandLine.appendSwitch('disable-backgrounding-occluded-windows');
  app.commandLine.appendSwitch('disable-renderer-backgrounding');
}
// Its own taskbar identity on Windows, matching the Start Menu shortcut, so the window shows
// this app's icon and does not group under the generic Electron one.
app.setAppUserModelId(APP_ID);

/**
 * Make sure Windows has a Start Menu entry for this app, and return what was done. The shortcut
 * starts this same Electron with this same project folder, so it opens whatever was last built.
 * It is rewritten only when missing or pointing somewhere else (the project moved, Electron was
 * upgraded), so a normal start touches nothing. Does nothing on other systems.
 *
 * An installed copy does nothing here: its installer made the entry and its uninstaller removes
 * it. A copy run from the project leaves an installed copy's entry alone, so trying the source
 * does not take over the Start Menu entry of the app someone installed. Which of these applies
 * is decided by `shortcutAction` in shortcut.cts.
 */
function ensureStartMenuShortcut(): string {
  if (process.platform !== 'win32') return 'skipped: not Windows';
  const link = path.join(app.getPath('appData'), 'Microsoft', 'Windows', 'Start Menu', 'Programs', 'Cutting Boards.lnk');
  const root = app.getAppPath();
  const want = {
    target: process.execPath,
    // Run from the project, Electron needs the folder to load.
    args: `"${root}"`,
    cwd: root,
    description: 'Model a cutting board through its glue-ups',
    icon: path.join(root, 'assets', 'icon.ico'),
    iconIndex: 0,
    appUserModelId: APP_ID,
  };
  let have: Electron.ShortcutDetails | null = null;
  // An installed copy never reads the entry: it is not its to change.
  if (!app.isPackaged) {
    try {
      have = shell.readShortcutLink(link);
    } catch {
      // No shortcut yet, or one that cannot be read: write a fresh one.
    }
  }
  const action = shortcutAction(have, want, app.isPackaged);
  if (action === 'installer-owns') return 'skipped: the installer made it';
  if (action === 'present') return `already present: ${link}`;
  if (action === 'installed-copy') return `left alone: ${link} belongs to the installed app`;
  const ok = shell.writeShortcutLink(link, action, want);
  return ok ? `${action === 'replace' ? 'updated' : 'created'}: ${link}` : `failed to write: ${link}`;
}

app.whenReady().then(() => {
  if (process.argv.includes('--shortcut-only')) {
    // Add the Start Menu entry without opening the app; `npm run shortcut` uses this.
    console.log(`start menu ${ensureStartMenuShortcut()}`);
    app.quit();
    return;
  }
  // Test runs must not change anything outside the project.
  if (!TEST_RUN) console.log(`start menu ${ensureStartMenuShortcut()}`);
  registerIpc();
  createWindow().catch((err: unknown) => {
    // A page or preload that is missing leaves no window and nothing to close, so a test run
    // would wait for ever: say what went wrong and stop.
    console.error(`could not open the window: ${err instanceof Error ? err.message : String(err)}`);
    if (TEST_RUN) app.exit(1);
  });
});
app.on('window-all-closed', () => app.quit());
