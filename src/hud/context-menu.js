/**
 * The right-click menu on the HUD's tiles: Equip or Unequip, and Open Item, for a tile made
 * from one of the actor's items (an attack with a weapon). Tiles without an item (skills,
 * resistances, an unarmed strike) have no menu yet.
 *
 * The menu is Foundry's own ContextMenu, so it looks and behaves like every other right-click
 * menu in Foundry. Each entry decides whether it shows from the live item when the menu opens,
 * not from the tile, so it always matches the item's current state.
 */

import { I18N_PREFIX } from "../constants.js";
import { getActorItem, hasEquippedState, isItemEquipped, openItemSheet, toggleEquipped } from "../rmu/items.js";

/** The tiles that have a menu: those that carry the id of one of the actor's items. */
const MENU_TILE_SELECTOR = ".fhud-rmu-tile[data-item-id]";

/** Font Awesome icons of the menu entries (Foundry ships Font Awesome). */
const MENU_ICON = Object.freeze({
    equip: '<i class="fa-solid fa-hand-holding"></i>',
    unequip: '<i class="fa-solid fa-hand"></i>',
    openItem: '<i class="fa-solid fa-eye"></i>',
});

/**
 * The item of the tile the menu is for.
 * @param {object} hud - The HUD application.
 * @param {HTMLElement} target - The tile.
 * @returns {Item|null}
 */
function tileItem(hud, target) {
    return getActorItem(hud.shownToken?.actor, target?.dataset?.itemId);
}

/**
 * Whether the Equip entry (equipped false) or the Unequip entry (equipped true) shows: the
 * tile's item has an equipped state, and it is the one the entry is for.
 * @param {object} hud
 * @param {HTMLElement} target
 * @param {boolean} equipped - The item state the entry is shown for.
 * @returns {boolean}
 */
function showsToggle(hud, target, equipped) {
    const item = tileItem(hud, target);
    return hasEquippedState(item) && isItemEquipped(item) === equipped;
}

/**
 * Switches the tile's item between equipped and carried, as the character sheet does. The
 * item's update refreshes the HUD, so the tile's dimmed state follows.
 * @param {object} hud
 * @param {HTMLElement} target
 * @returns {Promise<void>}
 */
async function toggleTileItem(hud, target) {
    const item = tileItem(hud, target);
    if (item) await toggleEquipped(hud.shownToken, item.id);
}

/**
 * The menu's entries.
 * @param {object} hud
 * @returns {Array<object>}
 */
function menuEntries(hud) {
    return [
        {
            label: `${I18N_PREFIX}.Menu.Equip`,
            icon: MENU_ICON.equip,
            visible: (target) => showsToggle(hud, target, false),
            onClick: (_event, target) => toggleTileItem(hud, target),
        },
        {
            label: `${I18N_PREFIX}.Menu.Unequip`,
            icon: MENU_ICON.unequip,
            visible: (target) => showsToggle(hud, target, true),
            onClick: (_event, target) => toggleTileItem(hud, target),
        },
        {
            label: `${I18N_PREFIX}.Menu.OpenItem`,
            icon: MENU_ICON.openItem,
            visible: (target) => Boolean(tileItem(hud, target)),
            onClick: (_event, target) => openItemSheet(tileItem(hud, target)),
        },
    ];
}

/**
 * Attaches the tile menu to the HUD's element. Foundry's ContextMenu listens on the element it
 * is given and finds the tile under the pointer itself, so tiles drawn by later renders get the
 * menu too. The HUD's element is replaced each time the HUD closes and opens again, so this is
 * called on every first render, never only once.
 *
 * The menu is fixed (placed in the page rather than inside the HUD), so the HUD's own layout
 * and its tray's edges never clip it.
 * @param {object} hud - The HUD application; its shownToken is the token the menu acts for.
 * @param {HTMLElement} element - The HUD's element.
 * @returns {ContextMenu}
 */
export function createTileContextMenu(hud, element) {
    const ContextMenu = foundry.applications.ux.ContextMenu.implementation;
    return new ContextMenu(element, MENU_TILE_SELECTOR, menuEntries(hud), { fixed: true, jQuery: false });
}
