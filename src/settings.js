/**
 * This module's settings and keybindings: registering them, and reading and saving the HUD's
 * layout.
 *
 * Every setting is the user's own (client scope). The HUD's layout (where it sits, its
 * orientation and alignment, which parts of the bar show, the tray's columns, the scale,
 * whether the HUD is collapsed and its tray pinned, its theme and colour, whether it is on the
 * map or in a window, and whether that window is detached) is kept in one object, so a single
 * value holds every layout choice and a saved layout from an older version fills its missing
 * choices from the defaults. The HUD's own Layout panel changes it; Configure Settings keeps only Show
 * the HUD and Reset position, the way back if the HUD is ever out of reach.
 *
 * Quick actions are not a setting: they are kept in a flag on the user (see getQuickActions).
 */

import {
    ALIGNMENT,
    COMPONENT,
    CONDITION_DISPLAY,
    DEFAULT_TRAY_COLUMNS,
    HUD_MODE,
    HUE,
    I18N_PREFIX,
    KEYBINDING,
    MODULE_ID,
    ORIENTATION,
    QUICK,
    SCALE,
    SETTING,
    THEME_CHOICE,
    TRAY_COLUMN_CHOICES,
    TRAY_FILTER,
} from "./constants.js";

/** The layout used until the user changes it. A null anchor means "the default place". */
const DEFAULT_LAYOUT = Object.freeze({
    anchor: null,
    orientation: ORIENTATION.horizontal,
    alignment: ALIGNMENT.center,
    theme: THEME_CHOICE.foundry,
    hue: HUE.gold.id,
    columns: DEFAULT_TRAY_COLUMNS,
    scale: SCALE.default,
    collapsed: false,
    pinned: false,
    details: Object.freeze({ open: false, anchor: null }),
    mode: HUD_MODE.map,
    touchSize: false,
    window: null,
    detached: false,
});

/**
 * Whether a value is a usable anchor: two numbers, as fractions of the viewport.
 * @param {*} anchor
 * @returns {boolean}
 */
function isAnchor(anchor) {
    return Boolean(anchor) && Number.isFinite(anchor.x) && Number.isFinite(anchor.y);
}

/**
 * A choice from a set of allowed values, or the fallback when the value is not one of them.
 * @param {*} value
 * @param {object} allowed - An object whose values are the allowed choices.
 * @param {string} fallback
 * @returns {string}
 */
function choiceOr(value, allowed, fallback) {
    return Object.values(allowed).includes(value) ? value : fallback;
}

/**
 * Reads a setting, or returns the fallback when it cannot be read (not registered yet).
 * @param {string} key
 * @param {*} fallback
 * @returns {*}
 */
function readSetting(key, fallback) {
    try {
        return game.settings.get(MODULE_ID, key);
    } catch {
        return fallback;
    }
}

/**
 * Which parts of the bar show: each COMPONENT that the stored value does not turn off. A part
 * missing from the stored value (a layout saved before it existed) is on.
 * @param {*} stored - The stored components object.
 * @returns {Record<string, boolean>}
 */
function readComponents(stored) {
    const source = stored && typeof stored === "object" ? stored : {};
    return Object.fromEntries(Object.values(COMPONENT).map(({ id }) => [id, source[id] !== false]));
}

/**
 * A scale within SCALE's range, on one of the slider's steps; the default when the value is not
 * a number.
 * @param {*} value
 * @returns {number}
 */
export function normalizeScale(value) {
    const number = Number(value);
    if (!Number.isFinite(number)) return SCALE.default;
    const clamped = Math.min(Math.max(number, SCALE.min), SCALE.max);
    const steps = Math.round((clamped - SCALE.min) / SCALE.step);
    // Rounded to hundredths, so 0.7 + 6 x 0.05 is stored as 1 rather than 0.9999999999999999.
    return Math.round((SCALE.min + steps * SCALE.step) * 100) / 100;
}

/**
 * A tray column count from TRAY_COLUMN_CHOICES, or the default.
 * @param {*} value
 * @returns {number}
 */
function readColumns(value) {
    const number = Number(value);
    return TRAY_COLUMN_CHOICES.includes(number) ? number : DEFAULT_TRAY_COLUMNS;
}

/**
 * The Details panel's stored state: whether it is open, and its place (its top left corner as
 * fractions of the viewport; null means its first place).
 * @param {*} stored
 * @returns {{open: boolean, anchor: {x: number, y: number}|null}}
 */
function readDetails(stored) {
    const source = stored && typeof stored === "object" ? stored : {};
    return { open: source.open === true, anchor: isAnchor(source.anchor) ? { x: source.anchor.x, y: source.anchor.y } : null };
}

/**
 * The windowed HUD's stored place and size in pixels, or null when it has none that can be used
 * (it then opens at its first size, in the middle of the screen).
 * @param {*} stored
 * @returns {{left: number, top: number, width: number, height: number}|null}
 */
