import { layupOf, withLayup } from './design';
import { newId } from './ids';
import type { Design, Layup, StripSpec } from './types';

/**
 * A board that starts as one wood, the base, and has some of it replaced: an accent strip, or a
 * centre of two or three woods with the rest of the board the same wood. The base is a row of
 * places, each one strip of the base wood, all the same width. A place can be given another
 * wood, or several stripes in its stead, which are as wide as they are typed: they need not add
 * up to the place.
 *
 * One rule holds throughout: a width that is typed changes that strip and no other. Only the
 * base wood ever gives way, and only where that is what was asked for: a stripe added to a place
 * is let into the base wood there, one taken out gives its width back to it, and a new width for
 * the base strips is passed on to the base wood left in a split place. Holding the board at its
 * size is the fit's work (fit.ts), and there too only the base wood is milled narrower or wider:
 * the strips of another wood are marked to keep their widths (`stripsOf`).
 *
 * See `Layup.base` for how it is stored; these functions read it and change it, and write the
 * layup's strips from it each time.
 */
export type Base = NonNullable<Layup['base']>;

/** The narrowest a stripe is made by taking width from it or giving it up. One typed thinner is the user's to ask for (`withStripeWidth`). */
const LEAST = 0.125;
/** How wide a stripe starts when it is added to a place. */
const LINE = 0.25;
/** The most places a base has, which is the most a pattern repeats. */
const MOST_PLACES = 80;

/** One place of the base as it is laid out. */
export interface Place {
  /** Its number from the first edge, counting from 0. */
  at: number;
  /** The place its strips are taken from: itself, or its mirror in the near half of a symmetrical board. */
  from: number;
  mirrored: boolean;
  /** True while it is still the base wood, untouched. */
  plain: boolean;
  /** Its strips in order across the board: one of the base wood, or what replaced it. */
  strips: StripSpec[];
}

/**
 * A layup's base, or null when it is a pattern that repeats or carries a base that cannot be
 * read. One read from a file may have been damaged or edited by hand, so what comes back is
 * made safe to lay out: a whole number of places within the most there can be, and only the
 * places that have strips with a wood and a width.
 */
export function baseOf(layup: Layup): Base | null {
  const b = layup.base;
  if (!b || typeof b !== 'object' || typeof b.species !== 'string' || !(b.width > 0) || !(b.count >= 1) || !Array.isArray(b.places)) return null;
  const sound = (s: StripSpec | null) => !!s && typeof s.id === 'string' && typeof s.species === 'string' && s.width > 0;
  const places = b.places.filter((p) => !!p && Number.isInteger(p.at) && Array.isArray(p.strips) && p.strips.length > 0 && p.strips.every(sound));
  const count = Math.max(1, Math.min(MOST_PLACES, Math.round(b.count)));
  return places.length === b.places.length && count === b.count ? b : { species: b.species, width: b.width, count, symmetric: !!b.symmetric, places };
}

/**
 * The places of a base in order across the board, each with the strips that are in it. On a
 * symmetrical board a place in the far half has the strips of its mirror in the near half, in
 * the opposite order; with an odd number of places the middle one is its own.
 */
export function placesOf(base: Base): Place[] {
  const half = Math.ceil(base.count / 2);
  return Array.from({ length: base.count }, (_, at) => {
    const mirrored = base.symmetric && at >= half;
    const from = mirrored ? base.count - 1 - at : at;
    const given = base.places.find((p) => p.at === from)?.strips;
    if (!given?.length) return { at, from, mirrored, plain: true, strips: [{ id: `base-${at}`, species: base.species, width: base.width }] };
    return { at, from, mirrored, plain: false, strips: mirrored ? [...given].reverse() : given };
  });
}

/**
 * The whole panel's strips, in order, each marked with its place (`StripSpec.place`). A mirrored
 * strip is given an id of its own, since it is a second piece of wood. A strip of another wood
 * than the base is marked to keep its width when the board is fitted to its size, however wide
 * it is, so that only the base wood gives way; on a board with no base wood left in it there is
 * nothing else to give way, and the strips are left to the usual rule (`isLocked`).
 */
function stripsOf(base: Base): StripSpec[] {
  const places = placesOf(base);
  const gives = places.some((p) => p.strips.some((s) => s.species === base.species));
  return places.flatMap((p) => p.strips.map((s) => ({
    ...s, id: p.mirrored && !p.plain ? `${s.id}-m` : s.id, place: p.at,
    ...(gives && s.species !== base.species ? { locked: true } : {}),
  })));
}

