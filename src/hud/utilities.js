/**
 * The Utilities group: one button for each of the companion modules (UTILITY), each working
 * through the module's own small API where the installed version has one, and otherwise through
 * the module's existing entry points (its settings, classes and globals), since users do not
 * always update every module together. The fallbacks are kept here, in one place, so they can be
 * dropped once the API versions are everywhere.
 *
 * A module that is missing or inactive is shown greyed to a GM, with a tip saying so, and not at
 * all to players. A module whose action has no entry point without its API (Character Sheet
 * Exporter) is greyed with a tip to update it.
 */

import { I18N_PREFIX, LOG_PREFIX, ORIENTATION, UTILITY } from "../constants.js";
import { buildTooltip } from "../format.js";
import { showNotice } from "../notices.js";

/** What a utility button shows, beyond working: not installed, not active, or needs an update. */
const PROBLEM = Object.freeze({ notInstalled: "NotInstalled", notActive: "NotActive", needsUpdate: "NeedsUpdate" });

/** Visage's own setting that limits it to GMs. */
const VISAGE_GM_ONLY_SETTING = "gmOnlyMode";

/** The HUD's Visage button, whose clicks toggle Visage's Selector rather than count as clicks outside it. */
const VISAGE_TOGGLE_SELECTOR = `[data-utility="${UTILITY.visage.id}"]`;

/** Space between a horizontal HUD's bar and Visage's Selector above or below it, in pixels. */
const VISAGE_SELECTOR_GAP = 8;

/** The actor types Complementary Skills works with, when it does not say itself. */
const COMPLEMENTARY_ACTOR_TYPES = Object.freeze(["Character", "Creature"]);

/**
 * A localised text of the module's.
 * @param {string} key - The key after the module's prefix.
 * @param {object} [data] - Values for the text's placeholders.
 * @returns {string}
 */
function text(key, data) {
    const fullKey = `${I18N_PREFIX}.${key}`;
    return data ? game.i18n.format(fullKey, data) : game.i18n.localize(fullKey);
}

/**
 * The installed module of a utility, or null.
 * @param {object} utility - From UTILITY.
 * @returns {Module|null}
 */
function moduleOf(utility) {
    return game.modules.get(utility.module) ?? null;
}

/**
 * The module's API, when it is active and has one.
 * @param {object} utility
 * @returns {object|null}
 */
function apiOf(utility) {
    const module = moduleOf(utility);
    return module?.active ? (module.api ?? null) : null;
}

/**
 * The module's name: its own title where installed, the module's own text otherwise.
 * @param {object} utility
 * @returns {string}
 */
function utilityName(utility) {
    return moduleOf(utility)?.title || text(`Utility.${utility.id}.Name`);
}

/**
 * Reads one of a module's own client settings, or null when it has none by that key.
 * @param {string} moduleId
 * @param {string} key
 * @returns {*}
 */
function readModuleSetting(moduleId, key) {
    try {
        return game.settings.get(moduleId, key);
    } catch {
        return null;
    }
}

/**
 * Whether a toggle utility is on: from the module's API, or its own setting.
 * @param {object} utility
 * @returns {boolean}
 */
function isOn(utility) {
    const api = apiOf(utility);
    if (typeof api?.isActive === "function") return Boolean(api.isActive());
    return readModuleSetting(utility.module, utility.setting) === true;
}

/**
 * Whether the user may use Visage on the token: the user can update the token, and Visage is
 * not limited to GMs (its own setting).
 * @param {Token} token
 * @returns {boolean}
 */
function canUseVisage(token) {
    const api = apiOf(UTILITY.visage);
    if (typeof api?.canOpen === "function") return Boolean(api.canOpen(token.document));
    if (!game.user.isGM && readModuleSetting(UTILITY.visage.module, VISAGE_GM_ONLY_SETTING) === true) return false;
    return Boolean(token.document?.canUserModify?.(game.user, "update"));
}

/**
 * Whether the user may open the Complementary Skills calculator: as the module says through its
 * API, otherwise GMs only (its scene control is added for GMs only).
 * @returns {boolean}
 */
function canUseComplementary() {
    const api = apiOf(UTILITY.complementary);
    if (typeof api?.canOpen === "function") return Boolean(api.canOpen(game.user));
    return game.user.isGM;
}

/**
 * Whether the user may see and use a utility for the token, once its module is active.
 * @param {object} utility
 * @param {Token} token
 * @returns {boolean}
 */
function userMay(utility, token) {
    if (utility.id === UTILITY.visage.id) return canUseVisage(token);
    if (utility.id === UTILITY.complementary.id) return canUseComplementary();
    return true;
}

