import { describe, expect, it } from 'vitest';
import { buildCutList, operationHints } from './cutlist';
import { finishOf } from './finish';
import { hintsFor } from './hints';
import { NO_INLAY, withArt, artFrom } from './inlay';
import { run } from './pipeline';
import { PRESETS } from './presets';
import { BUILTIN_SPECIES } from './species';
import { readSvg } from './svg';
import { DEFAULT_TOOLS, originFor, withPilot } from './tools';
import type { Design, Stage } from './types';

/** A preset's design, by its key. */
const preset = (key: string): Design => PRESETS.find((p) => p.key === key)!.make();
/** A stage's hints, joined, to look for words in. */
const said = (stage: Stage, stages: Stage[]) => hintsFor(stage, stages).join(' ');
/** A design with a square inlaid in it. */
const inlaid = (design: Design): Design => ({
  ...design,
  finish: { ...finishOf(design), inlay: withArt(NO_INLAY, artFrom(readSvg('<svg xmlns="http://www.w3.org/2000/svg" width="3in" height="3in" viewBox="0 0 3 3"><rect width="3" height="3"/></svg>'), 'square.svg', { length: 18, width: 12 }, BUILTIN_SPECIES, 'walnut', 'art-1')) },
});

describe('hints under the steps', () => {
  const edge = run(preset('single-edge-grain'));
  const end = run(preset('single-end-grain'));

  it('say of an edge-grain board\'s strips that the width is what cannot be put right, and of strips that are cross cut that both sizes show', () => {
    expect(said(edge[0], edge)).toContain('The width of a strip is the measurement that cannot be put right later');
    expect(said(edge[0], edge)).toContain('you just end up with a slightly thinner board');
    expect(said(end[0], end)).toContain('Both the width and the thickness of a strip show in the finished pattern');
    expect(said(end[0], end)).not.toContain('The thickness is not critical');
    // Either way, length to spare is worth having.
    for (const stages of [edge, end]) expect(said(stages[0], stages)).toContain('A little extra length on the strips costs nothing');
    // Slices that are turned on end are worth making all one width at the saw; a board with no such slices is told nothing of it.
    const cross = end.find((s) => s.title === 'Cross cut')!;
    expect(said(cross, end)).toContain('Set the fence to the width of the narrowest slice you really have');
    expect(said(cross, end)).toContain('saves time making the end-grain board flat');
    // A narrow cut at the fence is said to be one for a push block, and not for a short piece.
    expect(said(cross, end)).toContain('a short piece there is how kickback happens');
    expect(edge.some((s) => said(s, edge).includes('narrowest slice'))).toBe(false);
  });

  it('say what to watch at the clamps in a glue-up, and how to keep snipe or tear-out off a board being made flat', () => {
    const glue = edge.find((s) => s.title === 'Glue up')!;
    expect(hintsFor(glue, edge)).toHaveLength(3);
    expect(said(glue, edge)).toContain('Look at where the panel touches the clamps as you tighten them');
    expect(said(glue, edge)).toContain('the only way to get it flat is to make the board thinner');
    // A hint is not an instruction: a step that needs none, such as a trim, has none.
    expect(hintsFor(edge.find((s) => s.title === 'Trim')!, edge)).toEqual([]);
    // Long grain on top: runners along the edges take the planer's snipe. No trim is promised to: a trim takes less off than snipe reaches.
    const flats = (stages: Stage[]) => stages.filter((s) => s.title === 'Make flat');
    for (const f of flats(edge)) {
      expect(said(f, edge)).toContain('glued along each long edge with wood glue');
      expect(said(f, edge)).not.toContain('cut off with the ends');
      expect(said(f, edge)).not.toContain('End grain is dangerous');
      expect(said(f, edge)).toContain('Pencil scribbled across the face shows what the machine has reached');
    }
    expect(said(flats(edge)[0], edge)).toContain('A runner held by anything weaker than glue can come off inside the planer');
    // An end-grain board: its first panel is long grain and is told of snipe; its last is end grain, which a planer can throw.
    const [first, last] = [flats(end)[0], flats(end).slice(-1)[0]];
    expect(said(first, end)).toContain('Sacrificial runners take the snipe');
    // It is said as the danger it is, with the safe tools named first.
    expect(said(last, end)).toContain('End grain is dangerous in a planer');
    expect(said(last, end)).toContain('people have been hurt this way');
    expect(said(last, end)).toContain('A drum sander, or a router on a sled, is the safe way');
  });

  it('say how to hold the wood and the board for a Shaper Origin, at the steps of an inlay', () => {
    const stages = run(inlaid(preset('single-edge-grain')));
    const of = (title: RegExp) => said(stages.find((s) => title.test(s.title))!, stages);
    expect(of(/^Inlay: mill the wood/)).toContain('Many planers will not go thinner than 1/4″');
    expect(of(/^Inlay: rout the .* pieces$/)).toContain('An overlap between two strips of tape is a ridge');
    expect(of(/^Inlay: rout the .* pieces$/)).toContain('held by a skin of wood');
    // Where the first bit is fitted: a bit's real size is not its name, and the cut is what to measure.
    expect(of(/^Inlay: rout the .* pieces$/)).toContain('a shape cut from scrap and measured across its outside shows how far the bit is from its nominal size');
    // The step that attaches the board has the hints of holding it and of its tape. The first step that cuts the pockets places their file: it has the hint of that, ahead of its own.
    const attaches = /^Tape and scan the board$/, cutsFirst = /^Inlay: clear the large pockets$/;
    const board = of(attaches), pockets = of(cutsFirst);
    expect(board).toContain('A clamp on top of the board always ends up where the Origin needs to go');
    // First of all, before the board is touched: a test pocket in scrap, with the file the export writes for it, by name.
    expect(hintsFor(stages.find((s) => attaches.test(s.title))!, stages)[0]).toMatch(/^Unless you are very comfortable with the Origin, cut a test pocket in scrap before you touch the board\. Use "[^"]+ - test pockets\.svg" on the Origin: it is the same pockets alone\. With a new inlay the test pocket is also how you zero in on the right pocket offset, which changes with the bit, the wood and the shape\./);
    expect(board).toContain('Give the board a hard shove with the heel of your hand');
    expect(board).toContain('ShaperTape does not stick well to dusty wood');
    expect(hintsFor(stages.find((s) => attaches.test(s.title))!, stages)).toHaveLength(5);
    expect(hintsFor(stages.find((s) => cutsFirst.test(s.title))!, stages).map((h) => h.split(' ').slice(0, 4).join(' '))).toEqual(['The last moment a', 'A small ridge left', 'The Origin is meant']);
    expect(pockets).toContain('The last moment a wrong placing costs nothing is before the first cut.');
    expect(pockets).toContain('A small ridge left on the floor of a pocket holds the piece up out of it');
    expect(pockets).toContain('through a loss of power, and it can still come back with the drawing sitting somewhere else');
    // The cut after it goes on with the board as it lies: it has its own hint and none of those.
    expect(hintsFor(stages.find((s) => /^Inlay: rout the small pockets and every wall$/.test(s.title))!, stages)).toEqual(['A small ridge left on the floor of a pocket holds the piece up out of it, and you usually find it when the glue is already on. A fingertip run over the floor after each pass finds it while it is still easy to cut away.']);
    expect(of(/^Inlay: insert the inlay$/)).toContain('the answer is a figure between the two');
    // A pocket that has gone wrong is repaired, not thrown away with the board: the test pocket's hint says so, and fitting says how.
    expect(board).toContain('The same pocket in the board has to be repaired.');
    expect(board).not.toContain('costs the board');
    expect(of(/^Inlay: insert the inlay$/)).toContain('A pocket that has gone wrong is not the end of the board. The usual repair is an insert: a rectangle with rounded corners');
    // The step that inserts the inlay tries the pieces, cuts a tight pocket wider and glues them in: its hints are those of the fitting and then the one of the glue.
    const insert = stages.find((s) => s.title === 'Inlay: insert the inlay')!;
    expect(hintsFor(insert, stages).map((h) => h.split(' ').slice(0, 4).join(' '))).toEqual(['Too tight at one', 'A piece that will', 'A pocket that has', 'A hairline gap round']);
    expect(hintsFor(insert, stages)[3]).toContain('Fine sanding dust of the board\'s own wood, worked in with a little glue while the glue is wet');
    expect(hintsFor(stages.find((s) => s.title === 'Inlay: make the pieces flush')!, stages).join(' ')).not.toContain('hairline gap');
    // A fit step coarser than a thousandth is the shop's setting: the hint says what it costs and where it is changed, first of all. At a thousandth it is not there.
    expect(of(/^Inlay: insert the inlay$/)).not.toContain('"Fit step"');
    const coarse = run(inlaid(preset('single-edge-grain')), undefined, { ...originFor(DEFAULT_TOOLS), fitStep: 0.003 });
    expect(hintsFor(coarse.find((s) => s.title === 'Inlay: insert the inlay')!, coarse)[0]).toBe('A pocket cut wider 0.003 inch at a time is easy to take past the fit: by the third cut it is 0.018 inch wider across than its piece, a gap that shows as a glue line. At 0.001 inch a cut the fit is found and not passed. The size of the step is the shop\'s setting, not this board\'s: in Tools, under the Shaper Origin, "Fit step" set to 1 makes these steps count by 0.001 inch.');
    // Setting the grid from edges that are still square adds no hint.
    expect(board).not.toContain('Do this earlier');
    // On a Workstation no tape is laid and the board is fixed to its Shelf: of holding it, only the push is said.
    const table = run(inlaid(preset('single-edge-grain')), undefined, { ...originFor(DEFAULT_TOOLS), workstation: true });
    const onShelf = hintsFor(table.find((s) => s.title === 'Attach the board to the Workstation')!, table);
    expect(onShelf.map((h) => h.split(' ').slice(0, 4).join(' '))).toEqual(['Unless you are very', 'Give the board a']);
    expect(hintsFor(table.find((s) => cutsFirst.test(s.title))!, table).map((h) => h.split(' ').slice(0, 4).join(' '))).toEqual(['The last moment a', 'A small ridge left', 'The Origin is meant']);
  });

  it('say of a juice groove what suits the tool that cuts it: a router that must keep moving, or an Origin and a board that must not move', () => {
    const design = preset('single-edge-grain');
    const routed = run(design);
    const groove = routed.find((s) => s.finish === 'groove')!;
    expect(said(groove, routed)).toContain('Burn marks in a groove come from the bit standing still');
    expect(said(groove, routed)).toContain('A trial in scrap with the same set-up');
    const shop = { ...DEFAULT_TOOLS, tools: { ...DEFAULT_TOOLS.tools, shaperOrigin: { have: true, measure: 'metric' as const } }, jobs: { ...DEFAULT_TOOLS.jobs, groove: 'shaperOrigin' as const } };
    const cut = run(design, undefined, originFor(shop));
    const mine = cut.filter((s) => s.finish === 'groove');
    expect(mine.length).toBeGreaterThan(1);
    expect(mine.some((s) => said(s, cut).includes('Burn marks'))).toBe(false);
    expect(said(mine.find((s) => s.title === 'Tape and scan the board')!, cut)).toContain('A board held from its sides or from below');
    // A groove's own step that attaches the board says nothing of an inlay's test pocket.
    expect(said(mine.find((s) => s.title === 'Tape and scan the board')!, cut)).not.toContain('test pocket');
    expect(said(mine.find((s) => s.screens)!, cut)).toContain('A trial in scrap with the same set-up');
  });
  it('say of a juice groove cut by BenchPilot what to change when the trial in scrap comes out scorched, and say it of no groove cut by hand', () => {
    const design = preset('single-edge-grain');
    const hand = { ...DEFAULT_TOOLS, tools: { ...DEFAULT_TOOLS.tools, shaperOrigin: { have: true, measure: 'metric' as const } }, jobs: { ...DEFAULT_TOOLS.jobs, groove: 'shaperOrigin' as const } };
    const shop = withPilot(hand, true, true);
    const piloted = run(design, undefined, originFor(shop)), byHand = run(design, undefined, originFor(hand));
    const cut = piloted.find((s) => s.title === 'Juice groove: cut the groove with BenchPilot')!;
    expect(said(cut, piloted)).toContain('If the trial comes out scorched, turn the spindle speed down a step');
    expect(said(cut, piloted)).toContain('turn the feed up at the knob on the side of BenchPilot');
    expect(said(cut, piloted)).toContain('A trial in scrap with the same set-up');
    // No other step of the groove says it, and a groove the Origin cuts by hand has no knob to turn.
    expect(piloted.filter((s) => said(s, piloted).includes('scorched')).map((s) => s.title)).toEqual([cut.title]);
    expect(byHand.some((s) => said(s, byHand).includes('scorched'))).toBe(false);
  });

  it('are written for a bench, one for every operation of the cut list, and change nothing in the steps themselves', () => {
    for (const p of PRESETS) {
      const design = inlaid(p.make());
      const stages = run(design);
      const all = stages.flatMap((s) => hintsFor(s, stages));
      // Words that mean nothing at a bench are not used, and each hint is a whole sentence.
      for (const h of all) {
        expect(h).not.toMatch(/\b(front|rear)\b|\bthe back\b/);
        expect(h).toMatch(/^[A-Z].*\.$/);
      }
      // In step with the operations the instructions list, so each hint lands under its own step.
      const lists = operationHints(stages);
      const operations = buildCutList(stages, design).operations;
      expect(lists).toHaveLength(operations.length);
      const titled = stages.filter((s) => s.summary || s.error || s.warning);
      titled.forEach((s, i) => expect(lists[i]).toEqual(hintsFor(s, stages)));
      // No hint is an order to do a thing: that is the step's work. None opens by telling the reader to cut, clamp, rout, hold or set something.
      for (const h of all) expect(h).not.toMatch(/^(Rip|Cut|Clamp|Rout|Hold|Put|Take|Lay|Press|Scribble|Brush|Sand|Fix|Keep|Leave|Use) /);
      // Every board has hints on its strips, its glue-up and its sanding at the least.
      expect(lists.filter((l) => l.length).length).toBeGreaterThanOrEqual(3);
    }
    // The stages are as they were: a hint is beside a step, not in it.
    expect(JSON.stringify(run(preset('single-edge-grain')))).not.toContain('Sacrificial runners take the snipe');
  });
});
