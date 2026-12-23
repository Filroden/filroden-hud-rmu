/**
 * What clicking a tile does: one handler per tile kind, each calling the RMU system so the roll
 * behaves exactly as it does from the character sheet.
 *
 * Every handler reads the actor's live data again before rolling rather than trusting the
 * tile, because the tile was built at the HUD's last refresh and the actor may have changed
 * since (a weapon unequipped, a rank bought, an injury taken).
 *
 * Each handler calls beforeRoll only once every check has passed, just before the system is
 * asked to roll. The HUD closes its tray there, so a warning (no target, weapon not equipped,
 * magic item not held) leaves the tray open for the user to put things right and click again.
 */

import { ENDURANCE_CHECKS, I18N_PREFIX, LOG_PREFIX, SHEET_CONDITIONS_TAB, TILE_KIND, TURN_STATE } from "../constants.js";
import { showNotice } from "../notices.js";
import { callTokenAction } from "../rmu/api.js";
import { attackName, findAttack, isAttackEquipped } from "../rmu/attacks.js";
import { endCurrentTurn, resolveTurnState, rollCombatantInitiative, viewedCombat } from "../rmu/combat.js";
import { deriveExtendedData, ensureExtendedData } from "../rmu/derive.js";
import { getActorItem } from "../rmu/items.js";
import { findSkill, findSkillByName, isRollable } from "../rmu/skills.js";
import { findItemSpell, findSpell, itemSpellProblem } from "../rmu/spells.js";

/**
 * Shows a warning built from one of the module's language keys.
 * @param {string} key - The key after the module's prefix, for example "Notify.NoTarget".
 * @param {object} [data] - Values for the key's placeholders.
 */
