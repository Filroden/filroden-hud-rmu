/**
 * What clicking a tile does: one handler per tile kind, each calling the RMU system so the roll
 * behaves exactly as it does from the character sheet.
 *
 * Every handler reads the actor's live data again before rolling rather than trusting the
 * tile, because the tile was built at the HUD's last refresh and the actor may have changed
 * since (a weapon unequipped, a rank bought, an injury taken).
 *
 * Each handler calls beforeRoll only once every check has passed, just before the system is
 * asked to roll. The HUD closes its tray there, so a warning (no target, weapon not equipped)
 * leaves the tray open for the user to put things right and click again.
 */

import { ENDURANCE_CHECKS, I18N_PREFIX, LOG_PREFIX, TILE_KIND } from "../constants.js";
import { callTokenAction } from "../rmu/api.js";
import { attackName, findAttack, isAttackEquipped } from "../rmu/attacks.js";
import { deriveExtendedData, ensureExtendedData } from "../rmu/derive.js";
import { findSkill, findSkillByName, isRollable } from "../rmu/skills.js";

/**
 * Shows a warning built from one of the module's language keys.
 * @param {string} key - The key after the module's prefix, for example "Notify.NoTarget".
 * @param {object} [data] - Values for the key's placeholders.
 */
function warn(key, data) {
    const fullKey = `${I18N_PREFIX}.${key}`;
    ui.notifications.warn(data ? game.i18n.format(fullKey, data) : game.i18n.localize(fullKey));
}

/**
 * Makes an attack. It needs a target, and the attack is read again from the actor's live data
 * after a fresh derive, because the weapon may have been equipped, unequipped or changed since
 * the tile was built.
 * @param {Token} token
 * @param {object} tile
 * @param {Function} beforeRoll - Called when the roll is about to be made.
 * @returns {Promise<void>}
 */
async function makeAttack(token, tile, beforeRoll) {
    if (!game.user.targets?.size) {
        warn("Notify.NoTarget");
        return;
    }
    await deriveExtendedData(token, token.actor);
    const attack = findAttack(token.actor, tile.id);
    if (!attack) {
        warn("Notify.AttackNotFound", { name: tile.name });
        return;
    }
    if (!isAttackEquipped(attack)) {
        warn("Notify.NotEquipped", { name: attackName(attack) });
        return;
    }
    beforeRoll();
    await callTokenAction(token, "rmuTokenAttackAction", attack);
}

/**
 * Rolls a skill, found again in the actor's live data so the system receives its current
 * entry. A skill's bonus does not change between derives unless the actor changes, and the
 * HUD refreshes then, so the data is derived again only if it never was.
 * @param {Token} token
 * @param {object} tile
 * @param {Function} beforeRoll - Called when the roll is about to be made.
 * @returns {Promise<void>}
 */
async function rollSkill(token, tile, beforeRoll) {
    await ensureExtendedData(token, token.actor);
    const skill = findSkill(token.actor, tile.id);
    if (!skill) {
        warn("Notify.SkillNotFound", { name: tile.name });
        return;
    }
    if (!isRollable(skill)) {
        warn("Notify.NotRollable", { name: tile.name });
        return;
    }
    beforeRoll();
    await callTokenAction(token, "rmuTokenSkillAction", skill);
}

/**
 * Rolls a resistance by the system's own (untranslated) name for it.
 * @param {Token} token
 * @param {object} tile
 * @param {Function} beforeRoll - Called when the roll is about to be made.
 * @returns {Promise<void>}
 */
async function rollResistance(token, tile, beforeRoll) {
    await ensureExtendedData(token, token.actor);
    beforeRoll();
    await callTokenAction(token, "rmuTokenResistanceRollAction", tile.rollName);
}

/**
 * Rolls an Endurance check: the check's skill, with the system's special manoeuvre option that
 * makes the roll a Physical or Mental check.
 * @param {Token} token
 * @param {object} tile
 * @param {Function} beforeRoll - Called when the roll is about to be made.
 * @returns {Promise<void>}
 */
async function rollEndurance(token, tile, beforeRoll) {
    const check = ENDURANCE_CHECKS.find((entry) => entry.id === tile.checkId);
    if (!check) return;
    await ensureExtendedData(token, token.actor);
    const skill = findSkillByName(token.actor, check.skillName);
    if (!skill) {
        warn("Notify.SkillNotFound", { name: tile.name });
        return;
    }
    beforeRoll();
    await callTokenAction(token, "rmuTokenSkillAction", skill, { specialManeuver: check.specialManeuver });
}

/** The handler of each tile kind. */
const TILE_HANDLERS = Object.freeze({
    [TILE_KIND.attack]: makeAttack,
    [TILE_KIND.skill]: rollSkill,
    [TILE_KIND.resistance]: rollResistance,
    [TILE_KIND.endurance]: rollEndurance,
});

/**
 * Uses a tile for a token: rolls it, or warns why it cannot be rolled. Never throws: the HUD
 * does not wait for a click's result, so a failure is logged here instead.
 * @param {Token} token
 * @param {object} tile - A tile from the HUD's trays.
 * @param {Function} [beforeRoll] - Called once the roll passes its checks, just before the
 *   system rolls; not called when a warning stops the roll.
 * @returns {Promise<void>}
 */
export async function useTile(token, tile, beforeRoll = () => {}) {
    const handler = TILE_HANDLERS[tile?.kind];
    if (!token || !handler) return;
    try {
        await handler(token, tile, beforeRoll);
    } catch (error) {
        console.error(`${LOG_PREFIX} Action failed:`, error);
    }
}
