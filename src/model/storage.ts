import { baseOf, withBase } from './base';
import { currentBlocks } from './blocksFlat';
import { layupOf, withLayup } from './design';
import { Defaults } from './defaults';
import { newId } from './ids';
import { validTools, type Tools } from './tools';
import type { Design, RoughBoard, Stock } from './types';
import { zipOf } from './zip';

/** What the desktop shell exposes (electron/preload.cts). Absent when run in a plain browser. */
interface BoardsApi {
  /** True in a window the automated checks opened. The About box of a first launch, which has to be acknowledged, is not put over such a window unless the check asks for it. */
  testRun?: boolean;
  dir(): Promise<string>;
  list(): Promise<{ file: string; name: string; modified: number }[]>;
  read(file: string): Promise<string>;
  write(file: string, text: string): Promise<string>;
  remove(file: string): Promise<void>;
  /** Show the open design's file in its folder, in the system's file manager: `path` is one an Open or Save box gave. Resolves to the folder. */
  reveal(path: string): Promise<string>;
  /** The designs last opened or saved whose files are still there, newest first: each by its file, its name and its folder. */
  recent(): Promise<RecentFile[]>;
  /** Open a design on that list: `path` as `recent` gave it. Resolves to its path, which `writeAt` may then write, and its text. */
  openRecent(path: string): Promise<{ path: string; text: string }>;
  /** Take a design off that list. Its file is not touched. */
  forget(path: string): Promise<void>;
  /** What is in a design's file now, `path` being one an Open or Save box gave: its text, or null when the file has gone or cannot be read. */
  readAt(path: string): Promise<string | null>;
  /** Ask where to save a design with the system's Save box. Resolves to the path chosen, or null if cancelled. */
  pickSave(defaultName: string): Promise<string | null>;
  /** Ask which design to open with the system's Open box. Resolves to its path and text, or null if cancelled. */
  pickOpen(): Promise<{ path: string; text: string } | null>;
  /** Write a design to a path that an Open or Save box, or the recent list, gave. */
  writeAt(path: string, text: string): Promise<string>;
  /**
   * Note the file the open design was opened from or saved to, a path `writeAt` may write, under
   * a mark kept with the design (`SavedAs.mark`), or with null that it has none: the next run of
   * the app asks for it with `resume`.
   */
  keep(path: string | null, mark?: string): Promise<void>;
  /**
   * The file noted with `keep` under `mark` in the run before, for the design the app reopened at
   * its start: its path, which `writeAt` may then write, or null when none was noted under that
   * mark or the file has gone.
   */
  resume(mark: string): Promise<string | null>;
  /** For the automated checks: the boxes asked for so far, and the file name the next Save box is answered with. */
  boxes(next?: string): Promise<{ kind: 'save' | 'open'; defaultPath: string; extensions: string[] }[]>;
  /** Ask where to save the print sheet as a PDF and write it there. Resolves to the path, or null if cancelled. */
  savePdf(defaultName: string): Promise<string | null>;
  /**
   * Write the files that go with a design beside it: `path` is the design's, as `writeAt` gave it.
   * Only drawings and lists are written. Every file is tried; resolves to the names written, and
   * the names that could not be.
   */
  writeBeside(path: string, files: { name: string; text: string }[]): Promise<{ written: string[]; failed: string[] }>;
}

/** A design on the desktop's recent list: its file, the name the file gives it, and the folder it is in. */
export interface RecentFile { path: string; name: string; folder: string }

declare global {
  interface Window {
    boards?: BoardsApi;
  }
}

const LIBRARY_KEY = 'cutting-boards.library.v1';
const CURRENT_KEY = 'cutting-boards.current.v1';
const TOOLS_KEY = 'cutting-boards.tools.v1';
const SAVED_KEY = 'cutting-boards.saved-as.v1';

export const desktop: BoardsApi | undefined = typeof window !== 'undefined' ? window.boards : undefined;

/** A number from a file when it is one, finite and more than nothing; otherwise `or`. */
const positive = (v: unknown, or: number): number => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : or);

/** The most a file may say of the wood on hand: a board 24 inches thick, 10 feet wide and 40 feet long, and a saw that cuts 12 inches deep. */
const MOST = { thickness: 24, width: 120, length: 480, deepestCut: 12 };

/**
 * The wood on hand as a file gives it, with only what can be used kept: rows that name a wood
 * and have a real thickness, width and length, no bigger than any board is (`MOST`: a file that
 * says a board is a mile wide would be sawn into millions of pieces), and at least one board, a
 * whole count of up to 999; a use the app knows; and the saw's deepest cut and the number of
 * boards set to the usual when they are missing or are not sizes. Undefined when no row is left,
 * which makes the board one started from a size.
 */
