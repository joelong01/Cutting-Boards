import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { finishOf } from './finish';
import { inlayAsBuilt } from './inlay';
import { run } from './pipeline';
import { shaperFiles } from './shaper';
import { speciesById, BUILTIN_SPECIES } from './species';
import { validateDesign } from './storage';
import { BEST_SHAPER } from './tools';

/** A file of the horse board as it was exported for the cut, with one kind of line ending whatever the checkout made of it. */
const kept = (name: string) => readFileSync(new URL(`./fixtures/horse/${name}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');

/**
 * A board that has been cut. Its inlay's pieces were routed from these files, so the pockets
 * still to be cut in the board must come out of the same design exactly as they did then: a
 * change here that moves a line by a hair makes pockets the pieces no longer fit. A change that
 * is meant to alter what an inlay's files hold has to say so by replacing the files kept here.
 *
 * The file of test pockets was replaced once, at the owner's word: a trial in scrap is cut half
 * as deep as the board's pocket, since it is there to find the offset and not the depth. Its
 * outline is the pocket's own, to the character, which the second test holds it to.
 */
describe('the horse board, whose pieces are already cut', () => {
  it('still exports the same files for the Shaper Origin, byte for byte: the pockets, the test pockets, the pieces and their list', () => {
    const saved = JSON.parse(kept('horse.board'));
    const design = validateDesign(saved.design ?? saved)!;
    const at = run(design).find((s) => s.finish === 'inlay')!;
    const files = shaperFiles(inlayAsBuilt(finishOf(design).inlay, design.built?.inlay), [at.size[0], at.size[2]], BEST_SHAPER, (id) => speciesById(BUILTIN_SPECIES, id).name, 'horse');
    expect(files.map((f) => f.name)).toEqual(['horse - pockets.svg', 'horse - test pockets.svg', 'horse - Yellowheart pieces.svg', 'horse - inlay pieces.csv']);
    for (const f of files) expect(f.text.replace(/\r\n/g, '\n'), f.name).toBe(kept(f.name));
  });

  it('keeps a file of test pockets that is the pocket\'s own outline, half as deep: 2.892 mm where the board\'s pocket is 5.784 mm', () => {
    /** The outline a file cuts, and how deep. */
    const cut = (name: string) => /<path d="([^"]+)"[^>]*shaper:cutDepth="([^"]+)" id="art-2\/horse"/.exec(kept(name))!.slice(1);
    const [pocket, deep] = cut('horse - pockets.svg'), [trial, half] = cut('horse - test pockets.svg');
    expect([deep, half]).toEqual(['5.784mm', '2.892mm']);
    /**
     * An outline's shape, wherever it lies: how far every point of it is from its first, in millimetres. `turn` is -1 for an outline drawn
     * half a turn round, as the board's pocket is, the horse being cut with the board turned end for end; the scrap is not turned.
     */
    const shape = (d: string, turn = 1) => {
      const pts = [...d.matchAll(/(-?[\d.]+) (-?[\d.]+)/g)].map((m) => [Number(m[1]), Number(m[2])]);
      return pts.flatMap((p) => p.map((v, i) => turn * (v - pts[0][i])));
    };
    const mine = shape(trial), boards = shape(pocket, -1);
    expect(mine.length).toBeGreaterThan(200);
    expect(mine).toHaveLength(boards.length);
    // Each file writes its numbers to a thousandth of a millimetre, so two points of one shape can differ by that much and no more.
    expect(Math.max(...mine.map((v, i) => Math.abs(v - boards[i])))).toBeLessThan(0.0025);
  });
});
