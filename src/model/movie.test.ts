import { describe, expect, it } from 'vitest';
import { CHECK_PACE, FRAME, LAYOUT, MOVIE_TYPES, PACES, PLAY_STEP, clock, holdFor, lengthOf, movieStop, movieType, movieWords, pagesOf, roomFor, shotsOf, sizeOf, wrap, type Measure, type MoviePara } from './movie';
import { run } from './pipeline';
import { PRESETS } from './presets';
import { DEFAULT_TOOLS, showStep, writeWith, type Write } from './tools';
import type { Stage } from './types';
import { unitsOf } from './units';

/** A measure that needs no canvas: every letter half as wide as the type is tall, and a little more in bold. */
const measure: Measure = (text, px, bold) => text.length * px * (bold ? 0.55 : 0.5);
/** The brick board's design, its stages, and how its sizes are written. */
const design = PRESETS.find((p) => p.key === 'brick')!.make();
const stages = run(design);
const units = unitsOf(design);
const write = writeWith(DEFAULT_TOOLS, units);
/** The panel's width for words, as `shotsOf` works it out. */
const WIDTH = LAYOUT.panel.width - 2 * LAYOUT.pad;
/** The words of some lines, joined. */
const words = (lines: { text: string }[]) => lines.map((l) => l.text).join(' ');

