/**
 * The only file that calls the RMU system's API (game.system.api).
 */

import { I18N_PREFIX, LOG_PREFIX } from "../constants.js";
import { showNotice } from "../notices.js";

/**
 * Calls an RMU token action (a skill roll, a resistance roll, an attack).
 *
 * The system acts on controlled tokens, so the token is controlled first. A missing API
 * function (a system version without it) or a failing call is reported to the user, and never
 * thrown: the HUD does not wait for the click handler, so a thrown error would surface only as
 * an unhandled rejection in the console.
 * @param {Token|null} token - The token to act for.
 * @param {string} functionName - The function on game.system.api, for example
 *   "rmuTokenSkillAction".
 * @param {...*} args - Arguments after the token.
 * @returns {Promise<boolean>} True if the call succeeded.
 */
export async function callTokenAction(token, functionName, ...args) {
    if (!token) {
        showNotice("warn", game.i18n.localize(`${I18N_PREFIX}.Notify.NoToken`));
        return false;
    }

    const apiFunction = game.system?.api?.[functionName];
    if (typeof apiFunction !== "function") {
        console.warn(`${LOG_PREFIX} RMU API function not available: ${functionName}`);
        showNotice("warn", game.i18n.format(`${I18N_PREFIX}.Notify.ApiMissing`, { name: functionName }));
        return false;
    }

    await controlToken(token);

    try {
        await apiFunction(token, ...args);
        return true;
    } catch (error) {
        console.error(`${LOG_PREFIX} ${functionName} failed:`, error);
        showNotice(
            "error",
            game.i18n.format(`${I18N_PREFIX}.Notify.ApiFailed`, { name: functionName, error: error?.message ?? String(error) }),
        );
        return false;
    }
}

/**
 * Controls the token if it is not controlled already. The HUD only offers RMU actions when one
 * token is selected, so releasing any other controlled token loses nothing. A failure here is
 * not fatal: the action is still attempted.
 * @param {Token} token
 * @returns {Promise<void>}
 */
async function controlToken(token) {
    if (token.controlled || typeof token.control !== "function") return;
    try {
        await token.control({ releaseOthers: true });
    } catch (error) {
        console.warn(`${LOG_PREFIX} Could not control the token:`, error);
    }
}

/**
 * A skill's description through the system's own reader, which looks in the system's language
 * files, then the compendium skill the item came from, then the item's own text. Returns ""
 * when the system has no such function, finds nothing, or fails (the failure is logged): the
 * caller then falls back to the language files alone.
 * @param {object} skill - A skill item, or an entry of the actor's skill list.
 * @returns {Promise<string>}
 */
export async function systemSkillDescription(skill) {
    const apiFunction = game.system?.api?.rmuGetSkillDescription;
    if (typeof apiFunction !== "function" || !skill) return "";
    try {
        const text = await apiFunction(skill);
        return typeof text === "string" ? text : "";
    } catch (error) {
        console.warn(`${LOG_PREFIX} rmuGetSkillDescription failed:`, error);
        return "";
    }
}
