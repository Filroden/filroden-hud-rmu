/**
 * Items: finding an actor's items, reading their equipped state, and switching it through the
 * RMU system.
 */

import { callTokenAction } from "./api.js";

/**
 * Equipped states the system gives an item that is owned but not in use. Any other state
 * ("equipped", or "worn" in some system versions) counts as equipped.
 */
const NOT_IN_USE_STATES = Object.freeze(new Set(["carried", "none", "dropped"]));

/**
 * An item of the actor, by id.
 * @param {Actor|null} actor
 * @param {string} itemId
 * @returns {Item|null}
 */
export function getActorItem(actor, itemId) {
    if (!itemId) return null;
    return actor?.items?.get?.(itemId) ?? null;
}

/**
 * Whether the item has an equipped state the system can switch. Items such as skills and
 * talents have none.
 * @param {Item|null} item
 * @returns {boolean}
 */
export function hasEquippedState(item) {
    const state = item?.system?.equipped;
    return typeof state === "string" && state !== "";
}

/**
 * Whether the item is equipped (worn or held), as opposed to only carried.
 * @param {Item|null} item
 * @returns {boolean}
 */
export function isItemEquipped(item) {
    return hasEquippedState(item) && !NOT_IN_USE_STATES.has(item.system.equipped);
}

/**
 * Switches an item between equipped and carried, as the character sheet does.
 * @param {Token|null} token - The token to act for.
 * @param {string} itemId
 * @returns {Promise<boolean>} True if the system made the change.
 */
export function toggleEquipped(token, itemId) {
    return callTokenAction(token, "rmuTokenToggleEquippedState", itemId);
}

/**
 * Opens the item's sheet.
 * @param {Item|null} item
 */
export function openItemSheet(item) {
    item?.sheet?.render({ force: true });
}
