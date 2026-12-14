/**
 * The trays' data and view models: the tiles of each tray for the followed actor, the Actions
 * rail's buttons with their counts, and the open tray as it is drawn (chips, sections, pages,
 * search results).
 *
 * Nothing here touches the HUD's element or the actor's documents: the HUD passes in the tiles
 * it built on its last refresh and its tray state (open tray, chosen group, page, search text,
 * Ranked only), so the same functions can be checked outside Foundry.
 */

import { I18N_PREFIX, ROWS_PER_PAGE, TRAY, TRAY_COLUMNS } from "../constants.js";
import { buildTooltip } from "../format.js";
import { buildAttackSections } from "../rmu/attacks.js";
import { buildMiscSections } from "../rmu/resistances.js";
import { buildSkillCategories } from "../rmu/skills.js";

/** Tiles on one page of a paged section, and the most search results shown at once. */
const TILES_PER_PAGE = ROWS_PER_PAGE * TRAY_COLUMNS;

/** Splits search text into words. */
const WORD_SEPARATOR = /\s+/u;

/**
 * Builds the tiles of every tray for an actor, grouped as each tray shows them (attack
 * sections, skill categories, Misc sections). Built once per refresh and kept, so opening a
 * tray or typing in its search reads it without touching the actor again.
 * @param {Actor} actor
 * @returns {Record<string, Array<{id: string, name: string, tiles: Array<object>}>>} Tray id to
 *   its groups.
 */
export function buildTrayData(actor) {
    return {
        [TRAY.attacks.id]: buildAttackSections(actor),
        [TRAY.skills.id]: buildSkillCategories(actor),
        [TRAY.misc.id]: buildMiscSections(actor),
    };
}

/**
 * A tray's definition from TRAY, by id.
 * @param {string|null} trayId
 * @returns {object|undefined}
 */
function trayDefinition(trayId) {
    return Object.values(TRAY).find((entry) => entry.id === trayId);
}

/**
 * The tiles of a group that the tray shows: all of them, or only the ranked ones when the
 * tray offers the Ranked only toggle and it is on.
 * @param {object} tray - The tray's definition from TRAY.
 * @param {Array<object>} tiles
 * @param {boolean} rankedOnly
 * @returns {Array<object>}
 */
function visibleTiles(tray, tiles, rankedOnly) {
    if (!tray.rankedFilter || !rankedOnly) return tiles;
    return tiles.filter((tile) => !tile.unranked);
}

/**
 * A tray's groups with only their visible tiles, leaving out groups with none.
 * @param {object|null} data - From buildTrayData.
 * @param {object} tray - The tray's definition from TRAY.
 * @param {boolean} rankedOnly
 * @returns {Array<{id: string, name: string, tiles: Array<object>}>}
 */
function visibleGroups(data, tray, rankedOnly) {
    return (data?.[tray.id] ?? [])
        .map((group) => ({ ...group, tiles: visibleTiles(tray, group.tiles, rankedOnly) }))
        .filter((group) => group.tiles.length > 0);
}

/**
 * The number of tiles a tray shows.
 * @param {object|null} data - From buildTrayData.
 * @param {object} tray - The tray's definition from TRAY.
 * @param {boolean} rankedOnly
 * @returns {number}
 */
function countVisible(data, tray, rankedOnly) {
    return visibleGroups(data, tray, rankedOnly).reduce((total, group) => total + group.tiles.length, 0);
}

/**
 * Whether a tray has anything to show. An empty tray's rail button is hidden, and an empty tray
 * cannot stay open.
 * @param {object|null} data - From buildTrayData.
 * @param {string} trayId
 * @param {boolean} rankedOnly
 * @returns {boolean}
 */
export function trayHasTiles(data, trayId, rankedOnly) {
    const tray = trayDefinition(trayId);
    return Boolean(tray) && countVisible(data, tray, rankedOnly) > 0;
}

/**
 * The Actions rail's buttons, in TRAY's order, leaving out any tray with nothing in it. Each
 * count is what the tray shows, so it follows the Ranked only toggle.
 * @param {object|null} data - From buildTrayData.
 * @param {string|null} openTray - The id of the open tray, if any.
 * @param {boolean} rankedOnly
 * @returns {Array<{id: string, name: string, icon: string, count: number, active: boolean}>}
 */
