import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { boardFrom, lumberFor, lumberSizes, squareFrom } from './model/buylist';
import { DEFAULT_ALLOWANCE, buildCutList, operationHints, operationPieces, piecesOf } from './model/cutlist';
import { breakdownOf, withPrep } from './model/stock';
import { fitToTarget, squareOf, withAutoFit, withCounts, withSquare } from './model/fit';
import { convertGrain, grainOf, withGrain, type Grain } from './model/grain';
import { withAutoName } from './model/naming';
import { DEFAULT_DIMENSIONS, dimensionsOf, layupOf, sizingOf, withAlong, withLayup, woodSetsThickness } from './model/design';
import { MOST_BOARDS, MOST_SPARE, STEP_TITLES, builtDiffers, canBatch, canSplit, spareStrips, takesSpareStrips, finishedBoard, matches, newStep, originFilesOf, pieceCount, run, stepFits, stepNeeds, wholeSteps, withAnchors } from './model/pipeline';
import { LEVELS, PRESETS, catalog, customDesign, defaultDesign, designs, insertStep, levelOf, offerOf } from './model/presets';
import { allSpecies, speciesById } from './model/species';
import { fileBase, filesForOriginNote } from './model/shaper';
import { hintsFor } from './model/hints';
import {
  desktop, download, exportDesign, exportFiles, fileSafe, library as store, nameOfFile, offeredName, serialize, loadCurrent, loadSavedAs, loadTools, saveCurrent, saveSavedAs, saveTools, stampOf, validateDesign, type LibraryEntry, type RecentFile,
} from './model/storage';
import type { Design, Dimensions, LumberSize, Notation, Selector, Stage, Step } from './model/types';
import { BEST_SHAPER, exactly, originFor, showStep, toolFor, writeWith, type Tools } from './model/tools';
import { About } from './ui/About';
import { ToolsDialog } from './ui/ToolsDialog';
import { MovieDialog } from './ui/MovieDialog';
import { PLAY_STEP } from './model/movie';
import { acknowledgeSafety, safetyAcknowledged } from './model/safety';
import { BoardWizard } from './ui/BoardWizard';
import { CutListPanel, Entered } from './ui/CutListPanel';
import { PieceTable } from './ui/PieceTable';
import { OriginScreens } from './ui/OriginScreens';
import { pageTop, paginate, sheetHeight, unpaginate } from './ui/paginate';
import { ROUNDINGS, showLength, showSize, unitsOf, usualRounding } from './model/units';
import { UnitsContext } from './ui/show';
import { Icon } from './ui/icons';
import { Menu, type MenuEntry } from './ui/Menu';
import { LayupEditor } from './ui/LayupEditor';
import { ADDABLE, StepList } from './ui/StepList';
import { Int, Len, takeUpTyping, toggle } from './ui/inputs';
import { Viewport, type ViewportHandle } from './view/Viewport';

const params = new URLSearchParams(location.search);

/**
 * A design as it should open: with dimension settings (the usual ones, if it was saved before
 * there were any), fitted to its target when it holds its board size, and named from its woods
 * when the app still owns its name.
 */
const held = (d: Design): Design => {
  // One saved with some settings but not the newer ones gets those at their usual values.
  const set = { ...d, dimensions: { ...DEFAULT_DIMENSIONS, ...d.dimensions } };
  return withAutoName(set.autoFit === false ? withCounts(set) : fitToTarget(set), allSpecies(set));
};

/**
 * The design to open with: the preset named in the URL, else the one left open last time, else the
 * default. `reopened` says it is the one the app was closed with, and not a starter design the
 * address asked for or the first board of all.
 */
function initialDesign(): { design: Design; reopened: boolean } {
  const key = params.get('preset');
  const preset = key && PRESETS.find((p) => p.key === key);
  const kept = preset ? null : loadCurrent();
  const made = preset ? preset.make() : kept ?? defaultDesign();
  // `rounding=0` opens the board with exact sizes, for checks of the fit itself.
  const rounding = params.get('rounding');
  return { design: held(rounding === null ? made : { ...made, dimensions: { ...DEFAULT_DIMENSIONS, ...made.dimensions, rounding: Number(rounding) || 0 } }), reopened: !!kept };
}

const SIDE_KEY = 'cutting-boards.side-width.v1';
const SIDE_DEFAULT = 440;
const SIDE_MIN = 300;
/** The least room the 3D view keeps, however far the splitter is dragged. */
const STAGE_MIN = 320;

/** The side panel width to start with: the one saved last time if it is sensible, else the default. */
function savedSideWidth(): number {
  try {
    const v = Number(localStorage.getItem(SIDE_KEY));
    return Number.isFinite(v) && v >= SIDE_MIN ? v : SIDE_DEFAULT;
  } catch {
    return SIDE_DEFAULT;
  }
}

const HIDDEN_KEY = 'cutting-boards.side-hidden.v1';
/** Where the choice between showing the step picked and always showing the finished board is kept between sessions. */
const VIEW_KEY = 'cutting-boards.view-finished.v1';
/** Whether the view was left always showing the finished board. */
function savedViewFinished(): boolean {
  try {
    return localStorage.getItem(VIEW_KEY) === '1';
  } catch {
    return false;
  }
}
/** Where the options of the instructions (Buy list, Step pictures, Piece tables, Hints) are kept between sessions. */
const SHEET_KEY = 'cutting-boards.sheet.v1';
/** The options of the instructions: what is shown in them, on screen and on paper. */
interface SheetOptions { buy: boolean; pictures: boolean; tables: boolean; hints: boolean }
/**
 * The options of the instructions as they were left, in the browser's storage or the desktop
 * app's: the buy list on and the rest off until they are changed. A page reloaded, or the app
 * started again, shows the instructions as they were.
 */
function savedSheet(): SheetOptions {
  const fresh: SheetOptions = { buy: true, pictures: false, tables: false, hints: false };
  try {
    const kept = JSON.parse(localStorage.getItem(SHEET_KEY) ?? 'null') as Partial<Record<keyof SheetOptions, unknown>> | null;
    if (!kept || typeof kept !== 'object') return fresh;
    return { buy: kept.buy !== false, pictures: kept.pictures === true, tables: kept.tables === true, hints: kept.hints === true };
  } catch {
    return fresh;
  }
}
/** Below this window width (a phone) the side panel starts hidden unless it was shown last time. */
const NARROW = 700;

/** Whether the side panel starts hidden: as it was left last time, else hidden only on a narrow screen. */
function savedSideHidden(): boolean {
  try {
    const v = localStorage.getItem(HIDDEN_KEY);
    if (v === '1' || v === '0') return v === '1';
  } catch {
    // No storage; fall through to the screen width.
  }
  return window.innerWidth < NARROW;
}

interface History {
  past: Design[];
  now: Design;
  future: Design[];
}

