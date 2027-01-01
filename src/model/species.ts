import type { Design, Species } from './types';

// Colours are approximations of oiled wood, chosen by eye. They are a guide, not a match.
// Yellowheart, canarywood and bloodwood are measured from a photograph of boards wetted in spots, in open shade.
export const BUILTIN_SPECIES: Species[] = [
  { id: 'maple', name: 'Hard maple', color: '#e9d4aa' },
  { id: 'walnut', name: 'Black walnut', color: '#5a3a28' },
  { id: 'cherry', name: 'Cherry', color: '#b46a3f' },
  { id: 'purpleheart', name: 'Purpleheart', color: '#7a3b69' },
  { id: 'padauk', name: 'Padauk', color: '#b5411f' },
  { id: 'yellowheart', name: 'Yellowheart', color: '#dbb357' },
  { id: 'canarywood', name: 'Canarywood', color: '#c9a56e' },
  { id: 'white-oak', name: 'White oak', color: '#c7a56c' },
  { id: 'sapele', name: 'Sapele', color: '#8b4c2e' },
  { id: 'ash', name: 'Ash', color: '#dccaa4', avoid: 'open pores' },
  { id: 'hickory', name: 'Hickory', color: '#c59f72' },
  { id: 'teak', name: 'Teak', color: '#a5773f' },
  { id: 'bloodwood', name: 'Bloodwood', color: '#74332b' },
  { id: 'wenge', name: 'Wenge', color: '#3c2b23', avoid: 'open pores' },
  { id: 'beech', name: 'Beech', color: '#d9b78d' },
  { id: 'poplar', name: 'Poplar', color: '#cdc795', avoid: 'too soft' },
  // Hard maple with the figure that shows on its wide face: a wood of its own to buy, to mill and to cut a piece from.
  { id: 'birdseye-maple', name: 'Birdseye maple', color: '#e3c892' },
  // More of the hardwoods boards are commonly made from: hard enough to take a knife, and with pores small enough to stay clean.
  { id: 'acacia', name: 'Acacia', color: '#a8703c' },
  { id: 'birch', name: 'Birch', color: '#e0c79a' },
  { id: 'bubinga', name: 'Bubinga', color: '#8a4433' },
  { id: 'curly-maple', name: 'Curly maple', color: '#e6cfa0' },
  { id: 'ebony', name: 'Ebony', color: '#2b2522' },
  { id: 'goncalo-alves', name: 'Goncalo alves (tigerwood)', color: '#a8602f' },
  { id: 'jatoba', name: 'Jatoba', color: '#a2512f' },
  { id: 'mesquite', name: 'Mesquite', color: '#8e5434' },
  { id: 'olive', name: 'Olive', color: '#b89a5e' },
  { id: 'osage-orange', name: 'Osage orange', color: '#d79a2b' },
  { id: 'pecan', name: 'Pecan', color: '#c09868' },
  { id: 'soft-maple', name: 'Soft maple', color: '#e2cfaa' },
  // Their pores are as big and as few as padauk's, by the Wood Database's pages, and no guide read says to keep off them.
  { id: 'mahogany', name: 'Mahogany', color: '#9a5536' },
  { id: 'zebrawood', name: 'Zebrawood', color: '#b9955c' },
  // Hardwoods a shop commonly has that board makers commonly advise against, each with the reason most often given (`avoid`). This is
  // that advice set down, not a ruling on what is safe with food: pores big enough to hold food and water, wood a knife cuts up, and
  // wood many people react to. They can still be chosen, so a design can be drawn in what is on the rack. Checked 2027-01-01 against the
  // Wood Database's page for each wood (hardness, pores) and its chart of allergies: every wood "too soft" is under 600 lbf where cherry
  // is 950, and every wood with "open pores" is ring-porous with large pores, but for wenge, which guides name for its pores and splinters.
  // The chart calls many woods sensitizers, ebony and padauk among them: the two marked here are the ones best known for it.
  { id: 'alder', name: 'Alder', color: '#c99a6b', avoid: 'too soft' },
  { id: 'aspen', name: 'Aspen', color: '#e5dcc0', avoid: 'too soft' },
  { id: 'basswood', name: 'Basswood', color: '#e6d9b5', avoid: 'too soft' },
  { id: 'butternut', name: 'Butternut', color: '#b58c5e', avoid: 'too soft' },
  { id: 'chestnut', name: 'Chestnut', color: '#b8935a', avoid: 'too soft' },
  { id: 'cocobolo', name: 'Cocobolo', color: '#7a3320', avoid: 'strong sensitizer' },
  { id: 'elm', name: 'Elm', color: '#a98562', avoid: 'open pores' },
  { id: 'red-oak', name: 'Red oak', color: '#c49a6c', avoid: 'open pores' },
  { id: 'rosewood', name: 'Rosewood', color: '#5b3026', avoid: 'strong sensitizer' },
  { id: 'spalted-maple', name: 'Spalted maple', color: '#d8c6a0', avoid: 'soft spots' },
];

/** Woods in the order of their names, A to Z whatever the case of a letter: the order every list of woods to choose from is in. A new list. */
export function byName(list: Species[]): Species[] {
  return [...list].sort((a, b) => a.name.localeCompare(b.name, 'en', { sensitivity: 'base' }));
}

/** A wood's name as a list of woods says it: the name alone, or with why it is not for a board after it, "Red oak (NO: open pores)". */
export function woodLabel(s: Species): string {
  return s.avoid ? `${s.name} (NO: ${s.avoid})` : s.name;
}

/**
 * The woods a search finds, in two lists each in the order of their names: those `boards` are made from, and those they are `not`.
 * Every word typed must be in what is said of a wood, whatever the case: its name, and for a wood not for boards "NO:", its reason and
 * "not for cutting boards". So "no" or "not" lists the woods to stay away from, and "pores" those with open pores. Nothing typed finds all.
 */
export function woodsFound(list: Species[], query: string): { boards: Species[]; not: Species[] } {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const said = (s: Species) => (s.avoid ? `${woodLabel(s)} not for cutting boards` : s.name).toLowerCase();
  const found = byName(list).filter((s) => words.every((w) => said(s).includes(w)));
  return { boards: found.filter((s) => !s.avoid), not: found.filter((s) => s.avoid) };
}

/** The built-in woods and the design's own custom woods, in the order of their names (`byName`). */
export function allSpecies(design: Design): Species[] {
  return byName([...BUILTIN_SPECIES, ...design.customSpecies]);
}

/** What a routing template is made of. Not a wood of the board: it is in no picker, name or cut list. */
export const TEMPLATE_WOOD = 'template';
/** What the feet under a board are made of, as far as the drawing goes: not a wood, and never in the cut list. */
export const FEET = 'feet';
const FOOT: Species = { id: FEET, name: 'Foot (brass and rubber)', color: '#c8a13a' };
const TEMPLATE: Species = { id: TEMPLATE_WOOD, name: 'Template (MDF or plywood)', color: '#b79f7b' };

/** Look a wood up by id. A missing id gets a grey placeholder so a design with a deleted custom wood still draws. */
export function speciesById(list: Species[], id: string): Species {
  return list.find((s) => s.id === id) ?? (id === TEMPLATE_WOOD ? TEMPLATE : id === FEET ? FOOT : { id, name: id, color: '#999999' });
}