function warn(key, data) {
    const fullKey = `${I18N_PREFIX}.${key}`;
    showNotice("warn", data ? game.i18n.format(fullKey, data) : game.i18n.localize(fullKey));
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
 * Rolls a spell list's Spell Mastery: its own spellcasting skill, the same roll as that skill
 * in the Skills tray.
 * @param {Token} token
 * @param {object} tile - The section's button, whose skillId names the skill.
 * @param {Function} beforeRoll - Called when the roll is about to be made.
 * @returns {Promise<void>}
 */
async function rollListSkill(token, tile, beforeRoll) {
    await rollSkill(token, { ...tile, id: tile.skillId }, beforeRoll);
}

/**
 * Casts a known spell through the system's Spell Casting Roll, which opens the same casting
 * options as the character sheet and itself refuses a spell the caster cannot afford. The spell
 * is read again after a fresh derive, since its SCR follows the caster's current state
 * (injuries, armour, power points).
 * @param {Token} token
 * @param {object} tile
 * @param {Function} beforeRoll - Called when the roll is about to be made.
 * @returns {Promise<void>}
 */
async function castSpell(token, tile, beforeRoll) {
    await deriveExtendedData(token, token.actor);
    const spell = findSpell(token.actor, tile.id);
    if (!spell) {
        warn("Notify.SpellNotFound", { name: tile.name });
        return;
    }
    beforeRoll();
    await callTokenAction(token, "rmuTokenSCRAction", spell);
}

/**
 * Casts a spell from a magic item, as the character sheet does: through the system's item spell
 * call, which finds the item's own copy of the spell and spends the item's charges. It is
 * refused, with the reason, while the item is not held, the caster cannot cast the spell, or no
 * charges are left.
 * @param {Token} token
 * @param {object} tile
 * @param {Function} beforeRoll - Called when the roll is about to be made.
 * @returns {Promise<void>}
 */
async function castItemSpell(token, tile, beforeRoll) {
    await deriveExtendedData(token, token.actor);
    const found = findItemSpell(token.actor, tile.id);
    if (!found) {
        warn("Notify.SpellNotFound", { name: tile.name });
        return;
    }
    const itemId = found.spell._itemId ?? found.list.groupId;
    const itemName = getActorItem(token.actor, itemId)?.name ?? found.list._itemName ?? "";
    const problem = itemSpellProblem(found.list, found.spell, itemName);
    if (problem) {
        showNotice("warn", problem);
        return;
    }
    beforeRoll();
    await callTokenAction(token, "rmuMacroItemSCRAction", itemId, found.spell.name, { embedId: found.spell._payloadEid ?? null });
}

/**
 * Explains a magic item's constant or triggered spell, which is never cast by itself: the
 * tile carries the explanation. The tray stays open.
 * @param {Token} _token
 * @param {object} tile
 * @returns {Promise<void>}
 */
async function explainItemEffect(_token, tile) {
    if (tile.note) showNotice("info", tile.note);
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
    [TILE_KIND.listSkill]: rollListSkill,
    [TILE_KIND.spell]: castSpell,
    [TILE_KIND.itemSpell]: castItemSpell,
    [TILE_KIND.itemEffect]: explainItemEffect,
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

/**
 * Opens the system's Rest & Recovery dialogue for the token, which applies the user's choice
 * (and counts down effects by the time rested).
 * @param {Token} token
 * @returns {Promise<void>}
 */
async function rest(token) {
    await callTokenAction(token, "rmuTokenRestAction");
}

/**
 * Rolls the initiative of the token's combatant, and only that combatant.
 * @param {Token} _token
 * @param {{combatant: Combatant}} found - From resolveTurnState.
 * @returns {Promise<void>}
 */
async function rollInitiative(_token, { combatant }) {
    await rollCombatantInitiative(combatant);
}

/**
 * Ends the token's turn in the viewed combat.
 * @param {Token} _token
 * @param {object} _found
 * @param {Combat} combat
 * @returns {Promise<void>}
 */
async function endTurn(_token, _found, combat) {
    await endCurrentTurn(combat);
}

/** What the turn button does in each state that can act. */
const TURN_HANDLERS = Object.freeze({
    [TURN_STATE.rest.id]: rest,
    [TURN_STATE.initiative.id]: rollInitiative,
    [TURN_STATE.endTurn.id]: endTurn,
});

/**
 * Uses the turn button. The combat is read again first: the button was drawn at the HUD's last
 * render, and the combat may have moved on since (another user ended the turn, the GM started
 * the combat). When the state is no longer the one clicked, the user is told and nothing
 * happens, so a late click can never roll twice or end someone else's turn. Never throws.
 * @param {Token} token
 * @param {string} clickedState - The TURN_STATE id the button showed.
 * @param {Function} [beforeDialogue] - Called when the button is about to open a dialogue (Rest).
 * @returns {Promise<void>}
 */
export async function useTurn(token, clickedState, beforeDialogue = () => {}) {
    const handler = TURN_HANDLERS[clickedState];
    if (!token || !handler) return;
    const combat = viewedCombat();
    const found = resolveTurnState(combat, token);
    if (found.state !== clickedState) {
        warn("Notify.TurnChanged");
        return;
    }
    if (clickedState === TURN_STATE.rest.id) beforeDialogue();
    try {
        await handler(token, found, combat);
    } catch (error) {
        console.error(`${LOG_PREFIX} Turn action failed:`, error);
    }
}

/**
 * Opens an actor's sheet on its Conditions tab. The tab is chosen in the sheet's tab groups
 * before it renders, which Foundry's sheets read when they first draw their tabs, so a closed
 * sheet opens on it; a sheet already open is also switched to it with changeTab.
 * @param {Actor|null} actor
 * @returns {Promise<void>}
 */
export async function openConditionsTab(actor) {
    const sheet = actor?.sheet;
    if (!sheet) return;
    const { group, tab } = SHEET_CONDITIONS_TAB;
    const wasRendered = sheet.rendered;
    if (sheet.tabGroups) sheet.tabGroups[group] = tab;
    try {
        await sheet.render({ force: true });
        if (wasRendered && typeof sheet.changeTab === "function") sheet.changeTab(tab, group, { force: true });
        sheet.bringToFront?.();
    } catch (error) {
        console.error(`${LOG_PREFIX} Could not open the sheet's Conditions tab:`, error);
    }
}
