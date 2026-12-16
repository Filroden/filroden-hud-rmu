/**
 * Which token the HUD shows, and the hooks that tell it to refresh.
 *
 * The HUD shows the one token the user controls, when its actor is an RMU Character or Creature
 * the user owns. With no token controlled, a player's HUD falls back to their assigned
 * character's token on the current scene, so it does not vanish whenever they click the empty
 * canvas; a GM's HUD hides. With two or more tokens controlled the HUD hides, because every
 * roll it offers is for one token.
 */

import { MODULE_ID, QUICK, SUPPORTED_ACTOR_TYPES } from "../constants.js";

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

/** Changes to a combat that can change the turn button: its round, turn, phase or which combat is viewed. */
const COMBAT_CHANGE_KEYS = Object.freeze(["round", "turn", "active", "scene", "started"]);

/** Where the RMU system keeps a combat's phase, settling time and similar, under its flags. */
const COMBAT_PHASE_FLAGS = "flags.rmu.actionPhase";

/**
 * Whether a combat update can change the turn button: it changes the round, the turn, the RMU
 * action phase (or the settling of the initiative dice), or which combat the user views.
 * @param {object} changes - The update's changes.
 * @returns {boolean}
 */
function isTurnChange(changes) {
    const keys = Object.keys(foundry.utils.flattenObject(changes ?? {}));
    return keys.some((key) => COMBAT_CHANGE_KEYS.includes(key) || key.startsWith(COMBAT_PHASE_FLAGS));
}

/**
 * Registers the hooks that re-render the HUD's bar as a combat moves on. Only the combat the
 * user is viewing counts (game.combat, tied to the scene on screen), so combats on other scenes
 * are ignored; a combat that is created, deleted or made active can change which one that is,
 * so those always count. A combatant counts only when it is the shown token's (its initiative,
 * its action points, joining or leaving the combat).
 * @param {object} hud
 * @param {Function} hud.scheduleBarRefresh - The HUD's debounced bar-only refresh.
 * @param {Function} hud.isShowingToken - Whether a token document is the one the HUD shows.
 */
function registerCombatHooks(hud) {
    const refreshBar = () => hud.scheduleBarRefresh();
    const isViewed = (combat) => Boolean(combat) && combat === game.combat;
    const isShownCombatant = (combatant) => isViewed(combatant?.parent) && hud.isShowingToken({ id: combatant.tokenId });

    for (const hook of ["createCombat", "deleteCombat", "combatStart"]) Hooks.on(hook, refreshBar);
    Hooks.on("updateCombat", (combat, changes) => {
        if ((isViewed(combat) || "active" in (changes ?? {})) && isTurnChange(changes)) refreshBar();
    });
    for (const hook of ["createCombatant", "updateCombatant", "deleteCombatant"]) {
        Hooks.on(hook, (combatant) => {
            if (isShownCombatant(combatant)) refreshBar();
        });
    }
}

/**
 * Registers the hooks that refresh the HUD. Each calls the HUD's debounced refresh, so a burst
 * of changes (selecting a token releases the previous one and controls the new one; an item
 * change can update the actor too) gives one refresh.
 *
 * Changes to documents are only acted on when they belong to the token or actor the HUD shows,
 * or (for a player with no token controlled) could make their assigned character's token
 * appear. Selection and scene changes always refresh, since they can change which token is
 * shown. Combat changes only re-render the bar (see registerCombatHooks).
 * @param {object} hud
 * @param {Function} hud.scheduleRefresh - The HUD's debounced refresh.
 * @param {Function} hud.scheduleBarRefresh - The HUD's debounced bar-only refresh.
 * @param {Function} hud.isShowingActor - Whether an actor is the one the HUD shows.
 * @param {Function} hud.isShowingToken - Whether a token document is the one the HUD shows.
 * @param {Function} hud.onQuickActionsChanged - Draws the user's changed quick actions again.
 */
export function registerRefreshHooks(hud) {
    const refresh = () => hud.scheduleRefresh();
    const refreshForActor = (actor) => {
        if (hud.isShowingActor(actor)) refresh();
    };
    const refreshForOwnedDocument = (document) => refreshForActor(owningActor(document));

    for (const hook of ["controlToken", "canvasReady", "deleteToken"]) Hooks.on(hook, refresh);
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
        if (!user.isSelf) return;
        if ("character" in changes) refresh();
        else if (foundry.utils.hasProperty(changes, `flags.${MODULE_ID}.${QUICK.flag}`)) hud.onQuickActionsChanged();
    });
    registerCombatHooks(hud);
}
