import { describe, expect, it } from 'vitest';
import { baseOf, placesOf, toBase, toPattern, withBase, withPlace, withStripeAdded, withStripeMoved, withStripeRemoved, withStripeWidth, withStripsMoved, withSymmetry, withWood } from './base';
import { layupOf, milledStrips, sizingOf } from './design';
import { fitThickness, fitToTarget } from './fit';
import { NO_FINISH } from './finish';
import { validateDesign } from './storage';
import { expandStrips, run } from './pipeline';
import { PRESETS } from './presets';
import type { Design } from './types';

/** The stripes starter with no finishing cuts and exact sizes, which every board here is made from. */
const stripes = (): Design => ({ ...PRESETS.find((p) => p.key === 'edge-grain-stripes')!.make(), finish: NO_FINISH, dimensions: { notation: 'fraction', rounding: 0, minWidth: 0, kerf: 0.125 } });
/** Fit a design to a board size the way the editor does. */
const fitted = (d: Design, length = 18, width = 12, thickness = 1.125) => fitThickness(fitToTarget({ ...d, target: { length, width, thickness } }));
/** A walnut base in places 1 1/2 wide, fitted to 18 x 12: eight places. */
const walnut = (patch: Parameters<typeof withBase>[1] = {}) => fitted(withBase(toBase(stripes()), { species: 'walnut', width: 1.5, ...patch }));
/** The strips of the first glue-up as they are milled, in order across the panel, as "wood width". */
const across = (d: Design) => expandStrips({ ...layupOf(d), strips: milledStrips(layupOf(d), sizingOf(d).grid) }).map((s) => `${s.species} ${Number(s.width.toFixed(4))}`);
/** The finished board's sides, longer first, with no step in error. */
const sides = (d: Design) => {
  const stages = run(d);
  expect(stages.filter((s) => s.error).map((s) => s.error)).toEqual([]);
  const [x, , z] = stages.at(-1)!.size;
  return [Math.max(x, z), Math.min(x, z)];
};
/** What is in each place, as "wood width" joined by "+", and "-" for a place still the base wood. */
const places = (d: Design) => placesOf(baseOf(layupOf(d))!).map((p) => (p.plain ? '-' : p.strips.map((s) => `${s.species} ${s.width}`).join('+')));

