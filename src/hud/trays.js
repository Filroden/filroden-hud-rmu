/**
 * The trays' data and view models: the tiles of each tray for the followed actor, the Actions
 * rail's buttons with their counts, and the open tray's frame.
 */

import { TRAY } from "../constants.js";
import { buildAttackSections } from "../rmu/attacks.js";
import { buildMiscSections } from "../rmu/resistances.js";
import { buildSkillCategories } from "../rmu/skills.js";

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
 * The number of tiles in a tray's groups.
 * @param {Array<{tiles: Array<object>}>|undefined} groups
 * @returns {number}
 */
function countTiles(groups) {
    return (groups ?? []).reduce((total, group) => total + group.tiles.length, 0);
}

/**
 * Whether a tray has anything to show. An empty tray's rail button is hidden, and an empty tray
 * cannot stay open.
 * @param {object|null} data - From buildTrayData.
 * @param {string} trayId
 * @returns {boolean}
 */
export function trayHasTiles(data, trayId) {
    return countTiles(data?.[trayId]) > 0;
}

/**
 * The Actions rail's buttons, in TRAY's order, leaving out any tray with nothing in it.
 * @param {object|null} data - From buildTrayData.
 * @param {string|null} openTray - The id of the open tray, if any.
 * @returns {Array<{id: string, name: string, icon: string, count: number, active: boolean}>}
 */
export function buildRail(data, openTray) {
    return Object.values(TRAY)
        .map((tray) => ({
            id: tray.id,
            name: game.i18n.localize(tray.nameKey),
            icon: tray.icon,
            count: countTiles(data?.[tray.id]),
            active: tray.id === openTray,
        }))
        .filter((button) => button.count > 0);
}

/**
 * The open tray's frame: its title and the groups that have tiles, with their counts.
 * @param {object|null} data - From buildTrayData.
 * @param {string|null} openTray
 * @returns {{id: string, title: string, groups: Array<{id: string, name: string, count: number}>}|null}
 *   Null when no tray is open.
 */
export function buildTrayFrame(data, openTray) {
    const tray = Object.values(TRAY).find((entry) => entry.id === openTray);
    if (!tray) return null;
    const groups = (data?.[tray.id] ?? [])
        .filter((group) => group.tiles.length > 0)
        .map((group) => ({ id: group.id, name: group.name, count: group.tiles.length }));
    return { id: tray.id, title: game.i18n.localize(tray.nameKey), groups };
}
