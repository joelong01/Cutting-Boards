// The movie of a build, as a list of shots: which stage is on screen, what is written beside it,
// and for how long. Nothing here draws or records: `view/movie.ts` does that from these shots.
import { exactly, showStep, type Write } from './tools';
import { showLength, type Units } from './units';
import type { Stage } from './types';

/** The size of every frame of the movie, in pixels, and how many are shown a second: 1080p, which every player and phone shows. */
export const FRAME = { width: 1920, height: 1080, fps: 30 };

/**
 * Where things go in a frame, in pixels: the board on the left, the step's words in a panel on
 * the right, and a strip along the bottom for the name of the board and how far the movie has got.
 */
export const LAYOUT = {
  picture: { x: 0, y: 0, width: 1180, height: 1024 },
  panel: { x: 1180, y: 0, width: 740, height: 1024 },
  /** The space between the panel's edges and its words. */
  pad: 44,
  strip: { x: 0, y: 1024, width: 1920, height: 56 },
  /** The line over the title ("Step 7 of 25") and the line under it (the size): their type and the room each takes. */
  small: { px: 24, line: 34 },
  title: { px: 42, line: 52 },
  /** The instructions: their type, the room a line takes, and how far the lines of a numbered action stand in from its number. */
  body: { px: 26, line: 36, indent: 44 },
  /** The room left between the heading and the instructions. */
  gap: 26,
};

/** What a line of the instructions is, which says how it is drawn: the step's sentence, a numbered action, what was typed in, what that means, or a thing to check. */
export type LineKind = 'summary' | 'action' | 'entered' | 'means' | 'check' | 'intro';

/** One paragraph of a step's instructions before it is fitted to the panel. An action has its number. */
export interface MoviePara { kind: LineKind; text: string; n?: number }

/** One line of words as it is drawn: `mark` is an action's number on its first line, and `space` is the room left above the line, in lines, where a new paragraph starts. */
export interface MovieLine { kind: LineKind; text: string; mark?: string; space: number }

/** How wide a piece of text is in pixels at a size of type, bold or not. The page measures with a canvas; a test can count letters. */
export type Measure = (text: string, px: number, bold: boolean) => number;

/** How long Play, under the board, leaves each step up before it goes on to the next, in milliseconds. The movie at Play's speed does the same. */
export const PLAY_STEP = 1500;

/**
 * How long things stay up, in milliseconds: `move` for a step's animation, then a hold of
 * `perWord` for each word of instructions on screen, never less than `least` nor more than `most`.
 * `intro` is how long the title stays up, and `outro` how much longer the finished board does.
 * With `step`, every step is up for exactly that long, its animation included, whatever it says:
 * only as much of its instructions as the panel holds is shown, and none of it on a second page.
 */
export interface Pace { move: number; perWord: number; least: number; most: number; intro: number; outro: number; step?: number }

/**
 * The paces offered, the first of them the one chosen to begin with. Play speed is the build as
 * Play runs it, a step every second and a half: a movie to show a board off with, which is what
 * the owner wants it for first. Quick keeps each step up long enough to see what it is, for a
 * movie that is paused to be read. Read along gives the words the time they take to read, at
 * about 200 words a minute, which makes a movie several times as long.
 */
export const PACES: Record<'play' | 'quick' | 'read', Pace & { label: string; says: string }> = {
  play: { label: 'Play speed', says: 'the build as Play runs it, a step every second and a half. For showing the board off: there is no time to read a step.', move: 1100, perWord: 0, least: 0, most: 0, intro: 2500, outro: 2500, step: PLAY_STEP },
  quick: { label: 'Quick', says: 'each step stays up long enough to see what it is. Pause the movie to read a step.', move: 1100, perWord: 90, least: 2500, most: 9000, intro: 3500, outro: 2500 },
  read: { label: 'Read along', says: 'each step stays up long enough to read its instructions.', move: 1100, perWord: 300, least: 3000, most: 90000, intro: 3500, outro: 2500 },
};

/** A pace for the automated checks only, which cannot wait minutes for a movie: every shot a fraction of a second. */
export const CHECK_PACE: Pace = { move: 60, perWord: 0, least: 60, most: 60, intro: 120, outro: 120 };

/**
 * One shot: the stage drawn, the stage it is animated from when this is the first sight of it,
 * the heading and the lines beside it, which page of the step's words this is, and how long the
 * animation and then the hold last.
 */
