import { createContext, useContext } from 'react';
import { IMPERIAL, showLength, showSize, showText, type Units } from '../model/units';

/**
 * How lengths are written where this is read: the open design's notation and rounding (see
 * `unitsOf`), which the app provides so that the whole window agrees. The Tools dialog provides
 * another over the fields of the Shaper Origin and BenchPilot, which are in the Origin's units.
 */
export const UnitsContext = createContext<Units>(IMPERIAL);

/**
 * The functions that write lengths the way the open design asks: `len` one length, `size`
 * several multiplied together, and `text` a sentence from the recipe, which is written in exact
 * inches and has each length in it rewritten.
 */
export function useShow() {
  const units = useContext(UnitsContext);
  return {
    units,
    len: (v: number) => showLength(v, units),
    size: (values: number[]) => showSize(values, units),
    text: (sentence: string) => showText(sentence, units),
  };
}
