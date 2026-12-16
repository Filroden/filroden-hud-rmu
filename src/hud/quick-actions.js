/**
 * Quick actions: each user's own short list of tiles for an actor, shown in the bar and used in
 * one click. A quick action points at a tray tile by its tray and tile id (both stable and
 * untranslated), so it is read again from the tray data on every refresh and its value, dimmed
 * state and tooltip stay current. The tile's name is kept with it, so an action the actor no
 * longer has (a forgotten spell, a dropped weapon) can still be shown, and removed.
 *
 * Everything here is pure: the lists are plain arrays, and every change returns a new list.
 */

import { ORIENTATION, QUICK, TILE_KIND } from "../constants.js";
import { buildTooltip } from "../format.js";
import { findTile } from "./trays.js";

/** Tile kinds that only explain something and cannot be used, so are never quick actions. */
const INFO_KINDS = Object.freeze(new Set([TILE_KIND.itemEffect]));

/**
 * Whether a stored entry has the shape of a quick action.
 * @param {*} entry
 * @returns {boolean}
 */
function isEntry(entry) {
    return typeof entry?.trayId === "string" && entry.trayId !== "" && typeof entry?.tileId === "string" && entry.tileId !== "";
}

/**
 * A stored list, cleaned: only well-formed entries, each tile once (the first kept), at most
 * the limit. Anything else (missing, the wrong type) gives an empty list.
 * @param {*} stored
 * @returns {Array<{trayId: string, tileId: string, name: string}>}
 */
export function normalizeQuickList(stored) {
    if (!Array.isArray(stored)) return [];
    const seen = new Set();
    const list = [];
    for (const entry of stored) {
        if (!isEntry(entry) || seen.has(entry.tileId)) continue;
        seen.add(entry.tileId);
        list.push({ trayId: entry.trayId, tileId: entry.tileId, name: typeof entry.name === "string" ? entry.name : "" });
        if (list.length === QUICK.limit) break;
    }
    return list;
}

/**
 * Whether a tile can be a quick action: one that does something when clicked.
 * @param {object|null} tile
 * @returns {boolean}
 */
export function canBeQuick(tile) {
    return Boolean(tile?.id) && !INFO_KINDS.has(tile.kind);
}

/**
 * The position of a tile in the list, or -1.
 * @param {Array<object>} list
 * @param {string} tileId
 * @returns {number}
 */
export function quickIndex(list, tileId) {
    return list.findIndex((entry) => entry.tileId === tileId);
}

/**
 * Whether the list is full.
 * @param {Array<object>} list
 * @returns {boolean}
 */
export function isQuickFull(list) {
    return list.length >= QUICK.limit;
}

/**
 * A whole number position held to the list's bounds (the end when none is given).
 * @param {number|undefined} index
 * @param {number} length
 * @returns {number}
 */
function clampIndex(index, length) {
    if (!Number.isInteger(index)) return length;
    return Math.min(Math.max(index, 0), length);
}

/**
 * The list with a tile added at a position (the end by default). A tile already in the list,
 * or a full list, gives the list unchanged.
 * @param {Array<object>} list
 * @param {{trayId: string, tileId: string, name: string}} entry
 * @param {number} [index]
 * @returns {Array<object>}
 */
export function addQuick(list, entry, index) {
    if (!isEntry(entry) || quickIndex(list, entry.tileId) !== -1 || isQuickFull(list)) return list;
    const next = [...list];
    next.splice(clampIndex(index, list.length), 0, { trayId: entry.trayId, tileId: entry.tileId, name: entry.name ?? "" });
    return next;
}

/**
 * The list without a tile.
 * @param {Array<object>} list
 * @param {string} tileId
 * @returns {Array<object>}
 */
export function removeQuick(list, tileId) {
    return list.filter((entry) => entry.tileId !== tileId);
}

