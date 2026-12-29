import { describe, expect, it } from 'vitest';
import { stampOf } from './storage';

describe('the stamp of a file\'s text', () => {
  it('is the same for the same text and another for any change to it: a letter, the order of two letters, a line ending, one space more', () => {
    const text = JSON.stringify({ version: 2, name: 'Froggy', steps: [{ type: 'glue' }] }, null, 2);
    expect(stampOf(text)).toBe(stampOf(`${text}`));
    const others = [text.replace('Froggy', 'Froggx'), text.replace('Froggy', 'Forggy'), text.replace(/\n/g, '\r\n'), `${text} `, ''];
    for (const other of others) expect(stampOf(other), JSON.stringify(other.slice(0, 40))).not.toBe(stampOf(text));
    expect(new Set([text, ...others].map(stampOf)).size).toBe(6);
  });

  it('is short whatever the length of the text, and says the length: worked by hand for the empty text and for one letter', () => {
    // FNV-1a starts at 0x811c9dc5; one letter is that XOR the letter, times 0x01000193, in 32 bits.
    expect(stampOf('')).toBe(`0-${(0x811c9dc5).toString(36)}`);
    expect(stampOf('a')).toBe(`1-${(Math.imul(0x811c9dc5 ^ 97, 0x01000193) >>> 0).toString(36)}`);
    expect(stampOf('x'.repeat(200000)).length).toBeLessThan(16);
    expect(stampOf('x'.repeat(200000))).toMatch(/^200000-[0-9a-z]+$/);
  });
});
