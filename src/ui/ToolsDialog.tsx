import { useContext, useEffect } from 'react';
import { BEST_SHAPER, FLUTES, JOB_LIST, MEASURES, NO_PILOT, TOOL_LIST, measuring, mountOf, pilotInUse, resetTools, toolFor, toolsFor, unitsFor, withMeasured, withPilot, withPilotJob, type Flute, type Job, type LumberMeasure, type Measure, type PilotLimits, type PilotSetup, type ShaperSetup, type ToolId, type Tools } from '../model/tools';
import { Len } from './inputs';
import { UnitsContext } from './show';

interface Props {
  tools: Tools;
  /** Called with the whole set at every change: there is no OK to press, the instructions behind the dialog follow as it is set. */
  onChange: (tools: Tools) => void;
  onClose: () => void;
}

/**
 * The Tools dialog: the tools in the shop and how each one is read, which tool does each job when
 * more than one could, and how a size no tool makes is written. The instructions then write each
 * size the way the tool that makes it is read (tools.ts). What is set here belongs to the app on
 * this machine and covers every design. Closes on Escape, on its ✕, or on a click outside it.
 *
 * A BenchPilot is in the list of tools, but it is not one that reads a size or owns a job: it
 * carries the Shaper Origin. Ticked, each of the Origin's jobs can be given to it or kept in the
 * hand, and it has a section of its own for how it is mounted and how far it reaches.
 */
