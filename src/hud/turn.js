/**
 * The turn button's view model: its state (Rest, Initiative, End turn, Waiting), icon, label
 * and tooltip, the initiative chip and the action points chip, and the key of the token's turn
 * that the HUD uses to pulse the button once when that turn starts.
 *
 * Nothing here is stored on the actor: the state is read from the combat at each render, so
 * it needs no derive.
 */

import { I18N_PREFIX, TURN_STATE } from "../constants.js";
import { buildTooltip } from "../format.js";
import { actionPointsLeft, hasInitiative, resolveTurnState, roundAndPhase, turnKey } from "../rmu/combat.js";
import { sharedFormat, sharedTerm, systemText } from "../rmu/names.js";

/** The system's notice while the initiative dice settle. */
const SETTLING_KEY = "RMU.Terms.CombatSettling";

/**
 * A module string by the part of its key after the module's prefix.
 * @param {string} key
 * @param {object} [data] - Values for the key's placeholders.
 * @returns {string}
 */
function text(key, data) {
    const fullKey = `${I18N_PREFIX}.${key}`;
    return data ? game.i18n.format(fullKey, data) : game.i18n.localize(fullKey);
}

/**
 * The combat's round, and its phase when the round has more than one ("Round 2, Phase 3 of 4").
 * @param {Combat} combat
 * @returns {string}
 */
function roundLine(combat) {
    const { round, phase, phases } = roundAndPhase(combat);
    const roundText = sharedFormat("RMU.Terms.CombatTrackerCurrentPhase", `${I18N_PREFIX}.Turn.Round`, { round });
    if (phases <= 1) return roundText;
    const phaseText = sharedFormat("RMU.Terms.CombatTrackerPhaseOf", `${I18N_PREFIX}.Turn.Phase`, { currentActionPhase: phase, phasesPerRound: phases });
    return text("Turn.RoundAndPhase", { round: roundText, phase: phaseText });
}

/**
 * The state's label: the system's terms for Rest and Initiative, the module's own for the rest.
 * @param {string} stateId
 * @returns {string}
 */
function stateLabel(stateId) {
    switch (stateId) {
        case TURN_STATE.rest.id:
        case TURN_STATE.restBlocked.id:
            return sharedTerm("RMU.RestInputs.RestLabel", `${I18N_PREFIX}.Turn.Rest`);
        case TURN_STATE.initiative.id:
            return sharedTerm("RMU.Terms.InitiativeLabel", `${I18N_PREFIX}.Turn.Initiative`);
        case TURN_STATE.endTurn.id:
            return text("Turn.EndTurn");
        default:
            return text("Turn.Waiting");
    }
}

/**
 * Why the button is waiting: the system's own notice while the dice settle, otherwise that it
 * is another combatant's turn.
 * @param {boolean} settling
 * @returns {string}
 */
function waitingReason(settling) {
    return (settling && systemText(SETTLING_KEY)) || text("Turn.NotYourTurn");
}

/**
 * The lines describing the action points left: the round's (when the round has several
 * phases, or from the player's tally with Simplified phases) and then the phase's.
 * @param {object} points - From actionPointsLeft.
 * @returns {Array<string>}
 */
function actionPointsLines(points) {
    const budget = points.budget ?? points.free;
    if (points.tally) return [text("Turn.ApRoundTooltip", { free: points.free, budget })];
    const phaseLine = text("Turn.ApTooltip", { free: points.free, budget });
    if (!points.round) return [phaseLine];
    return [text("Turn.ApRoundTooltip", points.round), phaseLine];
}

/**
 * The action points chip: the points left this phase (or this round with Simplified phases),
 * muted at none.
 * @param {object|null} points - From actionPointsLeft.
 * @returns {object|null}
 */
function actionPointsChip(points) {
    if (!points) return null;
    const [title, ...rest] = actionPointsLines(points);
    return {
        text: text("Turn.ApChip", { free: points.free }),
        spent: points.free <= 0,
        tooltip: buildTooltip({ title, note: rest }),
    };
}

/**
 * The initiative chip, shown once the combatant has rolled. Hidden while the dice settle, so
 * it never shows a new roll before the system's own dice animation does.
 * @param {Combatant|null} combatant
 * @param {string} stateId
 * @param {boolean} settling
 * @returns {object|null}
 */
function initiativeChip(combatant, stateId, settling) {
    const shownIn = stateId === TURN_STATE.waiting.id || stateId === TURN_STATE.endTurn.id;
    if (!shownIn || settling || !hasInitiative(combatant)) return null;
    const value = String(combatant.initiative);
    return { text: value, tooltip: buildTooltip({ title: text("Turn.InitiativeChip", { value }) }) };
}

/**
 * The tooltip of each state.
 * @param {object} args
 * @param {string} args.stateId
 * @param {string} args.label
 * @param {Combat|null} args.combat
 * @param {boolean} args.settling
 * @param {object|null} args.points - From actionPointsLeft.
 * @returns {string}
 */
function stateTooltip({ stateId, label, combat, settling, points }) {
    switch (stateId) {
        case TURN_STATE.rest.id:
            return buildTooltip({ title: label, hint: text("Turn.RestHint") });
        case TURN_STATE.restBlocked.id:
            return buildTooltip({ title: label, note: text("Turn.RestBlocked") });
        case TURN_STATE.initiative.id:
            return buildTooltip({ title: label, subtitle: roundLine(combat), hint: text("Turn.InitiativeHint") });
        case TURN_STATE.endTurn.id:
            return buildTooltip({
                title: label,
                subtitle: roundLine(combat),
                note: points ? actionPointsLines(points) : undefined,
                hint: text("Turn.EndTurnHint"),
            });
        default:
            return buildTooltip({ title: label, subtitle: roundLine(combat), note: waitingReason(settling) });
    }
}

/**
 * The turn button's view model for a token.
 * @param {Token} token
 * @param {Combat|null} combat - The combat the user is viewing.
 * @returns {object}
 */
export function buildTurnButton(token, combat) {
    const { state: stateId, combatant, settling } = resolveTurnState(combat, token);
    const state = Object.values(TURN_STATE).find((entry) => entry.id === stateId);
    const label = stateLabel(stateId);
    const isTurn = stateId === TURN_STATE.endTurn.id;
    const points = isTurn ? actionPointsLeft(combat, combatant) : null;
    return {
        state: stateId,
        cssClass: state.cssClass,
        icon: state.icon,
        label,
        actionable: state.actionable,
        tooltip: stateTooltip({ stateId, label, combat, settling, points }),
        initiative: initiativeChip(combatant, stateId, settling),
        actionPoints: actionPointsChip(points),
        turnKey: isTurn ? turnKey(combat) : null,
    };
}
