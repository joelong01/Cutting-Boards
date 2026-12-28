import { describe, expect, it } from 'vitest';
import { QUARTERS, USUAL_LENGTH, boardFrom, buyLines, lumberFor, lumberSizes, buyRows, buyWords, squareFrom } from './buylist';
import { buildCutList, type CutLine, type CutList } from './cutlist';
import { layupOf, withLayup } from './design';
import { withAutoFit } from './fit';
import { withGrain } from './grain';
import { run } from './pipeline';
import { PRESETS, catalog } from './presets';
import { BUILTIN_SPECIES, speciesById } from './species';
import type { Design } from './types';

/** A wood's name, as the app shows it. */
const names = (id: string) => speciesById(BUILTIN_SPECIES, id).name;
/** The cut list of a design. */
const listOf = (d: Design) => buildCutList(run(d, names), d);
/** The usual milling allowance. */
const ALLOWANCE = { thickness: 0.125, width: 0.125, length: 1 };
/** A line of a cut list for pieces milled to these sizes, with the usual allowance. */
const milled = (species: string, count: number, thickness: number, width: number, length: number, use = 'the panel'): CutLine =>
  ({ species, count, thickness, width, length, use, rough: { thickness: thickness + 0.125, width: width + 0.125, length: length + 1 }, ripped: false });
/** A cut list of these lines. */
const list = (...lines: CutLine[]) => ({ lines, allowance: ALLOWANCE }) as CutList;

/** Every thickness of lumber sold, each milling to 1/8 under its rough thickness. */
const USUAL = lumberSizes(undefined, 0.125);

