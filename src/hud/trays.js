/**
 * The trays' data and view models: the tiles of each tray for the followed actor, the Actions
 * rail's buttons with their counts, and the open tray as it is drawn (chips, sections, pages,
 * search results).
 *
 * Nothing here touches the HUD's element or the actor's documents: the HUD passes in the tiles
 * it built on its last refresh and its tray state (open tray, chosen tab and group, page,
 * search text, filters turned on), so the same functions can be checked outside Foundry.
 *
 * A group is { id, name, tiles } and may also carry: countLabel (the section title's count, in
 * place of the number of tiles: text, or a function given the number of tiles shown, so a
 * filtered list counts what it shows), action (one tile shown as a button in the section's
 * title), tab and tabName (the tab it belongs to, in a tray with tabs), tabCountsTiles (it adds
 * its number of tiles to its tab's count, rather than 1), showDetail (its tiles show their
 * detail line), repeats (its
 * tiles also appear in other groups, so search and counts skip it), itemId with titleTooltip
 * (the item its section title stands for, which gives the title the item's right-click menu),
 * and details (see withLazyDetails in format.js: what the Details panel shows when the pointer
 * rests on the section's title, such as a spell list's notes).
 *
 * Tiles fill each section down its columns, then across: a section knows how many rows its
 * tiles take, so a list reads top to bottom in the first column before it moves on. The number
 * of columns is the user's choice (1, 2 or 3); a page holds ROWS_PER_PAGE rows of them, so a tray
 * keeps the same height whatever its width.
 *
 * The windowed HUD draws its trays with buildFlowView instead: every section of the tray (or of
 * the chosen tab) follows the last, in pages as large as the window allows.
 */

import { CHIP_LIMIT, DEFAULT_TRAY_COLUMNS, I18N_PREFIX, QUICK_TRAY_ID, ROWS_PER_PAGE, TRAY, TRAY_FILTER, WINDOW_CHIP_LIMIT } from "../constants.js";
import { buildTooltip } from "../format.js";
import { buildAttackSections } from "../rmu/attacks.js";
import { sharedTerm } from "../rmu/names.js";
import { buildMiscSections } from "../rmu/resistances.js";
import { buildSkillCategories } from "../rmu/skills.js";
import { buildItemSpellGroups, buildSpellGroups } from "../rmu/spells.js";
import { packSections } from "./window-fit.js";

/** Splits search text into words. */
const WORD_SEPARATOR = /\s+/u;

/**
 * Whether a tile passes each tray filter, by TRAY_FILTER id. A tile without the flag a filter
 * looks for (an attack, a resistance) never passes it, but filters only apply in the trays
 * that offer them.
 */
const FILTER_TEST = Object.freeze({
    [TRAY_FILTER.ranked.id]: (tile) => !tile.unranked,
    [TRAY_FILTER.instantaneous.id]: (tile) => tile.instantaneous === true,
    [TRAY_FILTER.subconscious.id]: (tile) => tile.subconscious === true,
});

/**
 * Builds the tiles of every tray for an actor, grouped as each tray shows them (attack
 * sections, skill categories, spell lists, magic items, Misc sections). Built once per refresh and kept, so opening a
 * tray or typing in its search reads it without touching the actor again.
 * @param {Actor} actor
 * @returns {Record<string, Array<{id: string, name: string, tiles: Array<object>}>>} Tray id to
 *   its groups.
 */
