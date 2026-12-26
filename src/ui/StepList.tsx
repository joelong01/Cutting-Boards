import { Defaults } from '../model/defaults';
import { useContext, useState, type ReactNode } from 'react';
import { accentStrips, patternPeriod, withAccentStrips } from '../model/accent';
import { dimensionsOf, layupOf, sizingOf, withLayup } from '../model/design';
import { BUILT_TITLE, FEET_TITLE, FINISH_STEPS, SAND_TITLE, builtDiffers, stepTitle } from '../model/pipeline';
import { BOARD_SIDES, JIG_RADII, finishOf, grooveMarginNote, isEnd as isEndSide, moved, sideName, sideNotes, tooLongToStand, withSide } from '../model/finish';
import { inches as inchWords, roundTo } from '../model/fractions';
import { grainOf } from '../model/grain';
import { speciesById } from '../model/species';
import { newId } from '../model/presets';
import { fieldLength, fieldMark, type Units } from '../model/units';
import type { AccentStrip, BoardSide, Design, EdgeProfile, EdgeTool, Finish, FinishPart, GrooveSide, Inlay, PatternStrip, SideCut, Species, Stage, Step, StepType, StripSpec } from '../model/types';
import { Int, Len, SelectorEditor, SpeciesSelect } from './inputs';
import { InlayEditor } from './InlayEditor';
import { inlayAsBuilt, withArt, withoutArt } from '../model/inlay';
import { drawingFromFile } from './inlayFile';
import { ATTACH_TITLE, TAPE_TITLE, fileBase, fitNote, grooveFileFor, inlayPilot, shaperFiles, sidesFilesFor, turnAdvice } from '../model/shaper';
import { groovePlan } from '../model/pilot';
import { PilotPlan } from './PilotPlan';
import { desktop, download } from '../model/storage';
import { BEST_SHAPER, STAND_MOST } from '../model/tools';
import { UnitsContext, useShow } from './show';
import { originFor, pilotInUse, pilots, showStep, toolFor, withGrooveBy, withPilotJob, type Job, type OriginUse, type Tools, type Write } from '../model/tools';

interface Props {
  design: Design;
  stages: Stage[];
  species: Species[];
  selected: number;
  onSelect: (stageIndex: number) => void;
  onChange: (d: Design) => void;
  /**
   * The number shown on a card: the numbers its operations have in the view and the written
   * instructions, as "8" or "8–9". Without it cards are numbered by their place in the list.
   */
  numberOf?: (card: number) => string;
  /** The units a job's sizes are written in, from the shop's tools. Without it every field is in the board's own. */
  write?: Write;
  /** The shop's tools: a Make flat card names its thickness for the tool that does it. */
  tools?: Tools;
  /** Change the shop's tools: the groove's card gives the groove to the Origin or takes it back. Without it the card has no such tick. */
  onTools?: (tools: Tools) => void;
}

/** What each side of the board is called on the Side detail card, with where it is as the Top view draws the board. */
const SIDE_LABEL: Record<BoardSide, string> = { endA: 'End A (left)', endB: 'End B (right)', edgeA: 'Edge A (far)', edgeB: 'Edge B (near)' };

/** The steps that can be added to a recipe, in the order the toolbar's Add step menu lists them, each with what it does. */
export const ADDABLE: { type: StepType; hint: string }[] = [
  { type: 'crosscut', hint: 'Cut the panel into slices, square or at an angle' },
  { type: 'rip', hint: 'Saw the panel lengthways into strips' },
  { type: 'turn', hint: 'Roll slices 90° so the end grain faces up' },
  { type: 'flip', hint: 'Turn slices end for end, or face down' },
  { type: 'shift', hint: 'Slide slices along their length (brick, steps)' },
  { type: 'insert', hint: 'Add thin accent strips between slices' },
  { type: 'glue', hint: 'Glue the slices into a new panel' },
  { type: 'trim', hint: 'Square up the edges' },
  { type: 'flatten', hint: 'Take both faces down to a thickness' },
  { type: 'rotate', hint: 'Turn the panel 90° so the next cut is a rip' },
  { type: 'frame', hint: 'Glue a border round the panel, with a thin line inside it if you like' },
  { type: 'panel', hint: 'Set these slices aside and glue up a second panel, for a pattern one panel cannot make' },
  { type: 'combine', hint: 'Bring back the slices set aside and put a new slice after each' },
];


/**
 * The recipe from step 2 on as a list of cards: one per step and one for Finish, each with its
 * settings, result size and any error, plus the buttons that add steps. Step 1, milling and gluing
 * the strips, is the LayupEditor card above this list.
 */
