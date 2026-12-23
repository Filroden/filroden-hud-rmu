/**
 * The right-click menu on the HUD's tiles, a section's button (a list's Spell Mastery) and a
 * magic item's section title:
 *   - Add to quick actions, or Remove from quick actions (any tile that can be used);
 *   - Move earlier and Move later (a quick action in the bar);
 *   - Equip or Unequip, and Open Item, for an element made from one of the actor's items (an
 *     attack tile with a weapon, a magic item's section title in the Items tray).
 *   - Show details, where the HUD has no room to show them as the pointer rests on a tile (the
 *     windowed HUD when it is small).
 * An element with no entry that applies (an information-only tile) shows no menu.
 *
 * The menu is Foundry's own ContextMenu, so it behaves like every other right-click menu in
 * Foundry, but it takes the HUD's look: Foundry would theme it from its own application
 * settings, which can differ from the interface theme the HUD follows (a light menu on a dark
 * HUD). Each entry decides whether it shows from the live item when the menu opens, not from
 * the tile, so it always matches the item's current state.
 */

import { I18N_PREFIX } from "../constants.js";
import { getActorItem, hasEquippedState, isItemEquipped, openItemSheet, toggleEquipped } from "../rmu/items.js";

/** The elements that have a menu: tiles, a section's button, and section titles that carry the id of one of the actor's items. */
const MENU_TILE_SELECTOR = ".fhud-rmu-tile[data-tile-id], .fhud-rmu-section-action[data-tile-id], .fhud-rmu-section-title[data-item-id]";

/** Class on the menu's element that the module stylesheet styles. */
const MENU_CLASS = "fhud-rmu-menu";

/** Foundry's theme classes start with this; they are swapped for the HUD's own. */
const THEME_CLASS_PREFIX = "theme-";

/** The id Foundry gives the open context menu's element. */
const MENU_ELEMENT_ID = "context-menu";