/**
 * The list with a tile moved to a position, counted in the list as it is before the move (so
 * dropping a tile just after itself leaves it where it is). A tile not in the list gives the
 * list unchanged.
 * @param {Array<object>} list
 * @param {string} tileId
 * @param {number} index - Where it goes, from 0 to the list's length.
 * @returns {Array<object>}
 */
export function moveQuickTo(list, tileId, index) {
    const from = quickIndex(list, tileId);
    if (from === -1) return list;
    let to = clampIndex(index, list.length);
    if (to > from) to -= 1;
    if (to === from) return list;
    const next = [...list];
    const [entry] = next.splice(from, 1);
    next.splice(to, 0, entry);
    return next;
}

/**
 * The list with a tile moved one place earlier (step -1) or later (step 1).
 * @param {Array<object>} list
 * @param {string} tileId
 * @param {number} step
 * @returns {Array<object>}
 */
export function moveQuick(list, tileId, step) {
    const from = quickIndex(list, tileId);
    if (from === -1) return list;
    const to = from + Math.sign(step);
    if (to < 0 || to >= list.length) return list;
    return moveQuickTo(list, tileId, step > 0 ? to + 1 : to);
}

/**
 * The columns of the bar's group: one in a vertical HUD; in a horizontal one, two until the
 * list reaches QUICK.threeColumnsFrom, then three.
 * @param {number} count
 * @param {string} orientation
 * @returns {number}
 */
export function quickColumns(count, orientation) {
    if (orientation === ORIENTATION.vertical) return 1;
    return count >= QUICK.threeColumnsFrom ? 3 : 2;
}

/**
 * One quick action as a bar tile: the tray tile it points at, with no detail line, or, when the
 * actor no longer has it, a stand-in that shows its kept name and does nothing when clicked.
 * @param {{trayId: string, tileId: string, name: string}} entry
 * @param {object|null} trayData - From buildTrayData.
 * @param {number} index
 * @param {string} missingNote - The localised note for an action the actor no longer has.
 * @returns {object}
 */
function quickTile(entry, trayData, index, missingNote) {
    const tile = findTile(trayData, entry.trayId, entry.tileId);
    const place = { trayId: entry.trayId, quickIndex: index, inBar: true };
    if (!canBeQuick(tile)) {
        return { id: entry.tileId, name: entry.name, value: "", missing: true, tooltip: buildTooltip({ title: entry.name, note: missingNote }), ...place };
    }
    const copy = Object.defineProperties({}, Object.getOwnPropertyDescriptors(tile));
    return Object.assign(copy, { detail: null }, place);
}

/**
 * The bar's quick actions group.
 *
 * Each tile copies its tray tile's property descriptors rather than its values, so a tile
 * whose tooltip is built only when first read (a spell's) keeps that getter and is not built
 * until the bar reads it. (A copy rather than an object with the tray tile as its prototype:
 * Handlebars only reads an object's own properties.)
 * @param {Array<object>} list - The user's list for the actor (normalizeQuickList).
 * @param {object|null} trayData - From buildTrayData.
 * @param {string} orientation
 * @param {{missing: string}} texts - Localised texts.
 * @returns {{tiles: Array<object>, columns: number, rows: number, empty: boolean, full: boolean}}
 */
export function buildQuickView(list, trayData, orientation, texts) {
    const tiles = list.map((entry, index) => quickTile(entry, trayData, index, texts.missing));
    const columns = quickColumns(tiles.length, orientation);
    return {
        tiles,
        columns,
        rows: Math.max(1, Math.ceil(tiles.length / columns)),
        empty: tiles.length === 0,
        full: isQuickFull(list),
    };
}

/**
 * The tile ids in the list, as an object the templates can look a tile up in (to give a tray
 * tile its quick action mark).
 * @param {Array<object>} list
 * @returns {Record<string, boolean>}
 */
export function quickIdSet(list) {
    return Object.fromEntries(list.map((entry) => [entry.tileId, true]));
}