describe('the movie of a build', () => {
  it('is drawn in frames of 1920 by 1080, with the board, the words and the strip under them filling the frame and not overlapping', () => {
    expect([FRAME.width, FRAME.height, FRAME.fps]).toEqual([1920, 1080, 30]);
    expect(LAYOUT.picture.width + LAYOUT.panel.width).toBe(FRAME.width);
    expect(LAYOUT.panel.x).toBe(LAYOUT.picture.x + LAYOUT.picture.width);
    expect(LAYOUT.strip.y).toBe(LAYOUT.picture.height);
    expect(LAYOUT.strip.y + LAYOUT.strip.height).toBe(FRAME.height);
    expect(LAYOUT.panel.height).toBe(LAYOUT.picture.height);
  });

  it('writes a step as the printed instructions do: its sentence, its numbered actions, what was typed and what that means, and a check, in the tool\'s units', () => {
    const stage: Stage = {
      ...stages[0], summary: 'Rip a strip 1 1/2″ wide.', job: 'rip', actions: ['Set the fence.', 'Rip the strip.'],
      entered: { said: 'You entered nothing.', means: 'Nothing changes.' }, warning: 'the strip is thin',
    };
    expect(movieWords(stage, write)).toEqual<MoviePara[]>([
      { kind: 'summary', text: showStep('Rip a strip 1 1/2″ wide.', 'rip', write) },
      { kind: 'action', text: 'Set the fence.', n: 1 },
      { kind: 'action', text: 'Rip the strip.', n: 2 },
      { kind: 'entered', text: 'You entered nothing.' },
      { kind: 'means', text: 'Nothing changes.' },
      { kind: 'check', text: 'Check: the strip is thin' },
    ]);
    // A saw read in millimetres has the step's size in millimetres in the movie too.
    const metric: Write = () => ({ imperial: false, metric: true });
    expect(movieWords(stage, metric)[0].text).toBe(showStep('Rip a strip 1 1/2″ wide.', 'rip', metric));
    expect(movieWords(stage, metric)[0].text).toContain('38');
    // A step with only a sentence gives only that.
    expect(movieWords({ ...stages[0], summary: 'Glue it.', actions: undefined, warning: undefined, entered: undefined }, write)).toEqual([{ kind: 'summary', text: 'Glue it.' }]);
  });

  it('breaks words into lines that fit, never splitting a word, and loses none of them', () => {
    const text = 'Set the fence to the width of the strip and rip every board into strips, keeping the offcuts.';
    const lines = wrap(text, 200, (t) => t.length * 10);
    expect(lines.length).toBeGreaterThan(3);
    for (const l of lines) expect(l.length * 10).toBeLessThanOrEqual(200);
    expect(lines.join(' ')).toBe(text);
    // A word wider than the line has a line of its own.
    expect(wrap('a supercalifragilistic word', 100, (t) => t.length * 10)).toEqual(['a', 'supercalifragilistic', 'word']);
    expect(wrap('   ', 100, (t) => t.length)).toEqual([]);
  });

  it('fits paragraphs to the panel: an action\'s number on its first line and its lines narrower, half a line between paragraphs, and pages of no more than the room there is', () => {
    const paras: MoviePara[] = [
      { kind: 'summary', text: 'word '.repeat(40).trim() },
      { kind: 'action', text: 'word '.repeat(60).trim(), n: 1 },
      { kind: 'action', text: 'short', n: 2 },
    ];
    const [page, ...more] = pagesOf(paras, 400, 100, measure);
    expect(more).toEqual([]);
    const summary = page.filter((l) => l.kind === 'summary'), first = page.filter((l) => l.kind === 'action' && l.text !== 'short');
    // An action's lines are shorter than the sentence's by the room its number takes.
    const widest = (ls: typeof page) => Math.max(...ls.map((l) => measure(l.text, LAYOUT.body.px, false)));
    expect(widest(summary)).toBeLessThanOrEqual(400);
    expect(widest(first)).toBeLessThanOrEqual(400 - LAYOUT.body.indent);
    expect(widest(summary)).toBeGreaterThan(400 - LAYOUT.body.indent);
    expect(page.filter((l) => l.mark).map((l) => l.mark)).toEqual(['1.', '2.']);
    expect(first[0].mark).toBe('1.');
    expect(first[1].mark).toBeUndefined();
    // Space is left above the first line of each paragraph after the first, and nowhere else.
    expect(page.filter((l) => l.space > 0).map((l) => l.mark ?? l.kind)).toEqual(['1.', '2.']);
    expect(page[0].space).toBe(0);
    // In less room the same words go onto pages, each within the room, none lost, and no page starting with a space.
    const pages = pagesOf(paras, 400, 6, measure);
    expect(pages.length).toBeGreaterThan(2);
    for (const p of pages) {
      expect(p.reduce((n, l) => n + 1 + l.space, 0)).toBeLessThanOrEqual(6);
      expect(p[0].space).toBe(0);
    }
    expect(words(pages.flat())).toBe(paras.map((p) => p.text).join(' '));
    expect(pagesOf([], 400, 6, measure)).toEqual([]);
    // An action that will not fit in what is left of a page starts the next one, so it is read whole: three actions of four lines
    // each, in room for ten, are two to a page and one, not two and a half.
    const four = 'word '.repeat(4 * Math.floor((400 - LAYOUT.body.indent) / (5 * LAYOUT.body.px * 0.5))).trim();
    const whole = pagesOf([1, 2, 3].map((n) => ({ kind: 'action' as const, text: four, n })), 400, 10, measure);
    expect(whole.map((p) => p.length)).toEqual([8, 4]);
    expect(whole.map((p) => p.filter((l) => l.mark).map((l) => l.mark))).toEqual([['1.', '2.'], ['3.']]);
    expect(whole[1][0].space).toBe(0);
    // Only a paragraph longer than a whole page is split.
    const split = pagesOf([{ kind: 'summary', text: 'short' }, { kind: 'action', text: four + ' ' + four + ' ' + four, n: 1 }], 400, 10, measure);
    // One line, the half line that parts the paragraphs, and eight of the action's twelve lines fill the room; the other four follow.
    expect(split.map((p) => p.length)).toEqual([9, 4]);
    expect(split[1].every((l) => !l.mark && l.kind === 'action')).toBe(true);
    expect(split[0][1].mark).toBe('1.');
  });

  it('leaves less room for instructions under a title of two lines than under one of one, and the room it gives fits in the panel', () => {
    expect(roomFor(2)).toBeLessThan(roomFor(1));
    const top = LAYOUT.pad + LAYOUT.small.line + LAYOUT.title.line + LAYOUT.small.line + LAYOUT.gap;
    expect(top + roomFor(1) * LAYOUT.body.line).toBeLessThanOrEqual(LAYOUT.panel.height - LAYOUT.pad);
    expect(top + (roomFor(1) + 1) * LAYOUT.body.line).toBeGreaterThan(LAYOUT.panel.height - LAYOUT.pad);
    expect(roomFor(1)).toBeGreaterThan(15);
  });

  it('holds a page for its words, never less than the pace\'s least nor more than its most, and Read along gives the time reading takes', () => {
    const lines = (n: number) => [{ kind: 'summary' as const, text: 'word '.repeat(n).trim(), space: 0 }];
    expect(holdFor(lines(1), PACES.quick)).toBe(PACES.quick.least);
    expect(holdFor(lines(50), PACES.quick)).toBe(50 * PACES.quick.perWord);
    expect(holdFor(lines(1000), PACES.quick)).toBe(PACES.quick.most);
    // 200 words a minute: 100 words are held half a minute.
    expect(holdFor(lines(100), PACES.read)).toBe(30000);
    expect(holdFor([], PACES.read)).toBe(PACES.read.least);
  });

  it('opens on the finished board under the board\'s name, then shows every step in order, numbered as the view numbers them, each animated from the one before', () => {
    const shots = shotsOf(stages, design.name, units, write, PACES.quick, measure);
    const last = stages.length - 1;
    // The title: the finished board, the name, its size, and how many steps there are.
    expect(shots[0]).toMatchObject({ stage: last, from: null, over: '', under: sizeOf(stages[last], units), move: 0, hold: PACES.quick.intro, page: 0, pages: 1 });
    expect(shots[0].title.join(' ')).toBe(design.name);
    expect(words(shots[0].lines)).toBe(`How it is built, in ${stages.length} steps.`);
    // Every stage once and in order, with its first page animated from the stage before and held without moving on a later page.
    const firsts = shots.slice(1).filter((s) => s.page === 0);
    expect(firsts.map((s) => s.stage)).toEqual(stages.map((_, i) => i));
    expect(firsts.map((s) => s.from)).toEqual(stages.map((_, i) => (i ? i - 1 : null)));
    expect(firsts.map((s) => s.move)).toEqual(stages.map((_, i) => (i ? PACES.quick.move : 0)));
    for (const s of shots.slice(1)) {
      expect(s.over).toBe(`Step ${s.stage + 1} of ${stages.length}${s.page ? ', continued' : ''}`);
      expect(s.title.join(' ')).toBe(stages[s.stage].title);
      expect(s.under).toBe(sizeOf(stages[s.stage], units));
      if (s.page) expect([s.from, s.move]).toEqual([null, 0]);
    }
    // A step's pages together hold all of its instructions, in order.
    stages.forEach((stage, i) => {
      const mine = shots.slice(1).filter((s) => s.stage === i);
      expect(mine.map((s) => s.page)).toEqual(mine.map((_, k) => k));
      expect(mine.every((s) => s.pages === mine.length)).toBe(true);
      expect(words(mine.flatMap((s) => s.lines))).toBe(movieWords(stage, write).map((p) => p.text.split(/\s+/).join(' ')).join(' '));
    });
    // The finished board is held a little longer than its words alone would be.
    const end = shots[shots.length - 1];
    expect(end.stage).toBe(last);
    expect(end.hold).toBe(holdFor(end.lines, PACES.quick) + PACES.quick.outro);
    expect(shotsOf([], 'Nothing', units, write, PACES.quick, measure)).toEqual([]);
  });

  it('puts a step with more words than the panel holds onto pages, and a long title on lines of its own with less room under it', () => {
    const long: Stage = { ...stages[1], title: 'A title long enough that it cannot be written on one line of the panel', summary: 'word '.repeat(700).trim(), actions: undefined, warning: undefined };
    const shots = shotsOf([stages[0], long], 'Board', units, write, PACES.read, measure).filter((s) => s.stage === 1 && s.over);
    expect(shots.length).toBeGreaterThan(1);
    expect(shots[0].title.length).toBeGreaterThan(1);
    for (const l of shots[0].title) expect(measure(l, LAYOUT.title.px, true)).toBeLessThanOrEqual(WIDTH);
    for (const s of shots) {
      expect(s.lines.reduce((n, l) => n + 1 + l.space, 0)).toBeLessThanOrEqual(roomFor(shots[0].title.length));
      for (const l of s.lines) expect(measure(l.text, LAYOUT.body.px, false)).toBeLessThanOrEqual(WIDTH);
    }
    expect(shots.map((s) => s.over)).toEqual(shots.map((_, k) => `Step 2 of 2${k ? ', continued' : ''}`));
    // Only the first page plays the step's animation.
    expect(shots.map((s) => s.move)).toEqual(shots.map((_, k) => (k ? 0 : PACES.read.move)));
  });

  it('at Play speed, the pace chosen to begin with, gives every step the second and a half Play gives it, animation included, and one page of its words', () => {
    expect(Object.keys(PACES)).toEqual(['play', 'quick', 'read']);
    expect(PLAY_STEP).toBe(1500);
    expect(PACES.play.step).toBe(PLAY_STEP);
    const long: Stage = { ...stages[1], summary: 'word '.repeat(700).trim(), actions: undefined, warning: undefined };
    const build = [stages[0], long, ...stages.slice(2)];
    const shots = shotsOf(build, design.name, units, write, PACES.play, measure);
    // The title, then one shot a step, however long the step's instructions are.
    expect(shots.map((s) => s.stage)).toEqual([build.length - 1, ...build.map((_, i) => i)]);
    expect(shots.every((s) => s.page === 0 && s.pages === 1)).toBe(true);
    const steps = shots.slice(1);
    expect(steps.slice(0, -1).map((s) => s.move + s.hold)).toEqual(steps.slice(0, -1).map(() => PLAY_STEP));
    expect(steps[steps.length - 1].move + steps[steps.length - 1].hold).toBe(PLAY_STEP + PACES.play.outro);
    // The first step has nothing to be animated from; the others play their animation inside their time.
    expect(steps.map((s) => s.move)).toEqual(steps.map((_, i) => (i ? PACES.play.move : 0)));
    expect(PACES.play.move).toBeLessThan(PLAY_STEP);
    // The long step shows as much as the panel holds, and the same words as the first page of the other paces.
    expect(steps[1].lines.reduce((n, l) => n + 1 + l.space, 0)).toBeLessThanOrEqual(roomFor(steps[1].title.length));
    expect(steps[1].lines).toEqual(shotsOf(build, design.name, units, write, PACES.read, measure).find((s) => s.stage === 1 && s.over)!.lines);
    expect(lengthOf(shots)).toBe(PACES.play.intro + build.length * PLAY_STEP + PACES.play.outro);
    expect(lengthOf(shots)).toBeLessThan(lengthOf(shotsOf(build, design.name, units, write, PACES.quick, measure)));
  });

  it('runs as long as its shots, longer read along than quick, and says a length the way a person does', () => {
    const quick = shotsOf(stages, design.name, units, write, PACES.quick, measure), read = shotsOf(stages, design.name, units, write, PACES.read, measure);
    expect(lengthOf(quick)).toBe(quick.reduce((ms, s) => ms + s.move + s.hold, 0));
    expect(lengthOf(read)).toBeGreaterThan(lengthOf(quick));
    // The checks' pace is a few seconds for the whole board.
    expect(lengthOf(shotsOf(stages, design.name, units, write, CHECK_PACE, measure))).toBeLessThan(6000);
    expect([clock(0), clock(44600), clock(60000), clock(200000), clock(3599600)]).toEqual(['0 s', '45 s', '1 min', '3 min 20 s', '60 min']);
  });

  it('records MP4 where the browser can, at a level that takes 1080p, and WebM where it cannot, and says when it can record nothing', () => {
    expect(movieType(() => true)).toMatchObject({ mime: 'video/mp4;codecs=avc1.640028', ext: 'mp4', says: 'MP4' });
    expect(movieType((m) => m.startsWith('video/webm'))).toMatchObject({ mime: 'video/webm;codecs=vp9', ext: 'webm', says: 'WebM' });
    expect(movieType((m) => m === 'video/webm')).toMatchObject({ ext: 'webm' });
    expect(movieType(() => false)).toBeNull();
    expect(MOVIE_TYPES.every((t) => t.mime.startsWith(`video/${t.ext}`))).toBe(true);
  });

  it('will not be made of a design with a step that cannot be built, and names that step', () => {
    expect(movieStop(stages)).toBeNull();
    const broken = stages.map((s, i) => (i === 2 ? { ...s, error: 'too thin' } : s));
    expect(movieStop(broken)).toBe(`Step 3, ${stages[2].title}, cannot be made as it is written. Put that right first: a movie would show a board that cannot be built.`);
  });
});