export function buildRail(data, openTray, rankedOnly) {
    return Object.values(TRAY)
        .map((tray) => ({
            id: tray.id,
            name: game.i18n.localize(tray.nameKey),
            icon: tray.icon,
            count: countVisible(data, tray, rankedOnly),
            active: tray.id === openTray,
        }))
        .filter((button) => button.count > 0);
}

/**
 * A tile of a tray, by id. Tiles are looked up in their own tray, since tiles of different
 * kinds are keyed differently and only the open tray's tiles can be clicked.
 * @param {object|null} data - From buildTrayData.
 * @param {string|null} trayId
 * @param {string} tileId
 * @returns {object|null}
 */
export function findTile(data, trayId, tileId) {
    for (const group of data?.[trayId] ?? []) {
        const tile = group.tiles.find((entry) => entry.id === tileId);
        if (tile) return tile;
    }
    return null;
}

/**
 * One page of tiles, and the pager that moves between pages. The page is kept within the pages
 * there are, so a list that shrank (a filter turned on, a rank removed) never shows an empty
 * page.
 * @param {Array<object>} tiles
 * @param {number} page - The page asked for, from 0.
 * @returns {{tiles: Array<object>, page: number, pager: object|null}}
 */
export function pageOf(tiles, page) {
    const pages = Math.max(1, Math.ceil(tiles.length / TILES_PER_PAGE));
    const current = Math.min(Math.max(0, page), pages - 1);
    const start = current * TILES_PER_PAGE;
    const pager = pages > 1
        ? {
            label: game.i18n.format(`${I18N_PREFIX}.Tray.Page`, { page: current + 1, pages }),
            hasPrevious: current > 0,
            hasNext: current < pages - 1,
        }
        : null;
    return { tiles: tiles.slice(start, start + TILES_PER_PAGE), page: current, pager };
}

/**
 * Lower-cases text for search matching, in the game's language.
 * @param {string} text
 * @returns {string}
 */
function searchCase(text) {
    return String(text ?? "").toLocaleLowerCase(game.i18n.lang);
}

/**
 * The words of the search text.
 * @param {string} search
 * @returns {Array<string>}
 */
function searchWords(search) {
    return searchCase(search).trim().split(WORD_SEPARATOR).filter(Boolean);
}

/**
 * A tile's value as a number, for ordering search results. A value that is not a number sorts
 * last.
 * @param {object} tile
 * @returns {number}
 */
function tileNumber(tile) {
    const value = Number.parseInt(tile.value, 10);
    return Number.isFinite(value) ? value : Number.NEGATIVE_INFINITY;
}

/**
 * Orders search results: tiles whose name starts with the first word first, then the highest
 * value, then by name.
 * @param {string} firstWord
 * @returns {(a: object, b: object) => number}
 */
function compareMatches(firstWord) {
    const startsWith = (tile) => (searchCase(tile.name).startsWith(firstWord) ? 1 : 0);
    return (a, b) => startsWith(b) - startsWith(a) || tileNumber(b) - tileNumber(a) || a.name.localeCompare(b.name, game.i18n.lang);
}

/**
 * The tiles of a tray that match the search: every word must appear in the tile's name or its
 * detail line (so "lore" finds every Lore skill, and "climb" finds Climbing).
 * @param {Array<{tiles: Array<object>}>} groups - The tray's visible groups.
 * @param {string} search
 * @returns {Array<object>} Best first.
 */
export function searchTiles(groups, search) {
    const words = searchWords(search);
    if (words.length === 0) return [];
    const matches = groups
        .flatMap((group) => group.tiles)
        .filter((tile) => {
            const text = searchCase(`${tile.name} ${tile.detail ?? ""}`);
            return words.every((word) => text.includes(word));
        });
    return matches.sort(compareMatches(words[0]));
}

/**
 * The search results as one section, capped at one page. What is left over is counted, so
 * the user knows to type more rather than page.
 * @param {Array<{tiles: Array<object>}>} groups
 * @param {string} search
 * @returns {{sections: Array<object>, more: string|null, empty: string|null}}
 */
function searchView(groups, search) {
    const matches = searchTiles(groups, search);
    if (matches.length === 0) {
        return { sections: [], more: null, empty: game.i18n.localize(`${I18N_PREFIX}.Tray.NoMatches`) };
    }
    const hidden = matches.length - TILES_PER_PAGE;
    return {
        sections: [{ name: game.i18n.localize(`${I18N_PREFIX}.Tray.Matches`), count: matches.length, tiles: matches.slice(0, TILES_PER_PAGE), pager: null }],
        more: hidden > 0 ? game.i18n.format(`${I18N_PREFIX}.Tray.More`, { count: hidden }) : null,
        empty: null,
    };
}