function readWindow(stored) {
    const { left, top, width, height } = stored ?? {};
    if (![left, top, width, height].every(Number.isFinite) || width <= 0 || height <= 0) return null;
    return { left, top, width, height };
}

/**
 * A layout object with every choice checked and missing ones filled from the defaults. Kept
 * apart from reading the setting so it can be checked outside Foundry.
 * @param {*} stored - The stored layout, of any age or shape.
 * @returns {{anchor: {x: number, y: number}|null, orientation: string, alignment: string,
 *   theme: string, hue: string, components: Record<string, boolean>, columns: number,
 *   scale: number, collapsed: boolean, pinned: boolean,
 *   details: {open: boolean, anchor: {x: number, y: number}|null}, mode: string,
 *   touchSize: boolean, window: {left: number, top: number, width: number, height: number}|null, detached: boolean}}
 */
export function normalizeLayout(stored) {
    const source = stored && typeof stored === "object" ? stored : {};
    return {
        anchor: isAnchor(source.anchor) ? { x: source.anchor.x, y: source.anchor.y } : null,
        orientation: choiceOr(source.orientation, ORIENTATION, DEFAULT_LAYOUT.orientation),
        alignment: choiceOr(source.alignment, ALIGNMENT, DEFAULT_LAYOUT.alignment),
        theme: choiceOr(source.theme, THEME_CHOICE, DEFAULT_LAYOUT.theme),
        hue: Object.hasOwn(HUE, source.hue ?? "") ? source.hue : DEFAULT_LAYOUT.hue,
        components: readComponents(source.components),
        columns: readColumns(source.columns),
        scale: normalizeScale(source.scale),
        collapsed: source.collapsed === true,
        pinned: source.pinned === true,
        details: readDetails(source.details),
        mode: choiceOr(source.mode, HUD_MODE, DEFAULT_LAYOUT.mode),
        touchSize: source.touchSize === true,
        window: readWindow(source.window),
        detached: source.detached === true,
    };
}

/**
 * The HUD's layout, with every choice checked and missing ones filled from the defaults.
 * @returns {object} See normalizeLayout.
 */
export function getLayout() {
    return normalizeLayout(readSetting(SETTING.layout, {}));
}

/**
 * A layout with changes applied, keeping the choices not given. A change to components or to the
 * Details panel names only what changes; the rest keeps its state.
 * @param {object} current - From normalizeLayout.
 * @param {object} changes - Any of the layout's keys.
 * @returns {object}
 */
export function mergeLayout(current, changes) {
    const components = changes.components ? { ...current.components, ...changes.components } : current.components;
    const details = changes.details ? { ...current.details, ...changes.details } : current.details;
    return normalizeLayout({ ...current, ...changes, components, details });
}

/**
 * Saves changes to the layout, keeping the choices not given (see mergeLayout).
 * @param {object} changes - Any of the layout's keys.
 * @returns {Promise<void>}
 */
export async function updateLayout(changes) {
    await game.settings.set(MODULE_ID, SETTING.layout, mergeLayout(getLayout(), changes));
}

/**
 * Whether the user wants the HUD shown.
 * @returns {boolean}
 */
export function isHudEnabled() {
    return readSetting(SETTING.enabled, true) !== false;
}

/**
 * Saves which effects the portrait's condition icons show.
 * @param {string} value - A CONDITION_DISPLAY value.
 * @returns {Promise<void>}
 */
export async function setConditionDisplay(value) {
    await game.settings.set(MODULE_ID, SETTING.conditionIcons, choiceOr(value, CONDITION_DISPLAY, CONDITION_DISPLAY.token));
}

/**
 * The key a token's quick actions are kept under: the id of the actor the token was made from.
 * A linked token's actor is that actor; every unlinked token of a creature shares its base
 * actor's id, so all of them share one list.
 * @param {Token|null} token
 * @returns {string|null}
 */
export function quickActorKey(token) {
    return token?.document?.actorId ?? token?.actor?.id ?? null;
}

/**
 * The user's stored quick actions for an actor, as saved (the HUD cleans them before use).
 *
 * They are kept in a flag on the user, keyed by actor: each user has their own, they follow the
 * user to any computer, a player needs no right to change the actor, and nothing is added to the
 * actor (or to its exports).
 * @param {string|null} actorKey - From quickActorKey.
 * @returns {*}
 */
export function getQuickActions(actorKey) {
    if (!actorKey) return [];
    return game.user?.getFlag(MODULE_ID, QUICK.flag)?.[actorKey] ?? [];
}

/**
 * Saves the user's quick actions for an actor, leaving every other actor's list as it is. The
 * user's update refreshes the HUD (see token-follow.js).
 * @param {string|null} actorKey - From quickActorKey.
 * @param {Array<{trayId: string, tileId: string, name: string}>} list
 * @returns {Promise<void>}
 */
export async function setQuickActions(actorKey, list) {
    if (!actorKey) return;
    await game.user.update({ [`flags.${MODULE_ID}.${QUICK.flag}.${actorKey}`]: list });
}