/** Which of some strips is the widest one of a wood, or -1 when none of them is that wood. */
const widestOf = (strips: StripSpec[], species: string): number => strips.reduce((k, x, i) => (x.species === species && (k < 0 || x.width > strips[k].width) ? i : k), -1);

/**
 * The design with its base changed, and its strips written from the result. One that is a
 * pattern that repeats comes back as it is.
 *
 * A new width for the places is passed on to a split place that is still as wide as the base
 * strips were, stripes let into the base wood: its widest strip of the base wood takes the
 * difference, down to the least a stripe can be, so the place stays as wide as its neighbours.
 * The strips of other woods keep their widths, and a place with no base wood in it, or one that
 * has been made wider or narrower than the base strips, is left as it is.
 *
 * A new number of places keeps what was replaced where it is from the middle of the board, not
 * from its first edge: a centre stays the centre when the board is made wider or narrower. A
 * place that falls off the board that way is kept, and comes back if the board is widened again.
 *
 * A place left as a single strip of the base wood, by a change of the base wood say, is the base again.
 */
export function withBase(design: Design, patch: Partial<Base>): Design {
  const base = baseOf(layupOf(design));
  if (!base) return design;
  const count = Math.max(1, Math.min(MOST_PLACES, Math.round(patch.count ?? base.count)));
  const species = patch.species ?? base.species;
  const shift = patch.places ? 0 : Math.floor(count / 2) - Math.floor(base.count / 2);
  const given = (patch.places ?? base.places).filter((p) => p.strips.length > 1 || p.strips[0]?.species !== species);
  const width = Math.max(LEAST, patch.width ?? base.width);
  /** A split place's strips with its base wood taking up a change in the width of the base strips, when the place was as wide as they were. */
  const passedOn = (strips: StripSpec[]): StripSpec[] => {
    const k = widestOf(strips, base.species);
    const even = Math.abs(strips.reduce((w, x) => w + x.width, 0) - base.width) < 1e-9;
    return k < 0 || !even || width === base.width ? strips : strips.map((x, i) => (i === k ? { ...x, width: Math.max(LEAST, x.width + width - base.width) } : x));
  };
  const next: Base = {
    species, width, count, symmetric: patch.symmetric ?? base.symmetric,
    places: given.map((p) => ({ at: p.at + shift, strips: passedOn(p.strips) })),
  };
  return withLayup(design, { base: next, strips: stripsOf(next), repeat: 1, closeWithFirst: false });
}

/**
 * The design with place `at` holding `strips`, given in order across the board, at the widths
 * they are given. No strips, or a single strip of the base wood, is the place put back to
 * the base. On a symmetrical board a change to a place in the far half is a change to its mirror.
 */
export function withPlace(design: Design, at: number, strips: StripSpec[]): Design {
  const base = baseOf(layupOf(design));
  const place = base && placesOf(base)[at];
  if (!base || !place) return design;
  // A strip the layout made up (the plain base strip) becomes a strip of its own once it is kept.
  const given = (place.mirrored ? [...strips].reverse() : strips).map((s) => ({ id: s.id.startsWith('base-') ? newId() : s.id, species: s.species, width: s.width }));
  const plain = !given.length || (given.length === 1 && given[0].species === base.species);
  return withBase(design, { places: [...base.places.filter((p) => p.at !== place.from), ...(plain ? [] : [{ at: place.from, strips: given }])] });
}

/** The strips in place `at`, in order across the board, or null when there is no such place. */
function stripsAt(design: Design, at: number): StripSpec[] | null {
  const base = baseOf(layupOf(design));
  return (base && placesOf(base)[at]?.strips) ?? null;
}

/** The design with the wood of strip `j` of place `at` changed. Its width stays as it is. */
export function withWood(design: Design, at: number, j: number, species: string): Design {
  const strips = stripsAt(design, at);
  if (!strips?.[j]) return design;
  return withPlace(design, at, strips.map((s, i) => (i === j ? { ...s, species } : s)));
}

/**
 * The design with strip `j` of place `at` made `width` wide, and nothing else changed: the
 * strips beside it keep their widths, so the place, and the board, is wider or narrower by the
 * difference. It can be asked for as thin as 1/32 inch, the least the field takes. A place that
 * is still the base wood is as wide as the base strips, which is set for them all (`withBase`),
 * so there is nothing to change.
 */
export function withStripeWidth(design: Design, at: number, j: number, width: number): Design {
  const base = baseOf(layupOf(design));
  const place = base && placesOf(base)[at];
  if (!place?.strips[j] || place.plain || !(width > 0)) return design;
  return withPlace(design, at, place.strips.map((s, i) => (i === j ? { ...s, width: Math.max(LEAST / 4, width) } : s)));
}

