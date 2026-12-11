/**
 * The print preview as pages. On paper the browser breaks the sheet into pages; on screen the
 * same sheet is one long column. This lays that column out as the pages it prints on, by the
 * rules the print styles give the printer (styles.css, `@media print`): a heading, a paragraph,
 * a list item, a table row and a step's picture with its text are never split, and a heading or
 * a table's header row stays with what follows it. Whatever would cross the foot of a page is
 * pushed down to the top of the next one, and the window draws the paper behind (`pageTop`).
 * The paper is US Letter, as the PDF is; a printer set to another size breaks elsewhere.
 */

const INCH = 96, MM = INCH / 25.4;

/** The page in CSS pixels: US Letter, with the margins of the print styles' `@page` rule, and the space shown between two pages. */
export const PAGE = { width: 8.5 * INCH, height: 11 * INCH, top: 12 * MM, bottom: 16 * MM, side: 12 * MM, gap: 16 };

/** How tall the part of a page that holds content is. */
const CONTENT = PAGE.height - PAGE.top - PAGE.bottom;

/** What is never split across two pages: each is moved whole. One inside another is part of the outer one. */
const UNIT = 'h1, h3, h4, p, li, tr, figure';

/** What stays on the same page as the piece after it: a heading, a table's header row, and a board in the buy list with its first cut. */
const KEEPS = 'h1, h3, h4, thead tr, tr.buy';

/** Where a page's paper starts, down from the top of the sheet. Pages count from 0. */
export const pageTop = (page: number): number => page * (PAGE.height + PAGE.gap);

/** How tall a sheet of this many pages is, with the space between them. */
export const sheetHeight = (pages: number): number => pages * PAGE.height + Math.max(0, pages - 1) * PAGE.gap;

/** Take away every push an earlier layout made, so the sheet is one column again. */
export function unpaginate(sheet: HTMLElement): void {
  for (const el of sheet.querySelectorAll<HTMLElement>('[data-page-push]')) {
    el.removeAttribute('data-page-push');
    el.style.removeProperty('--page-push');
  }
}

/**
 * Lay the sheet out as pages and return how many there are. Each piece that would cross the foot
 * of its page is marked (`data-page-push`) and given the distance to the top of the next page
 * (`--page-push`), which the preview's styles turn into space above it: a margin, or for a table
 * row padding in its cells. A piece taller than a page starts a page and runs over. Doing it
 * again starts from the plain column, so it can be run after every change.
 */
export function paginate(sheet: HTMLElement): number {
  unpaginate(sheet);
  const units = [...sheet.querySelectorAll<HTMLElement>(UNIT)].filter((el) => !el.parentElement?.closest(UNIT) && el.getClientRects().length > 0);
  /** A piece's top and bottom, down from the top of the sheet. */
  const span = (el: HTMLElement) => {
    const r = el.getBoundingClientRect(), s = sheet.getBoundingClientRect();
    return { top: r.top - s.top, bottom: r.bottom - s.top };
  };
  /** Where a page's content starts and ends. */
  const first = (page: number) => pageTop(page) + PAGE.top, last = (page: number) => first(page) + CONTENT;
  let page = 0;
  units.forEach((el, i) => {
    let at = span(el);
    // What has to fit: this piece, and whatever it stays with.
    let bottom = at.bottom;
    for (let j = i; j + 1 < units.length && units[j].matches(KEEPS); j++) bottom = span(units[j + 1]).bottom;
    if (bottom > last(page) + 0.5 && at.top > first(page) + 0.5) {
      page++;
      push(el, first(page), span);
      at = span(el);
    }
    // Taller than a page: it runs over onto as many as it needs.
    if (at.bottom - at.top > CONTENT) while (at.bottom > last(page) + 0.5) page++;
  });
  return page + 1;
}

/**
 * Move a piece down so that its top is `to`, down from the top of the sheet. Space above an
 * ordinary piece is a margin, which can merge with the margin of the piece before it, so the
 * result is measured and put right until it lands. A table row has no margin: its cells are
 * padded.
 */
function push(el: HTMLElement, to: number, span: (el: HTMLElement) => { top: number }): void {
  const row = el.tagName === 'TR';
  const base = parseFloat(getComputedStyle(row ? el.firstElementChild ?? el : el)[row ? 'paddingTop' : 'marginTop']) || 0;
  let space = base;
  el.setAttribute('data-page-push', '');
  for (let n = 0; n < 5; n++) {
    const off = to - span(el).top;
    if (Math.abs(off) < 0.25) break;
    space += off;
    el.style.setProperty('--page-push', `${space}px`);
  }
}
