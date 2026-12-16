/**
 * The token's place in the combat the user is viewing: its combatant, its initiative, whether
 * it is its turn, the round and action phase, the action points it has left, and which state
 * the turn button shows. Also the two combat calls behind that button.
 *
 * Every reader takes the combat as an argument (normally game.combat, the combat the user is
 * viewing, which Foundry ties to the scene on screen), so the state can be worked out from
 * plain stand-ins outside Foundry.
 *
 * How the RMU system runs a combat, as far as the HUD needs it:
 *   - With the system's optional reroll rule on (the default), the active GM's client rerolls
 *     every combatant's initiative at each round change, the start of the combat included. A
 *     combatant then lacks initiative only when it was added after the round started.
 *   - While those dice settle (at most 15 seconds), the combat's isSettling is true on every
 *     client and the system refuses to move the turn on.
 *   - A round has 1, 2 or 4 action phases, and each combatant has a turn in every phase.
 *   - The End of Round Effects row is a combatant with no actor, always last; it is never the
 *     token's.
 *   - nextTurn asks the GM's client to advance the turn, so a player's End turn needs a GM
 *     logged in, exactly as the combat tracker's own button does.
 */

import { TURN_STATE } from "../constants.js";

/** Where the RMU system keeps a combat's action phases, under the combat's flags. */
const PHASE_FLAG = Object.freeze({ scope: "rmu", current: "actionPhase.currentPhase", perRound: "actionPhase.phasesPerRound" });

/** Action points a combatant gains each phase, by the number of phases in a round (the system's own table). */
const AP_PER_PHASE = Object.freeze({ 1: 4, 2: 2, 4: 1 });

/**
 * The combat the user is viewing, as Foundry's combat tracker shows it.
 * @returns {Combat|null}
 */
export function viewedCombat() {
    return game.combat ?? null;
}

/**
 * Whether a combat has started (its round is past 0), as the system itself decides it.
 * @param {Combat|null} combat
 * @returns {boolean}
 */
export function isCombatStarted(combat) {
    return Boolean(combat) && (Number(combat.round) || 0) > 0;
}

/**
 * The token's combatant in a combat.
 * @param {Combat|null} combat
 * @param {Token|null} token
 * @returns {Combatant|null}
 */
export function getTokenCombatant(combat, token) {
    const tokenId = token?.document?.id ?? token?.id;
    if (!tokenId || !combat?.combatants) return null;
    return combat.combatants.find((combatant) => combatant.tokenId === tokenId) ?? null;
}

/**
 * Whether the combatant has an initiative.
 * @param {Combatant|null} combatant
 * @returns {boolean}
 */
export function hasInitiative(combatant) {
    return combatant?.initiative !== null && combatant?.initiative !== undefined;
}

/**
 * Whether the initiative dice are still settling after a round change. The system blocks the
 * turn from moving on meanwhile.
 * @param {Combat|null} combat
 * @returns {boolean}
 */
export function isSettling(combat) {
    return combat?.isSettling === true;
}

/**
 * Whether it is the combatant's turn in a started combat.
 * @param {Combat|null} combat
 * @param {Combatant|null} combatant
 * @returns {boolean}
 */
export function isCombatantsTurn(combat, combatant) {
    return isCombatStarted(combat) && Boolean(combatant) && combat.combatant?.id === combatant.id;
}

/**
 * A combat flag of the RMU system, or the fallback when the combat or flag is missing.
 * @param {Combat} combat
 * @param {string} key
 * @param {number} fallback
 * @returns {number}
 */
function phaseFlag(combat, key, fallback) {
    const value = Number(combat?.getFlag?.(PHASE_FLAG.scope, key));
    return Number.isFinite(value) && value > 0 ? value : fallback;
}

/**
 * The combat's round and action phase.
 * @param {Combat|null} combat
 * @returns {{round: number, phase: number, phases: number}}
 */
export function roundAndPhase(combat) {
    return {
        round: Number(combat?.round) || 0,
        phase: phaseFlag(combat, PHASE_FLAG.current, 1),
        phases: phaseFlag(combat, PHASE_FLAG.perRound, 1),
    };
}

/**
 * A key that changes at every turn of a combat (each action phase included), so the HUD can
 * tell a turn it has already seen from a new one.
 * @param {Combat} combat
 * @returns {string}
 */
export function turnKey(combat) {
    const { round, phase } = roundAndPhase(combat);
    return `${combat.id}:${round}:${phase}:${combat.turn ?? ""}`;
}

/**
 * The budget of action points for one phase: the points the phase grants, plus any extra
 * points the combatant's effects give in that phase.
 * @param {object} state - The system's state of the active combatant.
 * @param {number} [phase] - The phase, 1-based; the current phase when left out.
 * @returns {number|null}
 */
function phaseBudget(state, phase = Number(state.apContext?.currentPhase) || 1) {
    const context = state.apContext;
    const perPhase = Number(context?.spendPerPhase ?? AP_PER_PHASE[context?.phasesPerRound]);
    if (!Number.isFinite(perPhase)) return null;
    const extra = Number(context?.extraAP?.[phase - 1]) || 0;
    return perPhase + extra;
}

/**
 * The action points left over the whole round when the round has several phases: each
 * phase's budget less what the combatant spent in it. A phase's unspent points stay
 * spendable in later phases of the round, so every phase counts, past ones too. Null with one
 * phase (the round and the phase are then the same) or when the system cannot say what was
 * spent.
 * @param {object} state - The system's state of the active combatant.
 * @returns {{free: number, budget: number}|null}
 */
