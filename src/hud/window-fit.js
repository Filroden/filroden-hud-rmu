/**
 * How the windowed HUD uses its space: which arrangement its areas take, how many columns of
 * tiles fit, and how a tray's sections are packed into pages.
 *
 * Everything here is a pure function of sizes, with no DOM and no Foundry globals, so it can be
 * checked outside Foundry. Sizes are the window's own, before its scale: a window drawn at 150%
 * counts as two thirds of its size on screen.
 */

/**
 * The windowed HUD's arrangements.
 *   wide: bar, tray and details side by side.
 *   column: the bar at the side, details under the tray.
 *   compact: portrait and turn button on top, a row of tabs, then the tray (a phone's width).
 *   low: the tabs at the side, then the tray, portrait and turn button (a phone on its side).
 * Compact and low have no room for a details area: details open over the tray when asked for.
 */
export const ARRANGEMENT = Object.freeze({ wide: "wide", column: "column", compact: "compact", low: "low" });

/** The arrangements without a details area of their own. */
const NARROW = Object.freeze([ARRANGEMENT.compact, ARRANGEMENT.low]);

/**
 * The sizes at which the arrangement changes, in pixels at a 16 pixel rem. A window under low in
 * height must be at least lowWidth wide to have its areas side by side.
 */
const BREAKPOINT = Object.freeze({ low: 480, lowWidth: 480, column: 700, wide: 1120 });

/** The rem size the breakpoints are written for. */
const BASE_REM = 16;

/** The most columns of tiles a tray draws, however wide the window. */
const MAX_COLUMNS = 5;

/** Rows of a section kept together at the foot of a page, so its title never stands alone. */
const MIN_ROWS = 2;

/** Rounding of scaled sizes: a page may pass its height by less than this many pixels. */
const TOLERANCE = 0.5;

/**
 * The sizes of a tray's rows, in rem, without and with Touch size. The HUD hands them to the
 * stylesheet as variables, so what is counted here is what is drawn. actionTitle is the height of
 * a section title that carries a button.
 */
const FLOW_SIZE = Object.freeze({
    normal: Object.freeze({ tile: 2, detailTile: 2.5, title: 1.7, actionTitle: 1.7, gap: 0.2, pager: 1.6, column: 11.5 }),
    touch: Object.freeze({ tile: 2.75, detailTile: 2.95, title: 1.9, actionTitle: 3.1, gap: 0.375, pager: 2.75, column: 12.5 }),
});

/**
 * The arrangement for a window's size.
 * @param {{width: number, height: number}} size
 * @param {number} [rem] - Pixels in one rem.
 * @returns {string} One of ARRANGEMENT.
 */
export function arrangementFor({ width, height }, rem = BASE_REM) {
    const unit = rem / BASE_REM;
    if (height < BREAKPOINT.low * unit && width > height && width >= BREAKPOINT.lowWidth * unit) return ARRANGEMENT.low;
    if (width < BREAKPOINT.column * unit) return ARRANGEMENT.compact;
    return width < BREAKPOINT.wide * unit ? ARRANGEMENT.column : ARRANGEMENT.wide;
}

/**
 * Whether an arrangement opens details over the tray rather than beside or under it.
 * @param {string} arrangement
 * @returns {boolean}
 */
export function isNarrow(arrangement) {
    return NARROW.includes(arrangement);
}

/**
 * The sizes of a tray's rows, in rem.
 * @param {boolean} touch - Whether Touch size is on.
 * @returns {object} See FLOW_SIZE.
 */
export function flowSize(touch) {
    return touch ? FLOW_SIZE.touch : FLOW_SIZE.normal;
}

/**
 * How many columns of tiles fit a width, from 1 to MAX_COLUMNS.
 * @param {number} width - In pixels.
 * @param {object} size - From flowSize.
 * @param {number} rem - Pixels in one rem.
 * @returns {number}
 */
export function columnsFor(width, size, rem) {
    const fit = Math.floor((width / rem + size.gap) / (size.column + size.gap));
    return Math.min(MAX_COLUMNS, Math.max(1, fit));
}

/**
 * The least height a tray's page needs, in rem: a title and two rows. In a shorter window the
 * tray scrolls instead of cutting them off.
 * @param {object} size - From flowSize.
 * @returns {number}
 */
export function leastPageHeight(size) {
    return size.actionTitle + MIN_ROWS * (size.detailTile + size.gap);
}

/**
 * Packs a tray's sections into pages of as many rows as fit, in order. A section that does not
 * fit goes on over the following pages. A title is never left at the foot of a page with fewer
 * than two rows under it, unless its section is that short.
 * @param {Array<object>} groups - Groups with tiles, and optionally name, action and showDetail.
 * @param {object} fit
 * @param {number} fit.height - The page's height, in rem.
 * @param {number} fit.columns
 * @param {object} fit.size - From flowSize.
 * @returns {Array<Array<{group: object, tiles: Array<object>, continued: boolean}>>}
 */
export function packSections(groups, { height, columns, size }) {
    const pages = [[]];
    const roomOf = Math.max(height, leastPageHeight(size)) + TOLERANCE / BASE_REM;
    let room = roomOf;
    for (const group of groups) {
        const row = (group.showDetail ? size.detailTile : size.tile) + size.gap;
        const title = titleHeight(group, size);
        let start = 0;
        while (start < group.tiles.length) {
            const needed = Math.ceil((group.tiles.length - start) / columns);
            const fits = Math.floor((room - title) / row);
            if (fits < Math.min(MIN_ROWS, needed) && pages.at(-1).length) {
                pages.push([]);
                room = roomOf;
                continue;
            }
            const rows = Math.max(1, Math.min(fits, needed));
            const tiles = group.tiles.slice(start, start + rows * columns);
            pages.at(-1).push({ group, tiles, continued: start > 0 });
            room -= title + rows * row;
            start += tiles.length;
        }
    }
    return pages.filter((page) => page.length > 0);
}

/**
 * The height of a section's title, in rem; a section without a name has none.
 * @param {object} group
 * @param {object} size - From flowSize.
 * @returns {number}
 */
function titleHeight(group, size) {
    if (!group.name) return 0;
    return group.action ? size.actionTitle : size.title;
}