/**
 * The chosen group of a tray that shows one group at a time: the one asked for if it still
 * has tiles, otherwise the first.
 * @param {Array<{id: string}>} groups - The tray's visible groups.
 * @param {string|null} groupId
 * @returns {object|undefined}
 */
function chosenGroup(groups, groupId) {
    return groups.find((group) => group.id === groupId) ?? groups[0];
}

/**
 * A tray that shows one group at a time: chips for every group, then the chosen group's page.
 * @param {Array<object>} groups - The tray's visible groups.
 * @param {object} state - The tray state (groupId, page, rankedOnly).
 * @returns {{chips: Array<object>, sections: Array<object>, groupId: string|null, page: number}}
 */
function chosenGroupView(groups, state) {
    const group = chosenGroup(groups, state.groupId);
    if (!group) return { chips: [], sections: [], groupId: null, page: 0 };
    const chips = groups.map((entry) => ({ id: entry.id, name: entry.name, count: entry.tiles.length, active: entry === group }));
    const paged = pageOf(group.tiles, state.page);
    const filterKey = state.rankedOnly ? "Tray.RankedOnly" : "Tray.AllSkills";
    const section = {
        name: group.name,
        count: game.i18n.localize(`${I18N_PREFIX}.${filterKey}`),
        tiles: paged.tiles,
        pager: paged.pager,
    };
    return { chips, sections: [section], groupId: group.id, page: paged.page };
}

/**
 * A tray that shows all its groups at once, each as a section with its count.
 * @param {Array<object>} groups - The tray's visible groups.
 * @returns {Array<object>}
 */
function allGroupsView(groups) {
    return groups.map((group) => ({ name: group.name, count: group.tiles.length, tiles: group.tiles, pager: null }));
}

/**
 * The tray's head: its search box and the Ranked only toggle, where the tray has them.
 * @param {object} tray - The tray's definition from TRAY.
 * @param {object} state
 * @returns {{search: object|null, rankedFilter: object|null}}
 */
function headView(tray, state) {
    const search = tray.searchable
        ? {
            value: state.search,
            label: game.i18n.localize(`${I18N_PREFIX}.Tray.Search`),
            placeholder: game.i18n.localize(`${I18N_PREFIX}.Tray.SearchPlaceholder`),
        }
        : null;
    const label = game.i18n.localize(`${I18N_PREFIX}.Tray.RankedOnly`);
    const rankedFilter = tray.rankedFilter
        ? { on: state.rankedOnly, label, tooltip: buildTooltip({ title: label, subtitle: game.i18n.localize(`${I18N_PREFIX}.Tooltip.RankedOnly`) }) }
        : null;
    return { search, rankedFilter };
}

/**
 * The open tray as it is drawn. Besides the view, the group and page actually shown are
 * returned, so the HUD can keep them when the asked-for ones no longer fit.
 * @param {object|null} data - From buildTrayData.
 * @param {object} state - The tray state.
 * @param {string|null} state.trayId - The open tray.
 * @param {string|null} state.groupId - The chosen group, for a tray that shows one at a time.
 * @param {number} state.page - The page asked for, from 0.
 * @param {string} state.search - The search text.
 * @param {boolean} state.rankedOnly - Whether the Ranked only toggle is on.
 * @returns {object|null} Null when no tray is open.
 */
export function buildTrayView(data, state) {
    const tray = trayDefinition(state.trayId);
    if (!tray) return null;
    const groups = visibleGroups(data, tray, state.rankedOnly);
    const searching = Boolean(tray.searchable && searchWords(state.search).length);
    const base = { id: tray.id, title: game.i18n.localize(tray.nameKey), searching, ...headView(tray, state) };
    if (searching) return { ...base, chips: [], groupId: state.groupId, page: 0, ...searchView(groups, state.search) };
    if (tray.chosenGroup) return { ...base, more: null, empty: null, ...chosenGroupView(groups, state) };
    return { ...base, chips: [], sections: allGroupsView(groups), groupId: null, page: 0, more: null, empty: null };
}
