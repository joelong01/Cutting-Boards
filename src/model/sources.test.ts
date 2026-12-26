import { describe, expect, it } from 'vitest';
import { SAFETY_BY } from './safety';
import { SOURCES, SOURCES_INTRO, SOURCES_TITLE } from './sources';

describe('the sources the About box lists', () => {
  const all = SOURCES.flatMap((g) => g.sources);

  it('are headed "Sources", say what they are to the app, and say that a page may have changed since it was read', () => {
    expect(SOURCES_TITLE).toBe('Sources');
    expect(SOURCES_INTRO).toContain('The steps written for a named tool, the size of a sheet pan, and the words quoted above, are drawn from these published pages.');
    expect(SOURCES_INTRO).toContain('may have changed since: where the app and a page differ, follow the page.');
  });

  it('are in five groups, each saying whose pages they are and what the app takes from them', () => {
    expect(SOURCES.map((g) => g.from)).toEqual(['Shaper Origin', 'Shaper Workstation', 'Shaper BenchPilot', 'Quarter sheet pans', 'The words on shop safety']);
    for (const g of SOURCES) {
      expect(g.used, g.from).toMatch(/^[A-Z].*\.$/);
      expect(g.sources.length, g.from).toBeGreaterThan(0);
    }
    // The quotation's group names the man and the show as the box does above it.
    expect(SOURCES[4].used).toContain(SAFETY_BY.who);
    expect(SOURCES[4].used).toContain(SAFETY_BY.where);
    // The page a sheet pan's sizes were checked against is the one the room over the pan is taken from (`PAN_CLEAR`).
    expect(SOURCES[3].sources.map((s) => s.url)).toEqual(['https://www.target.com/p/nordic-ware-naturals-quarter-sheet-pan/-/A-16654710']);
  });

  it('give every page a title and a plain https address, once, with nothing after it that follows the reader', () => {
    for (const s of all) {
      expect(s.title.trim(), s.url).toBe(s.title);
      expect(s.title.length, s.url).toBeGreaterThan(3);
      expect(s.url, s.title).toMatch(/^https:\/\/[a-z0-9.-]+\/\S+$/);
      // No search of a site, no tracking and no language switch left on an address.
      expect(s.url, s.title).not.toMatch(/[?#&]|\s/);
    }
    expect(new Set(all.map((s) => s.url)).size).toBe(all.length);
    expect(new Set(all.map((s) => s.title)).size).toBe(all.length);
  });

  it('take the steps for Shaper\'s tools from Shaper\'s own pages and from nobody else\'s', () => {
    for (const g of SOURCES.slice(0, 3)) {
      for (const s of g.sources) expect(new URL(s.url).hostname, s.title).toMatch(/^(support|www)\.shapertools\.com$/);
    }
    // The pages a pass depth, a feed to start from, Pilot Mode's settings and the checks before a run are taken from are among them.
    const urls = all.map((s) => s.url);
    for (const page of ['advanced-cut-settings-pass-depth', 'advanced-cut-settings-roughing-passes', 'advanced-cut-settings-adaptive-speed', 'pilot-mode', 'benchpilot-faq',
      'pausing/resuming-cuts', 'materials-recommendations', '360003345033', 'inlays-bowties-walkthrough', 'Using-ShaperTape', 'cut-type-encoding', 'CLYDE_MANUAL_SAFETY_GUIDE.pdf',
      // What the code's own comments cite: the grid, the pocketing procedure, and the manuals of the Workstation and of its Shelf Upgrade Kit.
      'creating-a-grid', 'pocketing-procedure', 'product-manual-of-shaper-workstation', 'shelf-upgrade-kit',
      // What a side of the board stood against the Workstation's stops is cut by: a scan added to, and what the screen shows as cut erased.
      'add-to-scan', 'erasing-cut-history',
      // What the Origin does with a depth deeper than it can go, which a space for a sheet pan cut face down can be.
      'cut-depth',
      // That Pilot Mode clears a pocket to its line, where by hand a last cut round the wall does.
      'pocket-cuts-on-benchpilot']) {
      expect(urls.filter((u) => u.endsWith(page)), page).toHaveLength(1);
    }
    // The list is changed on purpose, a page at a time.
    expect(SOURCES.map((g) => g.sources.length)).toEqual([14, 2, 10, 1, 2]);
  });
});
