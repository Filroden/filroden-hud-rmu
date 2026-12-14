/**
 * Which token the HUD shows, and the hooks that tell it to refresh.
 *
 * The HUD shows the one token the user controls, when its actor is an RMU Character or Creature
 * the user owns. With no token controlled, a player's HUD falls back to their assigned
 * character's token on the current scene, so it does not vanish whenever they click the empty
 * canvas; a GM's HUD hides. With two or more tokens controlled the HUD hides, because every
 * roll it offers is for one token.
 */

import { SUPPORTED_ACTOR_TYPES } from "../constants.js";

/**
 * Whether the HUD can show a token: it has an actor of a supported type that the user owns.
 * @param {Token|null} token
 * @returns {boolean}
 */
function isHudToken(token) {
    const actor = token?.actor;
    return Boolean(actor && SUPPORTED_ACTOR_TYPES.has(actor.type) && actor.isOwner);
}

/**
 * A player's assigned character's token on the current scene, if the HUD can show it.
 * @returns {Token|null}
 */
function assignedCharacterToken() {
    if (game.user.isGM) return null;
    const character = game.user.character;
    if (!character) return null;
    return character.getActiveTokens().find(isHudToken) ?? null;
}

/**
 * The token the HUD should show now, or null when it should hide.
 * @returns {Token|null}
 */
export function resolveHudToken() {
    const controlled = canvas?.tokens?.controlled ?? [];
    if (controlled.length > 1) return null;
    if (controlled.length === 1) return isHudToken(controlled[0]) ? controlled[0] : null;
    return assignedCharacterToken();
}

/**
 * The actor a document belongs to: an item's or an effect's actor, including an effect on an
 * item the actor owns.
 * @param {foundry.abstract.Document} document - An Item or an ActiveEffect.
 * @returns {Actor|null}
 */
function owningActor(document) {
    const parent = document?.parent;
    if (parent instanceof Actor) return parent;
    return parent?.parent instanceof Actor ? parent.parent : null;
}

/**
 * Registers the hooks that refresh the HUD. Each calls the HUD's debounced refresh, so a burst
 * of changes (selecting a token releases the previous one and controls the new one; an item
 * change can update the actor too) gives one refresh.
 *
 * Changes to documents are only acted on when they belong to the token or actor the HUD shows,
 * or (for a player with no token controlled) could make their assigned character's token
 * appear. Selection, scene and combat changes always refresh, since they can change which token
 * is shown or the portrait's initiative.
 * @param {object} hud
 * @param {Function} hud.scheduleRefresh - The HUD's debounced refresh.
 * @param {Function} hud.isShowingActor - Whether an actor is the one the HUD shows.
 * @param {Function} hud.isShowingToken - Whether a token document is the one the HUD shows.
 */
export function registerRefreshHooks(hud) {
    const refresh = () => hud.scheduleRefresh();
    const refreshForActor = (actor) => {
        if (hud.isShowingActor(actor)) refresh();
    };
    const refreshForOwnedDocument = (document) => refreshForActor(owningActor(document));

    for (const hook of ["controlToken", "canvasReady", "deleteToken"]) Hooks.on(hook, refresh);
    for (const hook of ["createCombat", "updateCombat", "deleteCombat", "createCombatant", "updateCombatant", "deleteCombatant"]) {
        Hooks.on(hook, refresh);
    }
    Hooks.on("updateActor", refreshForActor);
    for (const hook of ["createItem", "updateItem", "deleteItem", "createActiveEffect", "updateActiveEffect", "deleteActiveEffect"]) {
        Hooks.on(hook, refreshForOwnedDocument);
    }
    Hooks.on("updateToken", (tokenDocument) => {
        if (hud.isShowingToken(tokenDocument)) refresh();
    });
    Hooks.on("createToken", (tokenDocument) => {
        if (tokenDocument.actorId && tokenDocument.actorId === game.user.character?.id) refresh();
    });
    Hooks.on("updateUser", (user, changes) => {
        if (user.isSelf && "character" in changes) refresh();
    });
}