export function StepList({ design, stages, species, selected, onSelect, onChange, numberOf = (card) => String(card + 1), write, tools, onTools }: Props) {
  const { len: inches, text } = useShow();
  const board = useContext(UnitsContext);
  /** A stage's warning or error, written the way its instruction is: for the tool that does the step. */
  const say = (words: string, st: Stage) => (write ? showStep(words, st.job, write, st.exact) : text(words));
  /** The blade's tilt for a rip: 0 is a square cut, and 30 rips the boards of a 3D board into diamond strips. */
  const tiltField = (step: Extract<Step, { type: 'rip' }>) => (
    <label className="field" title="How far the blade leans from upright. 0 is a square rip. 30° rips the boards of a 3D board into strips with a diamond cross-section; no other tilt makes diamonds that close into a hexagon.">
      <span>Blade tilt °</span>
      <input className="int" type="number" min={0} max={45} step={5} value={step.tilt ?? 0} onChange={(e) => setStep(step.id, { tilt: Number(e.target.value) || undefined })} />
    </label>
  );
  // With a saw kerf set under Dimensions every cut uses it, and the steps do not ask for their own.
  const ownKerf = dimensionsOf(design).kerf === undefined;
  // While the board size is held, counts are worked out, not typed.
  const held = design.autoFit !== false;
  /** A stage's size as length x width x thickness. */
  const sizeText = (s: Stage) => `${inches(s.size[0])} × ${inches(s.size[2])} × ${inches(s.size[1])}`;
  /** Change some fields of one step. */
  const setStep = (id: string, patch: Partial<Step>) =>
    onChange({ ...design, steps: design.steps.map((s) => (s.id === id ? ({ ...s, ...patch } as Step) : s)) });
  // Which patterned strip has its panel open for editing, as "step id:strip number", or null.
  const [openPanel, setOpenPanel] = useState<string | null>(null);
  const finish = finishOf(design);
  /** Which of the two jobs making this panel flat is: its stage says, by its grain. */
  const flatJob = (st: Stage): Job => (st.job === 'flattenAcross' ? 'flattenAcross' : 'flatten');
  // The finishing touches are routed, so their sizes are in the measurement of the tool that routs.
  const routed = write ? write('rout') : board;
  /** The choice of what an edge detail cuts, for the top or the bottom edge. */
  const profileField = (name: string, value: EdgeProfile, onPick: (p: EdgeProfile) => void) => (
    <label className="field"><span>Profile</span>
      <select aria-label={name} value={value} onChange={(e) => onPick(e.target.value as EdgeProfile)}>
        <option value="roundover">Round over</option>
        <option value="chamfer">Chamfer</option>
      </select>
    </label>
  );
  /** The choice of what a chamfer is cut with, for the top or the bottom edge. */
  const chamferTool = (name: string, value: EdgeTool, onPick: (by: EdgeTool | undefined) => void) => (
    <label className="field" title="A chamfer bit at the router follows rounded corners. The table saw, its blade at 45° with a thin rip jig, cuts straight along the four sides."><span>Tool</span>
      <select aria-label={name} value={value} onChange={(e) => onPick(e.target.value === 'saw' ? 'saw' : undefined)}>
        <option value="router">Router and chamfer bit</option>
        <option value="saw">Table saw and thin rip jig</option>
      </select>
    </label>
  );
  // A chamfer cut at the saw is written the way the saw is read.
  const sawn = write ? write('rip') : board;
  const sawUnder = finish.chamfer.profile !== 'roundover' && finish.chamfer.by === 'saw', sawOver = finish.roundover.profile === 'chamfer' && finish.roundover.by === 'saw';
  // A corner radius jig is marked with its radius in whole millimetres: R15, R20.
  const jigRadius = Math.round(finish.corners.radius * 25.4);
  /** Change part of the finishing options. */
  const setFinish = (patch: Partial<Finish>) => onChange({ ...design, finish: { ...finish, ...patch } });
  // The finishing steps, when the recipe ends in a panel, follow the last step: one for each
  // touch that is turned on, then the sanding.
  const firstFinish = design.steps.length;
  /** The number of the stage of a finishing step, or -1 when it is off or there is no panel to finish. */
  // A touch is one step but for a juice groove cut with the Origin, which is several: the card stands for the last, the one with the cut in it.
  const finishAt = (part: Stage['finish']) => stages.reduce((found, st, n) => (n >= firstFinish && st.finish === part ? n : found), -1);
  /** The number on a touch's card: its step's, or from its first step to its last when it is several. */
  const touchNumber = (part: Stage['finish'], at: number) => {
    const first = stages.findIndex((st, n) => n >= firstFinish && st.finish === part);
    return first < at ? `${numberOf(first).split('–')[0]}–${numberOf(at).split('–').pop()}` : numberOf(at);
  };
  // A juice groove cut with the Origin is cut inside a rectangle drawn on the tool, or along the line in a file: there is no template.
  const grooveByOrigin = !!tools && toolFor(tools, 'groove') === 'shaperOrigin';
  // The Origin as the shop uses it: its setup, and which of its jobs BenchPilot does.
  const origin: OriginUse = tools ? originFor(tools, board) : BEST_SHAPER;
  const grooveByPilot = pilots(origin, 'groove'), inlayByPilot = pilots(origin, 'inlay');
  // The file of a groove lined up with the pattern, or cut with BenchPilot, which the Origin's steps load: the same one Save writes beside the board with the inlay's.
  const grooveSaved = grooveFileFor(stages, finish.groove.align, origin, fileBase(design.name));
  // What to say under the groove's two choices of margin when the pattern sets it: the margin it gave, from the step that cuts the groove.
  const grooveStep = stages.find((st) => st.finish === 'groove' && st.groovePath);
  const grooveMargins = grooveStep ? grooveMarginNote(grooveStep.groovePath!, finish.groove) : undefined;
  // The step that cuts that groove, which says where it goes.
  const grooveCut = grooveSaved ? grooveStep : undefined;
  // The groove as BenchPilot is to cut it: the same plan its steps are written from.
  const groovePilot = grooveCut && grooveByPilot ? groovePlan(grooveCut.groovePath!, [grooveCut.size[0], grooveCut.size[2]], origin, grooveCut.lies === 'turned') : undefined;
  // A groove the Origin cuts in the face the inlay is in is cut while the board is fixed down for the inlay, wherever its card is: the step
  // before its cut is then the inlay's, the one that fixes the board down.
  const grooveAt = finishAt('groove'), grooveBefore = grooveAt > 0 ? stages[grooveAt - 1] : undefined;
  const grooveWithInlay = grooveBefore?.finish === 'inlay' && (grooveBefore.title === ATTACH_TITLE || grooveBefore.title === TAPE_TITLE);
  const grooved = write ? write('groove') : board;
  // The sides with a space for a sheet pan under them: the groove's card offers to leave the groove off them only when there is one.
  const panSides = finish.sides.on ? BOARD_SIDES.filter((at) => finish.sides.each[at] === 'pan') : [];
  const panSidesSaid = panSides.map(sideName).join(panSides.length === 2 ? ' and ' : ', ').replace(/, ([^,]*)$/, ' and $1');
  const anyTouch = finish.groove.on || finish.chamfer.on || finish.corners.on || finish.roundover.on || finish.inlay.on || finish.sides.on;
  // The side detail's cuts, from the step that makes them, and the files its steps place: the same ones Save writes beside the board.
  const sideCuts = stages.find((st, n) => n >= firstFinish && st.finish === 'sides' && st.sides)?.sides ?? [];
  const sidesSaved = sidesFilesFor(stages, origin, fileBase(design.name));
  /** Whether any side of the board has that cut picked for it. */
  const sidePicked = (cut: SideCut) => BOARD_SIDES.some((at) => finish.sides.each[at] === cut);
  // ---- the inlay: drawings brought in as SVG files, placed and given woods in a window of their own
  const inlay = finish.inlay;
  const [placing, setPlacing] = useState(false);
  // The drawing the placing window opens on: the one just added, or none for the first.
  const [placeArt, setPlaceArt] = useState<string | null>(null);
  const [inlayNote, setInlayNote] = useState<string | null>(null);
  // The board an inlay goes on: the glued panel the recipe ends in, if it does.
  const lastStep = stages[firstFinish - 1];
  const glued = lastStep && lastStep.kind === 'panel' && !lastStep.error ? lastStep : undefined;
  // Once the board has been measured, it is that board the inlay is placed on.
  const panel = glued && (stages[finishAt('built')] ?? glued);
  // The sides with a space for a sheet pan that are too long to stand up at the shop's Workstation: theirs is cut face down whatever is picked.
  const panPicked = BOARD_SIDES.filter((at) => finish.sides.each[at] === 'pan');
  const panLaid = panel && origin.workstation ? panPicked.filter((at) => tooLongToStand(panel.size, { stand: STAND_MOST }, at)) : [];
  const panAllLaid = panPicked.length > 0 && panLaid.length === panPicked.length;
  /**
   * Set the length, the width or the thickness the board was measured at, up to the 120 inches
   * of a side and the 12 of a thickness that a saved design keeps. Only a size that was typed is kept, and one that is the recipe's own is no measurement:
   * it is left off, so that side goes on following the recipe. The fields that call this take a
   * measurement up on Enter or on leaving, never at a pause in typing, and mark one over the 120
   * inches without taking it: a figure half typed, such as the 314 of 314mm in a design in
   * inches, would otherwise be read as inches and come back as 120.
   */
  const setBuilt = (patch: NonNullable<Design['built']>) => {
    if (!glued) return;
    const typed = { ...design.built, ...patch };
    const next = {
      ...(typed.length !== undefined && Math.abs(typed.length - glued.size[0]) > 1e-4 ? { length: Math.min(typed.length, 120) } : {}),
      ...(typed.width !== undefined && Math.abs(typed.width - glued.size[2]) > 1e-4 ? { width: Math.min(typed.width, 120) } : {}),
      ...(typed.thickness !== undefined && Math.abs(typed.thickness - glued.size[1]) > 1e-4 ? { thickness: Math.min(typed.thickness, 12) } : {}),
      // The inlay's wood: kept when it is not the thickness the design gives, up to the 2 inches a saved design keeps.
      ...(typed.inlay !== undefined && Math.abs(typed.inlay - inlay.stock) > 1e-4 ? { inlay: Math.min(typed.inlay, 2) } : {}),
    };
    const { built: _was, ...rest } = design;
    onChange(Object.keys(next).length ? { ...rest, built: next } : rest);
  };
  /** Change the inlay. */
  const setInlay = (next: Inlay) => setFinish({ inlay: next });
  /**
   * Bring a drawing in from an SVG file and put it on the board (`drawingFromFile`). What the
   * file had that cannot be inlaid is said, and so is a file that cannot be read at all.
   */
  const addDrawing = async (file: File) => {
    if (!panel) return;
    try {
      const { art, note } = await drawingFromFile(file, panel, species, inlay);
      setInlay(withArt(inlay, art));
      setInlayNote(note('Added'));
      setPlaceArt(art.id);
      setPlacing(true);
    } catch (e) {
      setInlayNote(e instanceof Error ? e.message : String(e));
    }
  };
  // The files the Origin is given: made when asked for, from the inlay as it is.
  const originFiles = panel && inlay.on ? shaperFiles(inlayAsBuilt(inlay, design.built?.inlay), [panel.size[0], panel.size[2]], origin, (id) => speciesById(species, id).name, fileBase(design.name)) : [];
  // The inlay as BenchPilot is to cut it: the same plan its steps are written from.
  const pilotInlay = panel && inlay.on && inlayByPilot ? inlayPilot(inlayAsBuilt(inlay, design.built?.inlay), [panel.size[0], panel.size[2]], origin) : undefined;
  /** A sentence of the model's about a cut of the Origin's, written the way the Origin is read. */
  const sayFor = (job: 'inlay' | 'groove') => (words: string) => (write ? showStep(words, job, write) : text(words));
  /**
   * The tick that gives one of the Origin's jobs to BenchPilot or takes it back into the hand: for an inlay and a groove the same choice
   * as in Tools, and for a side detail a choice made here alone. Nothing when the shop has no BenchPilot in use.
   */
  const pilotTick = (job: 'inlay' | 'groove' | 'sides') => tools && onTools && pilotInUse(tools) && (
    <label className="check pilot-tick" title={`Cut in Pilot Mode, with the Origin docked in BenchPilot. Unticked, this one job is cut with the Origin in the hand.${job === 'sides' ? '' : ' It is the same choice as in Tools.'}`}>
      <input type="checkbox" aria-label={`Cut the ${job === 'sides' ? 'side detail' : job} with BenchPilot`} checked={tools.shaper.pilot[job] !== false} onChange={(e) => onTools(withPilotJob(tools, job, e.target.checked))} />
      Cut with BenchPilot
    </label>
  );
  // What fitting the outlines to the Origin's small bit changes, said on the card.
  const fitted = panel && inlay.on ? fitNote(inlay, [panel.size[0], panel.size[2]], tools?.shaper ?? BEST_SHAPER) : undefined;
  /** Hand one of those files to the browser or the desktop shell to save. */
  const saveFile = (f: { name: string; text: string; type: string }) => {
    const url = URL.createObjectURL(new Blob([f.text], { type: f.type }));
    download(f.name, url);
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  };
  /**
   * The number on the inlay's card: the numbers of its steps, `mine`, from first to last. Its first, milling the wood for the
   * pieces, is done before the board is measured, so the measuring step lies between it and the rest: it is then written apart, as "6, 8–17".
   * A juice groove cut while the board is attached for the inlay has its step among the inlay's: the range runs over that step, which is
   * the number on the groove's own card.
   */
  const inlayNumber = (mine: number[]) => {
    const first = numberOf(mine[0]).split('–')[0], last = numberOf(mine[mine.length - 1]).split('–').pop();
    if (mine.length === 1) return first;
    if (mine[1] === mine[0] + 1) return `${first}–${last}`;
    const next = numberOf(mine[1]).split('–')[0];
    return `${first}, ${next === last ? next : `${next}–${last}`}`;
  };
  /**
   * The card for the inlay, a finishing step like the others, with its tick and its place in their order: the depth of its pockets and the thickness of its
   * wood, its drawings, and the ways in and out: add an SVG file, open the window that places it
   * and sets its woods, and save the files for the Shaper Origin. An inlay is many steps at the
   * bench; the card stands for them all, and clicking it shows the board with the inlay in it.
   */
  const inlayCard = () => {
    const mine = stages.flatMap((st, n) => (n >= firstFinish && st.finish === 'inlay' ? [n] : []));
    const at = mine.length ? mine[mine.length - 1] : -1, st = at >= 0 ? stages[mine[0]] : undefined;
    const title = 'Shaper Origin inlay';
    return (
      <div key="inlay" className={`step touch inlay-card${st && mine.includes(selected) ? ' selected' : ''}${inlay.on ? '' : ' off'}`} onClick={() => st && onSelect(at)}
        // A double click on the card opens the window that places the drawings, as its button does: not one in a field or on a
        // button, which is a double click meant for that.
        onDoubleClick={(e) => {
          if (!inlay.on || !panel || (e.target as HTMLElement).closest('input, select, button, label, textarea')) return;
          setPlaceArt(null);
          setPlacing(true);
        }}
        title={inlay.on && panel ? 'Double click to place the drawings and set their woods' : undefined}
      >
        <header>
          {st && <em>{inlayNumber(mine)}</em>}
          <label className="check" onClick={(e) => e.stopPropagation()}>
            <input type="checkbox" aria-label={title} checked={inlay.on} onChange={(e) => setInlay({ ...inlay, on: e.target.checked })} />
            {!st && <strong>{title}</strong>}
          </label>
          {st && <strong>{title}</strong>}
          <span className="icons" onClick={(e) => e.stopPropagation()}>
            <button title="Do this earlier" disabled={!moved(finish.order, 'inlay', -1)} onClick={() => setFinish({ order: moved(finish.order, 'inlay', -1) ?? finish.order })}>↑</button>
            <button title="Do this later" disabled={!moved(finish.order, 'inlay', 1)} onClick={() => setFinish({ order: moved(finish.order, 'inlay', 1) ?? finish.order })}>↓</button>
          </span>
        </header>
        {inlay.on && (
          <div className="params" onClick={(e) => e.stopPropagation()}>
            <div className="row">
              <Len label="Pocket depth" value={inlay.depth} min={0.03125} onChange={(depth) => setInlay({ ...inlay, depth })} />
              <Len label="Inlay wood thickness" value={inlay.stock} min={0.0625} title="How thick the wood for the pieces is milled. What it is thicker than the pocket is deep stands above the board until it is made flush." onChange={(stock) => setInlay({ ...inlay, stock })} />
            </div>
            <div className="row">
              <label className="check" title="Round every corner to the radius of the Origin's small bit, and leave out anything thinner than the bit, so that the pockets and the pieces can both be cut and fit each other. Unticked, the outlines are cut as drawn and sharp corners are squared by hand.">
                <input type="checkbox" aria-label="Round corners to the bit" checked={inlay.round !== false} onChange={(e) => { const { round: _, ...rest } = inlay; setInlay(e.target.checked ? rest : { ...rest, round: false }); }} />
                Round corners to the bit
              </label>
            </div>
            {panel && (inlay.turned || turnAdvice(inlay, [panel.size[0], panel.size[2]])) && (
              <small className="hint turn-note">
                {inlay.turned ? 'Cut with the board turned end for end at the Origin: edge B at the top, away from you. ' : ''}
                {turnAdvice(inlay, [panel.size[0], panel.size[2]]) && 'The inlay is in the corner farthest from you at the Origin: "At the Origin", in the window that places it, can put the other edge at the top.'}
              </small>
            )}
            {fitted && <small className="hint fit-note">{write ? showStep(fitted, 'inlay', write) : text(fitted)}</small>}
            {inlay.art.map((a) => (
              <div key={a.id} className="row drawing">
                <span>{a.name} · {a.shapes.length} {a.shapes.length === 1 ? 'outline' : 'outlines'}</span>
                <button title="Take this drawing off the board" onClick={() => { setInlayNote(null); setInlay(withoutArt(inlay, a.id)); }}>✕</button>
              </div>
            ))}
            <div className="row">
              <label className={`file-button${panel ? '' : ' disabled'}`} title="Bring in a drawing from an SVG file: one made for this board, or any downloaded. Only its closed shapes can be inlaid.">
                Add an SVG drawing…
                <input
                  type="file" accept=".svg,image/svg+xml" aria-label="Add an SVG drawing" disabled={!panel}
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    e.target.value = '';
                    if (file) void addDrawing(file);
                  }}
                />
              </label>
              <button className="place-inlay" disabled={!panel} onClick={() => { setPlaceArt(null); setPlacing(true); }} title="Add, replace and remove drawings, move, size and turn each on the board, and set the wood of each outline">Place and set woods…</button>
            </div>
            {inlayNote && <small className="hint inlay-note">{inlayNote}</small>}
            <label className="check test-tick" title={'Adds the two steps of a trial, "Test Inlay", before the board is scanned: the same pockets are cut in a piece of scrap from the file of test pockets, and the pieces are tried in them to verify that the inlay fits. Unticked, the step that scans the board only says that the fit can be tried.'}>
              <input type="checkbox" aria-label="Cut Test Pocket" checked={inlay.test === true} onChange={(e) => { const { test: _, ...rest } = inlay; setInlay(e.target.checked ? { ...rest, test: true } : rest); }} />
              Cut Test Pocket
            </label>
            {pilotTick('inlay')}
            {pilotInlay && (
              <PilotPlan
                plan={pilotInlay.pockets} what="Pockets" say={sayFor('inlay')}
                others={[
                  ...(pilotInlay.test ? [{ name: 'Trial cut in scrap', reach: pilotInlay.test }] : []),
                  ...pilotInlay.pieces.map((p) => ({ name: `${speciesById(species, p.wood).name} pieces`, reach: p.reach })),
                ]}
              />
            )}
            {originFiles.length > 0 && (
              <div className="origin-files">
                <small className="hint">{inlayByPilot ? 'Files for the Origin, made for BenchPilot: the pockets are marked to be emptied in one cut, and the pieces carry no depth. Copy them to the Origin (ShaperHub, or a USB stick).' : 'Files for the Origin: copy them to it (ShaperHub, or a USB stick).'} The instructions name each one where it is used.{desktop ? ' Save writes them all beside the board; a button here saves one by itself.' : ''}</small>
                {originFiles.map((f) => <button key={f.name} onClick={() => saveFile(f)} title={`Save ${f.name}`}>{f.name.slice(fileBase(design.name).length + 3)}</button>)}
              </div>
            )}
            <small className="hint">Best done before the corners and edges are cut, while the board's edges are square to set the Origin's grid from. Tick Shaper Origin under Tools to set its bits and settings, and whether it is on a Workstation.</small>
          </div>
        )}
        {st?.warning && <p className="warning">{say(st.warning, st)}</p>}
        {placing && panel && <InlayEditor inlay={inlay} board={panel} species={species} bit={(tools?.shaper ?? BEST_SHAPER).detailBit} first={placeArt} measured={{ length: design.built?.length !== undefined, width: design.built?.width !== undefined }} groove={finish.groove.on ? stages.find((st, n) => n >= firstFinish && st.groovePath)?.groovePath : undefined} onChange={setInlay} onClose={() => setPlacing(false)} />}
      </div>
    );
  };
  /**
   * The card for one finishing touch: a tick to have it or not, and its sizes when it is on. A
   * touch that is on is a numbered step, and clicking its card shows the board as that cut leaves it.
   * The board on show always has the touch being worked on. Going into one of its size fields
   * moves the view to this touch's step when the step on show is an earlier one, which does not
   * have the cut yet. A later step, or the finished board, already shows it and is left alone:
   * moving back from there would take the later cuts off the board, as if the groove had been
   * lost by changing the chamfer.
   */
  const touchCard = (part: FinishPart, fields: ReactNode, units: Units = routed) => {
    const at = finishAt(part), st = at >= 0 ? stages[at] : undefined;
    const on = finish[part].on;
    const title = FINISH_STEPS.find((t) => t.part === part)!.title;
    return (
      <div key={part} className={`step touch${st && (selected === at || (selected < at && stages[selected]?.finish === part)) ? ' selected' : ''}${on ? '' : ' off'}`} onClick={() => st && onSelect(at)}>
        <header>
          {st && <em>{touchNumber(part, at)}</em>}
          {/* Only the tick turns the touch on and off. The title is outside its label, so clicking
              the title selects the card like any other step's; a touch that is off has no step to
              select, so there its title works the tick instead. */}
          <label className="check" onClick={(e) => e.stopPropagation()}>
            <input type="checkbox" aria-label={title} checked={on} onChange={(e) => setFinish({ [part]: { ...finish[part], on: e.target.checked } })} />
            {!st && <strong>{title}</strong>}
          </label>
          {st && <strong>{title}</strong>}
          {/* The finishing steps can change places, but for the template, which goes with its groove, and the corners, which come before the edges. */}
          {part !== 'template' && (
            <span className="icons" onClick={(e) => e.stopPropagation()}>
              <button title="Do this earlier" disabled={!moved(finish.order, part, -1)} onClick={() => setFinish({ order: moved(finish.order, part, -1) ?? finish.order })}>↑</button>
              <button title="Do this later" disabled={!moved(finish.order, part, 1)} onClick={() => setFinish({ order: moved(finish.order, part, 1) ?? finish.order })}>↓</button>
            </span>
          )}
        </header>
        {/* A click anywhere in the card selects it: on a label, on the space round the fields, or on a field, which takes the focus as well. Tabbing into a field selects it too. */}
        {on && <div className="params" onFocus={() => st && onSelect(at)}><UnitsContext.Provider value={units}>{fields}</UnitsContext.Provider></div>}
        {st?.warning && <p className="warning">{say(st.warning, st)}</p>}
      </div>
    );
  };
  return (
    <section className="steps">
      {design.steps.map((step, i) => {
        // The strips have a card of their own, above this list.
        if (step.type === 'strips') return null;
        const st = stages[i];
        const before = stages[i - 1];
        // Every step after the first can be removed. None can be moved: each works on what the one
        // before it leaves, so the order of these steps is the board. A step goes where it is added.
        // The finishing steps below are different, and can change places.
        const pinned = i < 1;
        return (
          <div key={step.id} className={`step${selected === i ? ' selected' : ''}${st.error ? ' broken' : ''}`} onClick={() => onSelect(i)}>
            <header>
              <em>{numberOf(i)}</em>
              <strong>{stepTitle(step)}</strong>
              <span className="icons" onClick={(e) => e.stopPropagation()} style={pinned ? { display: 'none' } : undefined}>
                <button
                  title="Remove step"
                  onClick={() => {
                    onChange({ ...design, steps: design.steps.filter((s) => s.id !== step.id) });
                    onSelect(Math.min(selected, design.steps.length - 2));
                  }}
                >✕</button>
              </span>
            </header>
            {/* Clicks are left to reach the card, which selects it; a field clicked takes the focus as well. */}
            <div className="params" onFocus={() => onSelect(i)}>
              {step.type === 'rip' && !step.tilt && (
                <div className="row">
                  <Len label="Strip width" value={step.width} min={0.125} onChange={(width) => setStep(step.id, { width })} />
                  {ownKerf && <Len label="Kerf" value={step.kerf} onChange={(kerf) => setStep(step.id, { kerf })} />}
                  {tiltField(step)}
                </div>
              )}
              {step.type === 'rip' && !!step.tilt && (
                <>
                  <div className="row">
                    {tiltField(step)}
                    <Int
                      label={held ? 'Strips from each board (from target)' : 'Strips from each board'}
                      value={layupOf(design).repeat} min={1} max={40} disabled={held}
                      onChange={(repeat) => onChange(withLayup(design, { repeat }))}
                    />
                  </div>
                  <p className="note">Blade tilted {step.tilt}°. Each strip is a diamond in cross-section, about {inches(step.width)} on every side.</p>
                </>
              )}
              {step.type === 'crosscut' && (
                <div className="row">
                  <Len label="Slice width" value={step.width} min={0.0625} onChange={(width) => setStep(step.id, { width })} />
                  {ownKerf && <Len label="Kerf" value={step.kerf} onChange={(kerf) => setStep(step.id, { kerf })} />}
                  <Len
                    label="Spacer sawn out"
                    value={step.spacer ?? 0}
                    min={0}
                    title="For a cut that saws out spacer strips: how wide they are. The cut takes that much between slices, in more than one pass if the blade is thinner. 0 for an ordinary cut."
                    onChange={(spacer) => setStep(step.id, { spacer: spacer > 0 ? spacer : undefined })}
                  />
                  <label className="field">
                    <span>Angle °</span>
                    <input className="int" type="number" min={-75} max={75} step={5} value={step.angle} onChange={(e) => setStep(step.id, { angle: Number(e.target.value) || 0 })} />
                  </label>
                </div>
              )}
              {(step.type === 'turn' || step.type === 'flip' || step.type === 'shift') && (
                <>
                  {step.type === 'flip' && (
                    <label className="field">
                      <span>How</span>
                      <select value={step.how} onChange={(e) => setStep(step.id, { how: e.target.value as 'end' | 'face' })}>
                        <option value="end">End for end</option>
                        <option value="face">Face down</option>
                      </select>
                    </label>
                  )}
                  {/* A slide marked `half` is worked out from the strips, so there is no size to type until the mark is taken off. */}
                  {step.type === 'shift' && (
                    <label className="field" title="Slide by half of one repeat of the strips (a brick and the line beside it, in brickwork), worked out from them so it follows when their widths change. Untick to type a size.">
                      <span>Half a repeat</span>
                      <input type="checkbox" checked={!!step.half} onChange={(e) => {
                        // Unticked, the slide to type starts from what half a repeat is now, not from a size left over from before.
                        const z = sizingOf(design);
                        setStep(step.id, e.target.checked || !(z.period > 0) ? { half: e.target.checked || undefined } : { half: undefined, amount: z.period / 2 / (z.scale || 1) });
                      }} />
                    </label>
                  )}
                  {step.type === 'shift' && !step.half && <Len label="Slide by" value={step.amount} min={-48} onChange={(amount) => setStep(step.id, { amount })} />}
                  <SelectorEditor sel={step.sel} count={before.kind === 'slices' ? before.slices.length : 0} onChange={(sel) => setStep(step.id, { sel })} />
                </>
              )}
              {step.type === 'insert' && (() => {
                const accents = accentStrips(step);
                /** Replace this step's strips with a new list. */
                const setAccents = (next: AccentStrip[]) =>
                  onChange({ ...design, steps: design.steps.map((s) => (s.id === step.id ? withAccentStrips(step, next) : s)) });
                /** Change the wood or thickness of strip k. */
                const edit = (k: number, patch: Partial<AccentStrip>) => setAccents(accents.map((a, n) => (n === k ? { ...a, ...patch } : a)));
                /** Swap strip k with its neighbour d places away, if there is one. */
                const swap = (k: number, d: number) => {
                  const next = [...accents];
                  [next[k], next[k + d]] = [next[k + d], next[k]];
                  setAccents(next);
                };
                return (
                  <>
                    <div className="strips accents">
                      {accents.map((a, k) => (
                        <div className="strip-row" key={k}>
                          {a.pattern ? (
                            <button
                              className="patterned"
                              title="A slice of another glue-up: these strips, repeated across a panel this thick. Click to change its strips."
                              onClick={() => setOpenPanel(openPanel === `${step.id}:${k}` ? null : `${step.id}:${k}`)}
                            >
                              <b>Panel {openPanel === `${step.id}:${k}` ? '▾' : '▸'}</b> {a.pattern.map((st) => `${speciesById(species, st.species).name} ${inches(st.width)}`).join(', ')}
                            </button>
                          ) : (
                            <SpeciesSelect value={a.species} species={species} onChange={(id) => edit(k, { species: id })} />
                          )}
                          <Len value={a.thickness} min={0.03125} onChange={(thickness) => edit(k, { thickness })} />
                          <span className="icons">
                            <button title="Move up" disabled={k === 0} onClick={() => swap(k, -1)}>↑</button>
                            <button title="Move down" disabled={k === accents.length - 1} onClick={() => swap(k, 1)}>↓</button>
                            <button title="Duplicate" onClick={() => setAccents([...accents.slice(0, k + 1), { ...a }, ...accents.slice(k + 1)])}>⧉</button>
                            <button title="Remove" disabled={accents.length === 1} onClick={() => setAccents(accents.filter((_, n) => n !== k))}>✕</button>
                          </span>
                        </div>
                      ))}
                    </div>
                    {accents.map((a, k) => {
                      if (!a.pattern || openPanel !== `${step.id}:${k}`) return null;
                      const pattern = a.pattern;
                      /** Replace this panel's strips. */
                      const setPattern = (next: PatternStrip[]) => edit(k, { pattern: next });
                      /** Change one strip of the panel. */
                      const editStrip = (n: number, patch: Partial<PatternStrip>) => setPattern(pattern.map((st, m) => (m === n ? { ...st, ...patch } : st)));
                      /** Swap panel strip n with its neighbour d places away. */
                      const swapStrip = (n: number, d: number) => {
                        const next = [...pattern];
                        [next[n], next[n + d]] = [next[n + d], next[n]];
                        setPattern(next);
                      };
                      return (
                        <div className="panel-editor" key={`panel-${k}`}>
                          <p className="note">This strip is a slice of a second glue-up. Its strips, in order across the panel, repeating every {inches(patternPeriod(a))}:</p>
                          {pattern.map((st, n) => (
                            <div className="panel-strip" key={n}>
                              <div className="strip-row">
                                <SpeciesSelect value={st.species} species={species} onChange={(id) => editStrip(n, { species: id })} />
                                <Len value={st.width} min={0.03125} onChange={(width) => editStrip(n, { width })} />
                                <span className="icons">
                                  <button title="Move up" disabled={n === 0} onClick={() => swapStrip(n, -1)}>↑</button>
                                  <button title="Move down" disabled={n === pattern.length - 1} onClick={() => swapStrip(n, 1)}>↓</button>
                                  <button title="Remove" disabled={pattern.length === 1} onClick={() => setPattern(pattern.filter((_, m) => m !== n))}>✕</button>
                                </span>
                              </div>
                              <div className="strip-row faced">
                                <label className="check" title="A plank with a layer of another wood glued to both faces before it goes into the panel. The plank and its two faces together are as thick as the panel.">
                                  <input
                                    type="checkbox"
                                    checked={!!st.faces}
                                    onChange={(e) => editStrip(n, { faces: e.target.checked ? { species: pattern.find((x) => x.species !== st.species)?.species ?? st.species, thickness: Defaults.ThinnestStrip } : undefined })}
                                  />
                                  Faced both sides
                                </label>
                                {st.faces && (
                                  <>
                                    <SpeciesSelect value={st.faces.species} species={species} onChange={(id) => editStrip(n, { faces: { ...st.faces!, species: id } })} />
                                    <Len value={st.faces.thickness} min={0.03125} onChange={(thickness) => editStrip(n, { faces: { ...st.faces!, thickness } })} />
                                  </>
                                )}
                              </div>
                            </div>
                          ))}
                          <div className="row">
                            <button onClick={() => setPattern([...pattern, { species: pattern[pattern.length - 1].species, width: pattern[pattern.length - 1].width }])}>+ Add panel strip</button>
                            <Len label="First strip starts, from edge A" value={a.offset ?? 0} onChange={(offset) => edit(k, { offset })} />
                          </div>
                        </div>
                      );
                    })}
                    <div className="row">
                      <button onClick={() => setAccents([...accents, { species: accents[accents.length - 1].species, thickness: accents[accents.length - 1].thickness }])}>+ Add strip</button>
                      <Int label="After every" value={step.every} min={1} max={50} onChange={(every) => setStep(step.id, { every })} />
                    </div>
                    {accents.some((a) => a.pattern) && (
                      <div className="row">
                        <Len
                          label="Slide every other one along by"
                          title="Patterned strips in every other gap are slid this far towards edge B, so two rows of a pattern alternate. 0 leaves them all alike."
                          value={step.stagger ?? 0}
                          onChange={(stagger) => setStep(step.id, { stagger })}
                        />
                      </div>
                    )}
                    <label className="check" title="Also puts the strips on the outside of the first and last slice, so the pattern is closed at both ends of the board.">
                      <input type="checkbox" checked={step.ends === true} onChange={(e) => setStep(step.id, { ends: e.target.checked })} />
                      Also on the outside of the first and last slice
                    </label>
                    {accents.length > 1 && (
                      <p className="note">
                        Each gap gets these {accents.length} strips together, in this order: {inches(accents.reduce((t, a) => t + a.thickness, 0))} in all.
                      </p>
                    )}
                  </>
                );
              })()}
              {step.type === 'trim' && (
                <>
                  <label className="check">
                    <input type="checkbox" checked={step.auto} onChange={(e) => setStep(step.id, { auto: e.target.checked })} />
                    Trim ragged long edges automatically
                  </label>
                  <div className="row">
                    <Len label="Extra off edge A" value={step.z0} onChange={(z0) => setStep(step.id, { z0 })} />
                    <Len label="Edge B" value={step.z1} onChange={(z1) => setStep(step.id, { z1 })} />
                    <Len label="End A" value={step.x0} onChange={(x0) => setStep(step.id, { x0 })} />
                    <Len label="End B" value={step.x1} onChange={(x1) => setStep(step.id, { x1 })} />
                  </div>
                </>
              )}
              {step.type === 'panel' && (() => {
                /** Replace this panel's strips. */
                const setStrips = (strips: StripSpec[]) => setStep(step.id, { strips });
                /** Change one strip of the panel. */
                const editStrip = (n: number, patch: Partial<StripSpec>) => setStrips(step.strips.map((st, m) => (m === n ? { ...st, ...patch } : st)));
                /** Swap strip n with its neighbour d places away. */
                const swapStrip = (n: number, d: number) => {
                  const next = [...step.strips];
                  [next[n], next[n + d]] = [next[n + d], next[n]];
                  setStrips(next);
                };
                const auto = step.repeat === undefined && step.length === undefined;
                const made = st.error ? null : st;
                return (
                  <>
                    <div className="row">
                      <Len label="Thickness" value={step.thickness} min={0.125} onChange={(thickness) => setStep(step.id, { thickness })} />
                      <Len
                        label="Extra width"
                        title="How much wider than the set-aside slices are long to make this panel, so its slices can be slid along later and still cover them."
                        value={step.extra}
                        onChange={(extra) => setStep(step.id, { extra })}
                      />
                    </div>
                    <div className="strips">
                      {step.strips.map((sp, n) => (
                        <div className="panel-strip" key={sp.id}>
                          <div className="strip-row">
                            <SpeciesSelect value={sp.species} species={species} onChange={(id) => editStrip(n, { species: id })} />
                            <Len value={sp.width} min={0.03125} onChange={(width) => editStrip(n, { width })} />
                            <span className="icons">
                              <button title="Move up" disabled={n === 0} onClick={() => swapStrip(n, -1)}>↑</button>
                              <button title="Move down" disabled={n === step.strips.length - 1} onClick={() => swapStrip(n, 1)}>↓</button>
                              <button title="Duplicate" onClick={() => setStrips([...step.strips.slice(0, n + 1), { ...sp, id: newId() }, ...step.strips.slice(n + 1)])}>⧉</button>
                              <button title="Remove" disabled={step.strips.length === 1} onClick={() => setStrips(step.strips.filter((_, m) => m !== n))}>✕</button>
                            </span>
                          </div>
                          <div className="strip-row faced">
                            <label className="check" title="A plank with a layer of another wood glued to both faces before it goes into the panel. The plank and its two faces together are as thick as the panel; flattening the panel thins the faces.">
                              <input
                                type="checkbox"
                                checked={!!sp.faces}
                                onChange={(e) => editStrip(n, { faces: e.target.checked ? { species: step.strips.find((x) => x.species !== sp.species)?.species ?? sp.species, thickness: 0.1875 } : undefined })}
                              />
                              Faced both sides
                            </label>
                            {sp.faces && (
                              <>
                                <SpeciesSelect value={sp.faces.species} species={species} onChange={(id) => editStrip(n, { faces: { ...sp.faces!, species: id } })} />
                                <Len value={sp.faces.thickness} min={0.03125} onChange={(thickness) => editStrip(n, { faces: { ...sp.faces!, thickness } })} />
                              </>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                    <div className="row">
                      <button onClick={() => setStrips([...step.strips, { id: newId(), species: step.strips.at(-1)?.species ?? 'maple', width: 1 }])}>+ Add strip</button>
                    </div>
                    <label className="check" title="When on, the panel is made just wide enough and long enough for the slices set aside. Untick to enter the repeat count and stock length yourself.">
                      <input
                        type="checkbox"
                        checked={auto}
                        onChange={(e) => setStep(step.id, e.target.checked
                          ? { repeat: undefined, length: undefined }
                          : { repeat: Math.max(1, Math.round((made?.size[2] ?? 12) / Math.max(0.125, step.strips.reduce((w, x) => w + x.width, 0)))), length: made?.size[0] ?? 12 })}
                      />
                      Size it to the slices set aside
                    </label>
                    {!auto && (
                      <div className="row">
                        <Int label="Repeat pattern" value={step.repeat ?? 1} min={1} max={80} onChange={(repeat) => setStep(step.id, { repeat })} />
                        <Len label="Stock length" value={step.length ?? 12} min={1} onChange={(length) => setStep(step.id, { length })} />
                      </div>
                    )}
                  </>
                );
              })()}
              {step.type === 'frame' && (
                <>
                  <div className="row">
                    <label className="field"><span>Border</span>
                      <SpeciesSelect value={step.species} species={species} onChange={(id) => setStep(step.id, { species: id })} />
                    </label>
                    <Len label="Width" value={step.width} min={0.25} onChange={(width) => setStep(step.id, { width })} />
                    {/* Only an end-grain border is made of blocks; an edge-grain one is four whole pieces. */}
                    {grainOf(design) === 'end' && <Len label="Blocks about" title="On an end-grain board the border is made of blocks about this long, glued edge to edge." value={step.block} min={0.5} onChange={(block) => setStep(step.id, { block })} />}
                  </div>
                  <div className="row">
                    <label className="field"><span>Line inside it</span>
                      <SpeciesSelect value={step.lineSpecies} species={species} onChange={(id) => setStep(step.id, { lineSpecies: id })} />
                    </label>
                    <Len label="Line (0 for none)" value={step.line} onChange={(line) => setStep(step.id, { line })} />
                    <label className="field" title="The four border pieces run from corner to corner and meet at 45°, so no end of a piece shows. Unticked, the two long sides cover the ends of the other two.">
                      <span>Mitred corners</span>
                      <input type="checkbox" checked={!!step.mitre} onChange={(e) => setStep(step.id, { mitre: e.target.checked || undefined })} />
                    </label>
                  </div>
                  {!!step.give && <small className="hint">Cut {inches(step.width + step.give)} wide: the border takes up what rounding the squares does to the board's size.</small>}
                </>
              )}
              {/* The tool is set to a thickness, so that comes first: typing it shares what comes off between the
                  two faces. The panel's grain says which job this is, and so which tool: the three sizes are in
                  that tool's measurement, and the thickness is "Sand to" at a drum sander. */}
              {step.type === 'flatten' && (
                <UnitsContext.Provider value={write ? write(flatJob(st)) : board}>
                  <div className="row">
                    {before && (
                      <Len
                        label={tools && toolFor(tools, flatJob(st)) === 'drumSander' ? 'Sand to' : 'Plane to'}
                        title="How thick this step leaves the panel. Typing it takes the same off the top and the bottom."
                        value={st.error ? Math.max(0, before.size[1] - step.top - step.bottom) : st.size[1]}
                        min={0.125}
                        onChange={(to) => {
                          // On the board's rounding steps, as the step is when it is done, so the three fields agree:
                          // the whole of what comes off first, then half of it off the top and the rest off the bottom.
                          const grid = dimensionsOf(design).rounding;
                          const all = roundTo(Math.max(0, before.size[1] - to), grid);
                          const top = roundTo(all / 2, grid);
                          setStep(step.id, { top, bottom: all - top });
                        }}
                      />
                    )}
                    <Len label="Off the top" value={step.top} onChange={(top) => setStep(step.id, { top })} />
                    <Len label="Off the bottom" value={step.bottom} onChange={(bottom) => setStep(step.id, { bottom })} />
                  </div>
                </UnitsContext.Provider>
              )}
            </div>
            <input
              className="step-note"
              aria-label="Note"
              placeholder="Add a note to this step's instruction"
              title="Anything to add to this step's instruction that its sizes do not say: what to line a cut up with, say."
              value={step.note ?? ''}
              onChange={(e) => setStep(step.id, { note: e.target.value || undefined })}
            />
            {st.error && <p className="error">{say(st.error, st)}</p>}
            {st.warning && <p className="warning">{say(st.warning, st)}</p>}
            {!st.error && (
              <p className="result">
                {st.kind === 'slices' ? `${st.slices.length} slices · ` : ''}{sizeText(st)}{st.aside ? ` · ${st.aside.length} slices set aside` : ''}
              </p>
            )}
          </div>
        );
      })}
      <h3 className="finishing">Finishing</h3>
      {glued && finishAt('built') >= 0 && (() => {
        const at = finishAt('built');
        // The inlay as it is cut for the wood as measured, when the board has an inlay and its wood is not as designed.
        const cut = inlay.on ? inlayAsBuilt(inlay, design.built?.inlay) : inlay;
        const differs = builtDiffers(glued.size, design.built) || cut !== inlay;
        return (
          <div className={`step touch built${selected === at ? ' selected' : ''}`} onClick={() => onSelect(at)}>
            <header><em>{numberOf(at)}</em><strong>{BUILT_TITLE}</strong></header>
            <div className="row" onClick={(e) => e.stopPropagation()}>
              <Len onLeave label="Length as built" value={design.built?.length ?? glued.size[0]} min={1} max={120} title="The length of the glued board as you measured it, from end A to end B." onChange={(length) => setBuilt({ length })} />
              <Len onLeave label="Width as built" value={design.built?.width ?? glued.size[2]} min={1} max={120} title="The width of the glued board as you measured it, from edge A to edge B." onChange={(width) => setBuilt({ width })} />
              <Len onLeave label="Thickness as built" value={design.built?.thickness ?? glued.size[1]} min={0.25} max={12} title="The thickness of the glued board as you measured it, with calipers. A handle or a space for a sheet pan in a side is placed across it, and the file for the Shaper Origin is drawn as wide as the board is thick." onChange={(thickness) => setBuilt({ thickness })} />
              {inlay.on && <Len onLeave label="Inlay wood as built" value={cut.stock} min={1 / 16} max={Math.min(2, design.built?.thickness ?? glued.size[1])} title={`The thickness of the wood milled for the inlay's pieces, as you measured it, in ${fieldMark(board) === 'mm' ? 'millimetres' : 'inches: for millimetres type mm after the number, as 6.7mm'}. It cannot be thicker than the board. The pieces are cut through it, and the pockets are made deeper or shallower by the difference from the design.`} onChange={(stock) => setBuilt({ inlay: stock })} />}
              <button className="as-designed" disabled={!differs} onClick={() => setBuilt({ length: glued.size[0], width: glued.size[2], thickness: glued.size[1], inlay: inlay.stock })} title="Take the board, and the inlay's wood, to be the size the design makes them">As designed</button>
            </div>
            <small className="hint built-note">
              {cut !== inlay && `The inlay's wood is ${fieldLength(cut.stock, board)}${fieldMark(board)} thick as measured, not ${fieldLength(inlay.stock, board)}${fieldMark(board)}: its pieces are cut through that, and the pockets ${fieldLength(cut.depth, board)}${fieldMark(board)} deep. `}
              {builtDiffers(glued.size, design.built)
                ? `The finishing steps, the juice groove and the inlay are worked out for the board as measured. The recipe makes it ${fieldLength(glued.size[0], board)}${fieldMark(board)} × ${fieldLength(glued.size[2], board)}${fieldMark(board)}${design.built?.thickness !== undefined ? ` and ${fieldLength(glued.size[1], board)}${fieldMark(board)} thick` : ''}, and is not changed. Print the steps from here and export the Origin's files again.`
                : 'Measure the board once it is glued and flat. If it is not this size, type what you measured: the finishing steps, the juice groove and the inlay are then worked out for the real board. The recipe is not changed.'}
            </small>
          </div>
        );
      })()}
      {(() => {
        // One card for each finishing step, shown in the order they are done.
        const cards: Record<FinishPart | 'inlay', ReactNode> = {
        inlay: inlayCard(),
        // The side detail: for each of the four sides nothing, a handle or a space for a sheet pan. Its sizes are the Origin's to cut, so they are written as the Origin is read.
        sides: touchCard('sides', (
          <>
            {[BOARD_SIDES.slice(0, 2), BOARD_SIDES.slice(2)].map((pair) => (
              <div className="row side-each" key={pair[0]}>
                {pair.map((at) => (
                  <label className="field" key={at} title="What is cut in this side of the board, as the Top view draws it: end A on the left, end B on the right, edge A away from you and edge B toward you. A handle is a slot with rounded ends in the middle of the side, and one picked here is picked for the side across from it too. A space for a sheet pan is cut into the side at the bottom of it, so that a pan slides under the edge of the board to take what is scraped off it; under two sides across from each other, the spaces are also what the board is lifted by."><span>{SIDE_LABEL[at]}</span>
                    <select aria-label={`Side detail: ${sideName(at)}`} value={finish.sides.each[at]} onChange={(e) => setFinish({ sides: { ...finish.sides, each: withSide(finish.sides.each, at, e.target.value as SideCut) } })}>
                      <option value="none">Nothing</option>
                      <option value="handle">A handle</option>
                      <option value="pan">A space for a sheet pan</option>
                    </select>
                  </label>
                ))}
              </div>
            ))}
            {(sidePicked('handle') || sidePicked('pan')) && (
              <div className="row">
                {sidePicked('handle') && <Len label="Handle depth" title="How far each handle goes into the side of the board." value={finish.sides.depth} min={0.125} onChange={(depth) => setFinish({ sides: { ...finish.sides, depth } })} />}
                {sidePicked('pan') && <Len label="Space depth" title="How deep the space is cut into the side of the board, which is how far under the board the pan slides." value={finish.sides.reach} min={0.25} onChange={(reach) => setFinish({ sides: { ...finish.sides, reach } })} />}
                {sidePicked('pan') && (
                  <label className="field" title={sideCuts.some((p) => p.pan?.face)
                    ? "The bit the space is emptied with, through the bottom face of the board. It rounds the two inside corners of the space, seen from below, to half its own width, and the board is drawn so. The juice groove's bit is round-bottomed: it rounds the walls of the space into the wood over the pan as well, and is one bit fewer to fit when the groove is cut with it too."
                    : "The bit the space is emptied with, through the side of the board. It rounds the two upper corners of the space, as the side shows them, to half its own width, and the board is drawn so. The juice groove's bit is round-bottomed: it rounds the back of the space as well, and is one bit fewer to fit when the groove is cut with it too."}><span>Bit for the space</span>
                    <select aria-label="Bit for the sheet pan space" value={finish.sides.panBit ?? 'clear'} onChange={(e) => setFinish({ sides: { ...finish.sides, panBit: e.target.value === 'groove' ? 'groove' : undefined } })}>
                      <option value="clear">{sayFor('inlay')(`The Origin's ${inchWords(origin.clearBit)} bit`)}</option>
                      <option value="groove">{sayFor('inlay')(`The juice groove's ${inchWords(finish.groove.width)} bit, round-bottomed`)}</option>
                    </select>
                  </label>
                )}
                {sidePicked('pan') && (
                  <label className="field" title={sayFor('inlay')(`How the board is held to have the space cut. On edge, the board is stood up with that side up and the space is cut through the side, only as deep as it goes in: the easier of the two. Face down, the board lies bottom face up and the space is cut through the bottom face, as deep as the space is high, which takes a long bit: the Origin says "Cut depth is too large" when it cannot go that deep with the one fitted. A Workstation takes a side no longer than ${inchWords(STAND_MOST)} stood up: under a longer side the space is cut face down, and this is greyed.`)}><span>Cut the space</span>
                    <select aria-label="How the sheet pan space is cut" disabled={panAllLaid} value={panAllLaid || finish.sides.panFace ? 'face' : 'edge'} onChange={(e) => setFinish({ sides: { ...finish.sides, panFace: e.target.value === 'face' ? true : undefined } })}>
                      <option value="edge" disabled={panAllLaid}>On edge, the board stood up</option>
                      <option value="face">Face down, through the bottom face</option>
                    </select>
                  </label>
                )}
              </div>
            )}
            {sidePicked('pan') && (
              <div className="row">
                <Len label="Pan length" value={finish.sides.pan.length} min={1} onChange={(length) => setFinish({ sides: { ...finish.sides, pan: { ...finish.sides.pan, length } } })} />
                <Len label="Pan width" value={finish.sides.pan.width} min={1} onChange={(width) => setFinish({ sides: { ...finish.sides, pan: { ...finish.sides.pan, width } } })} />
                <Len label="Pan height" title="How tall the pan stands on the counter, rim and all. Each space is that high and a little more, less the height of the feet when the board has them." value={finish.sides.pan.height} min={0.125} onChange={(height) => setFinish({ sides: { ...finish.sides, pan: { ...finish.sides.pan, height } } })} />
              </div>
            )}
            {!sidePicked('handle') && !sidePicked('pan') && <small className="hint side-note">Pick what is cut in each side. Nothing is cut, and there is no step, until a side has a handle or a space for a sheet pan.</small>}
            {panLaid.length > 0 && panel && <small className="hint side-note pan-laid">{sayFor('inlay')(`${panLaid.map((at) => `${sideName(at)} is ${inchWords(isEndSide(at) ? panel.size[2] : panel.size[0])} long`).join(' and ').replace(/^e/, 'E')}, more than the ${inchWords(STAND_MOST)} a Workstation takes stood up: the space under ${panLaid.length > 1 ? 'each' : 'it'} is cut face down, through the bottom face, as deep as the space is high. The bit needs cutting edges that long, and the Origin has to reach that deep with it: with a short bit it says "Cut depth is too large", and does not.`)}</small>}
            {sideCuts.length > 0 && <small className="hint side-note">{sayFor('inlay')(sideNotes(sideCuts).join(' '))}</small>}
            {pilotTick('sides')}
            {sidesSaved.length > 0 && (
              <div className="origin-files">
                <small className="hint">Cut with the Shaper Origin from {sidesSaved.length > 1 ? 'files' : 'a file'}{sideCuts.some((p) => p.pan?.face) ? '' : ', the board stood up with the side that is cut up'}: copy {sidesSaved.length > 1 ? 'them' : 'it'} to the Origin (ShaperHub, or a USB stick). The instructions place {sidesSaved.length > 1 ? 'each' : 'it'} and cut it.{desktop ? ` Save writes ${sidesSaved.length > 1 ? 'them' : 'it'} beside the board.` : ''}</small>
                {sidesSaved.map((file) => <button key={file.name} onClick={() => saveFile(file)} title={`Save ${file.name}`}>{file.name.slice(fileBase(design.name).length + 3)}</button>)}
              </div>
            )}
          </>
        ), write ? write('inlay') : board),
        corners: touchCard('corners', (
        <div className="row">
          <label className="field" title="How the corners are rounded: at the router table with a corner radius jig, or marked, sawn and sanded by hand."><span>Tool</span>
            <select
              aria-label="Corner tool"
              value={finish.corners.by ?? 'hand'}
              onChange={(e) => {
                if (e.target.value !== 'jig') return setFinish({ corners: { on: finish.corners.on, radius: finish.corners.radius } });
                // Going over to a jig takes the jig nearest the radius there was.
                const mm = JIG_RADII.reduce((best, r) => (Math.abs(r - jigRadius) < Math.abs(best - jigRadius) ? r : best));
                return setFinish({ corners: { ...finish.corners, by: 'jig', radius: mm / 25.4 } });
              }}
            >
              <option value="jig">Router table and corner radius jig</option>
              <option value="hand">Saw and sand to a line</option>
            </select>
          </label>
          {finish.corners.by === 'jig' ? (
            <label className="field" title="The radius marked on the jig, in millimetres: 15 for a jig marked R15."><span>Jig radius R</span>
              <input
                className="int" type="number" aria-label="Jig radius" min={1} step={1} list="jig-radii" value={jigRadius}
                onChange={(e) => Number(e.target.value) >= 1 && setFinish({ corners: { ...finish.corners, radius: Math.round(Number(e.target.value)) / 25.4 } })}
              />
              <datalist id="jig-radii">{JIG_RADII.map((r) => <option key={r} value={r} />)}</datalist>
            </label>
          ) : (
            <Len label="Corner radius" value={finish.corners.radius} min={0.0625} onChange={(radius) => setFinish({ corners: { ...finish.corners, radius } })} />
          )}
        </div>
      )),
      chamfer: touchCard('chamfer', (
        <div className="row">
          {profileField('Bottom edge profile', finish.chamfer.profile ?? 'chamfer', (profile) => setFinish({ chamfer: { ...finish.chamfer, profile } }))}
          {finish.chamfer.profile !== 'roundover' && chamferTool('Bottom edge tool', finish.chamfer.by ?? 'router', (by) => setFinish({ chamfer: { ...finish.chamfer, by } }))}
          <Len label={finish.chamfer.profile === 'roundover' ? 'Roundover (bit)' : 'Chamfer'} value={finish.chamfer.size} min={0.0625} onChange={(size) => setFinish({ chamfer: { ...finish.chamfer, size } })} />
        </div>
      ), sawUnder ? sawn : routed),
      roundover: touchCard('roundover', (
        <div className="row">
          {profileField('Top edge profile', finish.roundover.profile ?? 'roundover', (profile) => setFinish({ roundover: { ...finish.roundover, profile } }))}
          {finish.roundover.profile === 'chamfer' && chamferTool('Top edge tool', finish.roundover.by ?? 'router', (by) => setFinish({ roundover: { ...finish.roundover, by } }))}
          <Len label={finish.roundover.profile === 'chamfer' ? 'Chamfer' : 'Roundover (bit)'} value={finish.roundover.radius} min={0.03125} onChange={(radius) => setFinish({ roundover: { ...finish.roundover, radius } })} />
        </div>
      ), sawOver ? sawn : routed),
      template: finish.groove.on && !grooveByOrigin && touchCard('template', (
        <>
          <div className="row">
            <Len label="Strip width" value={finish.template.stripWidth} min={0.5} onChange={(stripWidth) => setFinish({ template: { ...finish.template, stripWidth } })} />
            <Len label="Thickness" value={finish.template.thickness} min={0.125} onChange={(thickness) => setFinish({ template: { ...finish.template, thickness } })} />
          </div>
          <small className="hint">A frame stuck to the top, inside the groove. The router rests on it and the bit's bearing runs round its outside edge.</small>
        </>
      ), grooved),
      groove: touchCard('groove', (
        <>
          <div className="groove-margin" role="radiogroup" aria-label="How the juice groove's margin is set">
            <div>
              <label className="check" title="The groove's outer edge is exactly this far in from every edge of the board.">
                <input type="radio" name="groove-margin" checked={!finish.groove.align} onChange={() => setFinish({ groove: { ...finish.groove, align: false } })} />
                Set the juice groove margin to this value:
              </label>
              <Len name="Juice groove margin" value={finish.groove.inset} title="How far the groove's outer edge is in from every edge of the board. With the margin based on the board pattern, it is where the groove aims." onChange={(inset) => setFinish({ groove: { ...finish.groove, inset } })} />
            </div>
            <label className="check" title="Moves the groove to the nearest place to that value that sits evenly on the pattern: centred in a row of blocks or on an accent line. All four sides move together, so the margin is the same all round.">
              <input type="radio" name="groove-margin" checked={finish.groove.align} onChange={() => setFinish({ groove: { ...finish.groove, align: true } })} />
              Set the juice groove margin based on the board pattern
            </label>
            {/* In the units the field beside it is in, which are the groove's tool's and not always the design's. */}
            {grooveMargins && <small className="hint groove-margins">{sayFor('groove')(grooveMargins)}</small>}
          </div>
          <div className="row">
            <label className="field" title="The face the groove is cut in. The bottom keeps it clear of an inlay in the top, and leaves a plain face to turn up."><span>Face</span>
              <select aria-label="Juice groove face" value={finish.groove.side ?? 'top'} onChange={(e) => setFinish({ groove: { ...finish.groove, side: e.target.value as GrooveSide } })}>
                <option value="top">Top</option>
                <option value="bottom">Bottom</option>
              </select>
            </label>
            <Len label="Width (bit)" value={finish.groove.width} min={0.125} onChange={(width) => setFinish({ groove: { ...finish.groove, width } })} />
            <Len label="Depth" value={finish.groove.depth} min={0.0625} onChange={(depth) => setFinish({ groove: { ...finish.groove, depth } })} />
            <Len
              label="Path corner radius"
              value={finish.groove.cornerRadius}
              title="How tightly the centre of the bit turns each corner. 0 is a router guided by straight rails, or a Shaper Origin following square corners: the outside of the groove's corner takes the bit's own radius and the inside stays sharp."
              onChange={(cornerRadius) => setFinish({ groove: { ...finish.groove, cornerRadius } })}
            />
          </div>
          {panSides.length > 0 && (
            <label className="check for-pan" title="Cuts no groove over a space for a sheet pan. The groove still comes round the corner and along that side: it stops in a round end where the space begins and starts again where it ends, so what runs off the board between falls into the pan.">
              <input type="checkbox" aria-label="No groove over a sheet pan space" checked={!!finish.groove.forPan} onChange={(e) => setFinish({ groove: { ...finish.groove, forPan: e.target.checked } })} />
              No groove over the {panSides.length > 1 ? 'spaces' : 'space'} for a sheet pan under {panSidesSaid}
            </label>
          )}
          {tools && onTools && (
            <label className="check" title="Cuts the groove with a Shaper Origin and no template. It is the same choice as the Juice groove's tool under Tools, and puts the Origin in your shop there.">
              <input type="checkbox" aria-label="Cut the groove with the Shaper Origin" checked={grooveByOrigin} onChange={(e) => onTools(withGrooveBy(tools, e.target.checked))} />
              Cut with the Shaper Origin
            </label>
          )}
          {grooveByOrigin && pilotTick('groove')}
          {grooveWithInlay && <small className="hint with-inlay">Cut while the board is fixed down for the inlay: a face of the board is fixed down once for everything cut in it, so the groove is cut just before the inlay's pockets, wherever this card is in the order.</small>}
          {groovePilot && <PilotPlan plan={groovePilot} what="Groove" say={sayFor('groove')} />}
          {grooveByOrigin && !grooveSaved && <small className="hint origin-groove">Cut with the Shaper Origin: no template and no file. A rectangle is drawn on the Origin and the groove cut inside it; the instructions give its size, place and offset.</small>}
          {grooveSaved && (
            <div className="origin-files">
              <small className="hint origin-groove">{grooveByPilot ? 'Cut with BenchPilot from a file, whose line the Origin follows by itself' : finish.groove.align ? 'Cut with the Shaper Origin from a file, because the groove\'s margin is based on the board pattern' : 'Cut with the Shaper Origin from a file, because the groove does not go all the way round'}: copy it to the Origin (ShaperHub, or a USB stick). The instructions place it on the board and cut along its line.{desktop ? ' Save writes it beside the board.' : ''}</small>
              <button onClick={() => saveFile(grooveSaved)} title={`Save ${grooveSaved.name}`}>{grooveSaved.name.slice(fileBase(design.name).length + 3)}</button>
            </div>
          )}
        </>
      ), grooved),
        };
        return finish.order.flatMap((p) => (p === 'groove' ? [cards.template, cards.groove] : [cards[p]]));
      })()}
      {finishAt('sand') >= 0 && (
        <div className={`step touch${selected === finishAt('sand') ? ' selected' : ''}`} onClick={() => onSelect(finishAt('sand'))}>
          <header><em>{numberOf(finishAt('sand'))}</em><strong>{SAND_TITLE}</strong></header>
        </div>
      )}
      {(() => {
        // Feet are optional and go on last, after the sanding. The card works like a finishing touch's.
        const at = finishAt('feet'), st = at >= 0 ? stages[at] : undefined;
        const feet = finish.feet;
        return (
          <div className={`step touch${st && selected === at ? ' selected' : ''}${feet.on ? '' : ' off'}`} onClick={() => st && onSelect(at)}>
            <header>
              {st && <em>{numberOf(at)}</em>}
              <label className="check" onClick={(e) => e.stopPropagation()}>
                <input type="checkbox" aria-label={FEET_TITLE} checked={feet.on} onChange={(e) => setFinish({ feet: { ...feet, on: e.target.checked } })} />
                {!st && <strong>{FEET_TITLE}</strong>}
              </label>
              {st && <strong>{FEET_TITLE}</strong>}
            </header>
            {feet.on && (
              <div className="params" onFocus={() => st && onSelect(at)}>
                <div className="row">
                  <Len label="Diameter" value={feet.diameter} min={0.25} onChange={(diameter) => setFinish({ feet: { ...feet, diameter } })} />
                  <Len label="Height" value={feet.height} min={0.0625} onChange={(height) => setFinish({ feet: { ...feet, height } })} />
                  <Len label="In from edges" value={feet.inset} min={0.125} title="How far the centre of each foot is from both edges of its corner." onChange={(inset) => setFinish({ feet: { ...feet, inset } })} />
                </div>
                <small className="hint">One under each corner, screwed on after the board is oiled.</small>
              </div>
            )}
            {st?.warning && <p className="warning">{say(st.warning, st)}</p>}
          </div>
        );
      })()}
      {anyTouch && finishAt('sand') < 0 && (
        <p className="warning">Finishing needs a glued panel: end the steps with a Glue up.</p>
      )}
    </section>
  );
}