describe('the buy list', () => {
  it('a walnut brick board of 3 1/2 inch strips from 8/4: lumber at least 7 1/2 inches wide gives two side by side, worked by hand', () => {
    // Strips milled 1 3/4 thick and 3 1/2 wide are cut 1 7/8 by 3 5/8: 8/4 lumber, and two strips,
    // the kerf between them and 1/8 to straighten the first edge is 3 5/8 + 1/8 + 3 5/8 + 1/8 = 7 1/2.
    const brick = PRESETS.find((p) => p.key === 'brick')!.make();
    const first = brick.steps[0] as { strips: { id: string }[]; length: number };
    const d: Design = { ...withLayup(brick, { thickness: 1.75, repeat: 4, scale: undefined, along: undefined, strips: [{ id: first.strips[0].id, species: 'walnut', width: 3.5 }] }), autoFit: false };
    const [line] = buyLines(listOf(d), 0.125);
    expect(line).toMatchObject({ species: 'walnut', quarters: 8, how: 'milled', count: 4, rip: 3.625 });
    // Three side by side would take two rows like two side by side, and buy two strips nobody wants: it is not offered.
    expect(line.options.map((o) => [o.across, o.lengths, o.spare, o.width])).toEqual([[1, 4, 0, 3.75], [2, 2, 0, 7.5], [4, 1, 0, 15]]);
    // Four strips two side by side is two lengths and one cross cut.
    const each = first.length + 1;
    const [row] = buyRows(listOf(d), 0.125);
    expect(row).toMatchObject({ species: 'walnut', quarters: 8, width: 7.5 });
    expect(row.length).toBeCloseTo(2 * each + 0.125, 9);
    // Board feet are of the lumber asked for: 2 inches thick, 7 1/2 wide.
    expect(row.boardFeet).toBeCloseTo((2 * 7.5 * row.length) / 144, 9);
    // 15 inches for all four in a row is wider than lumber usually comes, so it is not suggested.
    expect(row.wider).toBeUndefined();
    expect(buyWords(row)).toEqual({ lumber: '8/4', parts: [{ use: line.use, text: 'four pieces ripped at 3 5/8″, two side by side.' }], more: '' });
  });

  it('offers only the narrowest width for each number of rows, says what room is left in the last row, and asks for the narrowest of at least 6 inches: worked by hand', () => {
    // Eleven strips ripped at 1 1/4, a 1/8 kerf, 1/8 to straighten an edge: n side by side is 1 3/8 n wide.
    // Rows: 11, 6, 4, 3, 2 (six side by side, one place spare), 1. Five side by side takes three rows like four, so it is left out.
    const cuts = list(milled('maple', 11, 1, 1.125, 20));
    expect(buyLines(cuts, 0.125)[0].options.map((o) => [o.across, o.lengths, o.spare])).toEqual([[1, 11, 0], [2, 6, 1], [3, 4, 1], [4, 3, 1], [6, 2, 1], [11, 1, 0]]);
    const [row] = buyRows(cuts, 0.125);
    expect(row).toMatchObject({ quarters: 5, width: 8.25, length: 42.125 });
    expect(buyWords(row)).toEqual({ lumber: '5/4', parts: [{ use: 'the panel', text: 'eleven pieces ripped at 1 1/4″, six side by side, with room for one more.' }], more: '' });
  });

  it('every size of piece from one wood at one thickness of lumber is cut from one board, one after another along it: worked by hand', () => {
    // Eleven strips as above, and four ripped at 2 and cut 13 long, both from 5/4 maple; and one walnut strip, a board of its own.
    // At 8 1/4 wide the eleven take two rows of 21 (42 1/8) and the four, four side by side being 8 1/2, take two rows of 13 (26 1/8):
    // 42 1/8 + 1/8 + 26 1/8 = 68 3/8. At 8 1/2 the four fit in one row, which is less length; so does 11 3/8, not asked for first.
    const cuts = list(milled('maple', 11, 1, 1.125, 20, 'the panel'), milled('walnut', 1, 1, 1.5, 20, 'a stripe'), milled('maple', 4, 1, 1.875, 12, 'the feet'));
    const rows = buyRows(cuts, 0.125);
    expect(rows.map((r) => [r.species, r.quarters, r.parts.length])).toEqual([['maple', 5, 2], ['walnut', 5, 1]]);
    expect(rows[0]).toMatchObject({ width: 8.25, length: 68.375, wider: { width: 8.5, length: 55.25 } });
    expect(rows[0].boardFeet).toBeCloseTo((1.25 * 8.25 * 68.375) / 144, 9);
    expect(buyWords(rows[0])).toEqual({
      lumber: '5/4',
      parts: [
        { use: 'the panel', text: 'eleven pieces ripped at 1 1/4″, six side by side, with room for one more, from 42 1/8″ of the length.' },
        { use: 'the feet', text: 'four pieces ripped at 2″, two side by side, from 26 1/8″ of the length.' },
      ],
      more: 'A board 8 1/2″ wide needs only 55 1/4″ of length.',
    });
    // The pieces of different thickness of lumber are not put together.
    expect(buyRows(list(milled('maple', 2, 1, 2, 20), milled('maple', 2, 1.75, 2, 20)), 0.125).map((r) => r.quarters)).toEqual([5, 8]);
  });

  it('asks for a wider board before a longer one than 8 feet, and says so when no usual width is short enough', () => {
    // Forty strips ripped at 1 1/4 and cut 31 long: 6 7/8 wide is eight rows, over 20 feet; 12 3/8 would be five; the widest usual width, 11, is five rows too.
    const [row] = buyRows(list(milled('maple', 40, 1, 1.125, 30)), 0.125);
    expect(row.width).toBeLessThanOrEqual(12);
    expect(row.width).toBeGreaterThan(8);
    expect(row.length).toBeGreaterThan(USUAL_LENGTH);
    expect(buyWords(row).more).toMatch(/^That is longer than most boards come: buy it as several, each a whole number of rows long\./);
    // Twelve such strips: five side by side takes three rows like four, so the narrowest usual width is six side by side, 8 1/4, in two rows: 62 1/8.
    const [short] = buyRows(list(milled('maple', 12, 1, 1.125, 30)), 0.125);
    expect([short.width, short.length]).toEqual([8.25, 62.125]);
    expect(buyWords(short).more).not.toMatch(/longer than most/);
    // At every size the app offers, a board is no longer than 8 feet unless it is as wide as is asked for.
    for (const size of [{ length: 16, width: 12, thickness: 1.5 }, { length: 24, width: 18, thickness: 2 }]) {
      for (const o of catalog(size)) {
        const d = o.make();
        for (const r of buyRows(listOf(d), 0.125)) {
          if (r.length > USUAL_LENGTH + 1e-9) expect(r.wider, `${o.key} ${r.species}`).toBeUndefined();
        }
      }
    }
  });

  it('the strips of the first glue-up are bought at the starting thickness: an edge-grain chess board 2 thick wants lumber that holds its wood, not thinner lumber stood on edge', () => {
    const made = catalog({ length: 12, width: 12, thickness: 2 }).find((o) => o.key === 'chess')!.make();
    const edge = withGrain(made, 'edge')!;
    const thick = layupOf(edge).thickness;
    expect(thick).toBeGreaterThan(layupOf(edge).strips[0].width);
    const lines = buyLines(listOf(edge), 0.125);
    expect(lines).toHaveLength(2);
    for (const l of lines) {
      // The lumber holds the starting thickness and the planing allowance; the strips are ripped a square wide and the allowance.
      expect(l.quarters, l.species).toBe(QUARTERS.find((q) => q / 4 >= thick + 0.125 - 1e-9));
      expect(l.quarters, l.species).toBeGreaterThanOrEqual(10);
      expect(l.rip, l.species).toBeCloseTo(layupOf(edge).strips[0].width + 0.125, 9);
    }
    // Wood 1 3/4 thick and its 1/8 is 8/4.
    expect(buyLines(listOf(withLayup(edge, { thickness: 1.75 })), 0.125).map((l) => l.quarters)).toEqual([8, 8]);
  });

  it('says which lumber a board lying flat starts from and the thickest board the next thinner lumber makes: 8/4 makes 1 3/4, worked by hand', () => {
    // Wood 2 thick finishing 1 7/8 (two flattenings of 1/16): 2 and 1/8 to plane is 10/4. From 8/4: 2 less 1/8 less 1/8 is 1 3/4.
    expect(lumberFor(2, 1.875, USUAL, 0.0625)).toEqual({ quarters: 10, thinner: { quarters: 8, finishes: 1.75 } });
    // Asked for 1 3/4, the wood is 1 7/8 and that is 8/4; 6/4 would make 1 1/4.
    expect(lumberFor(1.875, 1.75, USUAL, 0.0625)).toEqual({ quarters: 8, thinner: { quarters: 6, finishes: 1.25 } });
    // The thinnest lumber has nothing under it, and wood thicker than is sold is told what 16/4 makes.
    expect(lumberFor(0.75, 0.625, USUAL, 0.0625)).toEqual({ quarters: 4 });
    expect(lumberFor(5, 4.875, USUAL, 0.0625)).toEqual({ quarters: 0, thinner: { quarters: 16, finishes: 3.75 } });
    // It agrees with the buy list: the chess board asked to finish at what 8/4 makes is bought as 8/4.
    const made = withGrain(catalog({ length: 12, width: 12, thickness: 2 }).find((o) => o.key === 'chess')!.make(), 'edge')!;
    const size = run(made, names).at(-1)!.size[1];
    const from = lumberFor(layupOf(made).thickness, size, USUAL, 0);
    expect(from.quarters).toBe(buyLines(listOf(made), 0.125)[0].quarters);
    const asked = withAutoFit(made, { ...made, target: { ...made.target, thickness: from.thinner!.finishes } });
    expect(buyLines(listOf(asked), 0.125).filter((l) => l.use.startsWith('First glue-up')).map((l) => l.quarters)).toEqual([from.thinner!.quarters, from.thinner!.quarters]);
  });

  it('wood thicker than any lumber ticked is made of strips turned on edge: each is ripped as wide as the wood is thick from lumber that mills to its width', () => {
    // Only 4/4 and 8/4 are bought, milling to 7/8 and 1 7/8. A strip 1 1/2 wide in wood 2 thick: nothing mills to 2, but 8/4 mills to 1 1/2.
    const mine = lumberSizes({ lumber: [5, 6, 10, 12, 16].map((quarters) => ({ quarters, use: false, milled: quarters / 4 - 0.125 })) }, 0.125);
    expect(mine.filter((l) => l.use).map((l) => [l.quarters, l.milled])).toEqual([[4, 0.875], [8, 1.875]]);
    /** A strip of the first glue-up this wide, in wood 2 thick: the cut list names its smaller side its thickness. */
    const strip = (species: string, count: number, width: number): CutLine => ({ ...milled(species, count, width, 2, 18.5, 'First glue-up: runs the length of the panel'), wood: 2 });
    const [walnut, thin] = buyLines(list(strip('walnut', 7, 1.5), strip('maple', 1, 0.75)), 0.125, mine);
    // Ripped at the wood's 2 and 1/8 to mill, from 8/4; the strip 3/4 wide comes from 4/4 the same way.
    expect([walnut.how, walnut.quarters, walnut.rip, walnut.thin]).toEqual(['turned', 8, 2.125, 1.5]);
    expect([thin.how, thin.quarters, thin.rip]).toEqual(['turned', 4, 2.125]);
    expect(buyWords(buyRows(list(strip('walnut', 7, 1.5)), 0.125, mine)[0])).toMatchObject({ lumber: '8/4', parts: [{ text: expect.stringMatching(/^seven pieces ripped at 2 1\/8″ and turned on edge, then milled 1 1\/2″ wide/) }] });
    // With lumber that mills to 2 the strips are ripped at their width from it, as they always were.
    expect(buyLines(list(strip('walnut', 7, 1.5)), 0.125, USUAL)[0]).toMatchObject({ how: 'milled', quarters: 10, rip: 1.625 });
    // A strip wider than any lumber mills to, in wood thicker still, is not made either way.
    expect(buyLines(list({ ...milled('walnut', 1, 2.25, 3, 18.5), wood: 3 }), 0.125, mine)[0]).toMatchObject({ how: 'milled', quarters: 0 });
    // The Target board tile says the same: the thinnest lumber that mills to the widest strip, and no thinner board to settle for.
    expect(lumberFor(2, 1.875, mine, 0.0625, 1.5)).toEqual({ quarters: 8, turned: true });
    expect(lumberFor(2, 1.875, mine, 0.0625, 0.75)).toEqual({ quarters: 4, turned: true });
    // A strip as wide as the wood is thick gains nothing by turning, and lumber that mills to the wood is used flat.
    expect(lumberFor(2, 1.875, mine, 0.0625, 2)).toEqual({ quarters: 0, thinner: { quarters: 8, finishes: 1.75 } });
    expect(lumberFor(2, 1.875, USUAL, 0.0625, 1.5)).toEqual({ quarters: 10, thinner: { quarters: 8, finishes: 1.75 } });
  });

  it('the Starting wood tile says which lumber is bought and what each mills to: the buy list uses only that, a board too thick for it is said so, and wood that mills thicker makes a thicker board', () => {
    // Unset, every thickness is bought and mills to 1/8 under.
    expect(USUAL.map((l) => [l.quarters, l.use, l.milled])).toEqual([[4, true, 0.875], [5, true, 1.125], [6, true, 1.375], [8, true, 1.875], [10, true, 2.375], [12, true, 2.875], [16, true, 3.875]]);
    // Only 4/4 and 8/4 ticked, and this shop's 8/4 mills to 2: a size not mentioned stays as usual, a milled thickness that is no size is ignored.
    const mine = lumberSizes({ lumber: [{ quarters: 5, use: false, milled: 1.125 }, { quarters: 6, use: false, milled: 1.375 }, { quarters: 8, use: true, milled: 2 }, { quarters: 10, use: false, milled: 0 }, { quarters: 12, use: false, milled: 2.875 }, { quarters: 16, use: false, milled: 3.875 }] }, 0.125);
    expect(mine.filter((l) => l.use).map((l) => [l.quarters, l.milled])).toEqual([[4, 0.875], [8, 2]]);
    expect(mine.find((l) => l.quarters === 10)).toEqual({ quarters: 10, use: false, milled: 2.375 });
    // Wood 2 thick finishing 1 7/8 now comes from 8/4, where it took 10/4; and 8/4 makes up to 1 7/8.
    expect(lumberFor(2, 1.875, mine, 0.0625)).toEqual({ quarters: 8, thinner: { quarters: 4, finishes: 0.75 } });
    expect(boardFrom(2, 2, 1.875, 0.0625)).toBe(1.875);
    expect(boardFrom(1.875, 2, 1.875, 0.0625)).toBe(1.75);
    // Wood 2 1/4 thick is more than any of it mills to: no lumber, and the most the thickest makes.
    expect(lumberFor(2.25, 2.125, mine, 0.0625)).toEqual({ quarters: 0, thinner: { quarters: 8, finishes: 1.875 } });
    // The buy list: a piece 1 thick skips the 5/4 that is not bought and comes from 8/4; one 2 1/4 thick is thicker than 8/4 mills to.
    const rows = buyRows(list(milled('maple', 2, 1, 2, 20), milled('walnut', 2, 2.25, 3, 20)), 0.125, mine);
    expect(rows.map((r) => [r.species, r.quarters, r.most])).toEqual([['maple', 8, 8], ['walnut', 0, 8]]);
    expect(buyWords(rows[1]).lumber).toBe('thicker than 8/4 mills to, the thickest lumber ticked under Starting wood');
    // With nothing ticked there is nothing to buy it as.
    const none = buyRows(list(milled('maple', 2, 1, 2, 20)), 0.125, USUAL.map((l) => ({ ...l, use: false })));
    expect(buyWords(none[0]).lumber).toBe('no lumber is ticked under Starting wood');
  });

  it('what the review found: the thinnest lumber sold is asked for even where a thicker one mills thinner, a kerf that is no size counts as none, and a thin piece nothing is bought for is still a thin piece', () => {
    // This 5/4 mills to less than 4/4 does: a piece 3/4 thick still comes from 4/4, and 4/4 is what mills thickest of the two.
    const odd = USUAL.map((l) => (l.quarters === 5 ? { ...l, milled: 0.8 } : { ...l, use: l.quarters <= 5 }));
    expect(buyLines(list(milled('maple', 2, 0.75, 2, 20)), 0.125, odd)[0]).toMatchObject({ quarters: 4, most: 4 });
    expect(lumberFor(0.75, 0.625, odd, 0.0625)).toEqual({ quarters: 4 });
    // Wood 0.85 thick: 4/4 holds it, and the 5/4 that mills to 0.8 is the lumber under it.
    expect(lumberFor(0.85, 0.725, odd, 0)).toMatchObject({ quarters: 4, thinner: { quarters: 5 } });
    // A milled thickness that is not a number is not used.
    expect(lumberSizes({ lumber: [{ quarters: 4, use: true, milled: '0.875' as unknown as number }] }, 0.125)[0].milled).toBe(0.875);
    // A kerf from a damaged file: the list is still made, with a board for the piece.
    for (const kerf of [NaN, -1, Infinity, 'wide' as unknown as number]) {
      const rows = buyRows(list(milled('maple', 3, 1, 2, 20)), kerf);
      expect(rows).toHaveLength(1);
      expect(rows[0].width).toBeGreaterThan(2);
    }
    // One piece resawn from each strip is said so, and with no lumber ticked a thin piece is not counted as wood as thick as it is wide.
    const thin: CutLine = { species: 'cherry', count: 8, thickness: 0.3125, width: 3.25, length: 12, use: 'faces', rough: { thickness: 0.3125, width: 3.375, length: 13 }, ripped: true };
    expect(buyWords(buyRows(list(thin), 0.125, USUAL.map((l) => ({ ...l, use: l.quarters === 4, milled: 0.5 })))[0]).parts[0].text).toMatch(/^eight pieces 5\/16″ thick, resawn one from each of eight strips ripped at 3 3\/8″, /);
    expect(buyLines(list(thin), 0.125, USUAL.map((l) => ({ ...l, use: false })))[0].thick).toBeLessThan(1);
  });

  it('takes the thinnest lumber that holds a piece and its milling allowance', () => {
    // The grid's maple strips are milled 1 inch by 1 1/8: cut 1 1/8 thick, which 4/4 does not hold and 5/4 does.
    const grid = PRESETS.find((p) => p.key === 'maple-purpleheart')!.make();
    expect(buyRows(listOf(grid), 0.125).find((r) => r.species === 'maple')!.quarters).toBe(5);
  });

  it('a line too thin to mill is ripped off the edge of a board planed to its other side: lumber for that and the planing, its own thickness and a kerf of the width each, and an inch left to hold', () => {
    const grid = PRESETS.find((p) => p.key === 'maple-purpleheart')!.make();
    const cuts = listOf(grid);
    const line = buyLines(cuts, 0.125).find((l) => l.species === 'purpleheart' && l.use.startsWith('First glue-up'))!;
    // 1/8 thick by 1 1/8: the board is planed to 1 1/8 from 5/4, and each line is 1/8 of its width.
    expect(line).toMatchObject({ how: 'edge', quarters: 5, rip: 0.125, thin: 0.125, planed: 1.125 });
    // Two lines: 1/8 to straighten the edge, a line, a kerf, a line, a kerf, and the inch that is held.
    expect(line.options.find((o) => o.across === 2)!.width).toBeCloseTo(0.125 + 0.125 + 0.125 + 0.125 + 0.125 + 1, 9);
    const row = buyRows(cuts, 0.125).find((r) => r.parts.some((p) => p.line.use === line.use && p.line.species === 'purpleheart'))!;
    expect(buyWords(row).parts.map((p) => p.text).join(' ')).toContain('lines 1/8″ thick, ripped off the edge of a board planed to 1 1/8″');
    // The lumber allows for planing by the thickness allowance, not the width one: with 1/4 of thickness, 1 1/8 needs 6/4.
    const more = buyLines({ ...cuts, allowance: { ...cuts.allowance, thickness: 0.25 } }, 0.125).find((l) => l.species === 'purpleheart' && l.use.startsWith('First glue-up'))!;
    expect(more.quarters).toBe(6);
  });

  it('a thin piece too wide to rip off an edge is resawn from the face of 4/4 lumber, several to a strip, and the count that makes is said truly', () => {
    // Eight pieces 3/16 thick and 3 1/4 wide. 4/4 planed on one face is 7/8: three of 3/16 and two kerfs is 13/16, so three to a strip,
    // three strips, nine pieces: one to spare.
    const thin: CutLine = { species: 'cherry', count: 8, thickness: 0.1875, width: 3.25, length: 12, use: 'faces', rough: { thickness: 0.1875, width: 3.375, length: 13 }, ripped: true };
    const [line] = buyLines(list(thin), 0.125);
    expect(line).toMatchObject({ how: 'resawn', quarters: 4, per: 3, strips: 3, rip: 3.375 });
    const [row] = buyRows(list(thin), 0.125);
    expect(buyWords(row).parts[0].text).toBe('eight pieces 3/16″ thick, resawn three to a strip from three strips ripped at 3 3/8″, which makes one more than is wanted, two side by side, with room for one more.');
    // Nine of them is three strips with none to spare.
    expect(buyWords(buyRows(list({ ...thin, count: 9 }), 0.125)[0]).parts[0].text).toMatch(/^nine pieces 3\/16″ thick, resawn three to a strip from three strips ripped at 3 3\/8″, /);
    // With so much allowed for planing that 4/4 holds none, thicker lumber is asked for, not a piece that does not fit.
    const [thick] = buyLines({ lines: [thin], allowance: { ...ALLOWANCE, thickness: 0.875 } } as CutList, 0.125);
    expect([thick.quarters, thick.per]).toEqual([5, 1]);
    // The basket weave's faces come out this way, and never from lumber thicker than 8/4.
    const weave = PRESETS.find((p) => p.key === 'basket-weave')!.make();
    const sawn = buyLines(listOf(weave), 0.125).filter((l) => l.how === 'resawn');
    expect(sawn.length).toBeGreaterThan(0);
    expect(sawn.every((l) => l.quarters > 0 && l.quarters <= 8)).toBe(true);
  });

  it('one piece is said as one piece, a piece thicker than lumber is sold is said so, and a line that asks for nothing or is a spacer is left out', () => {
    const one = milled('maple', 1, 1.25, 10.25, 14, 'a board');
    const rows = buyRows(list(one, { ...one, count: 0 }, { ...one, spacer: true }, { ...one, thickness: 4.5, rough: { ...one.rough, thickness: 4.625 } }), 0.125);
    expect(rows).toHaveLength(2);
    expect(rows[0].parts).toHaveLength(1);
    expect(buyWords(rows[0])).toEqual({ lumber: '6/4', parts: [{ use: 'a board', text: 'one piece ripped at 10 3/8″.' }], more: '' });
    expect(rows[1].quarters).toBe(0);
    expect(buyWords(rows[1]).lumber).toBe('thicker than 16/4, which is not sold as lumber and has to be glued up');
    // The double border's poplar spacers are scrap: no poplar is bought for them.
    const double = catalog({ length: 16, width: 12, thickness: 1.5 }).find((o) => o.key === 'double')!.make();
    const cuts = listOf(double);
    expect(cuts.lines.some((l) => l.spacer)).toBe(true);
    expect(buyLines(cuts, 0.125).length).toBe(cuts.lines.filter((l) => !l.spacer).length);
  });

  it('every design: each size of piece is on one board, no board has two rows where one would do, and no wood at a thickness is listed twice', () => {
    for (const p of PRESETS) {
      const d = p.make();
      const cuts = listOf(d);
      const lines = buyLines(cuts, 0.125), rows = buyRows(cuts, 0.125);
      expect(lines.length, p.key).toBe(cuts.lines.filter((l) => !l.spacer).length);
      expect(rows.reduce((n, r) => n + r.parts.length, 0), p.key).toBe(lines.length);
      expect(new Set(rows.map((r) => `${r.species} ${r.quarters}`)).size, p.key).toBe(rows.length);
      for (const l of lines) {
        expect(l.options.length, p.key).toBeGreaterThan(0);
        expect(l.strips * l.per, p.key).toBeGreaterThanOrEqual(l.count);
        expect(l.strips * l.per - l.count, p.key).toBeLessThan(l.per);
        for (const o of l.options) {
          expect(o.spare, p.key).toBeLessThan(o.across);
          expect(o.across * o.lengths - o.spare, p.key).toBe(l.strips);
        }
        // A thin piece is never sent to lumber thicker than 8/4.
        if (l.how !== 'milled') expect(l.quarters, p.key).toBeLessThanOrEqual(8);
      }
      for (const r of rows) {
        for (const part of r.parts) expect(part.option.width, p.key).toBeLessThanOrEqual(r.width + 1e-9);
        expect(r.length, p.key).toBeGreaterThanOrEqual(r.parts.reduce((sum, part) => sum + part.option.length, 0) - 1e-9);
        expect(buyWords(r).parts.every((part) => part.text.endsWith('.')), p.key).toBe(true);
      }
    }
  });
});

