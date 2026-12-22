import type { OriginScreen } from '../model/types';

/** The colour of a design's line on the Origin's screen, and of the band the bit will cut. */
const LINE = '#3ddc97', BAND = '#55585c';
/** The middle and radius of the outline drawn in the view: a curve big enough that only part of it shows. */
const CX = 172, CY = 118, R = 74;
/** Half the width of the band the bit cuts, as drawn. */
const HALF = 6;

/** How far an offset moves the band the bit cuts off the line, as drawn: nothing for none or 0, and otherwise a fixed step, away from the line for a positive offset and across it for a negative one. */
const offsetGap = (offset: string) => (offset === 'none' || /^[+−-]?0(\.0+)?( |$)/.test(offset) ? 0 : /^[−-]/.test(offset) ? -3 : 3);

/**
 * A drawing of the Origin's screen set for one cut. Down the left side are the four settings a
 * person checks before plunging, in the tool's own order: depth, cut type, offset and bit
 * diameter. A cut on the line takes no offset, and has a dash there. The view beside them shows a design's line and the band the bit will cut, which lies
 * outside the line, inside it, on it, or fills it for a pocket. The AutoPass button at the top
 * left is lit when AutoPass is on. For a cut BenchPilot makes in Pilot Mode the top left has the
 * blue pill that counts the passes in its place, and the button at the bottom right reads
 * "Pilot". It is a diagram to check the real screen against, not a copy of it.
 */
function Screen({ screen, show }: { screen: OriginScreen; show: (text: string) => string }) {
  // An "On-line" cut takes no offset: its place on the rail is drawn with a dash.
  const none = screen.offset === 'none';
  const rail: [string, string][] = [['DEPTH', show(screen.depth)], [screen.type.toUpperCase(), 'cut type'], ['OFFSET', none ? '–' : show(screen.offset)], ['BIT', show(screen.bit)]];
  // Where the middle of the band runs: off the line by half the band, and a little further for an offset, the way its sign takes it. A
  // positive offset moves a cut away from the line and a negative one across it: an "Inside" cut at −0.001 is drawn reaching just outside
  // the line, which is the pocket cut wider.
  const gap = offsetGap(screen.offset);
  const at = screen.type === 'Outside' ? R + HALF + gap : screen.type === 'Inside' ? R - HALF - gap : R;
  return (
    <svg className="origin-screen" viewBox="0 0 220 132" role="img"
      aria-label={`Origin screen: ${screen.type}, ${none ? 'no offset' : `offset ${show(screen.offset)}`}, depth ${show(screen.depth)}, bit ${show(screen.bit)}, ${screen.pilot ? `Pilot Mode, ${screen.pilot.passes} ${screen.pilot.passes === 1 ? 'pass' : 'passes'}` : `AutoPass ${screen.auto ? 'on' : 'off'}`}`}>
      <rect width="220" height="132" rx="8" fill="#111" />
      {rail.map(([top, under], i) => (
        <g key={i}>
          {i > 0 && <line x1="6" x2="54" y1={6 + i * 30} y2={6 + i * 30} stroke="#444" strokeWidth="0.6" />}
          <text x="30" y={18 + i * 30} textAnchor="middle" fontSize="6.5" fontWeight="700" fill="#fff">{i === 1 ? top : under}</text>
          <text x="30" y={28 + i * 30} textAnchor="middle" fontSize="5.5" fill="#bbb">{i === 1 ? under : top}</text>
        </g>
      ))}
      <rect x="58" y="6" width="156" height="120" fill="#d6d6d0" />
      {/* A drawing of its own, so that what falls outside the view is cut off. */}
      <svg x="58" y="6" width="156" height="120" viewBox="58 6 156 120">
        {screen.type === 'Pocket'
          ? <circle cx={CX} cy={CY} r={R} fill={BAND} />
          : <>
            <circle cx={CX} cy={CY} r={at} fill="none" stroke={BAND} strokeWidth={HALF * 2} />
            <circle cx={CX} cy={CY} r={at} fill="none" stroke="#fff" strokeWidth="0.7" strokeDasharray="3 2" />
          </>}
        <circle cx={CX} cy={CY} r={R} fill="none" stroke={LINE} strokeWidth="1.6" />
      </svg>
      {screen.pilot ? (
        <>
          <rect x="63" y="11" width="44" height="13" rx="6.5" fill="#2f6fed" />
          <text x="85" y="20" textAnchor="middle" fontSize="6.5" fontWeight="700" fill="#fff">{screen.pilot.passes} {screen.pilot.passes === 1 ? 'Pass' : 'Passes'}</text>
          <rect x="182" y="108" width="28" height="13" rx="2" fill="#222" />
          <text x="196" y="117" textAnchor="middle" fontSize="6.5" fontWeight="700" fill="#fff">Pilot</text>
        </>
      ) : (
        <>
          <rect x="63" y="11" width="40" height="13" rx="2" fill={screen.auto ? '#2f6fed' : '#222'} />
          <text x="83" y="20" textAnchor="middle" fontSize="6.5" fontWeight="700" fill="#fff">AutoPass</text>
        </>
      )}
    </svg>
  );
}

/**
 * Under a step cut with a Shaper Origin, a table with a row for each cut the step makes: on the
 * left a drawing of the Origin's screen set for that cut, on the right which cut it is and the
 * same settings in words. `show` writes a length the way the step's own words are written, in
 * the Origin's units. A run BenchPilot makes has more to it: the file and the paths selected,
 * whether its depth is the file's or the screen's, the passes, and the settings of Pilot Mode.
 */
export function OriginScreens({ screens, show }: { screens: OriginScreen[]; show: (text: string) => string }) {
  if (!screens.length) return null;
  return (
    <table className="origin-screens">
      <thead><tr><th>Origin screen</th><th>Settings for this cut</th></tr></thead>
      <tbody>
        {screens.map((s, i) => (
          <tr key={i}>
            <td><Screen screen={s} show={show} /></td>
            <td>
              <strong>{s.name}</strong>
              <span>Cut type: {s.type}</span>
              <span>Offset: {s.offset === 'none' ? 'none: an "On-line" cut takes no offset' : show(s.offset)}</span>
              <span>Depth: {show(s.depth)}{s.pilot ? (s.pilot.depthFrom === 'file' ? ', from the file, in place of the Origin\'s own depth' : ', typed on the screen: the file has none') : ''}</span>
              <span>Bit diameter: {show(s.bit)}</span>
              {s.pilot ? (
                <>
                  <span>File: {s.pilot.file}</span>
                  <span>Paths: {s.pilot.paths}</span>
                  <span>Passes: {s.pilot.passes}, Pass Depth {show(s.pilot.pass)}</span>
                  <span>Roughing Passes: off</span>
                  <span>Adaptive Speed: {s.pilot.adaptive ? 'on' : 'off'}</span>
                </>
              ) : <span>AutoPass: {s.auto ? `on, Pass Depth ${show(s.auto)}` : 'off'}</span>}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