export function validStock(raw: unknown): Stock | undefined {
  const st = raw as Partial<Stock> | null;
  if (!st || typeof st !== 'object' || !Array.isArray(st.boards)) return undefined;
  const boards: RoughBoard[] = [];
  for (const b of st.boards as unknown[]) {
    const row = b as Partial<RoughBoard> | null;
    if (!row || typeof row !== 'object' || typeof row.species !== 'string') continue;
    const [thickness, width, length] = [row.thickness, row.width, row.length].map((v) => positive(v, 0));
    const count = Math.min(999, Math.floor(positive(row.count, 0)));
    if (!thickness || !width || !length || count < 1 || thickness > MOST.thickness || width > MOST.width || length > MOST.length) continue;
    const use = row.use === 'main' || row.use === 'accent' || row.use === 'out' || row.use === 'auto' ? row.use : undefined;
    boards.push({
      id: typeof row.id === 'string' && row.id ? row.id : newId(), species: row.species, thickness, width, length,
      count, ...(use ? { use } : {}),
    });
  }
  if (!boards.length) return undefined;
  return { boards, deepestCut: Math.min(MOST.deepestCut, positive(st.deepestCut, Defaults.DeepestCut)), copies: Math.max(1, Math.min(99, Math.floor(positive(st.copies, 1)))) };
}

/**
 * Throws with a readable message when the object is not a design this version can open. Designs
 * saved before ripping the strips was a step (version 1) are not converted: they are refused.
 * Wood on hand that is damaged is mended or dropped (`validStock`), not refused. A chess board
 * saved before designs kept their counts (`Design.counts`) is given eight by eight. The boards
 * and spare slices of a batch (`Design.batch`) are made whole numbers within what is offered.
 */
export function validateDesign(raw: unknown): Design {
  const d = raw as Partial<Design> | null;
  if (!d || typeof d !== 'object') throw new Error('Not a design file.');
  if ((d.version as number) === 1) throw new Error('This design was saved by an older version of Cutting Boards and cannot be opened. Start it again from New.');
  if (d.version !== 2) throw new Error(`Unsupported design version: ${String(d.version)}.`);
  const first = Array.isArray(d.steps) ? d.steps[0] : undefined;
  if (!first || first.type !== 'strips' || !Array.isArray(first.strips)) {
    throw new Error('The design is missing its first step, the strips.');
  }
  const stock = validStock(d.stock);
  // A chess board saved before its counts were kept has as many squares each way as it has strips: eight, unless its repeat was changed.
  const whole = (n: unknown) => typeof n === 'number' && Number.isInteger(n) && n >= 1 && n <= 200;
  const counts = d.counts && whole(d.counts.repeat) && whole(d.counts.slices) ? { repeat: d.counts.repeat, slices: d.counts.slices }
    : d.style === 'chess board' && whole(first.repeat) ? { repeat: first.repeat, slices: 2 * first.repeat } : undefined;
  // A 3D board from before its recipes were split into single operations is brought up to date.
  // Several boards from one glue-up, spare slices and spare strips: whole numbers within what is offered
  // (`MOST_BOARDS` and `MOST_SPARE` in pipeline.ts, which this file does not import), or left off.
  const batch = d.batch && typeof d.batch === 'object'
    ? { boards: Math.max(1, Math.min(12, Math.floor(Number(d.batch.boards)) || 1)), spare: Math.max(0, Math.min(24, Math.floor(Number(d.batch.spare)) || 0)), strips: Math.max(0, Math.min(24, Math.floor(Number(d.batch.strips)) || 0)) }
    : undefined;
  // The board as measured: each side a size a board can be, or left off.
  const size = (v: unknown) => typeof v === 'number' && Number.isFinite(v) && v >= 1 && v <= 120;
  // The board's own thickness as measured: one a board can be.
  const deep = (v: unknown) => typeof v === 'number' && Number.isFinite(v) && v >= 0.25 && v <= 12;
  // The inlay's wood as measured: a thickness such wood can be.
  const thick = (v: unknown) => typeof v === 'number' && Number.isFinite(v) && v >= 1 / 16 && v <= 2;
  const sides = d.built && typeof d.built === 'object' ? { ...(size(d.built.length) ? { length: d.built.length } : {}), ...(size(d.built.width) ? { width: d.built.width } : {}), ...(deep(d.built.thickness) ? { thickness: d.built.thickness } : {}), ...(thick(d.built.inlay) ? { inlay: d.built.inlay } : {}) } : {};
  const built = Object.keys(sides).length ? sides : undefined;
  return currentBlocks(mendedBase({
    version: 2,
    name: typeof d.name === 'string' && d.name ? d.name : 'Untitled board',
    style: typeof d.style === 'string' ? d.style : undefined,
    autoName: typeof d.autoName === 'boolean' ? d.autoName : undefined,
    target: d.target ?? { length: 16, width: 12, thickness: 1.25 },
    autoFit: d.autoFit !== false,
    ...(counts ? { counts } : {}),
    ...(batch ? { batch } : {}),
    ...(built ? { built } : {}),
    allowance: d.allowance,
    dimensions: d.dimensions,
    finish: d.finish,
    ...(stock ? { stock } : {}),
    steps: d.steps!,
    customSpecies: Array.isArray(d.customSpecies) ? d.customSpecies : [],
  }));
}

