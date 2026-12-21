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
});
