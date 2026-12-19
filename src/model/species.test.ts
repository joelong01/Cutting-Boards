import { describe, expect, it } from 'vitest';
import { BUILTIN_SPECIES, speciesById } from './species';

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