/** Font Awesome icons of the menu entries (Foundry ships Font Awesome). */
const MENU_ICON = Object.freeze({
    details: '<i class="fa-solid fa-circle-info"></i>',
    addQuick: '<i class="fa-solid fa-bolt"></i>',
    removeQuick: '<i class="fa-solid fa-xmark"></i>',
    earlier: '<i class="fa-solid fa-arrow-up"></i>',
    later: '<i class="fa-solid fa-arrow-down"></i>',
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
 * The quick action entries: Add or Remove for any tile that can be a quick action, then Move
 * earlier and Move later for a quick action in the bar (not at the start or end). Each reads
 * the user's current list when the menu opens.
 * @param {object} hud
 * @returns {Array<object>}
 */
function quickEntries(hud) {
    return [
        {
            label: `${I18N_PREFIX}.Menu.AddQuick`,
            icon: MENU_ICON.addQuick,
            visible: (target) => hud.quickMenuState(target).canAdd,
            onClick: (_event, target) => hud.addQuickAction(target),
        },
        {
            label: `${I18N_PREFIX}.Menu.RemoveQuick`,
            icon: MENU_ICON.removeQuick,
            visible: (target) => hud.quickMenuState(target).isQuick,
            onClick: (_event, target) => hud.removeQuickAction(target),
        },
        {
            label: `${I18N_PREFIX}.Menu.MoveEarlier`,
            icon: MENU_ICON.earlier,
            visible: (target) => {
                const state = hud.quickMenuState(target);
                return state.inBar && state.index > 0;
            },
            onClick: (_event, target) => hud.moveQuickAction(target, -1),
        },
        {
            label: `${I18N_PREFIX}.Menu.MoveLater`,
            icon: MENU_ICON.later,
            visible: (target) => {
                const state = hud.quickMenuState(target);
                return state.inBar && state.isQuick && state.index < state.count - 1;
            },
            onClick: (_event, target) => hud.moveQuickAction(target, 1),
        },
    ];
}

/**
 * The commands that apply to a tile now, for buttons that stand in for the menu where it cannot
 * be opened (a tile held with a finger).
 * @param {object} hud
 * @param {{dataset: object}} target - The tile, or an object with a copy of its data attributes.
 * @returns {Array<{label: string, run: () => *}>}
 */
export function commandsFor(hud, target) {
    return tileCommands(hud)
        .filter((entry) => entry.visible(target))
        .map((entry) => ({ label: game.i18n.localize(entry.label), run: () => entry.onClick(null, target) }));
}

/**
 * The menu's entries: Show details, then the commands.
 * @param {object} hud
 * @returns {Array<object>}
 */
function menuEntries(hud) {
    return [
        {
            label: `${I18N_PREFIX}.Menu.ShowDetails`,
            icon: MENU_ICON.details,
            visible: (target) => hud.offersDetails(target),
            onClick: (_event, target) => hud.showDetailsOf(target),
        },
        ...tileCommands(hud),
    ];
}

/**
 * The entries that act on a tile: the quick action entries, then the item entries.
 * @param {object} hud
 * @returns {Array<object>}
 */
function tileCommands(hud) {
    return [
        ...quickEntries(hud),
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
            onClick: (_event, target) => {
                openItemSheet(tileItem(hud, target));
                hud.onOpenedElsewhere();
            },
        },
    ];
}

/**
 * Gives the menu's element the HUD's look: the module's menu class and the HUD's theme and hue
 * classes, in place of any theme class Foundry gave it (two theme classes on one element would
 * leave the colours to whichever the stylesheet defines last). Safe to call more than once.
 * @param {HTMLElement|null} menu - The menu's element.
 * @param {string} themeClasses - The HUD's theme and hue classes, space separated.
 */
function applyHudLook(menu, themeClasses) {
    if (!menu) return;
    for (const name of [...menu.classList]) {
        if (name.startsWith(THEME_CLASS_PREFIX)) menu.classList.remove(name);
    }
    menu.classList.add(MENU_CLASS, ...themeClasses.split(" ").filter(Boolean));
}

/**
 * Watches a page for Foundry's menu element and gives it the HUD's look as soon as it is
 * added. A MutationObserver's callback runs before the browser next paints, so the menu is
 * never seen in Foundry's own colours first. The watch ends once the menu is found.
 * @param {Document} page - The page the HUD is in, where Foundry opens the menu.
 * @param {string} themeClasses
 * @returns {MutationObserver}
 */
function watchForMenu(page, themeClasses) {
    const observer = new MutationObserver(() => {
        const menu = page.getElementById(MENU_ELEMENT_ID);
        if (!menu) return;
        applyHudLook(menu, themeClasses);
        observer.disconnect();
    });
    observer.observe(page.body, { childList: true, subtree: true });
    return observer;
}

/**
 * Builds the HUD's ContextMenu class, once Foundry's classes exist.
 *
 * Foundry offers no option for the menu's classes, so the subclass adds them while the menu is
 * drawn: a watch started before Foundry draws the menu styles it the moment it enters the page
 * (styling it only after render returns would show Foundry's look for a frame), and the menu
 * is styled again once render returns, in case it was already in the page.
 * @param {object} hud - The HUD application, for its theme classes.
 * @returns {typeof ContextMenu}
 */
function hudContextMenuClass(hud) {
    const Base = foundry.applications.ux.ContextMenu.implementation;
    return class HudContextMenu extends Base {
        /** @override */
        async render(target, options) {
            const themeClasses = hud.themeClasses();
            const page = target.ownerDocument;
            const observer = watchForMenu(page, themeClasses);
            try {
                return await super.render(target, options);
            } finally {
                observer.disconnect();
                applyHudLook(this.element ?? page.getElementById(MENU_ELEMENT_ID), themeClasses);
            }
        }
    };
}

/**
 * Attaches the tile menu to the HUD's element. Foundry's ContextMenu listens on the element it
 * is given and finds the tile under the pointer itself, so tiles drawn by later renders get the
 * menu too. The HUD's element is replaced each time the HUD closes and opens again, so this is
 * called on every first render, never only once.
 *
 * The menu is fixed (placed in the page rather than inside the HUD), so the HUD's own layout
 * and its tray's edges never clip it.
 * @param {object} hud - The HUD application; its shownToken is the token the menu acts for, and
 *   its themeClasses give the menu its look.
 * @param {HTMLElement} element - The HUD's element.
 * @returns {ContextMenu}
 */
export function createTileContextMenu(hud, element) {
    const HudContextMenu = hudContextMenuClass(hud);
    return new HudContextMenu(element, MENU_TILE_SELECTOR, menuEntries(hud), { fixed: true, jQuery: false });
}