/**
 * A design whose first step says it is a base with some of it replaced (`Layup.base`), with that
 * made whole: what of the base can be read is kept (`baseOf`) and the strips are written from it
 * again, so the board drawn is the one its card describes whatever the file's strips said. A
 * base that cannot be read is dropped, which leaves the strips as a pattern taken as it is.
 */
function mendedBase(design: Design): Design {
  const layup = layupOf(design);
  if (layup.base === undefined) return design;
  return baseOf(layup) ? withBase(design, {}) : withLayup(design, { base: undefined });
}

export const fileSafe = (name: string) => name.trim().replace(/[^\w.-]+/g, '-').replace(/^-+|-+$/g, '') || 'board';
/** What a design file's name ends in. Files saved before this ended in `.board.json`, and are still opened. */
export const BOARD_FILE = '.board';
/** The file name a design saves under, and is shared as. */
export const fileFor = (design: Design) => `${fileSafe(design.name)}${BOARD_FILE}`;
/**
 * Whether a saved file is where this design saves: its own file name, or that name with the old
 * ending, which saving replaces. Capitals are not told apart, as Windows does not tell them apart.
 */
export const savesOver = (key: string, design: Design) => {
  const mine = fileFor(design).toLowerCase(), theirs = key.toLowerCase();
  return theirs === mine || theirs === `${mine}.json`;
};
/**
 * The name the system's Save box offers for a design: its own name, spaces and all, less the
 * characters no file name may hold. The box adds the ending.
 */
export const offeredName = (design: Pick<Design, 'name'>) => design.name.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ').replace(/\s+/g, ' ').replace(/^[ .]+|[ .]+$/g, '') || 'board';
/** The name a design takes from the file it is saved in: the file's name without its folder and its ending. */
export const nameOfFile = (path: string) => {
  const file = path.split(/[\\/]/).pop() ?? '';
  return file.replace(/\.board(\.json)?$/i, '').trim() || 'board';
};
/** A design as indented JSON with a final newline, so saved files diff cleanly in git. */
export const serialize = (design: Design) => JSON.stringify(design, null, 2) + '\n';

export interface LibraryEntry {
  /** File name on the desktop, design name in the browser. */
  key: string;
  name: string;
}

/** Saved designs from browser storage, unvalidated; empty when storage is missing or corrupt. */
function browserLibrary(): Record<string, unknown> {
  try {
    return JSON.parse(localStorage.getItem(LIBRARY_KEY) ?? '{}') as Record<string, unknown>;
  } catch {
    return {};
  }
}

/**
 * Saved designs, as a browser keeps them: in its storage, under their names. The desktop app
 * does not list a folder: it opens and saves files wherever the person says and lists the last
 * of them (`BoardsApi.recent`), so nothing here is the desktop's.
 */
export const library = {
  /** Every saved design. */
  async list(): Promise<LibraryEntry[]> {
    return Object.keys(browserLibrary()).map((name) => ({ key: name, name }));
  },
  /** Read and validate one saved design. Rejects when it is missing or not a design. */
  async open(key: string): Promise<Design> {
    return validateDesign(browserLibrary()[key]);
  },
  /** Returns where it went, for the confirmation message. */
  async save(design: Design): Promise<string> {
    const lib = browserLibrary();
    lib[design.name] = design;
    localStorage.setItem(LIBRARY_KEY, JSON.stringify(lib));
    return 'this browser';
  },
  /** Whether saving this design would replace one that is already saved. */
  async exists(design: Design): Promise<boolean> {
    return (await this.list()).some((e) => e.key === design.name);
  },
  /** Delete a saved design, for good. */
  async remove(key: string): Promise<void> {
    const lib = browserLibrary();
    delete lib[key];
    localStorage.setItem(LIBRARY_KEY, JSON.stringify(lib));
  },
};

/** The tools of the shop (tools.ts), as they were last set on this machine; the defaults when none were, or they cannot be read. */
export function loadTools(): Tools {
  try {
    return validTools(JSON.parse(localStorage.getItem(TOOLS_KEY) ?? 'null'));
  } catch {
    return validTools(null);
  }
}