describe('the largest square an end-grain chess board gets from the lumber bought', () => {
  it('is the square now, moved by how much thicker or thinner the thickest ticked lumber mills than the wood asked for, rounded down', () => {
    const sizes = lumberSizes({}, 0.125);
    const upTo = (quarters: number) => sizes.map((l) => ({ ...l, use: l.quarters <= quarters }));
    // 1 1/2 squares from wood 1 5/8 thick (1/8 flattened off). 8/4 mills to 1 7/8: squares up to 1 3/4.
    expect(squareFrom(1.5, 1.625, upTo(8), 0.0625)).toEqual({ quarters: 8, size: 1.75, over: false });
    // 2 inch squares want wood 2 1/8 thick: more than 8/4 gives, and said so.
    expect(squareFrom(2, 2.125, upTo(8), 0.0625)).toEqual({ quarters: 8, size: 1.75, over: true });
    // With 16/4 ticked the same squares fit.
    expect(squareFrom(2, 2.125, upTo(16), 0.0625)).toEqual({ quarters: 16, size: 3.75, over: false });
    // Rounded down to the step, and exact with none.
    expect(squareFrom(1.5, 1.6, upTo(8), 0.25)!.size).toBe(1.75);
    expect(squareFrom(1.5, 1.6, upTo(8), 0)!.size).toBeCloseTo(1.775, 9);
    // Nothing ticked, nothing to say.
    expect(squareFrom(1.5, 1.625, sizes.map((l) => ({ ...l, use: false })), 0.0625)).toBeNull();
  });
});
