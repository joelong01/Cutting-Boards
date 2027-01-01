import { describe, expect, it } from 'vitest';
import { defaultDesign } from './presets';
import { BUILTIN_SPECIES, allSpecies, byName, speciesById, woodLabel, woodsFound } from './species';
import { feedStart } from './shaper';

describe('the woods in the list', () => {
  it('has canarywood, beside yellowheart and a different colour from it', () => {
    const canary = speciesById(BUILTIN_SPECIES, 'canarywood');
    expect(canary.name).toBe('Canarywood');
    expect(canary.color).not.toBe(speciesById(BUILTIN_SPECIES, 'yellowheart').color);
    expect(BUILTIN_SPECIES.findIndex((s) => s.id === 'canarywood')).toBe(BUILTIN_SPECIES.findIndex((s) => s.id === 'yellowheart') + 1);
  });

  it('gives every wood its own id and a colour a screen can show', () => {
    expect(new Set(BUILTIN_SPECIES.map((s) => s.id)).size).toBe(BUILTIN_SPECIES.length);
    for (const s of BUILTIN_SPECIES) expect(s.color, s.id).toMatch(/^#[0-9a-f]{6}$/);
  });
});

describe('the woods to choose from', () => {
  it('birdseye maple is a wood of its own, beside hard maple', () => {
    expect(speciesById(BUILTIN_SPECIES, 'birdseye-maple').name).toBe('Birdseye maple');
    expect(speciesById(BUILTIN_SPECIES, 'maple').name).toBe('Hard maple');
    expect(new Set(BUILTIN_SPECIES.map((s) => s.id)).size).toBe(BUILTIN_SPECIES.length);
  });

  it('are listed in the order of their names, a design\'s own woods among the rest and whatever the case of a letter', () => {
    const design = { ...defaultDesign(), customSpecies: [{ id: 'own-1', name: 'holly', color: '#eeeedd' }, { id: 'own-2', name: 'Ziricote', color: '#443322' }] };
    const names = allSpecies(design).map((s) => s.name);
    expect(names.slice(0, 4)).toEqual(['Acacia', 'Alder', 'Ash', 'Aspen']);
    expect(names.slice(names.indexOf('Hickory'), names.indexOf('Hickory') + 3)).toEqual(['Hickory', 'holly', 'Jatoba']);
    expect(names[names.length - 1]).toBe('Ziricote');
    expect(names).toHaveLength(BUILTIN_SPECIES.length + 2);
    // Sorting gives a new list: the list of built-in woods is as it was, hard maple first, the wood a new strip is.
    const before = BUILTIN_SPECIES.map((s) => s.id);
    expect(byName(BUILTIN_SPECIES)).not.toBe(BUILTIN_SPECIES);
    expect(BUILTIN_SPECIES.map((s) => s.id)).toEqual(before);
    expect(BUILTIN_SPECIES[0].id).toBe('maple');
  });
});

describe('the woods boards are made from, and the woods they are not', () => {
  const all = woodsFound(BUILTIN_SPECIES, '');

  it('nothing typed finds every wood, in two lists each in the order of its names, and no wood is in both', () => {
    expect(all.boards.length + all.not.length).toBe(BUILTIN_SPECIES.length);
    expect(all.boards.every((s) => !s.avoid) && all.not.every((s) => s.avoid)).toBe(true);
    for (const list of [all.boards, all.not]) expect(list.map((s) => s.name)).toEqual(byName(list).map((s) => s.name));
    // The woods a board is commonly made from are there to choose, and so is one that is hard to find.
    for (const id of ['maple', 'walnut', 'cherry', 'beech', 'birch', 'teak', 'sapele', 'white-oak', 'hickory', 'pecan', 'jatoba', 'acacia', 'zebrawood', 'mahogany', 'ebony', 'birdseye-maple']) {
      expect(all.boards.map((s) => s.id), id).toContain(id);
    }
    expect(all.boards.length).toBeGreaterThanOrEqual(25);
  });

  it('a wood that is not for boards has a short reason, said after its name, and can still be chosen', () => {
    const why = Object.fromEntries(all.not.map((s) => [s.id, s.avoid]));
    expect(why).toMatchObject({ 'red-oak': 'open pores', ash: 'open pores', wenge: 'open pores', poplar: 'too soft', basswood: 'too soft', chestnut: 'too soft', cocobolo: 'strong sensitizer', rosewood: 'strong sensitizer' });
    // Sycamore, softer than cherry and named by no guide, is in neither list.
    expect(BUILTIN_SPECIES.some((s) => s.id === 'sycamore')).toBe(false);
    for (const s of all.not) expect(s.avoid, s.id).toMatch(/^[a-z][a-z, ]{2,20}$/);
    expect(woodLabel(speciesById(BUILTIN_SPECIES, 'red-oak'))).toBe('Red oak (NO: open pores)');
    expect(woodLabel(speciesById(BUILTIN_SPECIES, 'maple'))).toBe('Hard maple');
    // It is a wood like any other to the rest of the app: it has a colour and is found by its id.
    expect(speciesById(allSpecies(defaultDesign()), 'red-oak')).toMatchObject({ name: 'Red oak', avoid: 'open pores' });
  });

  it('a search is of the names and of the reasons, every word typed, whatever the case', () => {
    expect(woodsFound(BUILTIN_SPECIES, 'MAPLE').boards.map((s) => s.id)).toEqual(['birdseye-maple', 'curly-maple', 'maple', 'soft-maple']);
    expect(woodsFound(BUILTIN_SPECIES, 'maple').not.map((s) => s.id)).toEqual(['spalted-maple']);
    expect(woodsFound(BUILTIN_SPECIES, 'oak')).toMatchObject({ boards: [{ id: 'white-oak' }], not: [{ id: 'red-oak' }] });
    // "NO:" lists the woods to stay away from and none of the others, and a reason lists the woods it is given for.
    expect(woodsFound(BUILTIN_SPECIES, 'no:')).toEqual({ boards: [], not: all.not });
    expect(woodsFound(BUILTIN_SPECIES, 'not for')).toEqual({ boards: [], not: all.not });
    expect(woodsFound(BUILTIN_SPECIES, 'sensitizer').not.map((s) => s.id)).toEqual(['cocobolo', 'rosewood']);
    expect(woodsFound(BUILTIN_SPECIES, 'soft  too').not.map((s) => s.id)).toEqual(['alder', 'aspen', 'basswood', 'butternut', 'chestnut', 'poplar']);
    expect(woodsFound(BUILTIN_SPECIES, 'pores elm').not.map((s) => s.id)).toEqual(['elm']);
    expect(woodsFound(BUILTIN_SPECIES, 'no such wood')).toEqual({ boards: [], not: [] });
    // A shop's own wood is searched with the rest.
    expect(woodsFound([...BUILTIN_SPECIES, { id: 'own', name: 'Holly', color: '#eeeedd', custom: true }], 'holl').boards.map((s) => s.id)).toEqual(['own']);
  });

  it('a cut in one of the harder woods added is started at a slower feed than one in hard maple', () => {
    const feed = (wood: string) => feedStart({ bit: 0.25, deep: 0.25, kind: 'full', woods: [wood] });
    for (const wood of ['jatoba', 'ebony', 'osage-orange', 'bubinga']) expect(feed(wood), wood).toBeLessThan(feed('maple'));
    expect(feed('birch')).toBe(feed('maple'));
  });
});
