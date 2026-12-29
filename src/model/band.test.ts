import { describe, expect, it } from 'vitest';
import { layupOf } from './design';
import { artBox } from './inlay';
import { run } from './pipeline';
import { BAND_WOODS, bandBoard, catalog, offerOf } from './presets';
import { readSvg } from './svg';

/** A drawing `w` by `h` inches with one closed outline in it, as read from a file. */
const drawn = (w: number, h: number) => ({ name: 'frog.svg', drawing: readSvg(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}in" height="${h}in" viewBox="0 0 ${w} ${h}"><rect width="${w}" height="${h}"/></svg>`) });
const TARGET = { length: 16.5, width: 12, thickness: 1.75 };
const WOODS = { main: 'purpleheart', big: 'maple', small: 'walnut' };

describe('an accent band board', () => {
  it('is strips of the main wood, all one width, with a wide strip between two thin lines one strip in from edge A', () => {
    const strips = layupOf(bandBoard({ ...WOODS, target: TARGET })).strips;
    expect(strips.map((s) => `${s.species} ${s.width}`)).toEqual([
      'purpleheart 1.5', 'walnut 0.25', 'maple 1', 'walnut 0.25',
      'purpleheart 1.5', 'purpleheart 1.5', 'purpleheart 1.5', 'purpleheart 1.5', 'purpleheart 1.5', 'purpleheart 1.5',
    ]);
  });

  it('divides what the band leaves of any width evenly among the main strips, and finishes at the size asked for', () => {
    for (const width of [9, 11, 12, 14.25, 16]) {
      const target = { length: 18, width, thickness: 1.5 };
      const design = bandBoard({ ...WOODS, target });
      const strips = layupOf(design).strips;
      const main = strips.filter((s) => s.species === 'purpleheart');
      expect(new Set(main.map((s) => s.width)).size, `${width}`).toBe(1);
      expect(strips.reduce((sum, s) => sum + s.width, 0)).toBeCloseTo(width, 9);
      // The band is always the same, and second to fourth from edge A.
      expect(strips.slice(1, 4).map((s) => `${s.species} ${s.width}`)).toEqual(['walnut 0.25', 'maple 1', 'walnut 0.25']);
      const stages = run(design, (id) => id);
      expect(stages.filter((s) => s.error || s.warning).map((s) => `${s.title}: ${s.error ?? s.warning}`)).toEqual([]);
      const [x, y, z] = stages.at(-1)!.size;
      expect([x, y, z].map((v) => Math.round(v * 1000) / 1000)).toEqual([18, 1.5, width]);
    }
  });

  it('is named for its woods, and has no inlay until a drawing is given', () => {
    const design = bandBoard({ ...WOODS, target: TARGET });
    expect(design.name).toBe('Purpleheart, hard maple and black walnut accent band');
    expect(design.finish!.inlay?.on).toBe(false);
    expect(design.finish!.inlay?.art).toEqual([]);
  });

  it('inlays a drawing in the big accent wood by the corner of end B and edge B, clear of a juice groove and of the band', () => {
    const design = bandBoard({ ...WOODS, target: TARGET, drawing: drawn(4, 5) });
    const inlay = design.finish!.inlay!;
    expect(inlay.on).toBe(true);
    expect(inlay.art).toHaveLength(1);
    expect(inlay.art[0].name).toBe('frog.svg');
    expect(inlay.art[0].shapes.map((s) => s.wood)).toEqual(['maple']);
    expect(inlay.art[0].scale).toBe(1);
    const box = artBox(inlay.art[0], [TARGET.length, TARGET.width]);
    // 1 1/2″ in from end B and from edge B; the band ends 3″ from edge A.
    expect(box.x + box.width).toBeCloseTo(15, 9);
    expect(box.y + box.height).toBeCloseTo(10.5, 9);
    expect(box.y).toBeGreaterThan(3);
    expect(run(design, (id) => id).filter((s) => s.error || s.warning).map((s) => `${s.title}: ${s.error ?? s.warning}`)).toEqual([]);
  });

  it('makes a drawing too big for its corner smaller, and keeps it by the corner', () => {
    const design = bandBoard({ ...WOODS, target: TARGET, drawing: drawn(20, 30) });
    const art = design.finish!.inlay!.art[0];
    expect(art.scale).toBeLessThan(1);
    const box = artBox(art, [TARGET.length, TARGET.width]);
    expect(box.width).toBeLessThanOrEqual(0.4 * TARGET.length + 1e-9);
    expect(box.y).toBeGreaterThanOrEqual(3 + 0.5 - 1e-9);
    expect(box.x + box.width).toBeCloseTo(15, 9);
    expect(box.y + box.height).toBeCloseTo(10.5, 9);
  });

  it('is on offer, asks for its woods, and is made of the woods and the drawing it is given', () => {
    const plain = catalog(TARGET).find((o) => o.key === 'band')!;
    expect(plain.asks).toBe('band');
    expect(plain.level).toBe('beginner');
    expect(layupOf(plain.make()).strips.slice(0, 3).map((s) => s.species)).toEqual([BAND_WOODS.main, BAND_WOODS.small, BAND_WOODS.big]);
    expect(offerOf(plain.make())).toBe('band');
    // No other design asks for anything before it is started.
    expect(catalog(TARGET).filter((o) => o.asks).map((o) => o.key)).toEqual(['band']);
    const chosen = catalog(TARGET, { ...WOODS, drawing: drawn(4, 5) }).find((o) => o.key === 'band')!.make();
    expect(layupOf(chosen).strips.slice(0, 3).map((s) => s.species)).toEqual(['purpleheart', 'walnut', 'maple']);
    expect(chosen.finish!.inlay?.art).toHaveLength(1);
  });
});