export interface Shot {
  stage: number;
  from: number | null;
  /** The small line over the title: "Step 7 of 25", with "continued" on a later page. Empty on the title shot. */
  over: string;
  /** The title, already broken into lines that fit the panel. */
  title: string[];
  /** The small line under the title: the size of what the step leaves. */
  under: string;
  lines: MovieLine[];
  page: number;
  pages: number;
  move: number;
  hold: number;
}

/**
 * A step's instructions as the printed sheet gives them, in the same order and the same units:
 * its sentence, its numbered actions, what was typed in for the board and what that means, and
 * anything to check. Hints are left to the sheet: a movie has no room for them.
 */
export function movieWords(stage: Stage, write: Write): MoviePara[] {
  /** A piece of the step's text written the way its tool is read. */
  const show = (text: string) => showStep(text, stage.job, write, stage.exact);
  return [
    ...(stage.summary ? [{ kind: 'summary' as const, text: show(stage.summary) }] : []),
    ...(stage.actions ?? []).map((a, i) => ({ kind: 'action' as const, text: show(a), n: i + 1 })),
    ...(stage.entered ? [{ kind: 'entered' as const, text: show(stage.entered.said) }, { kind: 'means' as const, text: show(stage.entered.means) }] : []),
    ...(stage.warning ? [{ kind: 'check' as const, text: `Check: ${show(stage.warning)}` }] : []),
  ];
}

/** Text broken into lines no wider than `width`, a word at a time. A word wider than the line has a line to itself: it is never split. */
export function wrap(text: string, width: number, measure: (text: string) => number): string[] {
  const lines: string[] = [];
  let line = '';
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const longer = line ? `${line} ${word}` : word;
    if (line && measure(longer) > width) {
      lines.push(line);
      line = word;
    } else line = longer;
  }
  return line ? [...lines, line] : lines;
}

/**
 * Paragraphs fitted to the panel: each broken into lines of `width`, an action's lines standing
 * in from its number, half a line left between paragraphs, and the whole dealt into pages of at
 * most `room` lines. A paragraph that will not fit in what is left of a page starts the next
 * one, so an action is read whole; only a paragraph longer than a page is split across pages. A
 * page never starts with the space that parts two paragraphs.
 */
export function pagesOf(paras: MoviePara[], width: number, room: number, measure: Measure): MovieLine[][] {
  const { px, indent } = LAYOUT.body;
  const pages: MovieLine[][] = [];
  let used = 0;
  /** Start a page. */
  const turn = () => {
    pages.push([]);
    used = 0;
  };
  paras.forEach((p) => {
    const lines = wrap(p.text, width - (p.kind === 'action' ? indent : 0), (t) => measure(t, px, false));
    if (!lines.length) return;
    // Half a line above a paragraph that follows another on its page.
    const above = pages.length && used > 0 ? 0.5 : 0;
    if (!pages.length || (used > 0 && used + above + lines.length > room && lines.length <= room)) turn();
    lines.forEach((text, i) => {
      const space = i === 0 && used > 0 ? 0.5 : 0;
      if (used + space + 1 > room) turn();
      pages[pages.length - 1].push({ kind: p.kind, text, space: used > 0 ? space : 0, ...(i === 0 && p.n ? { mark: `${p.n}.` } : {}) });
      used += (used > 0 ? space : 0) + 1;
    });
  });
  return pages;
}

/** How many lines of instructions fit under a heading whose title takes `titleLines` lines. */
export function roomFor(titleLines: number): number {
  const top = LAYOUT.pad + LAYOUT.small.line + titleLines * LAYOUT.title.line + LAYOUT.small.line + LAYOUT.gap;
  return Math.max(1, Math.floor((LAYOUT.panel.height - LAYOUT.pad - top) / LAYOUT.body.line));
}

/** How long a page of words is held at a pace: by its words, within the pace's least and most. */
export function holdFor(lines: MovieLine[], pace: Pace): number {
  const words = lines.reduce((n, l) => n + l.text.split(/\s+/).filter(Boolean).length, 0);
  return Math.min(pace.most, Math.max(pace.least, words * pace.perWord));
}

