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

/** A switch in the pass settings, as drawn: lit, with its knob to the right, when it is on. */
function Switch({ x, y, on }: { x: number; y: number; on: boolean }) {
  return (
    <g>
      <rect x={x} y={y} width="16" height="8" rx="4" fill={on ? '#2f6fed' : '#555'} />
      <circle cx={on ? x + 12 : x + 4} cy={y + 4} r="3" fill="#fff" />
    </g>
  );
}

/**
 * A drawing of the pass settings for one cut, under the drawing of the screen: what is opened
 * from the top left of the screen, and what each setting in it is to be. For a run BenchPilot
 * makes that is the blue pill that counts the passes, and behind it "Roughing Passes" off, "Pass
 * Depth" on at its figure, and "Adaptive Speed" as the shop has it, with the feed the step starts
 * the run at under them, so that everything BenchPilot is set to for the run is in one picture.
 * The feed is not one of the pass settings on the tool: it is on the display and on BenchPilot's
 * knob, which the step says. For a cut by hand with
 * AutoPass it is the AutoPass button, lit, and "Pass Depth". A cut by hand without AutoPass has
 * no such settings and no drawing. The settings are named as the Origin names them and each is
 * drawn as it is to be left; how the Origin lays them out is not copied, so it is a list to check
 * the real settings against, one by one.
 */
function PassSettings({ screen, show }: { screen: OriginScreen; show: (text: string) => string }) {
  const p = screen.pilot;
  if (!p && !screen.auto) return null;
  // A setting that is a switch is drawn with one (`on`); the feed is a figure, set on the display or with BenchPilot's knob, and has none.
  const rows: { name: string; on?: boolean; value: string }[] = p
    ? [{ name: 'Roughing Passes', on: false, value: 'off' }, { name: 'Pass Depth', on: true, value: show(p.pass) }, { name: 'Adaptive Speed', on: p.adaptive, value: p.adaptive ? 'on' : 'off' }, { name: 'Feed rate', value: p.feed.shown }]
    : [{ name: 'Pass Depth', on: true, value: show(screen.auto!) }];
  const height = 26 + rows.length * 15;
  const passes = p ? `${p.passes} ${p.passes === 1 ? 'Pass' : 'Passes'}` : '';
  return (
    <svg className="origin-screen origin-passes" viewBox={`0 0 220 ${height}`} role="img"
      aria-label={`Pass settings: ${p ? `${passes}, ` : 'AutoPass on, '}${rows.map((r) => `${r.name} ${r.on && r.value !== 'on' ? `on, ${r.value}` : r.value}`).join(', ')}`}>
      <rect width="220" height={height} rx="8" fill="#111" />
      {p ? (
        <>
          <rect x="8" y="9" width="44" height="13" rx="6.5" fill="#2f6fed" />
          <text x="30" y="18" textAnchor="middle" fontSize="6.5" fontWeight="700" fill="#fff">{passes}</text>
          <text x="8" y="31" fontSize="5" fill="#bbb">tap it, then the settings</text>
          <text x="8" y="37.5" fontSize="5" fill="#bbb">button at the top right</text>
        </>
      ) : (
        <>
          <rect x="8" y="9" width="40" height="13" rx="2" fill="#2f6fed" />
          <text x="28" y="18" textAnchor="middle" fontSize="6.5" fontWeight="700" fill="#fff">AutoPass</text>
          <text x="8" y="31" fontSize="5" fill="#bbb">lit, then the passes</text>
          <text x="8" y="37.5" fontSize="5" fill="#bbb">button beside it</text>
        </>
      )}
      <rect x="76" y="6" width="138" height={height - 12} rx="3" fill="#1d1d1d" stroke="#444" strokeWidth="0.6" />
      <text x="82" y="15" fontSize="5.5" fill="#bbb">SET EACH OF THESE</text>
      {rows.map((r, i) => (
        <g key={r.name}>
          {i > 0 && <line x1="82" x2="208" y1={19.5 + i * 15} y2={19.5 + i * 15} stroke="#333" strokeWidth="0.5" />}
          <text x="82" y={29.5 + i * 15} fontSize="6.5" fill="#fff">{r.name}</text>
          {r.on !== undefined && <Switch x={140} y={23 + i * 15} on={r.on} />}
          <text x={r.on === undefined ? 140 : 162} y={29.5 + i * 15} fontSize="6.5" fontWeight="700" fill="#fff">{r.value}</text>
        </g>
      ))}
    </svg>
  );
}

/**
 * At the head of a step cut with a Shaper Origin, before its words, a table with a row for each cut the step makes: on the
 * left a drawing of the Origin's screen set for that cut, and under it one of its pass settings
 * when it has them (`PassSettings`), on the right which cut it is and the
 * same settings in words, with the bit that is fitted for it named. `show` writes a length the way the step's own words are written, in
 * the Origin's units. A run BenchPilot makes has more to it: the file and the paths selected,
 * whether its depth is the file's or the screen's, the passes, the settings of Pilot Mode, and the feed to start the run at.
 */
export function OriginScreens({ screens, show }: { screens: OriginScreen[]; show: (text: string) => string }) {
  if (!screens.length) return null;
  return (
    <table className="origin-screens">
      <thead><tr><th>Origin screen</th><th>Settings for this cut</th></tr></thead>
      <tbody>
        {screens.map((s, i) => (
          <tr key={i}>
            <td><Screen screen={s} show={show} /><PassSettings screen={s} show={show} /></td>
            <td>
              <strong>{s.name}</strong>
              <span>Cut type: {s.type}</span>
              <span>Offset: {s.offset === 'none' ? 'none: an "On-line" cut takes no offset' : show(s.offset)}</span>
              <span>Depth: {show(s.depth)}{s.pilot ? (s.pilot.depthFrom === 'file' ? ', from the file, in place of the Origin\'s own depth' : ', typed on the screen: the file has none') : ''}</span>
              {/* A bit named in inches keeps its name on an Origin read in millimetres, as it does in the step that fits it: `show` knows a bit's name by the word "bit" after it. */}
              <span>Bit: {show(`${s.kind} bit`).replace(/ bit$/, '')}</span>
              <span>Bit diameter: {show(s.bit)}</span>
              {s.pilot ? (
                <>
                  <span>File: {s.pilot.file}</span>
                  <span>Paths: {s.pilot.paths}</span>
                  <span>Passes: {s.pilot.passes}, Pass Depth {show(s.pilot.pass)}</span>
                  <span>Roughing Passes: off</span>
                  <span>Adaptive Speed: {s.pilot.adaptive ? 'on' : 'off'}</span>
                  <span>Feed: {s.pilot.feed.said}</span>
                </>
              ) : <span>AutoPass: {s.auto ? `on, Pass Depth ${show(s.auto)}` : 'off'}</span>}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
