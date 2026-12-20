import { artFrom, newArtId } from '../model/inlay';
import { readSvg } from '../model/svg';
import type { Inlay, InlayArt, Species, Stage } from '../model/types';

/** A drawing read from a file, ready to go on a board, and the sentence that says what came in and what was left out. */
export interface ReadDrawing {
  art: InlayArt;
  /**
   * What to tell the user, after words for what was done with it: "Added", or "Replaced knife.svg
   * with". `sized` off leaves out what was done to its size to fit the board: a drawing that
   * takes another's place keeps that one's size, not its own.
   */
  note: (did: string, sized?: boolean) => string;
}

/**
 * Read a drawing from an SVG file for the board an inlay goes on (`board`, the glued panel, as measured when that is known), in a
 * wood the board is not made of, so that it shows. What the file had that cannot be inlaid is
 * said in the note. A file that cannot be read at all throws, with the reason as its message.
 */
export async function drawingFromFile(file: File, board: Stage, species: Species[], inlay: Inlay): Promise<ReadDrawing> {
  const drawing = readSvg(await file.text());
  const onBoard = new Set(board.slices[0].pieces.map((p) => p.species));
  const wood = (species.find((s) => s.id === 'walnut' && !onBoard.has(s.id)) ?? species.find((s) => !onBoard.has(s.id)) ?? species[0]).id;
  const art = artFrom(drawing, file.name, { length: board.size[0], width: board.size[2] }, species, wood, newArtId(inlay));
  const left = [
    drawing.left.open && `${drawing.left.open} open ${drawing.left.open === 1 ? 'line' : 'lines'}`,
    drawing.left.text && `${drawing.left.text} of text, which has to be turned into outlines in a drawing program`,
    drawing.left.images && `${drawing.left.images} ${drawing.left.images === 1 ? 'picture' : 'pictures'}`,
    drawing.left.other && `${drawing.left.other} drawn by reference`,
  ].filter(Boolean);
  const fitted = art.scale !== 1 ? ` It was too big for the board at the size the file says, and is shown at ${Math.round(art.scale * 100)}%.` : '';
  return {
    art,
    note: (did, sized = true) => `${did} ${art.shapes.length} ${art.shapes.length === 1 ? 'outline' : 'outlines'} from ${file.name}.${sized ? fitted : ''}${left.length ? ` Left out: ${left.join(', ')}.` : ''}`,
  };
}
