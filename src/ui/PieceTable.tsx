import { speciesById } from '../model/species';
import type { Species, StockLine } from '../model/types';
import { showLength, type Units } from '../model/units';

/**
 * The pieces one step cuts, as a grid to read at the saw: how many, of which wood, and each
 * one's width (W), length (L) and height (H, its thickness), with what it is for. Nothing when the step cuts nothing.
 * Slices cut from a glued panel are of every wood in it, so their wood is left blank.
 */
export function PieceTable({ pieces, species, units }: { pieces: StockLine[]; species: Species[]; units: Units }) {
  if (!pieces.length) return null;
  return (
    <table className="piece-table">
      <thead><tr><th>Qty</th><th>Wood</th><th title="Width">W</th><th title="Length">L</th><th title="Height: the thickness">H</th><th>For</th></tr></thead>
      <tbody>
        {pieces.map((p, i) => (
          <tr key={i}>
            <td>{p.count}</td>
            <td>{p.species ? speciesById(species, p.species).name : ''}</td>
            <td>{showLength(p.width, units)}</td>
            <td>{showLength(p.length, units)}</td>
            <td>{showLength(p.thickness, units)}</td>
            <td>{p.use}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
