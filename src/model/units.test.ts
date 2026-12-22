import { describe, expect, it } from 'vitest';
import { buildCutList } from './cutlist';
import { parseLength } from './fractions';
import { run } from './pipeline';
import { PRESETS } from './presets';
import { IMPERIAL, fieldLength, fieldMark, millimetres, nudged, typedLength, sensible, showBoardFeet, showLength, showSize, showText, type Units } from './units';

const METRIC: Units = { imperial: false, metric: true };
const BOTH: Units = { imperial: true, metric: true };

describe('units', () => {
  it('writes a length in inches, millimetres or both', () => {
    expect(showLength(1.5, IMPERIAL)).toBe('1 1/2″');
    expect(showLength(1.5, METRIC)).toBe('38.1 mm');
    expect(showLength(1.5, BOTH)).toBe('1 1/2″ (38.1 mm)');
  });

  it('gives millimetres to a tenth under 100 mm and whole from there up', () => {
    expect(millimetres(0.125)).toBe('3.2 mm');
    expect(millimetres(1)).toBe('25.4 mm');
    expect(millimetres(2.5)).toBe('63.5 mm');
    expect(millimetres(16)).toBe('406 mm');
    expect(millimetres(0)).toBe('0 mm');
  });

  it('writes a size as one run of numbers per unit', () => {
    expect(showSize([1, 2, 20], IMPERIAL)).toBe('1″ × 2″ × 20″');
    expect(showSize([1, 2, 20], METRIC)).toBe('25.4 × 50.8 × 508 mm');
    expect(showSize([1, 2, 20], BOTH)).toBe('1″ × 2″ × 20″ (25.4 × 50.8 × 508 mm)');
  });

  it('writes board feet as board feet whatever the design is measured in: it is how lumber is sold, not a length to convert', () => {
    expect(showBoardFeet(10)).toBe('10.00 board feet');
    expect(showBoardFeet(0.4237)).toBe('0.42 board feet');
    // It takes no units to be written in: there is nothing to convert it to.
    expect(showBoardFeet.length).toBe(1);
  });

  it('rewrites the lengths in an instruction and leaves angles and counts alone', () => {
    const text = 'Cross cut 13 slices 1 5/8″ wide with a 1/8″ kerf at 45°. Slide 2″ over, then 0.3″ more.';
    expect(showText(text, IMPERIAL)).toBe(text);
    expect(showText(text, METRIC)).toBe('Cross cut 13 slices 41.3 mm wide with a 3.2 mm kerf at 45°. Slide 50.8 mm over, then 7.6 mm more.');
    expect(showText(text, BOTH)).toBe('Cross cut 13 slices 1 5/8″ (41.3 mm) wide with a 1/8″ (3.2 mm) kerf at 45°. Slide 2″ (50.8 mm) over, then 0.3″ (7.6 mm) more.');
  });

  it('a length typed with an inch mark is read, whichever mark the keyboard gives', () => {
    for (const mark of ['"', '″', '”', '“', '′′', "''", ' in', 'in.', '']) {
      expect(parseLength(`1${mark}`), mark).toBe(1);
      expect(parseLength(`3/4${mark}`), mark).toBe(0.75);
      expect(parseLength(`1 1/2${mark}`), mark).toBe(1.5);
    }
    // A foot mark is not an inch mark, and words are not lengths.
    expect(parseLength("1'")).toBeNull();
    expect(parseLength('one')).toBeNull();
  });

  it('a size typed in the other units is converted to the design\'s, and a bare number is in the design\'s own', () => {
    const DECIMAL: Units = { imperial: true, metric: false, decimal: true };
    // Millimetres typed into an imperial design become inches, shown as the design writes them.
    for (const text of ['43mm', '43 mm', '43MM', '4.3cm', '43mm.']) expect(typedLength(text, IMPERIAL), text).toBeCloseTo(43 / 25.4, 12);
    expect(fieldLength(typedLength('43mm', IMPERIAL)!, IMPERIAL)).toBe('1.693');
    expect(fieldLength(typedLength('25.4mm', IMPERIAL)!, IMPERIAL)).toBe('1');
    expect(fieldLength(typedLength('19.05 mm', IMPERIAL)!, IMPERIAL)).toBe('3/4');
    expect(fieldLength(typedLength('19.05mm', DECIMAL)!, DECIMAL)).toBe('0.75');
    // A bare number is inches in an imperial design and millimetres in a metric one.
    expect(typedLength('43', IMPERIAL)).toBe(43);
    expect(typedLength('1 1/2', IMPERIAL)).toBe(1.5);
    expect(typedLength('43', METRIC)).toBeCloseTo(43 / 25.4, 12);
    // Inches typed into a metric design, with the mark, become millimetres.
    expect(typedLength('3/4"', METRIC)).toBe(0.75);
    expect(typedLength('2 in', METRIC)).toBe(2);
    expect(fieldLength(typedLength('3/4"', METRIC)!, METRIC)).toBe('19.05');
    expect(fieldLength(16, METRIC)).toBe('406.4');
    expect(fieldLength(0.125, METRIC)).toBe('3.175');
    expect(fieldMark(METRIC)).toBe('mm');
    expect(fieldMark(IMPERIAL)).toBe('″');
    // Not lengths.
    for (const text of ['mm', 'abc mm', '43m', '']) expect(typedLength(text, IMPERIAL), text).toBeNull();
  });

  it('the arrow keys nudge by 1/16 inch, or by a millimetre in a metric design', () => {
    expect(nudged(1, 1, false, IMPERIAL)).toBe(1.0625);
    expect(nudged(1, -1, true, IMPERIAL)).toBe(0.75);
    expect(nudged(1, 1, false, METRIC) * 25.4).toBeCloseTo(26.4, 9);
    expect(nudged(1, -1, true, METRIC) * 25.4).toBeCloseTo(15.4, 9);
  });

  it('with neither unit on falls back to inches', () => {
    expect(sensible({ imperial: false, metric: false })).toEqual(IMPERIAL);
    expect(showLength(2, { imperial: false, metric: false })).toBe('2″');
  });

  it('leaves no inch mark in any starter design\'s instructions when metric alone is chosen', () => {
    for (const preset of PRESETS) {
      const list = buildCutList(run(preset.make()));
      // Most instructions give a length; a few, like turning the slices up, give none.
      expect(list.operations.filter((o) => /″/.test(o.text)).length, preset.key).toBeGreaterThan(2);
      for (const o of list.operations) {
        expect(showText(o.text, METRIC), `${preset.key}: ${o.title}`).not.toMatch(/″/);
      }
    }
  });
});