/**
 * What stops a utility from working, if anything.
 * @param {object} utility
 * @returns {string|null} A PROBLEM value, or null.
 */
function problemOf(utility) {
    const module = moduleOf(utility);
    if (!module) return PROBLEM.notInstalled;
    if (!module.active) return PROBLEM.notActive;
    if (utility.needsApi && typeof module.api?.exportActor !== "function") return PROBLEM.needsUpdate;
    return null;
}

/**
 * Whether a utility's button shows. A missing or inactive module shows (greyed) only to a GM,
 * who can install or activate it, and only for a utility a GM could use; one the user may not
 * use is never shown.
 * @param {object} utility
 * @param {string|null} problem
 * @param {Token} token
 * @returns {boolean}
 */
function isShown(utility, problem, token) {
    if (problem === PROBLEM.notInstalled || problem === PROBLEM.notActive) return game.user.isGM;
    return userMay(utility, token);
}

/**
 * A toggle's title and hint, by its state.
 * @param {object} utility
 * @param {string} name
 * @param {boolean} on
 * @returns {{title: string, hint: string}}
 */
function toggleTexts(utility, name, on) {
    const state = on ? "On" : "Off";
    return {
        title: text(`Utility.State.${state}`, { name }),
        hint: text(`Utility.${utility.id}.Hint${state}`),
    };
}

/**
 * One utility's button.
 * @param {object} utility
 * @param {string|null} problem
 * @returns {object}
 */
function utilityButton(utility, problem) {
    const name = utilityName(utility);
    const on = !problem && utility.kind === "toggle" && isOn(utility);
    const texts = utility.kind === "toggle" && !problem ? toggleTexts(utility, name, on) : { title: name, hint: text(`Utility.${utility.id}.Hint`) };
    const hint = problem ? text(`Utility.Problem.${problem}`, { name }) : texts.hint;
    return {
        id: utility.id,
        icon: utility.icon,
        label: texts.title,
        on,
        toggle: utility.kind === "toggle",
        missing: Boolean(problem),
        tooltip: buildTooltip({ title: texts.title, hint }),
    };
}

/**
 * The Utilities group's buttons for the token, in UTILITY's order; empty when none shows.
 * @param {Token|null} token
 * @returns {Array<object>}
 */
export function buildUtilities(token) {
    if (!token) return [];
    return Object.values(UTILITY)
        .map((utility) => ({ utility, problem: problemOf(utility) }))
        .filter(({ utility, problem }) => isShown(utility, problem, token))
        .map(({ utility, problem }) => utilityButton(utility, problem));
}

/**
 * The client setting keys ("module.key") whose change re-draws the toggles, so a toggle stays
 * lit or unlit with the module's own keybinding and scene control.
 * @returns {Set<string>}
 */
export function utilitySettingKeys() {
    return new Set(Object.values(UTILITY).filter((utility) => utility.setting).map((utility) => `${utility.module}.${utility.setting}`));
}

/**
 * Where Visage's Selector opens beside the HUD. A horizontal HUD gives it a position above the
 * bar (below it when the bar is in the top half of the screen), lined up with the Utilities
 * group's outer edge, so it covers neither the bar nor the group. A vertical HUD gives it an
 * anchor as wide as the bar and as high as the group, so Visage opens it on the side of the bar
 * with room, level with the group. Rects are read on screen, so they include the HUD's scale.
 * When the HUD is in a browser window of its own, its place says nothing about the main window,
 * where the Selector opens: it is left to Visage's own default place.
 * @param {HTMLElement|undefined} button - The Visage button that was clicked.
 * @param {string} [orientation] - The bar's orientation.
 * @returns {{position?: object, anchor?: object}} Empty when the button is not in the bar, or not in the main window.
 */
function visageSelectorPlace(button, orientation) {
    const group = button?.closest(".fhud-rmu-utilities");
    const bar = button?.closest(".fhud-rmu-bar");
    if (!group || !bar || button.ownerDocument !== document) return {};
    const groupRect = group.getBoundingClientRect();
    const barRect = bar.getBoundingClientRect();
    if (orientation === ORIENTATION.vertical) {
        return { anchor: { left: barRect.left, right: barRect.right, top: groupRect.top, bottom: groupRect.bottom } };
    }
    const position = {};
    if (groupRect.left + groupRect.width / 2 > window.innerWidth / 2) position.right = window.innerWidth - groupRect.right;
    else position.left = groupRect.left;
    if (barRect.top + barRect.height / 2 > window.innerHeight / 2) position.bottom = window.innerHeight - barRect.top + VISAGE_SELECTOR_GAP;
    else position.top = barRect.bottom + VISAGE_SELECTOR_GAP;
    return { position };
}