/** The whole app: owns the design and its undo history, runs the recipe, and lays out the header, editors, 3D view and print sheet. */
export function App() {
  // What the app started with. Kept with the rest of what the app holds, so it is still known when the page's code is swapped under a
  // running app, as it is while the app is being worked on.
  const [started] = useState(initialDesign);
  const [history, setHistory] = useState<History>(() => ({ past: [], now: started.design, future: [] }));
  const design = history.now;
  // The open design under a second name, for functions whose own `design` parameter hides it.
  const current = design;
  // The open design as it is now, for Save, which waits for a figure being typed to be taken up and must then save the design with it in.
  const latest = useRef(design);
  latest.current = design;
  // The bit an inlay's outlines are cut with, for `setDesign`, which is set up once: an anchored drawing's distances are measured to its outlines as that bit cuts them.
  const detailBit = useRef(BEST_SHAPER.detailBit);
  /** Replace the design, pushing the old one onto the undo stack and clearing redo. */
  const setDesign = useCallback((next: Design) => {
    setHistory((h) => {
      if (next === h.now) return h;
      // Fit first, then name: the name describes the design as it ends up.
      // And an inlay's anchored drawings go with what they are anchored to, when the edit moved the juice groove or the board's edges.
      return { past: [...h.past.slice(-99), h.now], now: withAutoName(withAnchors(h.now, withAutoFit(h.now, next), detailBit.current), allSpecies(next)), future: [] };
    });
  }, []);
  /** Step back to the previous design, if there is one. */
  const undo = useCallback(() => setHistory((h) => (h.past.length
    ? { past: h.past.slice(0, -1), now: h.past[h.past.length - 1], future: [h.now, ...h.future] } : h)), []);
  /** Step forward again after an undo, if there is anything to redo. */
  const redo = useCallback(() => setHistory((h) => (h.future.length
    ? { past: [...h.past, h.now], now: h.future[0], future: h.future.slice(1) } : h)), []);

  const species = useMemo(() => allSpecies(design), [design.customSpecies]); // eslint-disable-line react-hooks/exhaustive-deps
  // The tools of the shop: the app's, not the design's, and kept on this machine.
  const [tools, setToolsState] = useState<Tools>(loadTools);
  detailBit.current = tools.shaper.detailBit;
  // The Origin as this shop uses it: the same object until its setup or the juice groove's tool changes, or the Origin goes in or out of
  // the shop, which is what decides whether its BenchPilot does anything. So the recipe is not built again for nothing.
  // And until the way the Origin is read changes, with the board's own notation when it is read as the board is written: a run's passes are counted
  // from the figures as they are entered on it, in inches or in millimetres.
  const grooveByOrigin = toolFor(tools, 'groove') === 'shaperOrigin';
  const origin = useMemo(() => originFor(tools, unitsOf(design)), [tools.shaper, grooveByOrigin, tools.tools.shaperOrigin.have, tools.tools.shaperOrigin.measure, design.dimensions]); // eslint-disable-line react-hooks/exhaustive-deps
  const recipe = useMemo(
    // The Shaper Origin's setup is the shop's: an inlay's steps name its bits and settings.
    () => run(design, (id) => speciesById(species, id).name, origin),
    // The dimensions are in the list because the board is built from the rounded sizes and flags strips under the minimum.
    // And the batch: more boards or spare slices make the first glue-up longer and add the pick.
    // And the name, when there is an inlay or the Origin cuts the groove: their steps name the files for the Origin, which are called after the board.
    // And the board as it was measured, which the finishing steps are made for.
    [design.steps, design.finish, design.dimensions, design.batch, design.built, design.finish?.inlay?.on || origin.groove ? design.name : '', species, origin], // eslint-disable-line react-hooks/exhaustive-deps
  );
  // How the wood a board was started from is sawn into what its recipe asks for now: null for a board started from a size.
  const breakdown = useMemo(() => breakdownOf(design, recipe), [recipe, design.allowance, design.stock]); // eslint-disable-line react-hooks/exhaustive-deps
  // What is drawn and written out: the recipe, with resawing and planing the wood on hand to thickness put first where a board needs them.
  const stages = useMemo(
    () => withPrep(design, recipe, breakdown, (id) => speciesById(species, id).name),
    [recipe, breakdown, species], // eslint-disable-line react-hooks/exhaustive-deps
  );
  const cutList = useMemo(() => buildCutList(stages, design), [stages, design.allowance]); // eslint-disable-line react-hooks/exhaustive-deps

  const [selected, setSelected] = useState(() => Number(params.get('stage') ?? 9999));
  // The step picked: the one whose card is outlined, that a new step goes after, and that the view shows unless it is held on the finished board.
  const at = Math.min(Math.max(0, selected), stages.length - 1);
  const [tab, setTab] = useState<'design' | 'cutlist'>(params.get('tab') === 'cutlist' ? 'cutlist' : 'design');
  const [gap, setGap] = useState(0.5);
  const [lines, setLines] = useState(true);
  const [playing, setPlaying] = useState(false);
  // "Show finished" on the toolbar: the view stays on the finished board whichever step is picked,
  // so a change to any step is seen in the board it makes. Playing the build still runs through the steps.
  const [viewFinished, setViewFinishedState] = useState(savedViewFinished);
  /** Hold the view on the finished board, or let it follow the step picked, and remember which. */
  const setViewFinished = (on: boolean) => {
    setViewFinishedState(on);
    try {
      localStorage.setItem(VIEW_KEY, on ? '1' : '0');
    } catch {
      // Private browsing may refuse storage: the choice still holds for this session.
    }
  };
  // The stage the view shows.
  const index = viewFinished && !playing ? stages.length - 1 : at;
  /** Show one stage in the view, by the buttons under it or the arrow keys: asking for a step is asking to see steps again. */
  const watch = (i: number) => {
    setViewFinished(false);
    setSelected(i);
  };
  const [library, setLibrary] = useState<LibraryEntry[]>([]);
  // On the desktop, the designs last opened or saved, wherever their files are: Open ▸ Recent.
  const [recent, setRecent] = useState<RecentFile[]>([]);
  /** Reload what the Open menu lists, the recent designs on the desktop and the designs saved in a browser, reporting a failure in the message bar. */
  const refreshLibrary = useCallback(() => (desktop
    ? desktop.recent().then(setRecent, (e) => setMessage(`Could not list the recent designs: ${String(e)}`))
    : store.list().then(setLibrary, (e) => setMessage(`Could not list saved designs: ${String(e)}`))), []);
  useEffect(() => void refreshLibrary(), [refreshLibrary]);
  const [menu, setMenu] = useState<'new' | 'open' | 'export' | 'add' | null>(null);
  // The Open button, which has the keyboard again when its menu is closed with Escape.
  const openButton = useRef<HTMLButtonElement>(null);
  // A menu that is open closes when anything outside it is pressed, as a menu does; and the Open menu lists what is recent now.
  useEffect(() => {
    if (!menu) return undefined;
    if (menu === 'open') void refreshLibrary();
    /** Close the menu when the press is not in a menu or on the button that opens one. */
    const away = (e: MouseEvent) => {
      if (!(e.target instanceof Element) || !e.target.closest('.menu')) setMenu(null);
    };
    document.addEventListener('mousedown', away);
    return () => document.removeEventListener('mousedown', away);
  }, [menu, refreshLibrary]);
  const wizardParam = params.get('wizard');
  const [wizard, setWizard] = useState(wizardParam !== null);
  const [about, setAbout] = useState(false);
  // Export → Movie of the build, open or not. `movie=check` in the address is for the automated checks: the movie is then made in seconds.
  const [movie, setMovie] = useState(false);
  const [toolsOpen, setToolsOpen] = useState(false);
  // Whether the About box is still to be acknowledged on this machine: it is put up over the app the first time the app is opened, in a
  // browser or on the desktop, and stays until it is. A window the automated checks open has none over it, unless the check asks with `safety=ask`.
  const [safetyDue, setSafetyDue] = useState(() => !safetyAcknowledged() && (!desktop?.testRun || params.get('safety') === 'ask'));
  /** Change the tools and remember them. */
  const setTools = (next: Tools) => {
    setToolsState(next);
    saveTools(next);
  };
  const [message, setMessage] = useState<string | null>(null);
  const [sheet, setSheet] = useState<string[]>([]);
  const [preview, setPreview] = useState(params.get('preview') !== null);
  /** The sheet in the print preview, and how many pages it is laid out on there. */
  const sheetRef = useRef<HTMLDivElement>(null);
  const [pages, setPages] = useState(1);
  /** A count that goes up when the window is resized, so the preview's pages are laid out again. */
  const [resized, setResized] = useState(0);
  // The preview shows the sheet as the pages it prints on. Laid out after every render while it
  // is open, since anything on the sheet may have changed; closed, the sheet is one column again.
  useLayoutEffect(() => {
    const sheet = sheetRef.current;
    if (!sheet) return;
    if (!preview) return unpaginate(sheet);
    const count = paginate(sheet);
    if (count !== pages) setPages(count);
  });
  useEffect(() => {
    if (!preview) return;
    const again = () => setResized((n) => n + 1);
    window.addEventListener('resize', again);
    return () => window.removeEventListener('resize', again);
  }, [preview]);
  void resized;
  // The options of the instructions start as they were left; a word in the address (`?pictures`, `?nobuy`) still sets one for that visit.
  const [kept] = useState(savedSheet);
  const [withPictures, setWithPictures] = useState(params.get('pictures') !== null || kept.pictures);
  // In the instructions, the buy list: on unless turned off.
  const [withBuy, setWithBuy] = useState(params.get('nobuy') === null && kept.buy);
  // In the instructions, a table under each step of the pieces it cuts.
  const [withTables, setWithTables] = useState(params.get('tables') !== null || kept.tables);
  /** Whether each step has its hints under it: what goes wrong at that step and which measurement matters. */
  const [withHints, setWithHints] = useState(params.get('hints') !== null || kept.hints);
  // Kept whenever one changes, so that a reload or the next start shows the instructions the same way.
  useEffect(() => {
    try {
      localStorage.setItem(SHEET_KEY, JSON.stringify({ buy: withBuy, pictures: withPictures, tables: withTables, hints: withHints }));
    } catch {
      // Private browsing may refuse storage: the options still hold for this session.
    }
  }, [withBuy, withPictures, withTables, withHints]);
  const [sideWidth, setSideWidth] = useState(savedSideWidth);
  const dragging = useRef(false);
  /** A side panel width kept between its minimum and what leaves the 3D view its minimum. */
  const clampSide = (w: number) => Math.round(Math.max(SIDE_MIN, Math.min(w, window.innerWidth - STAGE_MIN)));
  /** Set the side panel width and remember it for next time. */
  const resizeSide = (w: number) => {
    const width = clampSide(w);
    setSideWidth(width);
    try {
      localStorage.setItem(SIDE_KEY, String(width));
    } catch {
      // Not remembered this time; the panel still resizes.
    }
  };
  // The name being typed in the Save as box, or null while the box is closed.
  const [saveAs, setSaveAs] = useState<string | null>(null);
  const [sideHidden, setSideHidden] = useState(savedSideHidden);
  /** Hide or show the side panel, so the board can have the whole window, and remember which. */
  const toggleSide = () =>
    setSideHidden((hidden) => {
      try {
        localStorage.setItem(HIDDEN_KEY, hidden ? '0' : '1');
      } catch {
        // Not remembered this time; the panel still hides.
      }
      return !hidden;
    });
  const viewport = useRef<ViewportHandle>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  useEffect(() => saveCurrent(design), [design]);
  useEffect(() => {
    if (!message) return;
    // Word that something went wrong stays long enough to be read and acted on.
    const t = setTimeout(() => setMessage(null), /could not|failed/i.test(message) ? 20000 : 4000);
    return () => clearTimeout(t);
  }, [message]);

  // Animate only when stepping forward one stage through an unchanged recipe.
  const last = useRef<{ stages: Stage[]; index: number }>({ stages, index });
  const from = last.current.stages === stages && index === last.current.index + 1 ? stages[index - 1] : null;
  useEffect(() => {
    last.current = { stages, index };
  });

  useEffect(() => {
    if (!playing) return;
    if (index >= stages.length - 1) {
      setPlaying(false);
      return;
    }
    const t = setTimeout(() => setSelected(index + 1), PLAY_STEP);
    return () => clearTimeout(t);
  }, [playing, index, stages.length]);

  useEffect(() => {
    /** Keyboard shortcuts: undo, redo, save, save as, hide the side panel, and (outside form fields) arrows to step and Space to play. */
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      const typing = el.tagName === 'INPUT' || el.tagName === 'SELECT' || el.tagName === 'TEXTAREA';
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) redo();
        else undo();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        if (e.shiftKey) saveAsRef.current();
        else void saveRef.current();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'o') {
        e.preventDefault();
        void openRef.current();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        redo();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'b') {
        e.preventDefault();
        toggleSide();
      } else if (e.key === 'Escape') {
        setPreview(false);
        setSaveAs(null);
        setMenu(null);
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'p') {
        // The browser's own Ctrl+P would print the hidden sheet unseen; show it first.
        e.preventDefault();
        setPreview(true);
      } else if (!typing && e.key === 'ArrowRight') watch(Math.min(index + 1, stages.length - 1));
      else if (!typing && e.key === 'ArrowLeft') watch(Math.max(0, index - 1));
      else if (!typing && e.key === ' ') {
        e.preventDefault();
        setPlaying((p) => !p);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [undo, redo, stages.length, index]); // eslint-disable-line react-hooks/exhaustive-deps

  // The step picked, which is the step that produced the stage on screen unless the view is held on the finished board; its selection is outlined and clickable.
  // The step cards show each step whole, while the view steps through every operation: these
  // go between a card's place in the list and a stage's.
  const cards = useMemo(() => {
    const whole = wholeSteps(design, stages);
    const steps = whole.filter((st) => st.step !== undefined).length;
    const firstTouch = stages.findIndex((st) => st.step === undefined);
    /** The stage that shows a card's result: the last operation of its step, or its finishing touch. */
    const stageOf = (card: number) => (card < steps ? stages.map((st) => st.step).lastIndexOf(card) : firstTouch + (card - steps));
    /** The card a stage belongs to. */
    const cardOf = (at: number) => stages[at].step ?? steps + (at - firstTouch);
    /** A card's number: the numbers of the operations it covers, as they are in the view and the instructions. */
    const numberOf = (card: number) => {
      const last = stageOf(card), first = card < steps ? stages.findIndex((st) => st.step === card) : last;
      return first === last ? String(last + 1) : `${first + 1}–${last + 1}`;
    };
    return { whole, stageOf, cardOf, numberOf };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stages]);
  const step: Step | undefined = stages[at].step === undefined ? undefined : design.steps[stages[at].step!];
  // A card picked in the list shows its step's result: its last operation. The card is noted and
  // turned into a stage once the stages are those of the design as it now is, because picking a
  // card and changing the design (adding a step, say) can happen in one go.
  const [wantCard, setWantCard] = useState<number | null>(null);
  // A new step goes straight after the step that is selected, so one can be put in the middle of
  // the recipe: an accent strip between the cross cut and the glue-up, say. With a finishing step
  // selected it goes at the end. With the first step selected it goes straight after the strips,
  // before they are glued: where a 3D board's bevel rip goes. `addAt` is the step the new one follows.
  const addAt = Math.max(0, Math.min(cards.cardOf(at), design.steps.length - 1));
  useEffect(() => {
    if (wantCard === null) return;
    setSelected(cards.stageOf(wantCard));
    setWantCard(null);
  }, [wantCard, cards]);
  // With the view held on the finished board there are no slices of the picked step on screen to outline or click.
  const sel: Selector | null = step && 'sel' in step && index === at ? step.sel : null;
  const stage = stages[index];
  const highlights = useMemo(
    () => (sel && sel.mode !== 'all' && stage.kind === 'slices' ? stage.slices.map((_, i) => i).filter((i) => matches(sel, i)) : []),
    [sel, stage],
  );
  /**
   * For the movie of the build, what the view shows of a stage while its step is the one selected: the slices the step picks out, to
   * be outlined, and whether its sides are named, as a Trim step's are.
   */
  const marksFor = useCallback((i: number) => {
    const of = stages[i].step === undefined ? undefined : design.steps[stages[i].step!];
    const picks: Selector | null = of && 'sel' in of ? of.sel : null;
    return {
      highlights: picks && picks.mode !== 'all' && stages[i].kind === 'slices' ? stages[i].slices.map((_, k) => k).filter((k) => matches(picks, k)) : [],
      edges: of?.type === 'trim',
    };
  }, [stages, design.steps]);
  /** Close the movie's box. It is one function for as long as the page lives, so the box's listeners are not set up again each time the page draws. */
  const closeMovie = useCallback(() => setMovie(false), []);
  /** Toggle a clicked slice in the selected step's selection, switching that step to hand-picked. */
  const onPick = (slice: number) => {
    // Held on the finished board there are no slices of the step picked to click.
    if (index !== at) return;
    if (!step || !sel) {
      setMessage('Select a Turn, Flip or Offset step to choose its slices by clicking.');
      return;
    }
    const current = stage.slices.map((_, i) => i).filter((i) => matches(sel, i));
    const next: Selector = { mode: 'pick', indices: toggle(current, slice) };
    setDesign({ ...design, steps: design.steps.map((s) => (s.id === step.id ? ({ ...s, sel: next } as Step) : s)) });
  };

  const savedAs = useRef<string | null>(null);
  // On the desktop, the file the open design was opened from or last saved to: Save writes it again without asking where.
  const savedPath = useRef<string | null>(null);
  // Whether where the open design is saved has been said since the app started: by a design opened, saved, or started new.
  const savedSaid = useRef(false);
  // On the desktop, for a design that has a file: the stamp of what was in the file when it was last read or written here, and the stamp
  // of the design, written out, as it was then. A file with another stamp was changed by another program, and a design with another
  // stamp has changes that are not saved. Null when not known.
  const seen = useRef<string | null>(null);
  const clean = useRef<string | null>(null);
  /**
   * Note where the open design is saved, the name and on the desktop the file, or with a null name that it is not: here, and for the
   * next launch, which reopens the design. With the file go `text`, what was read from it or written to it, and `same`, the design
   * written out as it is now that it is the same as its file (`seen` and `clean`).
   */
  const keepSaved = (name: string | null, file: string | null = null, text: string | null = null, same: string | null = null) => {
    savedSaid.current = true;
    savedAs.current = name;
    savedPath.current = name === null ? null : file;
    seen.current = name !== null && file && text !== null ? stampOf(text) : null;
    clean.current = name !== null && file && same !== null ? stampOf(same) : null;
    // A mark of this noting, kept with the design here and with its file by the desktop program: the file kept there is then this design's.
    const mark = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
    saveSavedAs(name === null ? null : { name, mark, ...(seen.current ? { seen: seen.current } : {}), ...(clean.current ? { clean: clean.current } : {}) });
    void desktop?.keep(name === null ? null : file, mark).catch(() => undefined);
  };
  /** Note anew what is in the open design's file, and with `same` that the design, written out so, is the same as it: here and for the next launch. */
  const noteSeen = (stamp: string, same?: string) => {
    seen.current = stamp;
    if (same !== undefined) clean.current = stampOf(same);
    const kept = loadSavedAs();
    if (kept) saveSavedAs({ ...kept, seen: stamp, ...(clean.current ? { clean: clean.current } : {}) });
  };
  /**
   * A design written out as it would be read back from a file: what two designs are compared by. The design the app reopens at its start
   * has been through storage, and reads back with what a file leaves out filled in; written out as it stands it would not match itself.
   */
  const asRead = (d: Design): string => {
    try {
      return serialize(held(validateDesign(JSON.parse(serialize(d)))));
    } catch {
      return serialize(d);
    }
  };
  /** The last part of a path: the file's name. */
  const fileName = (full: string) => full.split(/[\\/]/).pop() ?? full;
  // Whether the file is being looked at now: one look at a time.
  const checking = useRef(false);
  /**
   * On the desktop, see whether another program has changed the open design's file since it was read or written here, and take the
   * change up. It is looked at when the app starts, each time its window is come back to, and (in `save`) before the file is written.
   *
   * A file that is as it was, or has gone, is left. One that now holds the design as it is here is only noted. Otherwise the file is
   * opened in place of the design here, which Undo brings back; when the design here has changes that are not saved, that is asked
   * first, and to keep the design here is to say that saving it may replace the file. A file that can no longer be read as a design
   * is said so and left for Save to replace. A change is taken up or asked about once.
   */
  const checkFile = async () => {
    const file = savedPath.current;
    if (!desktop || !file || checking.current) return;
    checking.current = true;
    try {
      const text = await desktop.readAt(file);
      // Not when another design was opened or saved while the answer was on its way.
      if (text === null || savedPath.current !== file) return;
      const stamp = stampOf(text);
      if (stamp === seen.current) return;
      // A design saved before stamps were kept: nothing is known of its file as it was, so it is taken as it is.
      const first = seen.current === null;
      const mine = asRead(latest.current);
      let theirs: Design;
      try {
        theirs = held(validateDesign(JSON.parse(text)));
      } catch (e) {
        noteSeen(stamp);
        if (!first) setMessage(`${fileName(file)} was changed outside the app, and what is in it now could not be read as a board: ${e instanceof Error ? e.message : String(e)}. The board here is as it was, and saving it replaces the file.`);
        return;
      }
      const there = asRead(theirs);
      if (first || there === mine) {
        noteSeen(stamp, there === mine ? mine : undefined);
        return;
      }
      noteSeen(stamp);
      const unsaved = clean.current === null || stampOf(mine) !== clean.current;
      if (unsaved && !confirm(`“${fileName(file)}” was changed outside the app, and the board here has changes that are not saved.\n\nOK opens the file as it is now; Undo then brings back the board as it is here.\nCancel keeps the board here; saving it replaces the file.`)) return;
      setHistory((h) => ({ past: [...h.past.slice(-99), h.now], now: theirs, future: [] }));
      noteSeen(stamp, there);
      setMessage(`${fileName(file)} was changed outside the app, and is open here as it is now. Undo brings back the board as it was here.`);
    } catch {
      // The file could not be asked about: it is looked at again the next time.
    } finally {
      checking.current = false;
    }
  };
  const checkRef = useRef(checkFile);
  checkRef.current = checkFile;
  useEffect(() => {
    if (!desktop) return undefined;
    /** The window is come back to: look at the open design's file. */
    const back = () => void checkRef.current();
    window.addEventListener('focus', back);
    return () => window.removeEventListener('focus', back);
  }, []);
  // The design the app starts with is the one it was closed with. If that one was saved, Save goes on writing where it was saved, as it would
  // have had the app stayed open: in a browser under its name, on the desktop to its file, which the desktop program kept and hands back.
  useEffect(() => {
    // Once a design has been opened, saved or started new in this run, the start has nothing to add. This runs again when the page's code
    // is swapped under a running app, and must not then undo what was said since.
    if (savedSaid.current) return;
    if (!started.reopened) {
      // A starter design, or the first board of all, was never saved: what was kept is another design's.
      saveSavedAs(null);
      void desktop?.keep(null).catch(() => undefined);
      return;
    }
    const kept = loadSavedAs();
    if (!kept) return;
    if (!desktop) {
      savedAs.current = kept.name;
      return;
    }
    void desktop.resume(kept.mark).then((file) => {
      // Not when a design was opened, saved or started new while the answer was on its way: that one's place is the one to keep.
      if (!file || savedSaid.current) return;
      savedAs.current = kept.name;
      savedPath.current = file;
      // What was known of the file when the app was closed: a file changed since is taken up now.
      seen.current = kept.seen ?? null;
      clean.current = kept.clean ?? null;
      void checkRef.current();
    }, () => undefined);
  }, [started]);
  /** Open a design, discarding undo history and showing its finished stage. fromLibrary marks it as already saved under its name, and `file` is the file it came from on the desktop, with `text` what was read from it. */
  const load = (d: Design, fromLibrary = false, file: string | null = null, text: string | null = null) => {
    // A board started here keeps the notation, rounding and minimum already in use; one opened from a file keeps its own.
    const next = held(fromLibrary || d.dimensions ? d : { ...d, dimensions: design.dimensions });
    keepSaved(fromLibrary ? d.name : null, file, text, file ? asRead(next) : null);
    setHistory({ past: [], now: next, future: [] });
    setSelected(9999);
    setMenu(null);
    setPlaying(false);
  };

  /**
   * On the desktop, write a design to its file, or with `ask` or no file yet to one chosen in the system's Save box; then write the
   * files its steps give the Shaper Origin beside it, and say what happened. See `save`.
   *
   * A file another program has changed since it was read or written here is not replaced without asking. While this runs the file is
   * not looked at for such a change (`checking`): coming back from the question, or from the Save box, comes back to the window, and
   * a look then would find the very change just asked about, or read the file while it is being written.
   */
  const saveToFile = async (design: Design, ask: boolean) => {
    if (!desktop) return;
    checking.current = true;
    try {
      const known = ask ? null : savedPath.current;
      if (known && seen.current !== null) {
        const there = await desktop.readAt(known).catch(() => null);
        if (there !== null && stampOf(there) !== seen.current) {
          if (!confirm(`“${fileName(known)}” was changed outside the app since it was opened or saved here.\n\nReplace it with the board as it is here?`)) return;
          // Asked about and answered: the change is not asked about again if the write then fails.
          noteSeen(stampOf(there));
        }
      }
      const file = known ?? (await desktop.pickSave(offeredName(design)));
      if (!file) return;
      // A file just chosen names the design; a design saved back to its file keeps the name it has.
      const name = known ? design.name : nameOfFile(file);
      const named = { ...design, name, autoName: false };
      const written = serialize(named);
      const where = await desktop.writeAt(file, written);
      keepSaved(name, where, written, asRead(named));
      // Not a step to undo: the name and that it no longer follows the woods.
      setHistory((h) => ({ ...h, now: { ...h.now, name, autoName: false } }));
      // The files its steps name for the Origin go beside it, called after it as the steps call them: a board saved is a board that can be cut.
      const naming = (id: string) => speciesById(allSpecies(named), id).name;
      const files = originFilesOf(named, run(named, naming, origin), origin, naming).all;
      const beside = files.length ? await desktop.writeBeside(where, files).catch(() => ({ written: [] as string[], failed: files.map((f) => f.name) })) : { written: [], failed: [] };
      // What happened is said either way. A file that could not be written is named: one of that name already there is from an earlier
      // save, and is not the board as it is now.
      const count = (n: number) => (n === 1 ? 'the file' : `the ${n} files`);
      setMessage(beside.failed.length
        ? `Saved to ${where}, but ${beside.failed.length === 1 ? 'a file' : `${beside.failed.length} files`} for the Shaper Origin could not be written beside it, and any there by that name ${beside.failed.length === 1 ? 'is' : 'are'} from an earlier save: ${beside.failed.join(', ')}`
        : `Saved to ${where}${beside.written.length ? `, with ${count(beside.written.length)} for the Shaper Origin beside it` : ''}`);
      await refreshLibrary();
    } finally {
      checking.current = false;
    }
  };

  /**
   * Save a design, the open one unless another is given. On the desktop it is written to the file
   * it came from; with no file yet, or with `ask` (Save as), the system's Save box says where, asks
   * before replacing a file, and the design takes the name of the file chosen. The files its steps
   * give the Shaper Origin are then written beside it, and what could not be written is named. In a
   * browser it is saved under its name, asking before replacing a different saved design of the
   * same name.
   *
   * The open design is saved as the screen shows it: a figure typed in a length field and not yet
   * taken up is taken first (`takeUpTyping`). Ctrl+S does not leave a field by itself.
   */
  const save = async (given?: Design, ask = false) => {
    try {
      let design = given ?? current;
      if (!given) {
        takeUpTyping();
        // The design with the figure in it is there once the page has drawn again.
        await new Promise<void>((r) => setTimeout(r, 0));
        design = latest.current;
      }
      if (desktop) return await saveToFile(design, ask);
      // Saving under a name that is already on disk replaces that file, so ask first unless
      // it is the design that was opened or saved in this session.
      if (savedAs.current !== design.name && (await store.exists(design))
        && !confirm(`A saved design named “${design.name}” already exists. Replace it?`)) return;
      const where = await store.save(design);
      keepSaved(design.name);
      // A saved design keeps its name: renaming it later would leave the old file behind.
      if (design.autoName !== false) setHistory((h) => ({ ...h, now: { ...h.now, autoName: false } }));
      setMessage(`Saved to ${where}`);
      await refreshLibrary();
    } catch (e) {
      setMessage(`Save failed: ${e instanceof Error ? e.message : String(e)}`);
    }
  };
  const saveRef = useRef(save);
  saveRef.current = save;

  /** Save as: the system's Save box on the desktop, the name box in a browser. */
  const askSaveAs = () => (desktop ? void save(undefined, true) : setSaveAs(current.name));
  const saveAsRef = useRef(askSaveAs);
  saveAsRef.current = askSaveAs;

  /** Open a design from a file: the system's Open box on the desktop, the browser's file chooser otherwise. */
  const openFile = async () => {
    setMenu(null);
    if (!desktop) return fileInput.current?.click();
    try {
      const got = await desktop.pickOpen();
      if (got) load(validateDesign(JSON.parse(got.text)), true, got.path, got.text);
      void refreshLibrary();
    } catch (e) {
      setMessage(`Could not open the file: ${e instanceof Error ? e.message : String(e)}`);
    }
    return undefined;
  };
  /** On the desktop, open a design from Open ▸ Recent. */
  const openRecent = async (entry: RecentFile) => {
    setMenu(null);
    try {
      const got = await desktop!.openRecent(entry.path);
      load(validateDesign(JSON.parse(got.text)), true, got.path, got.text);
    } catch (e) {
      setMessage(`Could not open ${entry.name}: ${e instanceof Error ? e.message : String(e)}`);
    }
    void refreshLibrary();
  };
  /**
   * The lines of the Open menu. On the desktop: the system's Open box, the designs last opened or saved (a ✕ takes one off the list
   * and leaves its file alone), and the folder of the design that is open. In a browser, which has no files of its own: a file to
   * bring in, and the designs saved in this browser, where a ✕ deletes one.
   */
  const openItems = (): MenuEntry[] => (desktop ? [
    { kind: 'item', label: 'Open…', keys: 'Ctrl+O', onPick: () => void openFile() },
    {
      kind: 'sub', label: 'Recent', empty: 'No board has been opened or saved yet.',
      items: recent.map((entry): MenuEntry => ({
        kind: 'item', label: entry.name, hint: entry.folder, onPick: () => void openRecent(entry),
        remove: { title: 'Take off this list (the file is not touched)', onRemove: () => void desktop!.forget(entry.path).then(refreshLibrary, () => undefined) },
      })),
    },
    { kind: 'rule' },
    {
      kind: 'item', label: 'Show this board’s folder', disabled: !savedPath.current,
      onPick: () => {
        setMenu(null);
        if (savedPath.current) void desktop!.reveal(savedPath.current).catch((e) => setMessage(`Could not show the folder: ${String(e)}`));
      },
    },
  ] : [
    { kind: 'item', label: 'Open a shared board (.board file)…', keys: 'Ctrl+O', onPick: () => void openFile() },
    {
      kind: 'sub', label: 'Saved in this browser', empty: 'No saved designs yet.',
      items: library.map((entry): MenuEntry => ({
        kind: 'item', label: entry.name,
        onPick: () => void store.open(entry.key).then((d) => load(d, true), (e) => setMessage(`Could not open ${entry.name}: ${e instanceof Error ? e.message : String(e)}`)),
        remove: {
          title: 'Delete this saved design',
          onRemove: () => {
            if (confirm(`Delete the saved design “${entry.name}”?`)) void store.remove(entry.key).then(refreshLibrary, (e) => setMessage(`Could not delete: ${String(e)}`));
          },
        },
      })),
    },
  ]);
  const openRef = useRef(openFile);
  openRef.current = openFile;

  /**
   * Give the design the name typed in the Save as box and save it under that name. The name is
   * the user's from then on: it no longer follows the woods.
   */
  const confirmSaveAs = () => {
    const name = (saveAs ?? '').trim();
    if (!name) return;
    const renamed = { ...current, name, autoName: false };
    setSaveAs(null);
    setDesign(renamed);
    void save(renamed);
  };

  // The design's name is shown in the window's title bar (the browser tab, on the web).
  useEffect(() => {
    document.title = `${current.name} - Cutting Boards`;
  }, [current.name]);

  /** Draw a picture of every stage for the instructions, in the side panel and on the print sheet, as the design is now. */
  const drawSheet = () => {
    const v = viewport.current;
    if (v) setSheet(stages.map((s) => (s.error ? '' : v.snapshot(s, [900, 560]))));
  };

  // While the instructions are on show with pictures on, in the side panel (when it is not hidden) or the preview, keep them in step with the design.
  useEffect(() => {
    if ((preview || (tab === 'cutlist' && !sideHidden)) && withPictures) drawSheet();
    // drawSheet is a new function each render; the pictures depend only on these.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [preview, tab, sideHidden, withPictures, stages]);

  /**
   * Open the print preview: the instructions as the side panel shows them, on paper. What is on
   * them (a picture of each step, a table of the pieces each step cuts) is set on the toolbar.
   */
  const openPreview = () => {
    setPreview(true);
    setMenu(null);
  };

  /** Turn one of the instructions' options on or off, and show the instructions so the change is seen. */
  const showWith = (change: () => void) => {
    change();
    setTab('cutlist');
    if (sideHidden) toggleSide();
  };

  /** Ask where to save the sheet as it stands and write it there as a PDF. Desktop app only. */
  const savePdf = () => {
    desktop?.savePdf(fileSafe(design.name)).then(
      (where) => where && setMessage(`PDF saved to ${where}`),
      (e) => setMessage(`PDF failed: ${String(e)}`),
    );
  };

  /** Send the sheet in the preview to the printer, or save it as a PDF. */
  const print = (toPdf: boolean) => {
    if (toPdf && desktop) savePdf();
    else window.print();
  };

  /**
   * Export the instructions as a PDF, as they are shown: with a picture of each step and a table
   * of its pieces when those are on. The sheet is
   * in the page even while the preview is closed, so it is given a moment to draw and
   * load its pictures, and saved. In a plain browser there is no file dialog to call, so the
   * preview opens instead and the browser's own print dialog can save a PDF.
   */
  const exportPdf = () => {
    setMenu(null);
    if (withPictures) drawSheet();
    if (!desktop) {
      setPreview(true);
      return;
    }
    setTimeout(() => {
      const images = [...document.querySelectorAll<HTMLImageElement>('.print-sheet img')];
      void Promise.all(images.map((img) => img.decode().catch(() => undefined))).then(savePdf);
    }, 80);
  };

  const final = finishedBoard(stages);
  // Every file the steps give the Origin: an inlay's, the juice groove's when the groove is cut from a file, and a side detail's. The desktop app writes them beside
  // the design when it is saved; a browser, which has no folder to save into, is offered them under Export.
  const { inlay: inlayFiles, groove: grooveSaved, sides: sidesSaved, all: originFiles } = originFilesOf(design, stages, origin, (id) => speciesById(species, id).name);
  const errors = stages.filter((s) => s.error).length;
  // Every length in the window is written the way the design's Dimensions say.
  const units = unitsOf(design);
  // The instructions write each size the way the tool that makes it is read; until a tool is set otherwise, that is the same.
  const write = writeWith(tools, units);
  const dims = dimensionsOf(design);
  /** A length written that way. */
  const inches = (v: number) => showLength(v, units);
  /** Change some of the design's dimension settings. */
  const setDims = (patch: Partial<Dimensions>) => setDesign({ ...design, dimensions: { ...dims, ...patch } });
  // How much thinner than asked the board comes out, when it is enough to see: more than half a
  // rounding step, or a 64th with no rounding. It is said, not stopped: the wood is what it is.
  const short = errors ? 0 : design.target.thickness - final.size[1];
  const thinner = short > Math.max(dims.rounding / 2, 1 / 64) + 1e-6 ? short : 0;
  // And how much thicker, on a board whose wood sets its thickness: there the flattenings take only
  // their allowances, and the rest is the person's to take off.
  const thicker = !errors && woodSetsThickness(design) && -short > Math.max(dims.rounding / 2, 1 / 64) + 1e-6 ? -short : 0;
  // The lumber a board lying flat starts from, and what the next thinner lumber would make: not for wood already on hand.
  const sizes = lumberSizes(dims, (design.allowance ?? DEFAULT_ALLOWANCE).thickness);
  // Whether the wood's thickness is the board's, less the flattening: then each lumber has a thickest board it makes.
  const flat = !errors && woodSetsThickness(design);
  // The widest strip of the first glue-up: wood thicker than any lumber ticked is still made, of strips turned on edge, when some lumber mills to that.
  const widestStrip = Math.max(0, ...(stages.find((s) => s.kind === 'strips')?.stock ?? []).filter((s) => !s.spacer).map((s) => s.width));
  const lumber = flat && !design.stock ? lumberFor(layupOf(design).thickness, final.size[1], sizes, dims.rounding, widestStrip || undefined) : null;
  /** The thickest board a lumber makes with this board's flattenings. */
  const most = (l: LumberSize) => boardFrom(l.milled, layupOf(design).thickness, final.size[1], dims.rounding);
  // Several boards from the first glue-up, and spare slices: only for a recipe whose one panel is cross cut square.
  const batches = canBatch(design);
  // Several boards from a board that is one glue-up: the panel is glued up long and cross cut into boards before the finishing.
  const splits = canSplit(design);
  const batch = { boards: design.batch?.boards ?? 1, spare: design.batch?.spare ?? 0, strips: design.batch?.strips ?? 0 };
  // Spare strips for the first glue-up: any board that rips ordinary strips and is not cut from wood on hand.
  const spares = takesSpareStrips(design);
  const NO_BATCH = 'This recipe makes one board at a time: it has no square cross cut of a single glue-up to take more slices from, or it starts from the wood you have.';
  const NO_BOARDS = 'This recipe makes one board at a time: it is not one glue-up that can be made longer, nor one square cross cut of a single glue-up to take more slices from, or it starts from the wood you have.';
  // A chess board's squares, which are square: their size, and on a board stood on end the largest the thickest lumber ticked makes.
  const square = useMemo(() => squareOf(design), [design]);
  // Only where the slices are stood on end, whatever else is wrong with the board, and not for wood already on hand.
  const squareMost = square && !woodSetsThickness(design) && !design.stock
    ? squareFrom(square.along, withAlong(layupOf(design).thickness, sizingOf(design)), sizes, dims.rounding)
    : null;
  /** Change one thickness of lumber in the Starting wood tile: whether it is bought, or what it mills to. */
  const setLumber = (quarters: number, patch: Partial<LumberSize>) => {
    // Only the rows that have been set are kept, so the rest go on following the allowance for planing.
    const row = { ...sizes.find((l) => l.quarters === quarters)!, ...patch };
    setDims({ lumber: [...(dims.lumber ?? []).filter((l) => l.quarters !== quarters), row].sort((a, b) => a.quarters - b.quarters) });
  };
  const offers = catalog(design.target);
  const offer = offerOf(design);

  // The size the recipe makes, when the board was measured at another: the last stage of the recipe, before any finishing step.
  const gluedStage = stages.some((s) => s.finish === 'built') ? stages[stages.findIndex((s) => s.finish) - 1] : undefined;
  const recipeSize: [number, number, number] | undefined = gluedStage && builtDiffers(gluedStage.size, design.built) ? [gluedStage.size[0], gluedStage.size[2], gluedStage.size[1]] : undefined;
  /**
   * The instructions: the cut list and the order of operations, with a picture at the head of each step,
   * the Origin's screens for its cuts at the head of its words (beside that picture on paper), and a table of its pieces under it, when those
   * are turned on in the toolbar. The side panel and the print sheet both show exactly this, so what is seen is what is printed or exported.
   * `onChange` is given on screen, where the rough extra can be edited.
   */
  const sheetBody = (onChange?: (d: Design) => void) => (
    <>
    <CutListPanel design={design} cutList={cutList} breakdown={breakdown} species={species} onChange={onChange} steps={!withPictures} buy={withBuy} tables={withTables ? operationPieces(stages) : undefined} hints={withHints ? operationHints(stages) : undefined} recipe={recipeSize} write={write} />
    {withPictures && (
      <div className="print-steps">
        <h3>Order of operations</h3>
        {stages.map((s, i) => (
          <figure key={i}>
            {sheet[i] ? <img src={sheet[i]} alt="" /> : <div className="no-picture" />}
            <figcaption>
              <strong>{i + 1}. {s.title}</strong>
              <span className="dim">{showSize([s.size[0], s.size[2], s.size[1]], s.exact ? exactly(write()) : write())} thick{s.kind === 'slices' ? `, ${s.slices.length} slices` : ''}</span>
              {/* What the Origin is set to comes at the head of the step, with its picture: it is looked at before the words are read. */}
              {withTables && s.screens && <OriginScreens screens={s.screens} show={(text) => showStep(text, s.job, write, s.exact)} />}
              <p>{showStep(s.summary, s.job, write, s.exact)}</p>
              {s.actions && s.actions.length > 0 && <ol className="actions">{s.actions.map((a, n) => <li key={n}>{showStep(a, s.job, write, s.exact)}</li>)}</ol>}
              {s.entered && <Entered entered={s.entered} show={(text) => showStep(text, s.job, write, s.exact)} />}
              {(s.error ?? s.warning) && <p className="warning">Check: {showStep(s.error ?? s.warning ?? '', s.job, write, s.exact)}</p>}
              {withHints && hintsFor(s, stages).map((h, n) => <p key={n} className="tip"><b>Hint:</b> {showStep(h, s.job, write, s.exact)}</p>)}
              {withTables && <PieceTable pieces={piecesOf(s, stages[i - 1])} species={species} write={write} />}
            </figcaption>
          </figure>
        ))}
      </div>
    )}
    </>
  );

  return (
    <UnitsContext.Provider value={units}>
    <div
      className={sideHidden ? 'app side-hidden' : 'app'}
      style={{ gridTemplateColumns: sideHidden ? '0 0 1fr' : `${Math.min(sideWidth, clampSide(sideWidth))}px 7px 1fr` }}
    >
      <header className="top">
        {/* The toolbar: groups of buttons with an icon over a label, each group named underneath,
            the way an Office ribbon is laid out. The design's name is in the window's title bar. */}
        <div className="group">
        <div>
        <div className="menu">
          <button className={`rb drop${menu === 'new' ? ' open' : ''}`} onClick={() => setMenu(menu === 'new' ? null : 'new')} title="Start a new board"><Icon name="new" /><span>New</span></button>
          {menu === 'new' && (
            <div className="dropdown">
              <button
                onClick={() => {
                  setMenu(null);
                  setWizard(true);
                }}
              ><strong>Board wizard…</strong><small>Choose a size, or list the wood you have, then pick from the designs.</small></button>
              <hr />
              <button onClick={() => load(customDesign(design.target))}>
                <strong>Custom</strong><small>Start with the strips and their glue-up, and build the rest by adding steps.</small>
              </button>
              <hr />
              {LEVELS.map((l) => (
                <div key={l.level} className="menu-level">
                  <h4>{l.label}</h4>
                  {designs().filter((p) => levelOf(p.key) === l.level).map((p) => (
                    <button key={p.key} onClick={() => load(p.make())}>
                      <strong>{p.label}</strong><small>{p.blurb}</small>
                    </button>
                  ))}
                </div>
              ))}
            </div>
          )}
        </div>
        <div className="menu">
          <button ref={openButton} className={`rb drop${menu === 'open' ? ' open' : ''}`} aria-haspopup="menu" aria-expanded={menu === 'open'} onClick={() => setMenu(menu === 'open' ? null : 'open')} title="Open a board: from a file, or one opened or saved lately"><Icon name="open" /><span>Open</span></button>
          {menu === 'open' && (
            <Menu
              label="Open"
              items={openItems()}
              onClose={(refocus) => {
                setMenu(null);
                if (refocus) openButton.current?.focus();
              }}
            />
          )}
        </div>
        <button className="rb" onClick={() => void save()} title={desktop ? 'Save to this design\'s file; the first time, you choose where (Ctrl+S)' : 'Save under this name in this browser (Ctrl+S)'}><Icon name="save" /><span>Save</span></button>
        <button className="rb" onClick={askSaveAs} title={desktop ? 'Save to a new file (Ctrl+Shift+S)' : 'Save under a new name (Ctrl+Shift+S)'}><Icon name="saveas" /><span>Save as</span></button>
        </div>
        <small>File</small>
        </div>
        <div className="group">
        <div>
        <button className="rb" onClick={undo} disabled={!history.past.length} title="Undo (Ctrl+Z)"><Icon name="undo" /><span>Undo</span></button>
        <button className="rb" onClick={redo} disabled={!history.future.length} title="Redo (Ctrl+Y)"><Icon name="redo" /><span>Redo</span></button>
        </div>
        <small>Edit</small>
        </div>
        <div className="group">
        <div>
        <div className="menu">
          <button className={`rb drop${menu === 'add' ? ' open' : ''}`} onClick={() => setMenu(menu === 'add' ? null : 'add')} title="Add a step to the recipe, after the step that is selected"><Icon name="addstep" /><span>Add step</span></button>
          {menu === 'add' && (
            <div className="dropdown add-menu">
              <p className="where">After {cards.numberOf(addAt)}. {cards.whole[addAt].title}</p>
              {ADDABLE.map(({ type, hint }) => {
                const fits = stepFits(type, cards.whole[addAt].kind);
                return (
                  <button
                    key={type}
                    disabled={!fits}
                    onClick={() => {
                      setDesign(insertStep(design, addAt + 1, newStep(type)));
                      setWantCard(addAt + 1);
                      setMenu(null);
                    }}
                  >
                    <strong>{STEP_TITLES[type]}</strong>
                    <small>{hint}.{fits ? '' : stepNeeds(type) === 'panel' ? ' Needs a glued panel: select a glue-up, trim or make flat step first.' : ' Needs loose slices: select a cross cut, turn, flip or offset step first.'}</small>
                  </button>
                );
              })}
              <p className="where">Select a step in the list to choose where the new one goes.</p>
            </div>
          )}
        </div>
        </div>
        <small>Steps</small>
        </div>
        <div className="group">
        <div>
        <div className="menu">
          <button className={`rb drop${menu === 'export' ? ' open' : ''}`} onClick={() => setMenu(menu === 'export' ? null : 'export')} title="Export a PDF, or the board to share"><Icon name="export" /><span>Export</span></button>
          {menu === 'export' && (
            <div className="dropdown export-menu">
              <button onClick={exportPdf}>
                <strong>PDF of the instructions…</strong><small>The cut list and steps as Instructions shows them, with step pictures and piece tables if those are on.</small>
              </button>
              <button
                className="export-movie"
                onClick={() => {
                  setMenu(null);
                  setPlaying(false);
                  setMovie(true);
                }}
              ><strong>Movie of the build…</strong><small>Every step as the 3D view plays it, with its instructions beside it, as a video file to watch or to send.</small></button>
              {/* A browser has no folder to save a design into, so it is handed the Origin's files here; the desktop app writes them beside the design on Save. */}
              {originFiles.length > 0 && !desktop && (
                <>
                  <hr />
                  <button
                    className="export-origin"
                    onClick={() => {
                      setMenu(null);
                      // What happened is said either way: a file that could not be made must not pass in silence.
                      exportFiles(fileBase(design.name), originFiles).then(
                        (saved) => setMessage(`Downloaded ${saved.files[0]}`),
                        (e) => setMessage(`Could not save the Shaper Origin files: ${String(e)}`),
                      );
                    }}
                  ><strong>SVG files for the Shaper Origin…</strong><small>{filesForOriginNote(inlayFiles, grooveSaved, sidesSaved)} They come as one zip, called what the instructions call them.</small></button>
                </>
              )}
              <hr />
              <button
                onClick={() => {
                  setMenu(null);
                  exportDesign(design);
                }}
              ><strong>Export for sharing…</strong><small>A .board file to send to someone, or to keep somewhere else. They bring it in with Open → {desktop ? 'Open a file' : 'Open a shared board'}.</small></button>
            </div>
          )}
        </div>
        <input
          ref={fileInput}
          type="file"
          hidden
          onChange={async (e) => {
            const file = e.target.files?.[0];
            e.target.value = '';
            if (!file) return;
            try {
              load(validateDesign(JSON.parse(await file.text())));
            } catch (err) {
              setMessage(`Could not open ${file.name}: ${err instanceof Error ? err.message : String(err)}`);
            }
          }}
        />
        <button className="rb" onClick={openPreview} title="Preview and print the instructions as they are shown, or save them as a PDF (Ctrl+P)"><Icon name="print" /><span>Print</span></button>
        <button className="rb" onClick={() => download(`${fileSafe(design.name)}-step-${index + 1}.png`, viewport.current?.capture() ?? '')} title="Save the current 3D view as a PNG picture"><Icon name="picture" /><span>Picture</span></button>
        </div>
        <small>Share</small>
        </div>
        <div className="group">
        <div>
        {/* What the side panel shows: it is on the toolbar so it is in reach wherever the panel is scrolled to. */}
        <button
          className="rb panel-view"
          onClick={() => {
            setTab(tab === 'design' ? 'cutlist' : 'design');
            if (sideHidden) toggleSide();
          }}
          title={tab === 'design' ? 'Show the cut list and the step-by-step instructions in the side panel' : 'Go back to the design in the side panel'}
        ><Icon name={tab === 'design' ? 'instructions' : 'design'} /><span>{tab === 'design' ? 'Instructions' : 'Design'}</span></button>
        {/* What the 3D view shows: the step picked, or the finished board whichever step is picked. */}
        <button
          className="rb toggle view-step" aria-pressed={!viewFinished}
          onClick={() => setViewFinished(false)}
          title="The board is drawn as the step you pick leaves it: click a step's card to see that step"
        ><Icon name="step" /><span>Show step</span></button>
        <button
          className="rb toggle view-finished" aria-pressed={viewFinished}
          onClick={() => setViewFinished(true)}
          title="The finished board is always drawn, whichever step you pick or change. Play still runs through the steps."
        ><Icon name="finished" /><span>Show finished</span></button>
        {/* How the instructions look, on screen and on paper alike: set here, then printed or exported as shown. */}
        <button
          className="rb toggle" aria-pressed={withBuy}
          onClick={() => showWith(() => setWithBuy(!withBuy))}
          title={withBuy ? 'Take the buy list out of the instructions' : 'Show the buy list at the head of the instructions: the lumber to ask for. A board started from the wood you have has none.'}
        ><Icon name="buy" /><span>Buy list</span></button>
        <button
          className="rb toggle" aria-pressed={withPictures}
          onClick={() => showWith(() => setWithPictures(!withPictures))}
          title={withPictures ? 'Take the picture of each step out of the instructions' : 'Show a picture of each step at the head of its instruction. Print and Export give the instructions as they are shown.'}
        ><Icon name="pictures" /><span>Step pictures</span></button>
        <button
          className="rb toggle" aria-pressed={withTables}
          onClick={() => showWith(() => setWithTables(!withTables))}
          title={withTables ? 'Take the table of pieces out from under each step' : 'Under each step, show a table of the pieces it cuts: how many, of which wood, and the width, length and height of each. Print and Export give the instructions as they are shown.'}
        ><Icon name="tables" /><span>Piece tables</span></button>
        <button
          className="rb toggle" aria-pressed={withHints}
          onClick={() => showWith(() => setWithHints(!withHints))}
          title={withHints ? 'Take the hints out from under each step' : 'Under each step, show its hints: which measurement matters, what goes wrong, and how to hold the work. Print and Export give the instructions as they are shown.'}
        ><Icon name="hints" /><span>Hints</span></button>
        <button
          className="rb side-toggle"
          onClick={toggleSide}
          aria-pressed={!sideHidden}
          title={sideHidden ? 'Show the side panel (Ctrl+B)' : 'Hide the side panel so the board has the whole window (Ctrl+B)'}
        ><Icon name="panel" /><span>{sideHidden ? 'Show panel' : 'Hide panel'}</span></button>
        </div>
        <small>View</small>
        </div>
        <div className="group">
        <div>
        <button className="rb" onClick={() => setToolsOpen(true)} title="The tools in your shop and how each is read: the instructions write each size for the tool that makes it"><Icon name="tools" /><span>Tools</span></button>
        </div>
        <small>Shop</small>
        </div>
        <div className="group">
        <div>
        <button className="rb" onClick={() => setAbout(true)} title="About Cutting Boards: its version, who made it, shop safety, and the terms it is used on, and its sources"><Icon name="about" /><span>About</span></button>
        </div>
        <small>Help</small>
        </div>
      </header>

      <aside className="side">
        {tab === 'design' ? (
          <>
            <section className="card board-pick" onClick={() => setSelected(stages.length - 1)} title="Shows the finished board">
              <h3>Target board</h3>
              <label className="field">
                <span>Design</span>
                <select
                  aria-label="Design"
                  value={offer ?? ''}
                  title="Change the board to another design at the same size. Its strips and steps are replaced; Ctrl+Z brings the old board back."
                  onChange={(e) => {
                    const pick = offers.find((o) => o.key === e.target.value);
                    if (!pick) return;
                    // The boards to make and the spares are the person's plan, not the old design's: they go with them.
                    setDesign({ ...pick.make(), dimensions: design.dimensions, ...(design.batch ? { batch: design.batch } : {}) });
                    setSelected(9999);
                    // Another design is not cut from the wood this one was started from: it is a board to buy wood for.
                    setMessage(design.stock
                      ? `Now ${pick.label}, as a board to buy wood for: it is no longer worked out from the wood you have. Ctrl+Z brings the old board back.`
                      : `Now ${pick.label}. Ctrl+Z brings the old board back.`);
                  }}
                >
                  {!offer && <option value="">Your own design</option>}
                  {LEVELS.map((l) => (
                    <optgroup key={l.level} label={l.label}>
                      {offers.filter((o) => o.level === l.level).map((o) => <option key={o.key} value={o.key}>{o.label}</option>)}
                    </optgroup>
                  ))}
                </select>
              </label>
              <div className="grain-switch" role="group" aria-label="Grain on top">
                {(['end', 'edge'] as Grain[]).map((g) => {
                  // Only whether it can be turned round, which is cheap; the refit runs on the click.
                  const can = convertGrain(design, g) !== null;
                  return (
                    <button
                      key={g}
                      className={grainOf(design) === g ? 'on' : ''}
                      aria-pressed={grainOf(design) === g}
                      disabled={!can}
                      title={!can
                        ? 'This recipe cannot be turned round: it is built from several panels or cut at an angle.'
                        : g === 'end'
                          ? 'End grain on top: the slices are cut and stood on end. Kinder to knives.'
                          : 'Edge grain on top: the slices lie flat and the stock is thinner. Block ends are glued to each other, so the joints are weaker and the board can crack as it moves.'}
                      onClick={() => {
                        const turned = withGrain(design, g);
                        if (!turned || turned === design) return;
                        setDesign(turned);
                        setMessage(g === 'end' ? 'Now end grain: the slices are turned up on end.' : 'Now edge grain: the slices lie flat and the stock is milled thinner.');
                      }}
                    >{g === 'end' ? 'End grain' : 'Edge grain'}</button>
                  );
                })}
              </div>
              {/* A click here is a change to the board, not a wish to look at the finished one. */}
              <div className="row" onClick={(e) => e.stopPropagation()}>
                <Int
                  label="Boards" min={1} max={MOST_BOARDS} disabled={!batches && !splits}
                  value={batches || splits ? batch.boards : 1}
                  title={batches
                    ? 'How many boards to make from the first glue-up. It is glued up long enough to cross cut the slices for all of them; after the cut each board is made on its own. The size of a board does not change, only the wood.'
                    : splits
                      ? 'How many boards to make from the one glue-up. It is glued up long enough for all of them, a saw kerf between each, and cross cut into boards once it is flat; the finishing is then done on each board. The size of a board does not change, only the wood.'
                      : NO_BOARDS}
                  onChange={(boards) => setDesign({ ...design, batch: { ...batch, boards } })}
                />
              </div>
            </section>
            <section className="card lumber" title="The rough lumber you buy and what it comes to once you have jointed and planed it. The buy list asks only for what is ticked.">
              <h3>Starting wood</h3>
              <table className="lumber-sizes">
                <thead><tr><th>Lumber</th><th>Mills to</th>{flat && <th>Board up to</th>}</tr></thead>
                <tbody>
                  {sizes.map((l) => (
                    <tr key={l.quarters} className={l.use ? '' : 'off'}>
                      <td>
                        <label className="check">
                          <input type="checkbox" aria-label={`Buy ${l.quarters}/4`} checked={l.use} onChange={(e) => setLumber(l.quarters, { use: e.target.checked })} />
                          {l.quarters}/4
                        </label>
                      </td>
                      <td><Len onLeave name={`${l.quarters}/4 mills to`} value={l.milled} min={0.125} disabled={!l.use} onChange={(milled) => setLumber(l.quarters, { milled })} /></td>
                      {/* The thickest board this lumber makes: its milled thickness less what this board's flattenings allow for. */}
                      {flat && <td className="most">{l.use ? (most(l) > 0 ? inches(most(l)) : 'none') : ''}</td>}
                    </tr>
                  ))}
                </tbody>
              </table>
              <small className="hint">
                {flat
                  ? 'Tick the lumber you buy and say what each mills to in your shop. "Board up to" is the thickest this board can finish from it.'
                  : 'Tick the lumber you buy and say what each mills to in your shop. On an end-grain board the thickness is the width of the cross cut, so no lumber limits it.'}
              </small>
            </section>
            {square && (
              <section className="card squares" title="A chess board is eight squares each way, and every square is square.">
                <h3>Squares</h3>
                <div className="row">
                  <Len
                    onLeave label="Square size"
                    value={square.across}
                    min={0.25}
                    title={design.autoFit !== false
                      ? 'How big each square is, both ways. The board is kept at its size, so typing a square sets the Length and Width to eight squares and the border.'
                      : 'How big each square is, both ways. The strips are milled this wide and cut this long, and the board is eight squares and the border.'}
                    onChange={(size) => setDesign(withSquare(design, size))}
                  />
                </div>
                <small className="hint">
                  {design.autoFit !== false
                    ? 'The squares are always square. The board is held at its size, so the squares are what is left inside the border, shared by eight.'
                    : 'The squares are always square. Change a strip, the cut or this size and the rest follow; the board grows or shrinks with them, and Length and Width say its size. Type a Length or Width and the squares are sized to it.'}
                </small>
                {squareMost && (
                  <p className={squareMost.over ? 'warning squares' : 'note squares'}>
                    {squareMost.over
                      ? `End grain squares are as long as your wood is thick: ${squareMost.quarters}/4, the thickest lumber ticked under Starting wood, makes squares up to ${inches(squareMost.size)}.`
                      : `End grain squares are as long as your wood is thick: ${squareMost.quarters}/4 makes squares up to ${inches(squareMost.size)}.`}
                  </p>
                )}
              </section>
            )}
            <section className="card target" onClick={() => setSelected(stages.length - 1)} title="Shows the finished board">
              <h3>Dimensions</h3>
              {/* The units come first: they say what a number typed into any field below means. */}
              <div className="row">
                <label className="field">
                  <span>Units</span>
                  <select
                    aria-label="Units"
                    value={dims.notation}
                    title="How every length is written, like the modes of a caliper, and what a number typed into a field means. A size typed in the other units (43mm, or 3/4&quot;) is converted."
                    onChange={(e) => {
                      const notation = e.target.value as Notation;
                      // The step follows the notation: 1/16 inch, a hundredth of an inch, half a millimetre.
                      setDims({ notation, rounding: dims.rounding > 0 ? usualRounding(notation) : 0 });
                    }}
                  >
                    <option value="fraction">Inches, fractions</option>
                    <option value="decimal">Inches, decimal</option>
                    <option value="metric">Millimetres</option>
                  </select>
                </label>
                <label className="field">
                  <span>Round to</span>
                  <select
                    aria-label="Round to"
                    value={String(dims.rounding)}
                    title="Every size is rounded to this, in the instructions and in the board drawn, so what you read is what you can cut. A coarse step moves the finished size off the target."
                    onChange={(e) => setDims({ rounding: Number(e.target.value) })}
                  >
                    <option value="0">Exact</option>
                    {ROUNDINGS[dims.notation].map((r) => <option key={r.label} value={String(r.step)}>{r.label}</option>)}
                    {dims.rounding > 0 && !ROUNDINGS[dims.notation].some((r) => Math.abs(r.step - dims.rounding) < 1e-9) && <option value={String(dims.rounding)}>{inches(dims.rounding)}</option>}
                  </select>
                </label>
                <Len
                  onLeave label="Saw kerf"
                  value={dims.kerf ?? 0.125}
                  min={0}
                  title="How thick your saw blade cuts. Every cut uses it, and the stock is sized to allow for the wood it turns to dust."
                  onChange={(kerf) => setDims({ kerf })}
                />
                <Int
                  label="Extra strips" min={0} max={MOST_SPARE} disabled={!spares}
                  value={spareStrips(design)}
                  title={spares
                    ? 'Strips to rip beyond what the first glue-up takes, so you can pick the best and keep a spare. They follow the pattern: two extra on a two-wood board are one of each. The wood to buy counts them; the size of the board does not change.'
                    : 'This board does not take spare strips: its strips are the diamonds of a 3D board, or it is cut from the wood you have.'}
                  onChange={(strips) => setDesign({ ...design, batch: { ...batch, strips } })}
                />
                <Int
                  label="Extra slices" min={0} max={MOST_SPARE} disabled={!batches}
                  value={batches ? batch.spare : 0}
                  title={batches
                    ? 'Slices to cut beyond what the boards need, so you can pick the best and keep a spare to swap in or to patch a corner with. The first glue-up is made that much longer. The size of the board does not change.'
                    : NO_BATCH}
                  onChange={(spare) => setDesign({ ...design, batch: { ...batch, spare } })}
                />
                <Len
                  onLeave label="Thinnest strip"
                  value={dims.minWidth}
                  min={0}
                  title="The thinnest single piece of wood you can make: what your planer or sander can work. A step that asks you to mill a piece thinner is flagged. Wood left thinner once it is glued to something and cut down is not. 0 turns the check off."
                  onChange={(minWidth) => setDims({ minWidth })}
                />
              </div>
              <div className="row">
                <Len onLeave label="Length" value={design.target.length} min={1} onChange={(length) => setDesign({ ...design, target: { ...design.target, length } })} />
                <Len onLeave label="Width" value={design.target.width} min={1} onChange={(width) => setDesign({ ...design, target: { ...design.target, width } })} />
                <Len
                  onLeave label="Desired thickness"
                  value={design.target.thickness}
                  min={0.125}
                  title={grainOf(design) === 'end'
                    ? 'How thick you want the finished board. On an end-grain board this is how wide the slices are cut, less what making it flat takes off.'
                    : 'How thick you want the finished board. Typing it sets the Starting thickness to the wood that finishes there, each Make flat step allowing for one rounding step, and the buy list follows. A board started from the wood you have keeps its wood.'}
                  onChange={(thickness) => setDesign({ ...design, target: { ...design.target, thickness } })}
                />
                <Len
                  onLeave label="Starting thickness"
                  value={layupOf(design).thickness}
                  min={0.125}
                  title={grainOf(design) === 'end'
                    ? 'How thick your wood is when it goes into the first glue-up. On an end-grain board the slices are stood on end, so this becomes the length of each block, not the thickness of the board.'
                    : 'How thick your wood is when it goes into the first glue-up. The board finishes thinner by what making it flat takes off. It follows the Desired thickness when you type that; type it here and it is kept as the wood you have.'}
                  onChange={(thickness) => setDesign(withLayup(design, { thickness }))}
                />
              </div>
              <label className="check" title="When on, changing strip sizes or steps changes how many strips and how much stock you need, not how big the board is.">
                <input type="checkbox" checked={design.autoFit !== false} onChange={(e) => setDesign({ ...design, autoFit: e.target.checked })} />
                Keep the board at this size
              </label>
              <div className="row">
                <button
                  disabled={errors > 0 || design.autoFit !== false}
                  title="Changes the pattern repeat and the stock length so the finished board is at least this long and wide"
                  onClick={() => {
                    const fitted = fitToTarget(design);
                    setDesign(fitted);
                    setMessage(fitted === design ? 'Already fits.' : `Now ${layupOf(fitted).repeat} repeats from ${inches(layupOf(fitted).length)} stock.`);
                  }}
                >Fit stock to target</button>
                <p className="note">
                  Finishes at {inches(Math.max(final.size[0], final.size[2]))} × {inches(Math.min(final.size[0], final.size[2]))} × {inches(final.size[1])}.
                </p>
              </div>
              {lumber && (
                <p className={lumber.quarters ? 'note lumber' : 'warning lumber'}>
                  {lumber.turned
                    ? `This wood comes from ${lumber.quarters}/4 lumber: none ticked mills ${inches(layupOf(design).thickness)} thick, so each strip is ripped that wide and turned on edge.`
                    : lumber.quarters
                    ? `This wood comes from ${lumber.quarters}/4 lumber.`
                    : `Wood ${inches(layupOf(design).thickness)} thick is more than any lumber ticked under Starting wood mills to.`}
                  {lumber.thinner && (
                    <>
                      {' '}
                      <button className="link" title="Sets the Desired thickness to the thickest board the thinner lumber makes; the Starting thickness and the buy list follow." onClick={() => setDesign({ ...design, target: { ...design.target, thickness: lumber.thinner!.finishes } })}>
                        Finish at {inches(lumber.thinner.finishes)} to use {lumber.thinner.quarters}/4
                      </button>
                    </>
                  )}
                </p>
              )}
              {thinner > 0 && (
                <p className="warning thinner">
                  If every Make flat step takes all it allows for, this wood finishes {inches(final.size[1])} thick, {inches(thinner)} under the {inches(design.target.thickness)} wanted. Take less wherever a glue-up comes out flat, or start from thicker wood.
                  {/* Only where the wood's thickness is the board's, and the wood is not already on hand. */}
                  {flat && !design.stock && (
                    <>
                      {' '}
                      <button className="link" title="Sets the Starting thickness to what finishes at the Desired thickness. The buy list follows it." onClick={() => setDesign(withLayup(design, { thickness: layupOf(design).thickness + thinner }))}>
                        Start from wood {inches(layupOf(design).thickness + thinner)} thick
                      </button>
                    </>
                  )}
                </p>
              )}
              {thicker > 0 && (
                <p className="note over">
                  With every Make flat step taken in full this wood is {inches(final.size[1])} thick, {inches(thicker)} over the {inches(design.target.thickness)} wanted. The last Make flat step's instruction says to keep going down to it.
                  {!design.stock && (
                    <>
                      {' '}
                      <button className="link" title="Sets the Starting thickness to what finishes at the Desired thickness. The buy list follows it." onClick={() => setDesign(withLayup(design, { thickness: layupOf(design).thickness - thicker }))}>
                        Start from wood {inches(layupOf(design).thickness - thicker)} thick
                      </button>
                    </>
                  )}
                </p>
              )}
            </section>
            <LayupEditor number={cards.numberOf(0)} warning={cards.whole[0]?.error ? undefined : cards.whole[0]?.warning} design={design} species={species} onChange={setDesign} onNotice={setMessage} selected={cards.cardOf(at) === 0} onSelect={() => setWantCard(0)} />
            <StepList design={design} stages={cards.whole} species={species} selected={cards.cardOf(at)} onSelect={setWantCard} onChange={setDesign} numberOf={cards.numberOf} write={write} tools={tools} onTools={setTools} />
          </>
        ) : (
          sheetBody(setDesign)
        )}
      </aside>

      <div
        className="splitter"
        role="separator"
        aria-orientation="vertical"
        aria-label="Resize the side panel"
        tabIndex={0}
        title="Drag to resize. Double-click to reset. Arrow keys also work."
        onPointerDown={(e) => {
          dragging.current = true;
          e.currentTarget.setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => {
          if (dragging.current) resizeSide(e.clientX);
        }}
        onPointerUp={(e) => {
          dragging.current = false;
          e.currentTarget.releasePointerCapture(e.pointerId);
        }}
        onDoubleClick={() => resizeSide(SIDE_DEFAULT)}
        onKeyDown={(e) => {
          if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
            e.preventDefault();
            e.stopPropagation();
            resizeSide(sideWidth + (e.key === 'ArrowRight' ? 24 : -24));
          }
        }}
      />

      {/* A tab on the screen's edge, big enough for a thumb, that hides or shows the side panel. It sits
          outside the 3D view so it stays on screen when a phone shows the panel across the whole width;
          there it becomes a bar along the bottom, where it covers none of the panel's controls. */}
      <button
        className="side-handle"
        style={{ left: sideHidden ? 0 : Math.min(sideWidth, clampSide(sideWidth)) + 7 }}
        onClick={toggleSide}
        aria-label={sideHidden ? 'Show the side panel' : 'Hide the side panel'}
        title={sideHidden ? 'Show the side panel (Ctrl+B)' : 'Hide the side panel (Ctrl+B)'}
      >
        {sideHidden ? (
          <><b>☰</b><small>Edit</small></>
        ) : (
          <><b className="wide">‹</b><small className="wide">Board</small><span className="narrow">Show the board ›</span></>
        )}
      </button>

      <main className="stage">
        <Viewport ref={viewport} stage={stage} from={from} species={species} gap={gap} lines={lines} highlights={highlights} onPick={onPick}
          // A Trim step names the sides it cuts, so the view names them too while one is selected.
          edgeLabels={step?.type === 'trim' && index === at}
        />
        <div className="overlay info">
          <strong>{index + 1}. {stage.title}</strong>
          {/* A measured board's size is written as it was measured, not brought onto the design's rounding. */}
          <span>{[stage.size[0], stage.size[2], stage.size[1]].map((v) => showLength(v, stage.exact ? exactly(units) : units)).join(' × ')} thick</span>
          <span>{stage.kind === 'slices' ? `${stage.slices.length} loose slices, ` : stage.kind === 'strips' ? `${stage.slices.length} loose strips, ` : ''}{pieceCount(stage)} pieces</span>
          {stage.error && <span className="error">{showStep(stage.error, stage.job, write, stage.exact)}</span>}
          {/* Selecting a step shows the board as that step leaves it, which looks as if the later steps were lost. */}
          {!playing && index < stages.length - 1 && (
            <span className="not-final">
              Showing step {index + 1} of {stages.length}. Later steps are not drawn here.
              <button onClick={() => setSelected(stages.length - 1)}>Show finished board</button>
            </span>
          )}
          {stage.warning && <span className="warning">{showStep(stage.warning, stage.job, write, stage.exact)}</span>}
        </div>
        <div className="overlay tools">
          <button onClick={() => viewport.current?.view('iso')}>3D</button>
          <button onClick={() => viewport.current?.view('top')}>Top</button>
          <button onClick={() => viewport.current?.view('front')}>Side</button>
          <button onClick={() => viewport.current?.view('end')}>End</button>
          <label className="check"><input type="checkbox" checked={lines} onChange={(e) => setLines(e.target.checked)} />Glue lines</label>
          {/* Only loose strips and slices can be pulled apart: on a glued panel there is nothing to spread, so the slider is not shown. */}
          {stage.kind !== 'panel' && (
            <label className="slider" title="How far apart the loose strips or slices are drawn. It does not change the glue lines.">
              Spread pieces
              <input type="range" min={0} max={2} step={0.05} value={gap} onChange={(e) => setGap(Number(e.target.value))} />
            </label>
          )}
        </div>
        <div className="overlay stepper">
          <button onClick={() => watch(0)} disabled={index === 0} title="First stage">⏮</button>
          <button onClick={() => watch(index - 1)} disabled={index === 0} title="Previous (←)">◀</button>
          <button
            className="play"
            onClick={() => {
              // Played from the last step it starts over; held on the finished board it plays on from the step picked.
              if (!playing && at >= stages.length - 1) setSelected(0);
              setPlaying(!playing);
            }}
            title="Play the build (Space)"
          >{playing ? '❚❚ Pause' : '▶ Play'}</button>
          <button onClick={() => watch(index + 1)} disabled={index >= stages.length - 1} title="Next (→)">▶</button>
          <button onClick={() => setSelected(stages.length - 1)} disabled={index >= stages.length - 1} title="Finished board">⏭</button>
          <span className="dots">
            {stages.map((s, i) => (
              <i key={i} className={`${i === index ? 'on' : ''}${s.error ? ' bad' : ''}`} title={`${i + 1}. ${s.title}`} onClick={() => watch(i)} />
            ))}
          </span>
        </div>
        {stage.summary && (
          <div className={`overlay caption${stage.actions?.length ? ' with-actions' : ''}`}>
            {showStep(stage.summary, stage.job, write, stage.exact)}
            {/* A step written out one action at a time: an inlay's. The list scrolls inside the caption. */}
            {stage.actions && stage.actions.length > 0 && <ol className="actions">{stage.actions.map((a, n) => <li key={n}>{showStep(a, stage.job, write, stage.exact)}</li>)}</ol>}
            {stage.entered && <Entered entered={stage.entered} show={(text) => showStep(text, stage.job, write, stage.exact)} />}
          </div>
        )}
        {message && <div className="overlay toast">{message}</div>}
      </main>

      {saveAs !== null && (
        <div className="modal-back" onClick={() => setSaveAs(null)}>
          <form
            className="modal save-as"
            onClick={(e) => e.stopPropagation()}
            onSubmit={(e) => {
              e.preventDefault();
              confirmSaveAs();
            }}
          >
            <header><h2>Save as</h2></header>
            <label className="field">
              <span>Name for this design</span>
              <input autoFocus value={saveAs} onChange={(e) => setSaveAs(e.target.value)} onFocus={(e) => e.target.select()} />
            </label>
            <p className="note">{desktop ? 'Saved as a file of this name in the designs folder.' : 'Saved under this name in this browser.'} The name is shown in the title bar.</p>
            <footer>
              <button type="button" onClick={() => setSaveAs(null)}>Cancel</button>
              <button type="submit" className="primary" disabled={!saveAs.trim()}>Save</button>
            </footer>
          </form>
        </div>
      )}

      {about && !safetyDue && <About onClose={() => setAbout(false)} />}
      {toolsOpen && <ToolsDialog tools={tools} onChange={setTools} onClose={() => setToolsOpen(false)} />}
      {movie && (
        <MovieDialog
          name={design.name} stages={stages} species={species} units={units} write={write} gap={gap} lines={lines} marks={marksFor}
          check={params.get('movie') === 'check'} onClose={closeMovie}
        />
      )}
      {safetyDue && (
        <About
          first
          onClose={() => {
            acknowledgeSafety();
            setSafetyDue(false);
            // About, reached under the box with the keyboard, is not left to open the moment this one goes.
            setAbout(false);
          }}
        />
      )}
      {wizard && (
        <BoardWizard
          initial={design.target}
          startAtDesigns={wizardParam === 'designs'}
          startFromWood={wizardParam === 'wood'}
          stock={design.stock}
          dimensions={design.dimensions}
          species={species}
          snapshot={(s) => viewport.current?.snapshot(s, [560, 340], 'top') ?? ''}
          onClose={() => setWizard(false)}
          onCreate={(d) => {
            load(d);
            setWizard(false);
          }}
        />
      )}

      <div className={`preview${preview ? ' open' : ''}`} onClick={() => setPreview(false)}>
        <div className="preview-bar" onClick={(e) => e.stopPropagation()}>
          <strong>Print preview</strong>
          <span className="spacer" />
          <button className="primary" onClick={() => print(false)}>Print</button>
          {desktop && <button onClick={() => print(true)}>Save as PDF</button>}
          <button onClick={() => setPreview(false)} title="Close (Esc)">Close</button>
        </div>
        <div className="print-sheet" ref={sheetRef} style={preview ? { ['--sheet-height' as string]: `${sheetHeight(pages)}px` } : undefined} onClick={(e) => e.stopPropagation()}>
          {/* The paper, a page at a time, behind the text: see ui/paginate.ts. */}
          {preview && Array.from({ length: pages }, (_, i) => (
            <div key={i} className="sheet-page" style={{ top: pageTop(i) }}><span>Page {i + 1} of {pages}</span></div>
          ))}
          <h1>{design.name}</h1>
          {sheetBody()}
        </div>
      </div>
    </div>
    </UnitsContext.Provider>
  );
}
