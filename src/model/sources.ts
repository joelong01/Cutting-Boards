/**
 * The published pages the app draws on, as the About box lists them under "Sources": the tool
 * maker's guides behind the steps written for a named tool, and where the words quoted on shop
 * safety are printed. A page is listed only if it was read while the app was written and
 * something in the app follows it. When a step or a setting is taken from a page that is not
 * here, add the page.
 */

/** One published page: its title as the page gives it, and its address. */
export interface Source {
  title: string;
  url: string;
}

/** The pages of one kind, under a line that says whose they are and what the app takes from them. */
export interface SourceGroup {
  /** Whose pages they are, or what they are about. */
  from: string;
  /** What in the app follows them. */
  used: string;
  sources: Source[];
}

/** The heading over the sources in the About box. */
export const SOURCES_TITLE = 'Sources';

/** What is said under that heading before the lists: what the pages are to the app, and that a page may have changed since it was read. */
export const SOURCES_INTRO = 'The steps written for a named tool, and the words quoted above, are drawn from these published pages. '
  + 'They were read while the app was written and may have changed since: where the app and a page differ, follow the page.';

/** Shaper's Help Center, where most of its guides are. */
const HELP = 'https://support.shapertools.com';

/**
 * The sources, in the order the About box lists them. Shaper's pages are its own Help Center,
 * its store and its site: nobody else's account of its tools is used for a step. The titles are
 * the pages' own.
 */
export const SOURCES: SourceGroup[] = [
  {
    from: 'Shaper Origin',
    used: 'How an inlay and a juice groove are scanned, placed and cut, how a grid is set and a pocket cleared, how the files are drawn, and the speeds, the feed and the pass depths to start from.',
    sources: [
      { title: 'Inlays & Bowties Walkthrough', url: `${HELP}/hc/en-us/articles/8900602805403-inlays-bowties-walkthrough` },
      { title: 'Using ShaperTape', url: `${HELP}/hc/en-us/articles/115002790213-Using-ShaperTape` },
      { title: 'Creating a Grid', url: `${HELP}/hc/en-us/articles/115002904354-creating-a-grid` },
      { title: 'Pocketing Procedure', url: `${HELP}/hc/en-us/articles/360005473253-pocketing-procedure` },
      { title: 'Cut Type Encoding', url: `${HELP}/hc/en-us/articles/115002721473-cut-type-encoding` },
      { title: 'Create an Origin Readable Gray in Inkscape', url: `${HELP}/hc/en-us/articles/1260801903470-create-an-origin-readable-gray-in-inkscape` },
      { title: 'Materials Recommendations', url: `${HELP}/hc/en-us/articles/360016398434-materials-recommendations` },
      { title: 'Speed and Feed Control', url: `${HELP}/hc/en-us/articles/360003345033` },
      { title: 'AutoPass Material Recommendations', url: `${HELP}/hc/en-us/articles/10479614133915` },
      { title: 'Modifying the Pass Depth', url: `${HELP}/hc/en-us/articles/10608042669467-modifying-the-pass-depth` },
      { title: '1/4” X 3/4” Up-Spiral Ball Nose Router Bit', url: 'https://www.shapertools.com/en-us/store/product/1-4-in-x-3-4-in-up-spiral-ball-nose-router-bit' },
    ],
  },
  {
    from: 'Shaper Workstation',
    used: 'How work is fixed to the Shelf and brought level with the Workstation’s tape, with the Shelf it comes with and with the Shelf Upgrade Kit’s.',
    sources: [
      { title: 'Product manual of Shaper Workstation', url: `${HELP}/hc/en-us/articles/4402543084315-product-manual-of-shaper-workstation` },
      { title: 'Product Manual for the Shelf Upgrade Kit', url: `${HELP}/shelf-upgrade-kit` },
    ],
  },
  {
    from: 'Shaper BenchPilot',
    used: 'How a cut is set up and run in Pilot Mode, what is checked before a run and when one stops, where its feed is set and between what limits, and how far BenchPilot reaches.',
    sources: [
      { title: 'BenchPilot', url: 'https://www.shapertools.com/en-us/benchpilot' },
      { title: 'BenchPilot Help Center', url: `${HELP}/benchpilot` },
      { title: 'BenchPilot FAQs', url: `${HELP}/benchpilot-faq` },
      { title: 'Advanced Cut Settings', url: `${HELP}/pilot-mode` },
      { title: 'Advanced Cut Settings - Pass Depth', url: `${HELP}/advanced-cut-settings-pass-depth` },
      { title: 'Advanced Cut Settings - Roughing Passes', url: `${HELP}/advanced-cut-settings-roughing-passes` },
      { title: 'Advanced Cut Settings - Adaptive Speed', url: `${HELP}/advanced-cut-settings-adaptive-speed` },
      { title: 'Pausing/Resuming Cuts', url: `${HELP}/pausing/resuming-cuts` },
      { title: 'Usage Instructions, Safety Instructions, & Regulatory Information (PDF)', url: `${HELP}/hubfs/A021638_REV_A.1_CLYDE_MANUAL_SAFETY_GUIDE.pdf` },
    ],
  },
  {
    from: 'The words on shop safety',
    used: 'Where Norm Abram’s words at the head of The New Yankee Workshop are printed.',
    sources: [
      { title: 'Popular Woodworking: Norm Abram’s Adirondack Chair', url: 'https://www.popularwoodworking.com/adirondack-chair-plans/' },
      { title: 'Wikipedia: Norm Abram', url: 'https://en.wikipedia.org/wiki/Norm_Abram' },
    ],
  },
];
