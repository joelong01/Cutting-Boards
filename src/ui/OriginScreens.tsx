import type { OriginScreen } from '../model/types';

/** The colour of a design's line on the Origin's screen, and of the band the bit will cut. */
const LINE = '#3ddc97', BAND = '#55585c';
/** The middle and radius of the outline drawn in the view: a curve big enough that only part of it shows. */
const CX = 172, CY = 118, R = 74;
/** Half the width of the band the bit cuts, as drawn. */
const HALF = 6;

/**
 * A drawing of the Origin's screen set for one cut. Down the left side are the four settings a
 * person checks before plunging, in the tool's own order: depth, cut type, offset and bit
 * diameter. The view beside them shows a design's line and the band the bit will cut, which lies
 * outside the line, inside it, on it, or fills it for a pocket. The AutoPass button at the top
 * left is lit when AutoPass is on. It is a diagram to check the real screen against, not a copy
 * of it.
 */
function Screen({ screen, show }: { screen: OriginScreen; show: (text: string) => string }) {
  const rail: [string, string][] = [['DEPTH', show(screen.depth)], [screen.type.toUpperCase(), 'cut type'], ['OFFSET', show(screen.offset)], ['BIT', show(screen.bit)]];
  // Where the middle of the band runs: off the line by half the band, and a little more when there is an offset.
  const gap = screen.offset === '0' ? 0 : 3;
  const at = screen.type === 'Outside' ? R + HALF + gap : screen.type === 'Inside' ? R - HALF - gap : R;
  return (
    <svg className="origin-screen" viewBox="0 0 220 132" role="img"
      aria-label={`Origin screen: ${screen.type}, offset ${show(screen.offset)}, depth ${show(screen.depth)}, bit ${show(screen.bit)}, AutoPass ${screen.auto ? 'on' : 'off'}`}>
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
      <rect x="63" y="11" width="40" height="13" rx="2" fill={screen.auto ? '#2f6fed' : '#222'} />
      <text x="83" y="20" textAnchor="middle" fontSize="6.5" fontWeight="700" fill="#fff">AutoPass</text>
    </svg>
  );
}

/**
 * Under a step cut with a Shaper Origin, a table with a row for each cut the step makes: on the
 * left a drawing of the Origin's screen set for that cut, on the right which cut it is and the
 * same settings in words. `show` writes a length the way the step's own words are written, in
 * the Origin's units.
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
              <span>Offset: {show(s.offset)}</span>
              <span>Depth: {show(s.depth)}</span>
              <span>Bit diameter: {show(s.bit)}</span>
              <span>AutoPass: {s.auto ? `on, Pass Depth ${show(s.auto)}` : 'off'}</span>
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