/**
 * Which effects the portrait's condition icons show.
 * @returns {string} A CONDITION_DISPLAY value.
 */
export function getConditionDisplay() {
    return choiceOr(readSetting(SETTING.conditionIcons, CONDITION_DISPLAY.token), CONDITION_DISPLAY, CONDITION_DISPLAY.token);
}

/**
 * The tray filters (TRAY_FILTER) the user has turned on.
 * @returns {Array<string>} Filter ids.
 */
export function getActiveFilters() {
    return Object.values(TRAY_FILTER)
        .filter((filter) => readSetting(filter.setting, false) === true)
        .map((filter) => filter.id);
}

/**
 * Saves whether a tray filter is on.
 * @param {string} filterId - A TRAY_FILTER id.
 * @param {boolean} on
 * @returns {Promise<void>}
 */
export async function setFilterOn(filterId, on) {
    const filter = Object.values(TRAY_FILTER).find((entry) => entry.id === filterId);
    if (!filter) return;
    await game.settings.set(MODULE_ID, filter.setting, Boolean(on));
}

/**
 * Builds the settings menu that puts the HUD back in its default place.
 *
 * Foundry's settings menus open an application, and there is no plain button entry, so the
 * menu's application does the reset when Foundry asks it to render, and shows nothing. The class
 * is built here, once Foundry's application classes exist, rather than at import.
 * @param {Function} onReset - Called to reset the position.
 * @returns {typeof foundry.applications.api.ApplicationV2}
 */
function resetPositionMenu(onReset) {
    return class ResetPositionMenu extends foundry.applications.api.ApplicationV2 {
        /** @override */
        async render() {
            await onReset();
            return this;
        }
    };
}

/**
 * Registers the module's settings. Called during Foundry's init hook.
 * @param {object} callbacks
 * @param {Function} callbacks.onEnabledChange - Called when the user shows or hides the HUD.
 * @param {Function} callbacks.onResetPosition - Called when the user resets the HUD's place.
 * @param {Function} callbacks.onDisplayChange - Called when a choice of what the HUD shows
 *   changes (the condition icons).
 */
export function registerSettings({ onEnabledChange, onResetPosition, onDisplayChange }) {
    game.settings.register(MODULE_ID, SETTING.enabled, {
        name: game.i18n.localize(`${I18N_PREFIX}.Setting.Enabled.Name`),
        hint: game.i18n.localize(`${I18N_PREFIX}.Setting.Enabled.Hint`),
        scope: "client",
        config: true,
        type: Boolean,
        default: true,
        onChange: onEnabledChange,
    });
    game.settings.register(MODULE_ID, SETTING.layout, {
        scope: "client",
        config: false,
        type: Object,
        default: { ...DEFAULT_LAYOUT, details: { ...DEFAULT_LAYOUT.details } },
    });
    game.settings.registerMenu(MODULE_ID, SETTING.resetPosition, {
        name: game.i18n.localize(`${I18N_PREFIX}.Setting.ResetPosition.Name`),
        label: game.i18n.localize(`${I18N_PREFIX}.Setting.ResetPosition.Label`),
        hint: game.i18n.localize(`${I18N_PREFIX}.Setting.ResetPosition.Hint`),
        icon: "fa-solid fa-arrows-to-dot",
        type: resetPositionMenu(onResetPosition),
        restricted: false,
    });
    // Chosen in the HUD's Layout panel. Kept as its own setting (not in the layout object), so a
    // value saved when it was a Configure Settings entry carries over.
    game.settings.register(MODULE_ID, SETTING.conditionIcons, {
        scope: "client",
        config: false,
        type: String,
        default: CONDITION_DISPLAY.token,
        onChange: onDisplayChange,
    });
    for (const filter of Object.values(TRAY_FILTER)) {
        game.settings.register(MODULE_ID, filter.setting, {
            scope: "client",
            config: false,
            type: Boolean,
            default: false,
        });
    }
}

/**
 * Registers the module's keybindings. Called during Foundry's init hook.
 *
 * Escape closes an open tray. The binding runs before Foundry's own Escape handling and reports
 * whether it closed a tray: when no tray is open it lets Escape through, so Foundry's usual
 * Escape behaviour (closing windows, opening the main menu) is unchanged.
 * @param {object} callbacks
 * @param {Function} callbacks.onCloseTray - Closes the open tray; returns true if one was open.
 */
export function registerKeybindings({ onCloseTray }) {
    game.keybindings.register(MODULE_ID, KEYBINDING.closeTray, {
        name: `${I18N_PREFIX}.Keybinding.CloseTray.Name`,
        hint: `${I18N_PREFIX}.Keybinding.CloseTray.Hint`,
        editable: [{ key: "Escape" }],
        onDown: () => onCloseTray() === true,
        precedence: foundry.CONST.KEYBINDING_PRECEDENCE.PRIORITY,
        restricted: false,
    });
}