function roundPointsLeft(state) {
    const phases = Number(state.apContext?.phasesPerRound) || 1;
    if (phases <= 1 || typeof state.apSpentInPhase !== "function") return null;
    let free = 0;
    let budget = 0;
    for (let phase = 1; phase <= phases; phase++) {
        const phaseTotal = phaseBudget(state, phase);
        const spent = Number(state.apSpentInPhase(phase));
        if (phaseTotal === null || !Number.isFinite(spent)) return null;
        budget += phaseTotal;
        free += Math.max(0, phaseTotal - spent);
    }
    return { free, budget };
}

/**
 * The action points left in a combat that keeps no ledger (the system's Simplified phases):
 * the round's points less the player's own tally of points spent, which the tracker keeps as
 * a note for the player and no rule reads.
 * @param {object} state - The system's state of the active combatant.
 * @returns {{free: number, budget: number}|null}
 */
function tallyPointsLeft(state) {
    const tally = state.roundApTallyView;
    const total = Number(tally?.total);
    const spent = Number(tally?.spent);
    if (!Number.isFinite(total) || !Number.isFinite(spent)) return null;
    return { free: Math.max(0, total - spent), budget: total };
}

/**
 * The system's state of the combat's active combatant, or null when the combat has none or
 * cannot give it.
 * @param {Combat} combat
 * @returns {object|null}
 */
function activeCombatantState(combat) {
    try {
        return combat.state?.active ?? null;
    } catch {
        return null;
    }
}

/**
 * The action points the combatant has left, while it is its turn; null otherwise.
 *
 * With the ledger on, `free` and `budget` are the current phase's and `round` the whole
 * round's (null with one phase). With the system's Simplified phases (no ledger), `free` and
 * `budget` are the round's, from the player's own tally, and `tally` is true.
 *
 * The system exposes this through the combat's own state object (combat.state.active), which
 * is not part of its public API, so every step is read defensively: if any part is missing,
 * the HUD shows no action points rather than failing.
 * @param {Combat|null} combat
 * @param {Combatant|null} combatant
 * @returns {{free: number, budget: number|null, round: {free: number, budget: number}|null, tally: boolean}|null}
 */
export function actionPointsLeft(combat, combatant) {
    if (!isCombatantsTurn(combat, combatant)) return null;
    const state = activeCombatantState(combat);
    if (state?.combatant?.id !== combatant.id) return null;
    if (state.apTracked === false) {
        const tally = tallyPointsLeft(state);
        return tally && { ...tally, round: null, tally: true };
    }
    const free = Number(state.apFreeInCurrentPhase);
    if (!Number.isFinite(free)) return null;
    return { free, budget: phaseBudget(state), round: roundPointsLeft(state), tally: false };
}

/**
 * Picks the turn button's state from plain facts about the combat and the token. Kept free of
 * Foundry, so every state can be checked with stand-ins.
 *
 * Settling comes before a missing initiative: at the start of a combat (and of each round,
 * with the reroll rule on) the system rolls initiative while the dice settle, so a combatant
 * without one then is about to get it, and offering a roll would race the system's own.
 * @param {object} facts
 * @param {boolean} facts.started - The viewed combat has started.
 * @param {boolean} facts.inCombat - The token has a combatant in it.
 * @param {boolean} facts.rolled - That combatant has initiative.
 * @param {boolean} facts.isTurn - It is that combatant's turn.
 * @param {boolean} facts.settling - The initiative dice are settling.
 * @returns {string} A TURN_STATE id.
 */
export function decideTurnState({ started, inCombat, rolled, isTurn, settling }) {
    if (!started) return TURN_STATE.rest.id;
    if (!inCombat) return TURN_STATE.restBlocked.id;
    if (settling) return TURN_STATE.waiting.id;
    if (!rolled) return TURN_STATE.initiative.id;
    return isTurn ? TURN_STATE.endTurn.id : TURN_STATE.waiting.id;
}

/**
 * The turn button's state for a token in a combat, with the facts it was decided from.
 * @param {Combat|null} combat
 * @param {Token|null} token
 * @returns {{state: string, combatant: Combatant|null, settling: boolean}}
 */
export function resolveTurnState(combat, token) {
    const combatant = getTokenCombatant(combat, token);
    const settling = isSettling(combat);
    const state = decideTurnState({
        started: isCombatStarted(combat),
        inCombat: Boolean(combatant),
        rolled: hasInitiative(combatant),
        isTurn: isCombatantsTurn(combat, combatant),
        settling,
    });
    return { state, combatant, settling };
}

/**
 * Rolls one combatant's initiative through its combat, so the system's own roll and chat card
 * are used. Only this combatant is rolled, even when its actor has other tokens in the combat.
 * @param {Combatant} combatant
 * @returns {Promise<void>}
 */
export async function rollCombatantInitiative(combatant) {
    await combatant.combat.rollInitiative([combatant.id]);
}

/**
 * Ends the current turn of a combat. The system checks the combat has started, that the dice
 * have settled and that the End of Round Effects row does not hold the turn, then has the
 * GM's client advance it.
 * @param {Combat} combat
 * @returns {Promise<void>}
 */
export async function endCurrentTurn(combat) {
    await combat.nextTurn();
}
