import { about, exact, RATING_WORDS, SIDE_WORDS, type PilotPlan as Plan, type PilotReach, type Side } from '../model/pilot';

interface Props {
  plan: Plan;
  /** What the cut is called in the picture: "Pockets", "Groove". */
  what: string;
  /** Writes one of the model's sentences the way the Origin is read: its lengths in the Origin's units. */
  say: (text: string) => string;
  /** Other work cut in the same job that is put where it suits, each with whether it is within reach: the trial cut, each wood's pieces. */
  others?: { name: string; reach: PilotReach }[];
}

/**
 * The picture of a cut BenchPilot is to make, seen from above as the board lies in front of the
 * person: they stand at the bottom, and the side away from them, where the tape is, is at the
 * top. It draws separately what holds the board up, the board with its edges and ends named, what
 * is cut, where the middle of the bit goes to cut it, and how far BenchPilot reaches: the limits
 * measured on it where they are, or the range Shaper gives, which is drawn round the cut because
 * nothing says where it lies. Under it are the verdict, the side with the least room, and what
 * the model says of it, in the same words as the step (`PilotPlan` in the model). The rating is
 * a class of its own (`rated-check`), because `check` alone is what a tick box is called here.
 */
export function PilotPlan({ plan, what, say, others = [] }: Props) {
  const [W, H] = plan.board;
  const { reach, span } = plan;
  const measured = reach.limits !== null;
  const cx = (span.x0 + span.x1) / 2, cy = (span.y0 + span.y1) / 2;
  // The reach as it is drawn: the measured limits, or Shaper's range put round the cut.
  const area = reach.limits ?? { x0: cx - reach.range[0] / 2, x1: cx + reach.range[0] / 2, y0: cy - reach.range[1] / 2, y1: cy + reach.range[1] / 2 };
  // Sizes in the picture are in inches of the bench: text is a thirtieth of the board's longer side.
  const fs = Math.max(W, H) / 30, pad = fs * 3.4;
  const x0 = Math.min(0, area.x0) - pad, x1 = Math.max(W, area.x1) + pad, y0 = Math.min(0, area.y0) - pad, y1 = Math.max(H, area.y1) + pad;
  const far = plan.near === 'B' ? 'A' : 'B', right = plan.left === 'A' ? 'B' : 'A';
  const shelf = plan.support?.shelf;
  /** The line from the cut to a side of the reach: how much room there is on that side, or how far the cut passes it. */
  const gap = (side: Side): [number, number, number, number] => (
    side === 'left' ? [area.x0, cy, span.x0, cy]
      : side === 'right' ? [span.x1, cy, area.x1, cy]
        : side === 'rear' ? [cx, area.y0, cx, span.y0]
          : [cx, span.y1, cx, area.y1]);
  // What is said under the picture of the side that limits the cut.
  const least = reach.misses?.length
    ? `Passes the limit on ${reach.misses.map((m) => `${SIDE_WORDS[m.side]} by ${exact(m.by)}`).join(', and on ')}.`
    // Inside measured limits the model's own sentence names the side and the room, and is not said twice.
    : reach.tight && measured ? ''
      : reach.tight ? `Least to spare: about ${about(reach.tight.by)}, ${reach.tight.side === 'front' ? 'near to far' : 'side to side'}.` : '';
  return (
    <div className={`pilot-plan rated-${reach.rating}`} data-rating={reach.rating}>
      <strong className="pilot-rating">BenchPilot: {RATING_WORDS[reach.rating]}</strong>
      <svg viewBox={`${x0} ${y0} ${x1 - x0} ${y1 - y0}`} role="img" aria-label={`${what} under BenchPilot, seen from above: ${RATING_WORDS[reach.rating]}`} style={{ fontSize: fs }}>
        {shelf && <rect className="pilot-shelf" x={(W - shelf[0]) / 2} y={(H - shelf[1]) / 2} width={shelf[0]} height={shelf[1]} />}
        <rect className="pilot-board" x={0} y={0} width={W} height={H} />
        <rect className={`pilot-reach${measured ? ' measured' : ''}`} x={area.x0} y={area.y0} width={area.x1 - area.x0} height={area.y1 - area.y0} />
        {plan.cuts.map((d, i) => <path key={`c${i}`} className="pilot-cut" d={d} />)}
        {plan.paths.map((d, i) => <path key={`p${i}`} className="pilot-path" d={d} />)}
        {measured && reach.tight && <line className="pilot-gap" x1={gap(reach.tight.side)[0]} y1={gap(reach.tight.side)[1]} x2={gap(reach.tight.side)[2]} y2={gap(reach.tight.side)[3]} />}
        {(reach.misses ?? []).map((m) => <line key={m.side} className="pilot-gap miss" x1={gap(m.side)[0]} y1={gap(m.side)[1]} x2={gap(m.side)[2]} y2={gap(m.side)[3]} />)}
        {/* The grid's zero: the corner where the edge toward the person meets the end on their left. */}
        <circle className="pilot-zero" cx={0} cy={H} r={fs * 0.35} />
        <text className="pilot-label" x={fs * 0.6} y={H - fs * 0.5}>Grid zero</text>
        <text className="pilot-label" x={fs * 0.6} y={fs * 1.2}>{plan.face === 'top' ? 'Top' : 'Bottom'} face up</text>
        <text className="pilot-edge" x={W / 2} y={-fs * 0.5} textAnchor="middle">Edge {far}</text>
        <text className="pilot-edge" x={W / 2} y={H + fs * 1.2} textAnchor="middle">Edge {plan.near}</text>
        <text className="pilot-edge" x={-fs * 0.5} y={H / 2} textAnchor="middle" transform={`rotate(-90 ${-fs * 0.5} ${H / 2})`}>End {plan.left}</text>
        <text className="pilot-edge" x={W + fs * 1.2} y={H / 2} textAnchor="middle" transform={`rotate(-90 ${W + fs * 1.2} ${H / 2})`}>End {right}</text>
        <text className="pilot-side" x={(x0 + x1) / 2} y={y0 + fs * 1.1} textAnchor="middle">{plan.mount === 'workstation' ? 'The Workstation\'s tape: away from you' : 'ShaperTape reaches past the cut on this side: away from you'}</text>
        <text className="pilot-side" x={(x0 + x1) / 2} y={y1 - fs * 0.4} textAnchor="middle">You stand here</text>
      </svg>
      <small className="pilot-key">
        <i className="key-path" /> middle of the bit <i className="key-cut" /> {what.toLowerCase()} <i className={`key-reach${measured ? ' measured' : ''}`} /> {measured ? 'reach, as measured' : 'Shaper\'s range, about: where it lies is not known'}
        {shelf && <><i className="key-shelf" /> the Shelf, for its size: it is drawn under the middle of the board</>}
      </small>
      {least && <small className="pilot-least">{say(least)}</small>}
      <small className="hint pilot-text">{say(reach.text)}</small>
      {plan.support?.text && <small className="hint pilot-support">{say(plan.support.text)}</small>}
      {/* Work that is put where it suits: only its size counts, so one line says it, unless it cannot be reached at all or only when it is turned, which the model says in full. */}
      {others.map((o, i) => (
        // Two woods can be given one name, so the place in the list is the key.
        <small key={i} className={`hint pilot-other rated-${o.reach.rating}${o.reach.turn ? ' turned' : ''}`}>
          <b>{o.name}: {RATING_WORDS[o.reach.rating]}.</b>{' '}
          {say(o.reach.rating === 'out' || o.reach.turn ? o.reach.text : `The middle of the bit travels ${about(o.reach.size[0])} side to side and ${about(o.reach.size[1])} near to far, and the work is put where that can be reached.`)}
        </small>
      ))}
    </div>
  );
}