describe('a board that starts as one wood, the base', () => {
  it('a pattern turned into one is the wood there is most of, in places as wide as its strips, as many as the pattern was wide', () => {
    const base = baseOf(layupOf(toBase(stripes())))!;
    // Three repeats of maple, walnut, cherry, walnut and a closing maple: 12 inches, which is eight places of 1 1/2.
    expect([base.species, base.width, base.count, base.symmetric, base.places.length]).toEqual(['maple', 1.5, 8, true, 0]);
    expect(layupOf(toBase(stripes())).strips.map((s) => `${s.species} ${s.width}`)).toEqual(Array(8).fill('maple 1.5'));
    expect([layupOf(toBase(stripes())).repeat, layupOf(toBase(stripes())).closeWithFirst]).toEqual([1, false]);
  });

  it('the base is as many strips of the width asked for as the board is wide, and they run the long way', () => {
    const d = walnut();
    expect(across(d)).toEqual(Array(8).fill('walnut 1.5'));
    expect(sides(d)).toEqual([expect.closeTo(18, 8), expect.closeTo(12, 8)]);
    // The strips are as long as the board is, and a trim over: they are not the 12 inch way.
    expect(layupOf(d).length).toBeGreaterThan(18);
    // A board the width does not divide into has the fewest places that cover it, each milled a little under.
    const narrow = fitted(walnut({ width: 1.625 }), 18, 12);
    expect(baseOf(layupOf(narrow))!.count).toBe(8);
    expect(across(narrow)).toEqual(Array(8).fill('walnut 1.5'));
    expect(baseOf(layupOf(fitted(walnut(), 24, 18)))!.count).toBe(12);
  });

  it('a place given another wood keeps its width, and the board keeps its', () => {
    const d = withWood(withSymmetry(walnut(), false), 1, 0, 'cherry');
    expect(places(d)).toEqual(['-', 'cherry 1.5', '-', '-', '-', '-', '-', '-']);
    expect(across(fitted(d))).toEqual(['walnut 1.5', 'cherry 1.5', ...Array(6).fill('walnut 1.5')]);
    expect(sides(fitted(d))[1]).toBeCloseTo(12, 8);
  });

  it('a stripe added to a place is let into its base wood, and where there is none the place is that much wider', () => {
    let d = withStripeAdded(withSymmetry(walnut({ width: 1.625 }), false), 1, 0);
    expect(places(d)[1]).toBe('walnut 1.375+maple 0.25');
    d = withStripeMoved(withStripeAdded(withWood(d, 1, 1, 'padauk'), 1, 1), 1, 1, -1);
    // Padauk, walnut, padauk: a quarter each side of 1 1/8, which is the 1 5/8 the place was.
    expect(places(d)[1]).toBe('padauk 0.25+walnut 1.125+padauk 0.25');
    // A place that is all another wood has no base wood to give up: the line is added beside it.
    const maple = withWood(withSymmetry(walnut({ width: 1.625 }), false), 1, 0, 'maple');
    expect(places(withStripeAdded(maple, 1, 0))[1]).toBe('maple 1.625+walnut 0.25');
    // And so is one whose base wood is too thin to give up a line and still be a stripe.
    const thin = withStripeWidth(d, 1, 1, 0.25);
    expect(places(withStripeAdded(thin, 1, 2))[1]).toBe('padauk 0.25+walnut 0.25+padauk 0.25+padauk 0.25');
    // Moved up, the last of two lines that are the same goes past both to the front; changing places with its twin would show nothing.
    const twins = withStripeAdded(withStripeAdded(withWood(withSymmetry(walnut(), false), 1, 0, 'cherry'), 1, 0), 1, 1);
    expect(places(twins)[1]).toBe('cherry 1.5+maple 0.25+maple 0.25');
    expect(places(withStripeMoved(twins, 1, 2, -1))[1]).toBe('maple 0.25+cherry 1.5+maple 0.25');
    // The cherry differs from the line below it, so it goes down one.
    expect(places(withStripeMoved(twins, 1, 0, 1))[1]).toBe('maple 0.25+cherry 1.5+maple 0.25');
    expect(withStripeMoved(twins, 1, 2, 1)).toBe(twins);
    // Taking a stripe out gives its width back to the base wood, and the last one out puts the place back to the base.
    expect(places(withStripeRemoved(d, 1, 0))[1]).toBe('walnut 1.375+padauk 0.25');
    expect(places(withStripeRemoved(withStripeRemoved(d, 1, 0), 1, 1))[1]).toBe('-');
    // With no base wood left to take it, the strips that stay keep their widths.
    expect(places(withStripeRemoved(withStripeAdded(maple, 1, 0), 1, 1))[1]).toBe('maple 1.625');
    expect(places(withStripeRemoved(withStripeRemoved(withStripeRemoved(d, 1, 0), 1, 0), 1, 0))[1]).toBe('-');
    expect(places(withWood(withWood(walnut(), 1, 0, 'cherry'), 1, 0, 'walnut'))[1]).toBe('-');
  });

  it('a width typed for a stripe changes that stripe and no other: the place and the board are wider or narrower by the difference', () => {
    let d = withStripeAdded(withSymmetry(walnut({ width: 1.625 }), false), 1, 0);
    d = withStripeMoved(withStripeAdded(withWood(d, 1, 1, 'padauk'), 1, 1), 1, 1, -1);
    expect(places(d)[1]).toBe('padauk 0.25+walnut 1.125+padauk 0.25');
    // A line typed wider, the base wood between the lines typed narrower, a line typed wider than the place ever was.
    expect(places(withStripeWidth(d, 1, 0, 0.5))[1]).toBe('padauk 0.5+walnut 1.125+padauk 0.25');
    expect(places(withStripeWidth(d, 1, 1, 0.5))[1]).toBe('padauk 0.25+walnut 0.5+padauk 0.25');
    expect(places(withStripeWidth(d, 1, 2, 9))[1]).toBe('padauk 0.25+walnut 1.125+padauk 9');
    // Every other place is as it was each time.
    for (const typed of [withStripeWidth(d, 1, 0, 0.5), withStripeWidth(d, 1, 1, 0.5), withStripeWidth(d, 1, 2, 9)]) {
      expect(places(typed).filter((_, i) => i !== 1)).toEqual(Array(7).fill('-'));
      expect(baseOf(layupOf(typed))!.width).toBe(1.625);
    }
    // A place that is one strip of another wood can be typed wider too, and thinner than a line starts.
    const cherry = withWood(withSymmetry(walnut(), false), 2, 0, 'cherry');
    expect(places(withStripeWidth(cherry, 2, 0, 0.75))[2]).toBe('cherry 0.75');
    expect(places(withStripeWidth(cherry, 2, 0, 0.01))[2]).toBe('cherry 0.03125');
    // A place still the base wood is as wide as the base strips, which are set together.
    expect(withStripeWidth(cherry, 0, 0, 2)).toBe(cherry);
    // With the board not held at its size, it is wider by what was typed: eight places of 1 1/2, one of them now 2.
    const wider = withStripeWidth(cherry, 2, 0, 2);
    expect(across(wider)).toEqual(['walnut 1.5', 'walnut 1.5', 'cherry 2', ...Array(5).fill('walnut 1.5')]);
    expect(sides(wider)[1]).toBeCloseTo(12.5, 8);
  });

  it('held at its size, the board keeps every stripe of another wood at the width typed and only the base wood is milled narrower', () => {
    const cherry = withWood(withSymmetry(walnut(), false), 2, 0, 'cherry');
    // The cherry typed 2 wide on a board held at 12: the seven walnut strips share the 10 that is left.
    const held = fitted(withStripeWidth(cherry, 2, 0, 2));
    const w = Number((10 / 7).toFixed(4));
    expect(across(held)).toEqual([`walnut ${w}`, `walnut ${w}`, 'cherry 2', ...Array(5).fill(`walnut ${w}`)]);
    expect(sides(held)[1]).toBeCloseTo(12, 8);
    // A second accent beside it is not touched by the first one's width, wide as both are.
    const two = withWood(withStripeWidth(cherry, 2, 0, 2), 4, 0, 'maple');
    const both = fitted(withStripeWidth(two, 4, 0, 1));
    expect(across(both).filter((x) => !x.startsWith('walnut'))).toEqual(['cherry 2', 'maple 1']);
    expect(across(fitted(withStripeWidth(both, 2, 0, 2.5))).filter((x) => !x.startsWith('walnut'))).toEqual(['cherry 2.5', 'maple 1']);
    expect(sides(fitted(withStripeWidth(both, 2, 0, 2.5)))[1]).toBeCloseTo(12, 8);
    // Rounded to sixteenths: a cherry of 1 15/16 leaves seven walnut strips of 1 7/16.
    const rounded = fitted({ ...withStripeWidth(cherry, 2, 0, 1.9375), dimensions: { notation: 'fraction', rounding: 0.0625, minWidth: 0, kerf: 0.125 } });
    expect(across(rounded)).toEqual(['walnut 1.4375', 'walnut 1.4375', 'cherry 1.9375', ...Array(5).fill('walnut 1.4375')]);
    expect(sides(rounded)[1]).toBeCloseTo(12, 8);
    // Lines let into a place: the lines keep theirs and the base wood between them gives way with the rest.
    let d = withStripeAdded(withSymmetry(walnut({ width: 1.625 }), false), 1, 0);
    d = withStripeMoved(withStripeAdded(withWood(d, 1, 1, 'padauk'), 1, 1), 1, 1, -1);
    expect(across(fitted(d))).toEqual(['walnut 1.5', 'padauk 0.25', 'walnut 1', 'padauk 0.25', ...Array(6).fill('walnut 1.5')]);
    expect(sides(fitted(d))[1]).toBeCloseTo(12, 8);
  });

  it('a new width for the base strips is passed on to the base wood of a place with stripes let into it, and to no place made wider or narrower', () => {
    let d = withWood(withStripeAdded(withSymmetry(walnut(), false), 1, 0), 1, 1, 'padauk');
    expect(places(d)[1]).toBe('walnut 1.25+padauk 0.25');
    expect(places(withBase(d, { width: 2 }))[1]).toBe('walnut 1.75+padauk 0.25');
    // Narrowed past what the place can give, its base wood stops at the least a stripe can be, and the line is as it was.
    expect(places(withBase(d, { width: 0.25 }))[1]).toBe('walnut 0.125+padauk 0.25');
    expect(baseOf(layupOf(withBase(d, { width: 0.25 })))!.width).toBe(0.25);
    // A place of another wood with a line of the base wood beside it is no longer as wide as the base strips: it is left alone.
    d = withStripeAdded(withWood(withSymmetry(walnut(), false), 1, 0, 'maple'), 1, 0);
    expect(places(d)[1]).toBe('maple 1.5+walnut 0.25');
    expect(places(withBase(d, { width: 2 }))[1]).toBe('maple 1.5+walnut 0.25');
  });

  it('symmetrical: what is done to a place is done to the one opposite, in a mirror, from either side', () => {
    let d = withStripeAdded(withWood(walnut(), 1, 0, 'cherry'), 1, 0);
    expect(places(d)).toEqual(['-', 'cherry 1.5+maple 0.25', '-', '-', '-', '-', 'maple 0.25+cherry 1.5', '-']);
    // Changed from the far side, it is the same change.
    d = withWood(d, 6, 0, 'padauk');
    expect(places(d)).toEqual(['-', 'cherry 1.5+padauk 0.25', '-', '-', '-', '-', 'padauk 0.25+cherry 1.5', '-']);
    expect(baseOf(layupOf(d))!.places.map((p) => p.at)).toEqual([1]);
    // A width typed on the far side is typed on both.
    expect(places(withStripeWidth(d, 6, 1, 1))).toEqual(['-', 'cherry 1+padauk 0.25', '-', '-', '-', '-', 'padauk 0.25+cherry 1', '-']);
    // A wider board has a place more on each side, so what was places 2 and 7 of eight is places 3 and 8 of ten.
    expect(places(fitted(d, 24, 15)).map((p, i) => (p === '-' ? '' : i + 1)).filter(Boolean)).toEqual([3, 8]);
    // Every strip in the panel is a piece of its own.
    expect(new Set(layupOf(d).strips.map((s) => s.id)).size).toBe(layupOf(d).strips.length);
  });

  it('a centre stays the centre when the board is made wider or narrower, and comes back after falling off it', () => {
    const d = withWood(walnut(), 3, 0, 'cherry');
    const centre = (x: Design) => places(x).map((p) => (p === '-' ? '.' : 'C')).join('');
    expect(centre(d)).toBe('...CC...');
    expect(centre(fitted(d, 18, 9))).toBe('..CC..');
    expect(centre(fitted(d, 24, 18))).toBe('.....CC.....');
    // Not symmetrical, a place two in from the middle is still two in from the middle.
    const one = withWood(withSymmetry(walnut(), false), 2, 0, 'cherry');
    expect(centre(one)).toBe('..C.....');
    expect(centre(fitted(one, 24, 18))).toBe('....C.......');
    // On a board of two places it has fallen off the edge; widened again, it is where it was.
    const narrow = fitted(one, 18, 3);
    expect(centre(narrow)).toBe('..');
    expect(centre(fitted(narrow, 18, 12))).toBe('..C.....');
  });

  it('the strips run the long way of the board even when it is nearly square', () => {
    // Eight places of 1 5/8 are 13 across, more than the board is long, before they are milled to fit.
    const d = fitted(walnut({ width: 1.625 }), 12.5, 12);
    const stages = run(d);
    const strips = stages[0].slices.flatMap((s) => s.pieces);
    expect(sides(d)).toEqual([expect.closeTo(12.5, 8), expect.closeTo(12, 8)]);
    expect(layupOf(d).length).toBeGreaterThanOrEqual(12.5);
    expect(strips.length).toBe(8);
    expect(across(d)).toEqual(Array(8).fill('walnut 1.5'));
  });

  it('strips dropped into another place keep their widths, and the place is that much wider', () => {
    const d = withStripeAdded(withWood(withStripeAdded(withWood(withSymmetry(walnut(), false), 1, 0, 'maple'), 1, 0), 3, 0, 'cherry'), 3, 0);
    expect(places(d)).toEqual(['-', 'maple 1.5+walnut 0.25', '-', 'cherry 1.5+maple 0.25', '-', '-', '-', '-']);
    const full = withStripsMoved(d, [{ at: 3, j: 0 }], { at: 1, j: 0 });
    expect(places(full)).toEqual(['-', 'cherry 1.5+maple 1.5+walnut 0.25', '-', 'maple 0.25', '-', '-', '-', '-']);
    // A move never changes how wide the board is.
    expect(sides(full)[1]).toBeCloseTo(sides(d)[1], 8);
  });

  it('a move that changes nothing is not a change, and a place the base wood now matches is the base again', () => {
    const d = withWood(withSymmetry(walnut(), false), 1, 0, 'cherry');
    expect(withStripsMoved(d, [{ at: 1, j: 0 }], { at: 1, j: 0 })).toBe(d);
    expect(withStripsMoved(d, [{ at: 1, j: 0 }], { at: 1, j: 1 })).toBe(d);
    const cherry = withBase(d, { species: 'cherry' });
    expect(places(cherry)).toEqual(Array(8).fill('-'));
    expect(baseOf(layupOf(cherry))!.places).toEqual([]);
  });

  it('a base damaged in its file is opened as far as it can be read, and its strips are written from it again', () => {
    const d = withWood(walnut(), 1, 0, 'cherry');
    const raw = JSON.parse(JSON.stringify(d));
    // An empty place, a place that is not one, a count far too big, and strips that say something else.
    raw.steps[0].base.places.push({ at: 2, strips: [] }, null, { at: 4 });
    raw.steps[0].base.count = 1e12;
    raw.steps[0].strips = [{ id: 'x', species: 'maple', width: 3 }];
    const opened = validateDesign(raw);
    const base = baseOf(layupOf(opened))!;
    expect([base.count, base.places.length, base.places[0].at]).toEqual([80, 1, 1]);
    expect(layupOf(opened).strips.length).toBe(80);
    expect(layupOf(opened).strips.every((s) => s.species !== 'maple')).toBe(true);
    // Any edit goes through without a throw.
    expect(() => withWood(opened, 0, 0, 'maple')).not.toThrow();
    // A base that cannot be read at all is dropped, and the strips are a pattern as they stand.
    const lost = JSON.parse(JSON.stringify(d));
    lost.steps[0].base = { species: 'walnut', width: 'wide', count: 8, symmetric: true, places: [] };
    expect(layupOf(validateDesign(lost)).base).toBeUndefined();
    expect(layupOf(validateDesign(lost)).strips.length).toBe(8);
    // A sound base opens as it was saved.
    expect(layupOf(validateDesign(JSON.parse(JSON.stringify(d)))).strips).toEqual(layupOf(d).strips);
  });

  it('made not symmetrical the board looks the same, and then one side changes alone', () => {
    const both = withWood(walnut(), 1, 0, 'cherry');
    const d = withSymmetry(both, false);
    expect(places(d)).toEqual(places(both));
    expect(places(withWood(d, 6, 0, 'maple'))).toEqual(['-', 'cherry 1.5', '-', '-', '-', '-', 'maple 1.5', '-']);
    // Made symmetrical again, the far side takes after the near side.
    expect(places(withSymmetry(withWood(d, 6, 0, 'maple'), true))).toEqual(places(both));
  });

  it('a centre of three woods in the two middle places, with the rest of the board the base', () => {
    let d = withPlace(walnut(), 3, [{ id: 'a', species: 'walnut', width: 0.75 }, { id: 'b', species: 'maple', width: 0.25 }, { id: 'c', species: 'cherry', width: 0.5 }]);
    expect(across(fitted(d))).toEqual(['walnut 1.5', 'walnut 1.5', 'walnut 1.5', 'walnut 0.75', 'maple 0.25', 'cherry 0.5', 'cherry 0.5', 'maple 0.25', 'walnut 0.75', 'walnut 1.5', 'walnut 1.5', 'walnut 1.5']);
    expect(sides(fitted(d))[1]).toBeCloseTo(12, 8);
    // Strips given that do not add up to the place are kept as they are given.
    d = withPlace(walnut(), 3, [{ id: 'a', species: 'maple', width: 1 }, { id: 'b', species: 'cherry', width: 0.25 }]);
    expect(places(d)[3]).toBe('maple 1+cherry 0.25');
  });

  it('whole places picked and moved take their strips with them, and the places between shift along', () => {
    // Place 2 is padauk, maple, padauk; place 3 is cherry; the rest walnut.
    let d = withWood(withSymmetry(walnut(), false), 1, 0, 'maple');
    d = withStripeMoved(withStripeAdded(withWood(withStripeAdded(d, 1, 0), 1, 1, 'padauk'), 1, 1), 1, 1, -1);
    d = withWood(d, 2, 0, 'cherry');
    const split = 'padauk 0.25+maple 1.5+padauk 0.25';
    expect(places(d)).toEqual(['-', split, 'cherry 1.5', '-', '-', '-', '-', '-']);
    const three = [{ at: 1, j: 0 }, { at: 1, j: 1 }, { at: 1, j: 2 }];
    // The three pieces dropped on place 6: they are place 5 now, since their own place closed up behind them.
    expect(places(withStripsMoved(d, three, { at: 5, j: 0 }))).toEqual(['-', 'cherry 1.5', '-', '-', split, '-', '-', '-']);
    // Dropped past the first strip of a place, they go after it; and two places move together, in order.
    expect(places(withStripsMoved(d, three, { at: 7, j: 1 }))).toEqual(['-', 'cherry 1.5', '-', '-', '-', '-', '-', split]);
    expect(places(withStripsMoved(d, [...three, { at: 2, j: 0 }], { at: 0, j: 0 }))).toEqual([split, 'cherry 1.5', '-', '-', '-', '-', '-', '-']);
    // The board is as wide as it was.
    expect(sides(fitted(withStripsMoved(d, three, { at: 5, j: 0 })))[1]).toBeCloseTo(12, 8);
  });

  it('some of a place picked and moved joins the place dropped in, every strip at the width it had', () => {
    let d = withWood(withSymmetry(walnut(), false), 1, 0, 'maple');
    d = withWood(withStripeAdded(d, 1, 0), 1, 1, 'padauk');
    expect(places(d)[1]).toBe('maple 1.5+padauk 0.25');
    // The padauk line dropped at the front of place 4, which was walnut: the maple and the walnut are as wide as they were.
    const moved = withStripsMoved(d, [{ at: 1, j: 1 }], { at: 3, j: 0 });
    expect(places(moved)).toEqual(['-', 'maple 1.5', '-', 'padauk 0.25+walnut 1.5', '-', '-', '-', '-']);
    // Dropped at the front of its own place, it is moved within it.
    expect(places(withStripsMoved(d, [{ at: 1, j: 1 }], { at: 1, j: 0 }))[1]).toBe('padauk 0.25+maple 1.5');
    // The last strip to leave a place puts it back to the base.
    const gone = withStripsMoved(moved, [{ at: 3, j: 0 }], { at: 1, j: 1 });
    expect(places(gone)).toEqual(['-', 'maple 1.5+padauk 0.25', '-', '-', '-', '-', '-', '-']);
  });

  it('on a symmetrical board the near half is moved about and the far half follows; a move to or from the far half is not made', () => {
    const d = withWood(walnut(), 1, 0, 'cherry');
    expect(places(withStripsMoved(d, [{ at: 1, j: 0 }], { at: 3, j: 1 }))).toEqual(['-', '-', '-', 'cherry 1.5', 'cherry 1.5', '-', '-', '-']);
    expect(withStripsMoved(d, [{ at: 1, j: 0 }], { at: 6, j: 0 })).toBe(d);
    expect(withStripsMoved(d, [{ at: 6, j: 0 }], { at: 0, j: 0 })).toBe(d);
  });

  it('turned back into a pattern it is the same strips, taken once, and no longer a base', () => {
    const d = withWood(walnut(), 1, 0, 'cherry');
    const back = toPattern(d, milledStrips(layupOf(d), sizingOf(d).grid));
    expect(layupOf(back).base).toBeUndefined();
    expect(layupOf(back).strips.map((s) => `${s.species} ${s.width}`)).toEqual(['walnut 1.5', 'cherry 1.5', ...Array(4).fill('walnut 1.5'), 'cherry 1.5', 'walnut 1.5']);
  });

  it('a pattern that repeats is not a base, and is not changed by asking for one', () => {
    const d = stripes();
    expect(baseOf(layupOf(d))).toBeNull();
    expect(withBase(d, { species: 'cherry' })).toBe(d);
    expect(withWood(d, 1, 0, 'cherry')).toBe(d);
  });
});