/**
 * The design with a new stripe in place `at`, after its strip `j`: a thin line, let into the
 * base wood of the place, whose widest strip of that wood gives up the line's width. In a place
 * with no base wood left, or too little, the line is added and the place is that much wider. Added after a line it is another of that line's wood; added
 * after the widest strip it is a wood already in the place that differs from it, or else a
 * contrasting one.
 */
export function withStripeAdded(design: Design, at: number, j: number): Design {
  const strips = stripsAt(design, at);
  if (!strips?.[j]) return design;
  const base = baseOf(layupOf(design))!;
  const widest = strips.reduce((k, s, i) => (s.width > strips[k].width ? i : k), 0);
  const gives = widestOf(strips, base.species);
  const room = gives >= 0 && strips[gives].width - LINE >= LEAST;
  const species = j !== widest ? strips[j].species
    : strips.find((s) => s.species !== strips[j].species)?.species ?? (strips[j].species === 'maple' ? 'walnut' : 'maple');
  const less = strips.map((s, i) => (room && i === gives ? { ...s, width: s.width - LINE } : s));
  return withPlace(design, at, [...less.slice(0, j + 1), { id: newId(), species, width: LINE }, ...less.slice(j + 1)]);
}

/**
 * The design without strip `j` of place `at`. Its width goes back to the base wood of the
 * place, to the widest strip of it left there; in a place with no base wood the strips left keep
 * their widths and the place is that much narrower. The last one out puts the place back to the base.
 */
export function withStripeRemoved(design: Design, at: number, j: number): Design {
  const strips = stripsAt(design, at);
  const base = baseOf(layupOf(design));
  if (!base || !strips?.[j]) return design;
  const left = strips.filter((_, i) => i !== j);
  const takes = widestOf(left, base.species);
  return withPlace(design, at, left.map((s, i) => (i === takes ? { ...s, width: s.width + strips[j].width } : s)));
}

/**
 * Where strip `j` of `strips` lands when it is moved one way (`by` is -1 or 1): past the nearest
 * strip that differs from it, or null when there is none that way. Changing places with a strip
 * of the same wood and width would show nothing, so those next to it are stepped over.
 */
export function movedTo(strips: StripSpec[], j: number, by: number): number | null {
  const alike = (s: StripSpec) => s.species === strips[j].species && Math.abs(s.width - strips[j].width) < 1e-9;
  let k = j + by;
  while (strips[k] && alike(strips[k])) k += by;
  return strips[j] && strips[k] ? k : null;
}

/** The design with strip `j` of place `at` moved one way across its place (`by` is -1 or 1), past the nearest strip that differs from it (`movedTo`). */
export function withStripeMoved(design: Design, at: number, j: number, by: number): Design {
  const strips = stripsAt(design, at);
  const k = strips && movedTo(strips, j, by);
  if (!strips || k === null) return design;
  const next = strips.filter((_, i) => i !== j);
  next.splice(k, 0, strips[j]);
  return withPlace(design, at, next);
}

/** One strip of a base, by its place and where it is in the place, both counted from 0. */
export interface Picked { at: number; j: number }

/** Whether the strips picked are whole places, every strip of each: then moving them moves the places (`withStripsMoved`). */
export function wholePlaces(base: Base, picks: Picked[]): boolean {
  const places = placesOf(base);
  return picks.length > 0 && picks.every((p) => !!places[p.at]?.strips.every((_, j) => picks.some((q) => q.at === p.at && q.j === j)));
}

/**
 * The design with the strips picked moved, together and in the order they lie across the board,
 * to just before strip `to.j` of place `to.at` (`j` one past the place's last strip is its end).
 *
 * When what is picked is whole places, every strip of each, it is the places that move: they are
 * taken out of the row and put back before the place dropped on, or after it when the drop is
 * past its first strip, and the places between shift along. The board keeps every width.
 *
 * Otherwise the strips leave their places and join the one dropped in, every strip at the width
 * it had: a place they left is that much narrower, or goes back to the base when nothing but the
 * base wood is left, and the place they joined is that much wider.
 *
 * On a symmetrical board the far half is the near half in a mirror, so only the near half is
 * moved about: a move from or to the far half is not made. A move that leaves the board as it
 * was gives back the same design, so it is not a change to undo.
 */
