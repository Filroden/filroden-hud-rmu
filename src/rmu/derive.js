/**
 * Preparing the RMU system's derived data.
 *
 * The system calculates an actor's extended data (the attack list, skill totals, resistance
 * totals and so on) through the token document's hudDeriveExtendedData. Until that has run,
 * those lists are missing or out of date, so it is called before the HUD reads them and again
 * before an attack is rolled.
 */

import { LOG_PREFIX } from "../constants.js";

/**
 * The token document to derive through: the given token's, or, when the HUD shows an actor
 * without a token on the canvas, the first token of that actor on the current scene.
 * @param {Token|null} token - A token placeable.
 * @param {Actor|null} actor
 * @returns {TokenDocument|null}
 */
function tokenDocumentFor(token, actor) {
    if (token?.document) return token.document;
    return actor?.getActiveTokens?.()[0]?.document ?? null;
}

/**
 * Asks the system to (re)derive a token's extended data. A failure is logged and otherwise
 * ignored: the HUD then shows whatever the actor already holds rather than nothing.
 * @param {Token|null} token - A token placeable.
 * @param {Actor|null} actor - The token's actor (used when there is no token).
 * @returns {Promise<void>}
 */
export async function deriveExtendedData(token, actor) {
    const doc = tokenDocumentFor(token, actor);
    if (typeof doc?.hudDeriveExtendedData !== "function") return;
    try {
        await doc.hudDeriveExtendedData();
    } catch (error) {
        console.warn(`${LOG_PREFIX} hudDeriveExtendedData failed:`, error);
    }
}

/**
 * Derives the extended data only if the system has not done so for this actor yet. Used
 * before a roll whose data cannot change between the HUD's build and the click (skills and
 * resistances), so the click stays quick.
 * @param {Token|null} token
 * @param {Actor|null} actor
 * @returns {Promise<void>}
 */
export async function ensureExtendedData(token, actor) {
    if (actor?.system?._hudInitialized === true) return;
    await deriveExtendedData(token, actor);
}
