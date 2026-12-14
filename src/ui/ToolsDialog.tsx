import { useEffect } from 'react';
import { DEFAULT_TOOLS, JOB_LIST, MEASURES, TOOL_LIST, toolFor, toolsFor, type Job, type Measure, type ToolId, type Tools } from '../model/tools';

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
        <p className="note">
          The preferred measurement is for sizes no tool makes: the buy list, the finished board, the width of a glue-up.
          "As the board is written" is the notation and rounding under Dimensions. The board is built on that one
          rounding whatever the tools read, so a size shown for another tool is converted, not rounded again: 1 1/2″ is 38.1 mm.
        </p>
        <footer>
          <button onClick={() => onChange(DEFAULT_TOOLS)} title="Every tool read as the board is written, and the usual four ticked">Reset</button>
          <button className="primary" onClick={onClose}>Close</button>
        </footer>
      </div>
    </div>
  );
}