/**
 * Opens Visage's Selector for the token beside the HUD, or closes it when it is open; clicking
 * the button again toggles it. Without the Selector in Visage's API, opens the Gallery (the
 * token's own library) through the class Visage exposes, with the window id its own entry points
 * use, bringing an open one forward rather than opening it twice.
 * @param {Token} token
 * @param {{button?: HTMLElement, orientation?: string}} [from] - The Visage button that was clicked,
 *   and the orientation of the bar it is in.
 */
function openVisage(token, { button, orientation } = {}) {
    const api = apiOf(UTILITY.visage);
    if (typeof api?.openSelector === "function") {
        api.openSelector(token, { ...visageSelectorPlace(button, orientation), toggleSelector: VISAGE_TOGGLE_SELECTOR });
        return;
    }
    const actor = token.actor;
    if (!actor || typeof api?.Gallery !== "function") return;
    const appId = `visage-gallery-${actor.id}-${token.document.id}`;
    const open = foundry.applications.instances.get(appId);
    if (open) {
        open.bringToFront();
        return;
    }
    new api.Gallery({ actorId: actor.id, tokenId: token.document.id, sceneId: token.document.parent?.id ?? null, id: appId }).render({ force: true });
}

/**
 * Switches Movement Range Finder's overlay. Without its API, saves its own setting and shows the
 * notice its keybinding shows.
 * @returns {Promise<void>}
 */
async function toggleMovement() {
    const utility = UTILITY.movement;
    const api = apiOf(utility);
    const next = !isOn(utility);
    if (typeof api?.setActive === "function") {
        await api.setActive(next);
        return;
    }
    await game.settings.set(utility.module, utility.setting, next);
    showNotice("info", game.i18n.localize(next ? "RMU_MRF.notifications.enabled" : "RMU_MRF.notifications.disabled"));
}

/**
 * Switches Combat Zones. Without its API, saves its own setting and redraws the scene
 * controls, so its tool there shows the new state too.
 * @returns {Promise<void>}
 */
async function toggleZones() {
    const utility = UTILITY.zones;
    const api = apiOf(utility);
    const next = !isOn(utility);
    if (typeof api?.setActive === "function") {
        await api.setActive(next);
        return;
    }
    await game.settings.set(utility.module, utility.setting, next);
    ui.controls?.render();
}

/**
 * Opens the Complementary Skills calculator for the controlled tokens it can work with, or for
 * the HUD's token when none of them can. Without its API, opens the class it exposes, as its
 * scene control does.
 * @param {Token} token
 */
function openComplementary(token) {
    const api = apiOf(UTILITY.complementary);
    const global = game.rmuComplementarySkills;
    const types = global?.VALID_ACTOR_TYPES ?? COMPLEMENTARY_ACTOR_TYPES;
    const valid = canvas.tokens.controlled.filter((entry) => types.includes(entry.actor?.type));
    const tokens = valid.length > 0 ? valid : [token];
    if (typeof api?.open === "function") {
        api.open(tokens);
        return;
    }
    if (!global?.ComplementarySkillsApp) return;
    new global.ComplementarySkillsApp(tokens).render({ force: true });
}

/**
 * Opens Character Sheet Exporter's export for the token's actor (API only).
 * @param {Token} token
 * @returns {Promise<void>}
 */
async function exportSheet(token) {
    await apiOf(UTILITY.exporter)?.exportActor?.(token.actor);
}

/** Each utility's action, by id. */
const UTILITY_ACTION = Object.freeze({
    [UTILITY.visage.id]: openVisage,
    [UTILITY.movement.id]: toggleMovement,
    [UTILITY.zones.id]: toggleZones,
    [UTILITY.complementary.id]: openComplementary,
    [UTILITY.exporter.id]: exportSheet,
});

/**
 * Uses a utility for the token. A greyed button explains itself in a notice instead. Never
 * throws: a failure inside another module is logged.
 * @param {string} utilityId
 * @param {Token|null} token
 * @param {{button?: HTMLElement, orientation?: string}} [from] - The button that was clicked and the
 *   orientation of the bar it is in, for a utility that opens beside it.
 * @returns {Promise<boolean>} Whether it opened something, rather than switched something on or off.
 */
export async function useUtility(utilityId, token, from) {
    const utility = Object.values(UTILITY).find((entry) => entry.id === utilityId);
    if (!utility || !token) return false;
    const problem = problemOf(utility);
    if (problem) {
        showNotice("info", text(`Utility.Problem.${problem}`, { name: utilityName(utility) }));
        return false;
    }
    try {
        await UTILITY_ACTION[utility.id](token, from);
        return utility.kind === "open";
    } catch (error) {
        console.error(`${LOG_PREFIX} ${utility.module} failed:`, error);
        return false;
    }
}