export function ToolsDialog({ tools, onChange, onClose }: Props) {
  useEffect(() => {
    /** Close on Escape. */
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  /** Change one tool. */
  const setTool = (id: ToolId, patch: Partial<Tools['tools'][ToolId]>) => onChange({ ...tools, tools: { ...tools.tools, [id]: { ...tools.tools[id], ...patch } } });
  /** Change part of the Shaper Origin's setup. */
  const setShaper = (patch: Partial<ShaperSetup>) => onChange({ ...tools, shaper: { ...tools.shaper, ...patch } });
  /** A field for a number typed into the Origin in thousandths of an inch: an offset. */
  const thousandths = (label: string, key: 'rough' | 'fitStep', title: string) => (
    <label className="field" title={title}><span>{label}</span>
      <input
        className="int" type="number" aria-label={label} min={0} max={250} step={1} value={Math.round(tools.shaper[key] * 1000)}
        onChange={(e) => Number(e.target.value) >= (key === 'fitStep' ? 1 : 0) && setShaper({ [key]: Number(e.target.value) / 1000 })}
      />
    </label>
  );
  /** A choice of how one of the bits is wound. */
  const flutes = (label: string, key: 'clearFlute' | 'detailFlute', title: string) => (
    <label className="field" title={title}><span>{label}</span>
      <select aria-label={label} value={tools.shaper[key]} onChange={(e) => setShaper({ [key]: e.target.value as Flute })}>
        {FLUTES.map((f) => <option key={f.flute} value={f.flute}>{f.name}</option>)}
      </select>
    </label>
  );
  const pilot = tools.shaper.pilot, mount = mountOf(tools.shaper), place = pilot.places[mount];
  // What is typed under the Shaper Origin and under BenchPilot is a figure of the Origin's: a bit's diameter, a depth, a distance its bit travels.
  // Those fields are written the way the Origin is read, as the steps write the same figures, and not the way the board is written:
  // a pass of 2.54 mm on the Origin's screen is not asked for as 0.1 inch.
  const origin = unitsFor(tools.tools.shaperOrigin.measure, useContext(UnitsContext));
  /** Change part of the BenchPilot's setup. */
  const setPilot = (patch: Partial<PilotSetup>) => setShaper({ pilot: { ...pilot, ...patch } });
  /** Change what was measured for the way the BenchPilot is mounted now: each mounting keeps its own. */
  const setPlace = (patch: Partial<typeof place>) => setPilot({ places: { ...pilot.places, [mount]: { ...place, ...patch } } });
  /** A field for one of the four limits measured: how far the middle of the bit can go. It is empty until it is typed into, and emptied it is unmeasured again. */
  const limit = (label: string, key: keyof PilotLimits, title: string) => (
    <Len label={label} value={place.limits![key]} min={0} max={100} title={title} onChange={(v) => setPlace({ limits: { ...place.limits!, [key]: v } })} onClear={() => setPlace({ limits: { ...place.limits!, [key]: null } })} />
  );
  // How far the measuring has got: what is still to be typed is said under the boxes.
  const state = measuring(place);
  // What the Origin stands on, the extensions it has and its BenchPilot are the shop's, not a practice: Best practice leaves them alone.
  const best = JSON.stringify({ ...tools.shaper, workstation: false, autoPass: false, pilot: NO_PILOT }) === JSON.stringify(BEST_SHAPER);
  /** The choices of measurement, as a select's options. */
  const measures = MEASURES.map((m) => <option key={m.measure} value={m.measure}>{m.name}</option>);

  return (
    <div className="modal-back" onClick={onClose}>
      <div className="modal tools-dialog" role="dialog" aria-label="Tools" onClick={(e) => e.stopPropagation()}>
        <header>
          <h2>Tools</h2>
          <button onClick={onClose} title="Close (Esc)">✕</button>
        </header>
        <p className="note">
          Tick the tools you use and say how each one is read. The instructions then write each size the way the tool that
          makes it is read: a thickness as your planer shows it, a width as your saw's fence does. This is kept on this
          device for every board; it is not saved in a design.
        </p>
        <table>
          <thead><tr><th>Tool</th><th>In my shop</th><th>How it is read</th></tr></thead>
          <tbody>
            {TOOL_LIST.map((t) => (
              <tr key={t.id}>
                <td>{t.name}</td>
                <td><input type="checkbox" aria-label={`${t.name}: in my shop`} checked={tools.tools[t.id].have} onChange={(e) => setTool(t.id, { have: e.target.checked })} /></td>
                <td>
                  {t.jobs.length === 0 ? <small>Sets no size in the instructions.</small> : (
                    <select aria-label={`${t.name}: how it is read`} value={tools.tools[t.id].measure} disabled={!tools.tools[t.id].have} onChange={(e) => setTool(t.id, { measure: e.target.value as Measure })}>
                      {measures}
                    </select>
                  )}
                </td>
              </tr>
            ))}
            <tr>
              <td>BenchPilot</td>
              <td><input type="checkbox" aria-label="BenchPilot: in my shop" checked={pilot.have} onChange={(e) => onChange(withPilot(tools, e.target.checked))} /></td>
              <td>
                {pilot.have && !tools.tools.shaperOrigin.have ? (
                  <small className="pilot-needs">It carries a Shaper Origin, which is not ticked. <button onClick={() => onChange(withPilot(tools, true, true))}>Tick Shaper Origin</button></small>
                ) : <small>Carries the Shaper Origin, and is read as it is.</small>}
              </td>
            </tr>
          </tbody>
        </table>
        <h3>Which tool does each job</h3>
        <table>
          <tbody>
            {JOB_LIST.map(({ job, name }) => {
              const able = toolsFor(job).filter((id) => tools.tools[id].have);
              const used = toolFor(tools, job);
              return (
                <tr key={job}>
                  <td>{name}</td>
                  <td>
                    {used === null ? <small>No tool for this is ticked: its sizes are written the preferred way.</small> : (
                      <select aria-label={`${name}: the tool`} value={used} disabled={able.length < 2} onChange={(e) => onChange({ ...tools, jobs: { ...tools.jobs, [job as Job]: e.target.value as ToolId } })}>
                        {able.map((id) => <option key={id} value={id}>{TOOL_LIST.find((t) => t.id === id)?.name}</option>)}
                      </select>
                    )}
                    {/* A job of the Origin's is cut with the Origin in the hand or in BenchPilot: one job can be switched back without the other. */}
                    {pilotInUse(tools) && used === 'shaperOrigin' && (job === 'inlay' || job === 'groove') && (
                      <select className="pilot-how" aria-label={`${name}: by hand or with BenchPilot`} value={pilot[job] ? 'pilot' : 'hand'} onChange={(e) => onChange(withPilotJob(tools, job, e.target.value === 'pilot'))}>
                        <option value="hand">Handheld</option>
                        <option value="pilot">BenchPilot</option>
                      </select>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <label className="field preferred">
          <span>Preferred measurement</span>
          <select aria-label="Preferred measurement" value={tools.preferred} onChange={(e) => onChange({ ...tools, preferred: e.target.value as Measure })}>{measures}</select>
        </label>
        <label className="field preferred lumber-measure" title="How the boards on the buy list are written. A yard that sells by the board foot measures its boards in inches, whatever the tools are read in. The volume of lumber is in board feet either way.">
          <span>Lumber, on the buy list</span>
          <select aria-label="Lumber measurement" value={tools.lumber} onChange={(e) => onChange({ ...tools, lumber: e.target.value as LumberMeasure })}>
            <option value="preferred">As the preferred measurement</option>
            {measures}
          </select>
        </label>
        <p className="note">
          The preferred measurement is for sizes no tool makes: the buy list, the finished board, the width of a glue-up.
          Lumber can be written a way of its own: with it set to inches the buy list is in inches while everything else is in millimetres. Its volume is in board feet either way.
          "As the board is written" is the notation and rounding under Dimensions. The board is built on that one
          rounding whatever the tools read, so a size shown for another tool is converted, not rounded again: 1 1/2″ is 38.1 mm.
        </p>
        {tools.tools.shaperOrigin.have ? (
        <UnitsContext.Provider value={origin}>
        <h3>Shaper Origin, for inlays</h3>
        <label className="shaper-workstation" title="A Shaper Workstation has ShaperTape of its own. With this ticked the instructions fix the work to its Shelf and scan it there, and lay no tape on the work.">
          <input type="checkbox" aria-label="On a Shaper Workstation" checked={tools.shaper.workstation} onChange={(e) => setShaper({ workstation: e.target.checked })} />
          <span>On a Shaper Workstation, which has its own tape: none is laid on the work</span>
        </label>
        <label className="shaper-workstation" title="AutoPass is an extension bought for the Origin. With this ticked a juice groove's passes are left to it: the depth of a pass is set once and the bit steps down by itself.">
          <input type="checkbox" aria-label="AutoPass" checked={tools.shaper.autoPass} onChange={(e) => setShaper({ autoPass: e.target.checked })} />
          <span>It has AutoPass, which steps the bit down by itself</span>
        </label>
        <div className="row shaper-setup">
          <Len label="Bit for clearing" value={tools.shaper.clearBit} min={0.03125} title="The diameter of the bit that empties the large pockets: those it can reach most of." onChange={(clearBit) => setShaper({ clearBit })} />
          {flutes('Clearing bit is', 'clearFlute', 'How the clearing bit is wound. The steps name it, so the right bit is picked up.')}
          <Len label="Bit for detail" value={tools.shaper.detailBit} min={0.03125} title="The diameter of the bit that cuts the small pockets, the wall of every pocket, and the pieces. Nothing narrower than it can be inlaid." onChange={(detailBit) => setShaper({ detailBit })} />
          {flutes('Detail bit is', 'detailFlute', 'How the detail bit is wound. It cuts the wall of every pocket, which is the edge that shows: down-spiral leaves it cleanest, and with up-spiral or compression the steps add a shallow first cut round the wall.')}
          <Len label="Wider bit, if any" value={tools.shaper.wideBit} min={0} title="The diameter of a third, wider bit for clearing, such as a 16 mm bottom-cleaning bit, or 0 for none; the Origin takes nothing over 1 inch. It is used only in a pocket it can reach most of: a figure with thin legs is left to the clearing bit." onChange={(wideBit) => setShaper({ wideBit: wideBit < 0.03 ? 0 : Math.min(wideBit, 1) })} />
          <Len label="Deepest pass" value={tools.shaper.pass} min={0.015625} max={1} placeholder="bit width" title="The most a bit is taken down in one pass by hand. Left empty, each bit goes as deep as it is wide, which is what the Origin starts at. A figure typed here is used wherever it is less than the bit's width." onChange={(pass) => setShaper({ pass })} onClear={() => setShaper({ pass: null })} />
          <Len label="Groove pass, by hand" value={tools.shaper.groovePass} min={0.015625} title="The most the wide bit of a juice groove is taken down in one pass when the groove is cut by hand or with AutoPass. 2 mm is 5/64″. BenchPilot goes by its own pass depth." onChange={(groovePass) => setShaper({ groovePass })} />
          <label className="field" title="The dial on the spindle, 1 to 6."><span>Speed dial</span>
            <input className="int" type="number" aria-label="Speed dial" min={1} max={6} step={1} value={tools.shaper.speed} onChange={(e) => Number(e.target.value) >= 1 && Number(e.target.value) <= 6 && setShaper({ speed: Math.round(Number(e.target.value)) })} />
          </label>
          {thousandths('Rough offset, 0.001″', 'rough', 'How far outside the line a roughing pass is cut, in thousandths of an inch: what the last pass takes off clean.')}
          {thousandths('Fit step, 0.001″', 'fitStep', 'How much wider a tight pocket is cut at a time, in thousandths of an inch.')}
          <button className="best-practice" disabled={best} onClick={() => setShaper({ ...BEST_SHAPER, workstation: tools.shaper.workstation, autoPass: tools.shaper.autoPass, pilot })} title="Fill in what Shaper's guides say to start from in hardwood, with the two bits every Origin comes with">Best practice</button>
        </div>
        <p className="note">
          {best ? 'This is best practice: ' : 'Best practice is '}the 1/4″ bit to clear and the 1/8″ bit for detail, both up-spiral as the Origin's own are, the speed dial at 4, a roughing pass 0.020″
          outside the line and then one on it. Those are from Shaper's own guides. A tight fit is eased 0.001″ at a time: a coarser step is soon past the fit. A pass
          is as deep as its bit is wide, which is where the Origin itself starts and what Shaper gives for hardwood: leave "Deepest pass" empty for that. Shaper publishes no written method for inlays, so the depth of the pockets and the
          gluing and making flush in the instructions are ordinary practice. A larger bit clears only the pockets it can reach
          most of, and the steps say how much that is. If you have a down-spiral bit of the detail size, choose it: it leaves the
          cleanest edge on a pocket and presses the pieces onto their tape.
        </p>
        {pilot.have && (
        <>
        <h3>BenchPilot</h3>
        <div className="row shaper-setup pilot-setup">
          <label className="field" title="What BenchPilot stands on. It is the same choice as the Workstation tick above: on a Workstation the work is fixed to its Shelf and no tape is laid."><span>Mounted on</span>
            <select aria-label="BenchPilot: mounted on" value={mount} onChange={(e) => setShaper({ workstation: e.target.value === 'workstation' })}>
              <option value="workstation">Workstation</option>
              <option value="bench">Bench</option>
            </select>
          </label>
          {mount === 'workstation' && (
            <label className="field" title="The Workstation's own Shelf, or the larger one of the Shelf Upgrade Kit, 410 × 280 mm. The shelf changes what holds the board up, not how far the bit travels."><span>Shelf</span>
              <select aria-label="BenchPilot: shelf" value={pilot.shelf} onChange={(e) => setPilot({ shelf: e.target.value === 'upgrade' ? 'upgrade' : 'standard' })}>
                <option value="standard">Standard shelf</option>
                <option value="upgrade">Shelf Upgrade Kit</option>
              </select>
            </label>
          )}
          <Len label="Pilot pass depth" value={pilot.pass} min={0.015625} max={1} placeholder="bit width" title='The most a bit is taken down in one pass in Pilot Mode: "Pass Depth" on the Origin. Left empty, each bit goes as deep as it is wide, which is what the Origin itself starts at: the inlay with its small bit, a juice groove with its wide one. A figure typed here is used wherever it is less than the bit is wide. Cutting by hand keeps its own deepest pass.' onChange={(pass) => setPilot({ pass })} onClear={() => setPilot({ pass: null })} />
          <label className="shaper-workstation" title='"Adaptive Speed" slows the feed where a cut needs it. Shaper added it in a later release of the software: the steps say to switch it on only if the Origin has it.'>
            <input type="checkbox" aria-label="BenchPilot: Adaptive Speed" checked={pilot.adaptive} onChange={(e) => setPilot({ adaptive: e.target.checked })} />
            <span>Adaptive Speed on</span>
          </label>
        </div>
        <label className="shaper-workstation" title="Shaper gives only an approximate range. With the limits measured on your own BenchPilot, a cut is checked against all four of them where the board lies.">
          <input
            type="checkbox" aria-label="BenchPilot: limits measured" checked={place.limits !== null}
            // Ticked, the boxes hold what was typed before, or nothing: never Shaper's figures, which nobody measured. Unticked, what was typed is put by.
            onChange={(e) => setPilot({ places: { ...pilot.places, [mount]: withMeasured(place, e.target.checked) } })}
          />
          <span>I have measured how far the bit can go on the {mount === 'workstation' ? 'Workstation' : 'bench'}</span>
        </label>
        {place.limits && (
          <div className="row shaper-setup pilot-limits">
            {limit('Bit goes left to', 'left', 'How far to the right of your fixed point the middle of the bit is when BenchPilot is as far to your left as it goes.')}
            {limit('Bit goes right to', 'right', 'How far to the right of your fixed point the middle of the bit is when BenchPilot is as far to your right as it goes.')}
            {limit('Bit goes away to', 'rear', 'How far toward you from your fixed point the middle of the bit is when BenchPilot is as far away from you as it goes.')}
            {limit('Bit comes near to', 'front', 'How far toward you from your fixed point the middle of the bit is when BenchPilot is as near to you as it goes.')}
            <Len label="Board, from the left" value={place.board[0]} min={0} max={100} title="How far to the right of your fixed point you put the corner of the board that is away from you on your left. Type 0 for a corner on the point." onChange={(v) => setPlace({ board: [v, place.board[1]] })} onClear={() => setPlace({ board: [null, place.board[1]] })} />
            <Len label="Board, toward you" value={place.board[1]} min={0} max={100} title="How far toward you from your fixed point you put the corner of the board that is away from you on your left. Type 0 for a corner on the point." onChange={(v) => setPlace({ board: [place.board[0], v] })} onClear={() => setPlace({ board: [place.board[0], null] })} />
          </div>
        )}
        {state === 'part' && (
          <p className="note pilot-unfinished">
            Not all four limits are typed yet, so none of them is used: until they are, a cut is checked against Shaper's range only.
            An empty box is not a limit of 0. Where the bit does reach the point you measure from, type the 0.
          </p>
        )}
        {state === 'slip' && (
          <p className="note pilot-unfinished">
            These limits give the bit nowhere to go, so they are not used: "Bit goes right to" has to be more than "Bit goes left to", and
            "Bit comes near to" more than "Bit goes away to". Until they are, a cut is checked against Shaper's range only.
          </p>
        )}
        {state === 'unplaced' && (
          <p className="note pilot-unfinished">
            The limits are measured. Until both "Board" boxes are typed, nothing says where the board lies under them, and a cut in the board
            is marked "Check on tool". Type 0 for a corner put on the point you measure from.
          </p>
        )}
        <p className="note">
          BenchPilot moves the Origin by itself (Pilot Mode). It has no units or bits of its own: those are the Origin's above, and
          the rough run round an inlay's pieces uses the Origin's rough offset. Choose for each job, in the table of jobs above, whether it is cut by hand or with BenchPilot.
          Shaper gives its range as about 18″ × 11″ on a Workstation and about 18″ × 17 1/2″ overall on a bench: a cut that
          fits that is still marked "Check on tool". To have a cut checked properly, measure your own: pick one fixed point at the far left of the {mount === 'workstation' ? 'Workstation' : 'bench'},
          on the side away from you, and measure from it to the middle of the bit at each end of its travel, to the right and toward you. Then say where you put
          the board's far left corner from the same point. Each mounting keeps its own measurements, and keeps them when the tick is taken off.
        </p>
        </>
        )}
        </UnitsContext.Provider>
        ) : <p className="note shaper-off">Tick Shaper Origin above to set its bits, speed and offsets for inlays.</p>}
        <footer>
          <button onClick={() => onChange(resetTools(tools))} title="Every tool read as the board is written, and the usual four ticked. What was measured on a BenchPilot is kept.">Reset</button>
          <button className="primary" onClick={onClose}>Close</button>
        </footer>
      </div>
    </div>
  );
}