/** The size a stage leaves, length by width by thickness, written as the view writes it: a measured board's as it was measured. */
export const sizeOf = (stage: Stage, units: Units): string =>
  `${[stage.size[0], stage.size[2], stage.size[1]].map((v) => showLength(v, stage.exact ? exactly(units) : units)).join(' × ')} thick`;

/**
 * The whole movie as shots. It opens on the finished board under the board's name. Then every
 * stage in order, numbered as the view and the instructions number them: its animation from the
 * stage before, and its instructions beside it, on as many pages as they need, each held for its
 * own words; or, at Play's speed, every step for the same time with one page of its words. The
 * last, the finished board, is held a little longer.
 */
export function shotsOf(stages: Stage[], name: string, units: Units, write: Write, pace: Pace, measure: Measure): Shot[] {
  if (!stages.length) return [];
  const width = LAYOUT.panel.width - 2 * LAYOUT.pad;
  /** A title broken to the panel's width in its own bold type. */
  const titled = (text: string) => wrap(text, width, (t) => measure(t, LAYOUT.title.px, true));
  const last = stages.length - 1;
  const opening = titled(name);
  const intro: MovieLine[] = [{ kind: 'intro', text: `How it is built, in ${stages.length} ${stages.length === 1 ? 'step' : 'steps'}.`, space: 0 }];
  const shots: Shot[] = [{ stage: last, from: null, over: '', title: opening, under: sizeOf(stages[last], units), lines: intro, page: 0, pages: 1, move: 0, hold: pace.intro }];
  stages.forEach((stage, i) => {
    const title = titled(stage.title);
    const fitted = pagesOf(movieWords(stage, write), width, roomFor(title.length), measure);
    // A step with nothing written for it is still shown, for the time the shortest step gets. At a pace that gives every step the
    // same time there is no second page: a long step shows as much as the panel holds.
    const pages = fitted.length ? (pace.step ? fitted.slice(0, 1) : fitted) : [[]];
    pages.forEach((lines, page, all) => {
      const move = page === 0 && i > 0 ? Math.min(pace.move, pace.step ?? pace.move) : 0;
      shots.push({
        stage: i, from: page === 0 && i > 0 ? i - 1 : null,
        over: `Step ${i + 1} of ${stages.length}${page > 0 ? ', continued' : ''}`,
        title, under: sizeOf(stage, units), lines, page, pages: all.length, move,
        hold: (pace.step ? pace.step - move : holdFor(lines, pace)) + (i === last && page === all.length - 1 ? pace.outro : 0),
      });
    });
  });
  return shots;
}

/** How long a movie of these shots runs, in milliseconds. */
export const lengthOf = (shots: Shot[]): number => shots.reduce((ms, s) => ms + s.move + s.hold, 0);

/** A length of time for a person: "45 s", "3 min", "3 min 20 s". */
export function clock(ms: number): string {
  const s = Math.max(0, Math.round(ms / 1000)), min = Math.floor(s / 60), rest = s % 60;
  return min ? (rest ? `${min} min ${rest} s` : `${min} min`) : `${rest} s`;
}

/**
 * The kinds of movie file, best first: MP4 with H.264 at a level that takes 1080p, which plays
 * everywhere, then WebM for a browser that cannot record MP4.
 */
export const MOVIE_TYPES: { mime: string; ext: 'mp4' | 'webm'; says: string }[] = [
  { mime: 'video/mp4;codecs=avc1.640028', ext: 'mp4', says: 'MP4' },
  { mime: 'video/mp4', ext: 'mp4', says: 'MP4' },
  { mime: 'video/webm;codecs=vp9', ext: 'webm', says: 'WebM' },
  { mime: 'video/webm;codecs=vp8', ext: 'webm', says: 'WebM' },
  { mime: 'video/webm', ext: 'webm', says: 'WebM' },
];

/** The best kind of movie file this browser says it can record, or null when it can record none. */
export const movieType = (can: (mime: string) => boolean) => MOVIE_TYPES.find((t) => can(t.mime)) ?? null;

/** The first step that cannot be made as it is written, numbered as the view numbers it: a movie of such a design would show a board that cannot be built. */
export function movieStop(stages: Stage[]): string | null {
  const at = stages.findIndex((s) => s.error);
  return at < 0 ? null : `Step ${at + 1}, ${stages[at].title}, cannot be made as it is written. Put that right first: a movie would show a board that cannot be built.`;
}