/** Remember the tools on this machine, for every design. Failure is ignored: they still hold until the window closes. */
export function saveTools(tools: Tools) {
  try {
    localStorage.setItem(TOOLS_KEY, JSON.stringify(tools));
  } catch {
    // Storage full or blocked.
  }
}

/** The design being worked on, kept between launches whether or not it was saved. */
export function loadCurrent(): Design | null {
  try {
    const raw = localStorage.getItem(CURRENT_KEY);
    return raw ? validateDesign(JSON.parse(raw)) : null;
  } catch {
    return null;
  }
}

/** Remember the design being worked on. Failure is ignored because the design is still in memory. */
export function saveCurrent(design: Design) {
  try {
    localStorage.setItem(CURRENT_KEY, serialize(design));
  } catch {
    // Storage full or blocked: the design is still in memory and can be saved to a file.
  }
}

/**
 * Where the design being worked on is saved: the name it was saved under, and a mark made when
 * that was noted. On the desktop the file itself is kept by the desktop program under the same
 * mark (`BoardsApi.keep`), which alone may say what the page can write: the mark is what says the
 * file kept there is this design's. `seen` is the stamp (`stampOf`) of what was in that file
 * when it was last read or written here: a file whose stamp is another was changed by something else.
 * `clean` is the stamp of the design itself, written out, when it was last the same as its file:
 * a design whose stamp is another has changes that are not saved.
 */
export interface SavedAs { name: string; mark: string; seen?: string; clean?: string }

/**
 * A short stamp of a file's text, to tell whether the file is still what was read or written:
 * its length and a sum of its characters (FNV-1a, 32 bits). Two texts with one stamp are, for a
 * design someone edited, as good as never met; the stamp is kept where the whole text would be too much.
 */
export function stampOf(text: string): string {
  let sum = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) sum = Math.imul(sum ^ text.charCodeAt(i), 0x01000193);
  return `${text.length}-${(sum >>> 0).toString(36)}`;
}

/**
 * Where the design being worked on was saved, kept between launches beside the design itself
 * (`loadCurrent`): the app starts with the design it closed with, and Save should go on saving it
 * where it was, not ask as it does for a new one. Null for a design never saved, and for anything
 * kept that is not understood.
 */
export function loadSavedAs(): SavedAs | null {
  try {
    const kept = JSON.parse(localStorage.getItem(SAVED_KEY) ?? 'null') as Partial<SavedAs> | null;
    if (!kept || typeof kept.name !== 'string' || !kept.name) return null;
    return { name: kept.name, mark: typeof kept.mark === 'string' ? kept.mark : '', ...(typeof kept.seen === 'string' && kept.seen ? { seen: kept.seen } : {}), ...(typeof kept.clean === 'string' && kept.clean ? { clean: kept.clean } : {}) };
  } catch {
    return null;
  }
}

/** Remember where the design being worked on is saved, or with null that it is not. Failure is ignored: the next launch then asks where to save. */
export function saveSavedAs(saved: SavedAs | null) {
  try {
    if (saved) localStorage.setItem(SAVED_KEY, JSON.stringify(saved));
    else localStorage.removeItem(SAVED_KEY);
  } catch {
    // Storage full or blocked.
  }
}

/** Hand a file to the browser or the desktop shell to save, by clicking a temporary link. */
export function download(filename: string, href: string) {
  const a = document.createElement('a');
  a.href = href;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
}

/** What the zip of a set of files is called, after the name they share. */
export const zipName = (base: string) => `${base} - Shaper Origin files.zip`;

/**
 * Hand a browser several files that go together as one zip, called after the name they share
 * (`base`). It is how a browser, which has no folder to save a design into, is given the files
 * for the Shaper Origin; the desktop app writes them beside the design when it is saved
 * (`BoardsApi.writeBeside`). Resolves to the name of the zip.
 */
export async function exportFiles(base: string, files: { name: string; text: string }[]): Promise<{ files: string[] }> {
  // The bytes are copied into a buffer of their own, which is what a Blob takes.
  const url = URL.createObjectURL(new Blob([zipOf(files).slice().buffer], { type: 'application/zip' }));
  download(zipName(base), url);
  setTimeout(() => URL.revokeObjectURL(url), 60000);
  return { files: [zipName(base)] };
}

/**
 * Save a copy of the design, as a `.board` file, to a place the user chooses: to keep, or to send
 * to someone who opens it with Open. It is not called JSON to the browser, which might then put
 * `.json` on the end of its name.
 */
export function exportDesign(design: Design) {
  const url = URL.createObjectURL(new Blob([serialize(design)], { type: 'application/octet-stream' }));
  download(fileFor(design), url);
  // Kept a minute: a phone asks whether to download before it fetches the file.
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}
