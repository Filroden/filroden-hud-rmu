/**
 * This module's settings and keybindings: registering them, and reading and saving the HUD's
 * layout.
 *
 * Every setting is the user's own (client scope). The HUD's layout (where it sits, its
 * orientation and alignment) is kept in one object, so a single value holds every layout choice
 * and a saved layout from an older version fills its missing choices from the defaults.
 * Orientation and alignment are also offered as ordinary entries in Configure Settings; those
 * two entries only pass the user's choice on to the layout object.
 */

import { ALIGNMENT, CONDITION_DISPLAY, I18N_PREFIX, KEYBINDING, MODULE_ID, ORIENTATION, SETTING, TRAY_FILTER } from "./constants.js";

/** The layout used until the user changes it. A null anchor means "the default place". */
const DEFAULT_LAYOUT = Object.freeze({
    anchor: null,
    orientation: ORIENTATION.horizontal,
    alignment: ALIGNMENT.center,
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
 * The HUD's layout, with every choice checked and missing ones filled from the defaults.
 * @returns {{anchor: {x: number, y: number}|null, orientation: string, alignment: string}}
 */
export function getLayout() {
    const stored = readSetting(SETTING.layout, {}) ?? {};
    return {
        anchor: isAnchor(stored.anchor) ? { x: stored.anchor.x, y: stored.anchor.y } : null,
        orientation: choiceOr(stored.orientation, ORIENTATION, DEFAULT_LAYOUT.orientation),
        alignment: choiceOr(stored.alignment, ALIGNMENT, DEFAULT_LAYOUT.alignment),
    };
}

/**
 * Saves changes to the layout, keeping the choices not given.
 * @param {object} changes - Any of anchor, orientation, alignment.
 * @returns {Promise<void>}
 */
export async function updateLayout(changes) {
    await game.settings.set(MODULE_ID, SETTING.layout, { ...getLayout(), ...changes });
}

/**
 * Whether the user wants the HUD shown.
 * @returns {boolean}
 */
export function isHudEnabled() {
    return readSetting(SETTING.enabled, true) !== false;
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
 * The choices of a Configure Settings entry, localised.
 * @param {object} values - An object whose values are the choices.
 * @param {string} keyPrefix - Language key prefix of the choices' names.
 * @returns {Record<string, string>}
 */
function localizedChoices(values, keyPrefix) {
    return Object.fromEntries(Object.values(values).map((value) => [value, game.i18n.localize(`${keyPrefix}.${value}`)]));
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
 * Registers a Configure Settings entry that passes its choice on to the layout object.
 * @param {string} key - The entry's setting key, which is also the layout's key.
 * @param {object} values - The allowed choices.
 * @param {string} keyPrefix - Language key prefix of the entry.
 * @param {Function} onChange - Called after the layout has changed.
 */
function registerLayoutChoice(key, values, keyPrefix, onChange) {
    game.settings.register(MODULE_ID, key, {
        name: game.i18n.localize(`${keyPrefix}.Name`),
        hint: game.i18n.localize(`${keyPrefix}.Hint`),
        scope: "client",
        config: true,
        type: String,
        choices: localizedChoices(values, keyPrefix),
        default: DEFAULT_LAYOUT[key],
        onChange: async (value) => {
            await updateLayout({ [key]: choiceOr(value, values, DEFAULT_LAYOUT[key]) });
            onChange();
        },
    });
}

/**
 * Registers the module's settings. Called during Foundry's init hook.
 * @param {object} callbacks
 * @param {Function} callbacks.onEnabledChange - Called when the user shows or hides the HUD.
 * @param {Function} callbacks.onLayoutChange - Called when orientation or alignment changes.
 * @param {Function} callbacks.onResetPosition - Called when the user resets the HUD's place.
 * @param {Function} callbacks.onDisplayChange - Called when a choice of what the HUD shows
 *   changes (the condition icons).
 */
export function registerSettings({ onEnabledChange, onLayoutChange, onResetPosition, onDisplayChange }) {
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
        default: { ...DEFAULT_LAYOUT },
    });
    registerLayoutChoice(SETTING.orientation, ORIENTATION, `${I18N_PREFIX}.Setting.Orientation`, onLayoutChange);
    registerLayoutChoice(SETTING.alignment, ALIGNMENT, `${I18N_PREFIX}.Setting.Alignment`, onLayoutChange);
    game.settings.registerMenu(MODULE_ID, SETTING.resetPosition, {
        name: game.i18n.localize(`${I18N_PREFIX}.Setting.ResetPosition.Name`),
        label: game.i18n.localize(`${I18N_PREFIX}.Setting.ResetPosition.Label`),
        hint: game.i18n.localize(`${I18N_PREFIX}.Setting.ResetPosition.Hint`),
        icon: "fa-solid fa-arrows-to-dot",
        type: resetPositionMenu(onResetPosition),
        restricted: false,
    });
    game.settings.register(MODULE_ID, SETTING.conditionIcons, {
        name: game.i18n.localize(`${I18N_PREFIX}.Setting.ConditionIcons.Name`),
        hint: game.i18n.localize(`${I18N_PREFIX}.Setting.ConditionIcons.Hint`),
        scope: "client",
        config: true,
        type: String,
        choices: localizedChoices(CONDITION_DISPLAY, `${I18N_PREFIX}.Setting.ConditionIcons`),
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