export function withStripsMoved(design: Design, picks: Picked[], to: Picked): Design {
  const base = baseOf(layupOf(design));
  if (!base || !picks.length) return design;
  const places = placesOf(base);
  if (!places[to.at] || places[to.at].mirrored || picks.some((p) => !places[p.at]?.strips[p.j] || places[p.at].mirrored)) return design;
  const isPicked = (at: number, j: number) => picks.some((p) => p.at === at && p.j === j);
  const from = [...new Set(picks.map((p) => p.at))].sort((a, b) => a - b);
  /** A place's strips as they are stored: with ids of their own, or nothing when it is only the base wood. */
  const kept = (strips: StripSpec[]) => (!strips.length || (strips.length === 1 && strips[0].species === base.species)
    ? [] : strips.map((s) => ({ id: s.id.startsWith('base-') ? newId() : s.id, species: s.species, width: s.width })));
  // The places that are moved about: all of them, or the near half of a symmetrical board. Any stored beyond them are left as they are.
  const within = places.filter((p) => !p.mirrored);
  const beyond = base.places.filter((p) => p.at < 0 || p.at >= within.length);
  let rows: StripSpec[][];
  if (wholePlaces(base, picks)) {
    const before = to.j === 0 ? to.at : to.at + 1;
    const rest = within.filter((p) => !from.includes(p.at));
    const k = rest.filter((p) => p.at < before).length;
    rows = [...rest.slice(0, k), ...from.map((at) => places[at]), ...rest.slice(k)].map((p) => (p.plain ? [] : p.strips));
  } else {
    const moved = from.flatMap((at) => places[at].strips.filter((_, j) => isPicked(at, j)));
    rows = within.map((p) => {
      const left = p.strips.filter((_, j) => !isPicked(p.at, j));
      if (p.at !== to.at) return from.includes(p.at) ? left : p.plain ? [] : p.strips;
      const k = p.strips.filter((_, j) => j < to.j && !isPicked(p.at, j)).length;
      return [...left.slice(0, k), ...moved, ...left.slice(k)];
    });
  }
  const next = withBase(design, { places: [...rows.map((strips, at) => ({ at, strips: kept(strips) })).filter((p) => p.strips.length), ...beyond] });
  const drawn = (d: Design) => layupOf(d).strips.map((s) => `${s.species} ${s.width}`).join('|');
  return drawn(next) === drawn(design) ? design : next;
}

/**
 * The design made symmetrical or not, with the board looking the same either way where it can.
 * Made symmetrical, the far half takes after the near half, and what was in it is dropped. No
 * longer symmetrical, the far half keeps what the mirror put there, as places of its own.
 */
export function withSymmetry(design: Design, symmetric: boolean): Design {
  const base = baseOf(layupOf(design));
  if (!base || base.symmetric === symmetric) return design;
  const near = base.places.filter((p) => p.at < Math.ceil(base.count / 2));
  if (symmetric) return withBase(design, { symmetric, places: near });
  const far = placesOf(base).filter((p) => p.mirrored && !p.plain).map((p) => ({ at: p.at, strips: p.strips.map((s) => ({ ...s, id: newId() })) }));
  return withBase(design, { symmetric, places: [...near, ...far] });
}

/**
 * A pattern that repeats turned into a base: the wood there is most of, in places as wide as
 * that wood's widest strip, as many as come nearest the width the pattern made. Nothing is
 * replaced yet, and it starts symmetrical.
 */
export function toBase(design: Design): Design {
  const layup = layupOf(design);
  if (baseOf(layup) || layup.blocks || !layup.strips.length) return design;
  const kept = layup.strips.filter((s) => !s.spacer);
  const widths = new Map<string, number>();
  for (const s of kept) widths.set(s.species, (widths.get(s.species) ?? 0) + s.width);
  const species = [...widths].sort((a, b) => b[1] - a[1])[0]?.[0] ?? layup.strips[0].species;
  const width = Math.max(LEAST, ...kept.filter((s) => s.species === species).map((s) => s.width));
  const whole = kept.reduce((w, s) => w + s.width, 0) * layup.repeat + (layup.closeWithFirst && !layup.strips[0].spacer ? layup.strips[0].width : 0);
  const base: Base = { species, width, count: Math.max(1, Math.min(MOST_PLACES, Math.round(whole / width))), symmetric: true, places: [] };
  return withLayup(design, { base, strips: stripsOf(base), repeat: 1, closeWithFirst: false, scale: undefined });
}

/**
 * A base turned back into a pattern that repeats: the same strips, at the widths they are milled
 * to now (`milled`, one for each strip), taken once, with ids of their own.
 */
export function toPattern(design: Design, milled: StripSpec[]): Design {
  const layup = layupOf(design);
  if (!layup.base) return design;
  return withLayup(design, {
    strips: layup.strips.map((s, i) => ({ id: newId(), species: s.species, width: milled[i]?.width ?? s.width })),
    base: undefined, scale: undefined,
  });
}