export function buildTrayData(actor) {
    return {
        [TRAY.attacks.id]: buildAttackSections(actor),
        [TRAY.skills.id]: buildSkillCategories(actor),
        [TRAY.spells.id]: buildSpellGroups(actor),
        [TRAY.items.id]: buildItemSpellGroups(actor),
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
 * A tray's name: the system's term where the tray has one, otherwise the module's.
 * @param {object} tray - The tray's definition from TRAY.
 * @returns {string}
 */
function trayName(tray) {
    return tray.systemKey ? sharedTerm(tray.systemKey, tray.nameKey) : game.i18n.localize(tray.nameKey);
}

/**
 * The filters that apply in a tray: those it offers that are turned on.
 * @param {object} tray - The tray's definition from TRAY.
 * @param {Array<string>} filters - The ids of the filters turned on.
 * @returns {Array<string>}
 */
function trayFilters(tray, filters) {
    return (tray.filters ?? []).filter((id) => filters.includes(id) && FILTER_TEST[id]);
}

/**
 * The tiles of a group that pass every filter that applies.
 * @param {Array<object>} tiles
 * @param {Array<string>} applied - From trayFilters.
 * @returns {Array<object>}
 */
function visibleTiles(tiles, applied) {
    if (applied.length === 0) return tiles;
    return tiles.filter((tile) => applied.every((id) => FILTER_TEST[id](tile)));
}

/**
 * A tray's groups with only their visible tiles, leaving out groups with none.
 * @param {object|null} data - From buildTrayData.
 * @param {object} tray - The tray's definition from TRAY.
 * @param {Array<string>} filters - The ids of the filters turned on.
 * @returns {Array<{id: string, name: string, tiles: Array<object>}>}
 */
function visibleGroups(data, tray, filters) {
    const applied = trayFilters(tray, filters);
    return (data?.[tray.id] ?? [])
        .map((group) => ({ ...group, tiles: visibleTiles(group.tiles, applied) }))
        .filter((group) => group.tiles.length > 0);
}

/**
 * The count a section's title shows: the group's own count label (worked out from the tiles
 * shown when it is a function), or the fallback.
 * @param {object} group - The group, with its visible tiles.
 * @param {string|number} fallback
 * @returns {string|number}
 */
function countText(group, fallback) {
    if (typeof group.countLabel === "function") return group.countLabel(group.tiles.length);
    return group.countLabel ?? fallback;
}

/**
 * The groups whose tiles are the tray's own, leaving out a group that repeats tiles found in
 * other groups (the Favourites), so nothing is counted or found twice.
 * @param {Array<object>} groups
 * @returns {Array<object>}
 */
function ownGroups(groups) {
    return groups.filter((group) => !group.repeats);
}

/**
 * The number of tiles a tray shows.
 * @param {object|null} data - From buildTrayData.
 * @param {object} tray - The tray's definition from TRAY.
 * @param {Array<string>} filters - The ids of the filters turned on.
 * @returns {number}
 */
function countVisible(data, tray, filters) {
    return ownGroups(visibleGroups(data, tray, filters)).reduce((total, group) => total + group.tiles.length, 0);
}

/**
 * Whether a tray has anything to show before its filters. An empty tray's rail button is
 * hidden, and an empty tray cannot stay open; a tray emptied only by its filters stays, so its
 * filters can be turned off again.
 * @param {object|null} data - From buildTrayData.
 * @param {string} trayId
 * @returns {boolean}
 */
export function trayHasTiles(data, trayId) {
    const tray = trayDefinition(trayId);
    return Boolean(tray) && countVisible(data, tray, []) > 0;
}

/**
 * The Actions rail's buttons, in TRAY's order, leaving out any tray with nothing in it. Each
 * count is what the tray shows, so it follows the filters. A tray whose filters hide all its
 * tiles keeps its button (with a count of 0) while one of its filters is on, so the user can
 * still open it and turn the filter off.
 * @param {object|null} data - From buildTrayData.
 * @param {string|null} openTray - The id of the open tray, if any.
 * @param {Array<string>} filters - The ids of the filters turned on.
 * @returns {Array<{id: string, name: string, tooltip: string, icon: string, count: number, active: boolean}>}
 */
export function buildRail(data, openTray, filters) {
    return Object.values(TRAY)
        .map((tray) => ({
            id: tray.id,
            name: trayName(tray),
            tooltip: buildTooltip({ title: trayName(tray) }),
            icon: tray.icon,
            count: countVisible(data, tray, filters),
            shown: countVisible(data, tray, []) > 0,
            active: tray.id === openTray,
        }))
        .filter((button) => button.shown)
        .map(({ shown: _shown, ...button }) => button);
}

/**
 * Finds a tray's group by its id (a spell list, a magic item), for the details of its section
 * title.
 * @param {object|null} data - From buildTrayData.
 * @param {string} trayId
 * @param {string} groupId
 * @returns {object|null}
 */
export function findGroup(data, trayId, groupId) {
    return (data?.[trayId] ?? []).find((group) => group.id === groupId) ?? null;
}

/**
 * A tile of a tray, by id, including a section's button (Spell Mastery). Tiles are looked up
 * in their own tray, since tiles of different kinds are keyed differently and only the open
 * tray's tiles can be clicked.
 * @param {object|null} data - From buildTrayData.
 * @param {string|null} trayId
 * @param {string} tileId
 * @returns {object|null}
 */
export function findTile(data, trayId, tileId) {
    for (const group of data?.[trayId] ?? []) {
        if (group.action?.id === tileId) return group.action;
        const tile = group.tiles.find((entry) => entry.id === tileId);
        if (tile) return tile;
    }
    return null;
}

/**
 * Tiles on one page of a section or of the search results, for a number of columns.
 * @param {number} columns
 * @returns {number}
 */
export function tilesPerPage(columns) {
    return ROWS_PER_PAGE * columns;
}

/**
 * One page of tiles, and the pager that moves between pages. The page is kept within the pages
 * there are, so a list that shrank (a filter turned on, a rank removed) never shows an empty
 * page.
 * @param {Array<object>} tiles
 * @param {number} page - The page asked for, from 0.
 * @param {number} [columns] - The tray's columns.
 * @returns {{tiles: Array<object>, page: number, pager: object|null}}
 */
export function pageOf(tiles, page, columns = DEFAULT_TRAY_COLUMNS) {
    const size = tilesPerPage(columns);
    const pages = Math.max(1, Math.ceil(tiles.length / size));
    const current = Math.min(Math.max(0, Number(page) || 0), pages - 1);
    const start = current * size;
    const pager = pages > 1
        ? {
            label: game.i18n.format(`${I18N_PREFIX}.Tray.Page`, { page: current + 1, pages }),
            hasPrevious: current > 0,
            hasNext: current < pages - 1,
        }
        : null;
    return { tiles: tiles.slice(start, start + size), page: current, pager };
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
 * The tiles of a tray that match the search: every word must appear in the tile's name, its
 * detail line or its keywords (so "lore" finds every Lore skill, "climb" finds Climbing,
 * "hiding" finds every spell of the Hiding list, and "instantaneous" every instantaneous
 * spell).
 * @param {Array<{tiles: Array<object>}>} groups - The tray's visible groups.
 * @param {string} search
 * @returns {Array<object>} Best first.
 */
export function searchTiles(groups, search) {
    const words = searchWords(search);
    if (words.length === 0) return [];
    const matches = ownGroups(groups)
        .flatMap((group) => group.tiles)
        .filter((tile) => {
            const text = searchCase(`${tile.name} ${tile.detail ?? ""} ${tile.keywords ?? ""}`);
            return words.every((word) => text.includes(word));
        });
    return matches.sort(compareMatches(words[0]));
}

/**
 * The search results as one section, paged like any other section, so a broad search (a
 * keyword such as "instantaneous") can still be read to its end. Each result shows its detail
 * line, since results come from several groups.
 * @param {Array<{tiles: Array<object>}>} groups
 * @param {string} search
 * @param {number} page - The page asked for, from 0.
 * @param {number} columns - The tray's columns.
 * @returns {{sections: Array<object>, empty: string|null, page: number}}
 */
function searchView(groups, search, page, columns) {
    const matches = searchTiles(groups, search);
    if (matches.length === 0) {
        return { sections: [], empty: game.i18n.localize(`${I18N_PREFIX}.Tray.NoMatches`), page: 0 };
    }
    const paged = pageOf(matches, page, columns);
    const name = game.i18n.localize(`${I18N_PREFIX}.Tray.Matches`);
    return {
        sections: [sectionOf({ name, showDetail: true, tiles: paged.tiles }, matches.length, columns, paged.pager)],
        empty: null,
        page: paged.page,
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
 * A section as the tray template draws it: its title, count and optional button, the item its
 * title stands for (if any), the group it shows (whose details the Details panel shows when the
 * pointer rests on the title), its tiles with the number of rows they fill, and its pager.
 * @param {object} group - The group, with only the tiles to draw.
 * @param {string|number} count - The title's count.
 * @param {number} columns - The tray's columns.
 * @param {object|null} [pager]
 * @returns {object}
 */
function sectionOf(group, count, columns, pager = null) {
    return {
        name: group.name,
        count,
        action: group.action ?? null,
        itemId: group.itemId ?? null,
        titleTooltip: group.titleTooltip ?? null,
        groupId: group.id ?? null,
        showDetail: Boolean(group.showDetail),
        rows: Math.max(1, Math.ceil(group.tiles.length / columns)),
        tiles: group.tiles,
        pager,
    };
}

/**
 * A tray's tabs, in the order their first groups come, each with the groups it holds. Its count
 * is its number of groups, unless a group counts its tiles instead (the Favourites count their
 * spells).
 * @param {Array<object>} groups - The tray's visible groups.
 * @returns {Array<{id: string, name: string, count: number, groups: Array<object>}>}
 */
function tabsOf(groups) {
    const tabs = new Map();
    for (const group of groups) {
        if (!tabs.has(group.tab)) tabs.set(group.tab, { id: group.tab, name: group.tabName ?? group.tab, count: 0, groups: [] });
        const tab = tabs.get(group.tab);
        tab.groups.push(group);
        tab.count += group.tabCountsTiles ? group.tiles.length : 1;
    }
    return [...tabs.values()];
}

/**
 * The chosen tab of a tray with tabs (the one asked for if it still has groups, otherwise the
 * first), and the tab control's buttons. A tray without tabs has one implicit tab holding
 * every group.
 * @param {object} tray - The tray's definition from TRAY.
 * @param {Array<object>} groups - The tray's visible groups.
 * @param {string|null} tabId - The tab asked for.
 * @returns {{tabs: Array<object>, tabId: string|null, groups: Array<object>}}
 */
function chosenTab(tray, groups, tabId) {
    if (!tray.tabs) return { tabs: [], tabId: null, groups };
    const tabs = tabsOf(groups);
    const tab = tabs.find((entry) => entry.id === tabId) ?? tabs[0];
    if (!tab) return { tabs: [], tabId: null, groups: [] };
    return {
        tabs: tabs.map((entry) => ({ id: entry.id, name: entry.name, count: entry.count, active: entry === tab })),
        tabId: tab.id,
        groups: tab.groups,
    };
}

/**
 * How the user picks a group of the chosen tab: chips with counts or, in a tray that offers a
 * list picker, one drop-down when there are more groups than fit as chips. A tab of one group
 * in a tray with tabs needs neither, since the section's title names it.
 * @param {object} tray - The tray's definition from TRAY.
 * @param {Array<object>} groups - The tab's groups.
 * @param {object} group - The chosen group.
 * @returns {{chips: Array<object>, picker: object|null}}
 */
function groupNavigation(tray, groups, group) {
    if (tray.tabs && groups.length < 2) return { chips: [], picker: null };
    const entries = groups.map((entry) => ({ id: entry.id, name: entry.name, count: entry.tiles.length, active: entry === group }));
    if (!tray.listPicker || groups.length <= CHIP_LIMIT) return { chips: entries, picker: null };
    return { chips: [], picker: { label: game.i18n.localize(`${I18N_PREFIX}.Tray.ChooseList`), options: entries } };
}

/**
 * A group's section: its title and count (the group's own count label, or for Skills whether
 * Ranked only is on), its button, and one page of its tiles.
 * @param {object} group - The group, with its visible tiles.
 * @param {number} page
 * @param {boolean} rankedOn - Whether the Ranked only filter applies.
 * @param {number} columns - The tray's columns.
 * @returns {{section: object, page: number}}
 */
function pagedSection(group, page, rankedOn, columns) {
    const paged = pageOf(group.tiles, page, columns);
    const filterKey = rankedOn ? "Tray.RankedOnly" : "Tray.AllSkills";
    const count = countText(group, game.i18n.localize(`${I18N_PREFIX}.${filterKey}`));
    const section = sectionOf({ ...group, tiles: paged.tiles }, count, columns, paged.pager);
    return { section, page: paged.page };
}

/**
 * A tray that shows one group at a time: tabs where the tray has them, chips (or a list picker)
 * for the chosen tab's groups, then the chosen group's page.
 * @param {object} tray - The tray's definition from TRAY.
 * @param {Array<object>} groups - The tray's visible groups.
 * @param {object} state - The tray state (tabId, groupId, page, filters, columns).
 * @returns {object}
 */
function chosenGroupView(tray, groups, state) {
    const tab = chosenTab(tray, groups, state.tabId);
    const group = chosenGroup(tab.groups, state.groupId);
    if (!group) return { tabs: tab.tabs, chips: [], picker: null, sections: [], tabId: tab.tabId, groupId: state.groupId ?? null, page: 0 };
    const rankedOn = trayFilters(tray, state.filters).includes(TRAY_FILTER.ranked.id);
    const { section, page } = pagedSection(group, state.page, rankedOn, state.columns);
    return { tabs: tab.tabs, ...groupNavigation(tray, tab.groups, group), sections: [section], tabId: tab.tabId, groupId: group.id, page };
}

/**
 * A tray that shows all its groups at once (Attacks, Items, Misc), each as a section with its
 * count. A section with more tiles than one page holds gets its own pager, so a creature with
 * dozens of natural attacks still fits on screen; each section keeps its own page.
 * @param {Array<object>} groups - The tray's visible groups.
 * @param {Record<string, number>} sectionPages - The page asked for in each section, by group id.
 * @param {number} columns - The tray's columns.
 * @returns {{sections: Array<object>, sectionPages: Record<string, number>}}
 */
function allGroupsView(groups, sectionPages, columns) {
    const pages = {};
    const sections = groups.map((group) => {
        const paged = pageOf(group.tiles, sectionPages?.[group.id] ?? 0, columns);
        if (paged.pager) pages[group.id] = paged.page;
        const section = sectionOf({ ...group, tiles: paged.tiles }, countText(group, group.tiles.length), columns, paged.pager);
        // The pager names its section, since each section here keeps its own page.
        return { ...section, pageKey: group.id };
    });
    return { sections, sectionPages: pages };
}

/**
 * A filter toggle as the tray's head draws it.
 * @param {string} filterId - A TRAY_FILTER id.
 * @param {Array<string>} filters - The ids of the filters turned on.
 * @returns {{id: string, icon: string, on: boolean, label: string, tooltip: string}}
 */
function filterToggle(filterId, filters) {
    const filter = TRAY_FILTER[filterId];
    const label = filter.systemKey ? sharedTerm(filter.systemKey, filter.nameKey) : game.i18n.localize(filter.nameKey);
    return {
        id: filter.id,
        icon: filter.icon,
        on: filters.includes(filter.id),
        label,
        tooltip: buildTooltip({ title: label, subtitle: game.i18n.localize(filter.hintKey) }),
    };
}

/**
 * The pin toggle at the end of every tray's head. Pinned, the tray stays open after a roll and
 * after a click on the canvas.
 * @param {boolean} pinned
 * @returns {{on: boolean, label: string, tooltip: string}}
 */
function pinToggle(pinned) {
    const label = game.i18n.localize(`${I18N_PREFIX}.Tray.${pinned ? "Unpin" : "Pin"}`);
    const hint = game.i18n.localize(`${I18N_PREFIX}.Tooltip.${pinned ? "Unpin" : "Pin"}`);
    return { on: pinned, label, tooltip: buildTooltip({ title: label, subtitle: hint }) };
}

/**
 * The tray's head: its search box and filter toggles, where the tray has them, and the pin.
 * @param {object} tray - The tray's definition from TRAY.
 * @param {object} state
 * @returns {{search: object|null, filters: Array<object>, pin: object}}
 */
function headView(tray, state) {
    const search = tray.searchable
        ? {
            value: state.search,
            label: game.i18n.localize(`${I18N_PREFIX}.${tray.searchKey ?? "Tray.Search"}`),
            placeholder: game.i18n.localize(`${I18N_PREFIX}.Tray.SearchPlaceholder`),
        }
        : null;
    const filters = (tray.filters ?? []).map((id) => filterToggle(id, state.filters));
    return { search, filters, pin: pinToggle(Boolean(state.pinned)) };
}

/**
 * The message shown when a tray has nothing to show: no search matches, or nothing passes the
 * filters turned on.
 * @param {object} view - The tray's view, without its message.
 * @param {object} tray - The tray's definition from TRAY.
 * @param {Array<string>} filters - The ids of the filters turned on.
 * @returns {string|null}
 */
function emptyText(view, tray, filters) {
    if (view.empty || view.sections.length > 0) return view.empty ?? null;
    if (trayFilters(tray, filters).length === 0) return null;
    return game.i18n.localize(`${I18N_PREFIX}.Tray.NoneFiltered`);
}

/**
 * The open tray as it is drawn. Besides the view, the tab, group and page actually shown are
 * returned, so the HUD can keep them when the asked-for ones no longer fit.
 * @param {object|null} data - From buildTrayData.
 * @param {object} state - The tray state.
 * @param {string|null} state.trayId - The open tray.
 * @param {string|null} [state.tabId] - The chosen tab, for a tray with tabs.
 * @param {string|null} state.groupId - The chosen group, for a tray that shows one at a time.
 * @param {number} state.page - The page asked for, from 0.
 * @param {string} state.search - The search text.
 * @param {Array<string>} [state.filters] - The ids of the filters turned on.
 * @param {number} [state.columns] - The tray's columns (1, 2 or 3).
 * @param {Record<string, number>} [state.sectionPages] - Each section's page, for a tray that
 *   shows every section at once.
 * @param {boolean} [state.pinned] - Whether the tray is pinned open (its head's pin toggle).
 * @returns {object|null} Null when no tray is open.
 */
export function buildTrayView(data, state) {
    const tray = trayDefinition(state.trayId);
    if (!tray) return null;
    const filters = state.filters ?? [];
    const columns = state.columns ?? DEFAULT_TRAY_COLUMNS;
    const full = { ...state, filters, columns };
    const groups = visibleGroups(data, tray, filters);
    const searching = Boolean(tray.searchable && searchWords(state.search).length);
    const base = {
        id: tray.id,
        title: trayName(tray),
        searching,
        columns,
        tabs: [],
        chips: [],
        picker: null,
        empty: null,
        sectionPages: {},
        ...headView(tray, full),
    };
    let view;
    if (searching) view = { ...base, tabId: state.tabId ?? null, groupId: state.groupId, ...searchView(groups, state.search, state.page, columns) };
    else if (tray.chosenGroup) view = { ...base, ...chosenGroupView(tray, groups, full) };
    else view = { ...base, ...allGroupsView(groups, state.sectionPages, columns), tabId: null, groupId: null, page: 0 };
    return { ...view, empty: emptyText(view, tray, filters) };
}

/**
 * The search results as the one section the windowed HUD pages, or none.
 * @param {Array<object>} groups - The tray's visible groups.
 * @param {string} search
 * @returns {Array<object>}
 */
function matchSections(groups, search) {
    const tiles = searchTiles(groups, search);
    if (tiles.length === 0) return [];
    return [{ name: game.i18n.localize(`${I18N_PREFIX}.Tray.Matches`), showDetail: true, tiles }];
}

/**
 * Which page of a flowing tray to show, and the group it stands for in the chips or list picker.
 *
 * When the chosen group is followed (it was just chosen, or the window changed size) and is not
 * on the page, its first page is shown. When the user turned the page, the page stays and its
 * first group becomes the chosen one.
 * @param {Array<Array<{group: object}>>} pages - From packSections.
 * @param {object} asked
 * @param {number} asked.page
 * @param {string|null} asked.groupId
 * @param {boolean} asked.follow
 * @returns {{page: number, groupId: string|null}}
 */
function flowPlace(pages, { page, groupId, follow }) {
    const current = Math.min(Math.max(0, page), Math.max(0, pages.length - 1));
    const holds = (index) => Boolean(pages[index]?.some((entry) => entry.group.id === groupId));
    if (follow && holds(current)) return { page: current, groupId };
    const first = follow ? pages.findIndex((_page, index) => holds(index)) : -1;
    if (first !== -1) return { page: first, groupId };
    return { page: current, groupId: pages[current]?.[0]?.group.id ?? null };
}

/**
 * The pager of a tray that turns its pages as a whole.
 * @param {number} page
 * @param {number} pages
 * @returns {{label: string, hasPrevious: boolean, hasNext: boolean}|null} Null for a single page.
 */
function flowPager(page, pages) {
    if (pages < 2) return null;
    return {
        label: game.i18n.format(`${I18N_PREFIX}.Tray.Page`, { page: page + 1, pages }),
        hasPrevious: page > 0,
        hasNext: page < pages - 1,
    };
}

/**
 * One page of a flowing tray as the template's sections. A section that goes on from the page
 * before says so in its title.
 * @param {Array<{group: object, tiles: Array<object>, continued: boolean}>} page - From packSections.
 * @param {number} columns
 * @returns {Array<object>}
 */
function flowSections(page, columns) {
    return page.map(({ group, tiles, continued }) => {
        const name = continued ? game.i18n.format(`${I18N_PREFIX}.Tray.Continued`, { name: group.name }) : group.name;
        return sectionOf({ ...group, name, tiles }, countText(group, group.tiles.length), columns);
    });
}

/**
 * How the user goes to a group of a flowing tray: chips, or one drop-down when there are more
 * groups than fit as chips or the window has no room for chips.
 * @param {object} tray - The tray's definition from TRAY.
 * @param {Array<object>} groups - The tab's groups.
 * @param {string|null} groupId - The chosen group.
 * @param {boolean} picker - Whether to always use the drop-down.
 * @returns {{chips: Array<object>, picker: object|null}}
 */
function flowNavigation(tray, groups, groupId, picker) {
    if (!tray.chosenGroup || groups.length < 2) return { chips: [], picker: null };
    const options = groups.map((group) => ({ id: group.id, name: group.name, count: group.tiles.length, active: group.id === groupId }));
    if (!picker && groups.length <= WINDOW_CHIP_LIMIT) return { chips: options, picker: null };
    return { chips: [], picker: { label: game.i18n.localize(`${I18N_PREFIX}.${tray.pickerKey ?? "Tray.ChooseList"}`), options } };
}

/**
 * The open tray as the windowed HUD draws it: every section of the tray, or of its chosen tab,
 * one after another in pages that fill the window. The tab, group and page actually shown are
 * returned, as buildTrayView does.
 * @param {object|null} data - From buildTrayData.
 * @param {object} state - As for buildTrayView, without columns, sectionPages and pinned.
 * @param {boolean} state.follow - Whether to go to the chosen group's page (see flowPlace).
 * @param {boolean} state.usePicker - Whether to use a drop-down in place of chips.
 * @param {{height: number, columns: number, size: object}} state.fit - See packSections.
 * @returns {object|null} Null when no tray is open.
 */
export function buildFlowView(data, state) {
    const tray = trayDefinition(state.trayId);
    if (!tray) return null;
    const { columns } = state.fit;
    const groups = visibleGroups(data, tray, state.filters);
    const searching = Boolean(tray.searchable && searchWords(state.search).length);
    const tab = chosenTab(tray, groups, state.tabId);
    const pages = packSections(searching ? matchSections(groups, state.search) : tab.groups, state.fit);
    const chosen = tray.chosenGroup && !searching ? (chosenGroup(tab.groups, state.groupId)?.id ?? null) : null;
    const place = flowPlace(pages, { page: state.page, groupId: chosen, follow: state.follow || searching });
    const groupId = tray.chosenGroup && !searching ? place.groupId : state.groupId;
    const view = {
        id: tray.id,
        title: trayName(tray),
        searching,
        columns,
        flow: true,
        ...headView(tray, state),
        pin: null,
        tabs: searching ? [] : tab.tabs,
        ...(searching ? { chips: [], picker: null } : flowNavigation(tray, tab.groups, groupId, state.usePicker)),
        sections: flowSections(pages[place.page] ?? [], columns),
        pager: flowPager(place.page, pages.length),
        empty: searching && pages.length === 0 ? game.i18n.localize(`${I18N_PREFIX}.Tray.NoMatches`) : null,
        tabId: searching ? (state.tabId ?? null) : tab.tabId,
        groupId,
        page: place.page,
        sectionPages: {},
    };
    return { ...view, empty: emptyText(view, tray, state.filters) };
}

/**
 * The quick actions as a tray of the windowed HUD, for the arrangements whose bar has no room for
 * them.
 * @param {{tiles: Array<object>}} quick - From buildQuickView.
 * @param {{page: number, fit: object}} state
 * @param {{title: string, empty: string}} texts - Localised texts.
 * @returns {object}
 */
export function buildQuickTray(quick, { page, fit }, texts) {
    const pages = packSections([{ name: "", tiles: quick.tiles }], fit);
    const place = flowPlace(pages, { page, groupId: null, follow: false });
    return {
        ...messageTray(quick.tiles.length ? null : texts.empty),
        id: QUICK_TRAY_ID,
        title: texts.title,
        columns: fit.columns,
        sections: flowSections(pages[place.page] ?? [], fit.columns),
        pager: flowPager(place.page, pages.length),
        page: place.page,
    };
}

/**
 * A tray of the windowed HUD with nothing but a message.
 * @param {string|null} empty - The message.
 * @returns {object}
 */
export function messageTray(empty) {
    return { id: null, title: "", columns: 1, flow: true, search: null, filters: [], pin: null, tabs: [], chips: [], picker: null, sections: [], pager: null, empty, tabId: null, groupId: null, page: 0, sectionPages: {} };
}
