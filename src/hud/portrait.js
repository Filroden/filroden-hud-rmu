/**
 * The portrait's view model: the token's image and name, the level badge, the HP and PP bars,
 * the key numbers (DB, BMR, penalty), each with its tooltip, and the row of condition icons.
 *
 * Every value is read from the actor's derived data, so the extended data must have been
 * derived first.
 */

import { CONDITION_DISPLAY, CONDITION_ICONS_PER_ROW, CONDITION_ROWS, I18N_PREFIX } from "../constants.js";
import { buildTooltip, formatBonus } from "../format.js";
import { buildConditionIcons } from "../rmu/effects.js";
import { sharedTerm, skillName } from "../rmu/names.js";
import { movementText } from "../rmu/units.js";

/** The largest share of a bar that can be filled. */
const FULL_BAR_PERCENT = 100;

/**
 * A number from the actor's data, or null when the value is missing or not a number.
 * @param {*} value
 * @returns {number|null}
 */
function numberOrNull(value) {
    if (value === null || value === undefined || value === "") return null;
    const number = Number(value);
    return Number.isFinite(number) ? number : null;
}

/**
 * The share of a bar to fill, from 0 to 100. A value below zero (an unconscious character's
 * hits) shows an empty bar.
 * @param {number|null} value
 * @param {number|null} max
 * @returns {number}
 */
function barPercent(value, max) {
    if (!max || max <= 0 || value === null) return 0;
    return Math.round(Math.min(Math.max(value / max, 0), 1) * FULL_BAR_PERCENT);
}

/**
 * A term the HUD shares with the RMU system, by the system's key and this module's own key.
 * @param {string} systemKey
 * @param {string} moduleTerm - The last part of this module's key (FHUD-RMU.Term.<moduleTerm>).
 * @returns {string}
 */
function term(systemKey, moduleTerm) {
    return sharedTerm(systemKey, `${I18N_PREFIX}.Term.${moduleTerm}`);
}

/**
 * The image to show for the token. A token can use a video, which an image element cannot
 * show; the actor's own image is used then.
 * @param {Token} token
 * @returns {string}
 */
function portraitImage(token) {
    const src = token.document?.texture?.src;
    const isVideo = foundry.helpers?.media?.VideoHelper?.hasVideoExtension?.(src) ?? false;
    return src && !isVideo ? src : (token.actor?.img ?? "");
}

/**
 * The HP bar. Its danger state follows the character sheet: hits at or below the actor's
 * minimum (the point at which the character dies).
 * @param {object} system - The actor's system data.
 * @returns {object}
 */
function hitPointsBar(system) {
    const hp = system?.health?.hp ?? {};
    const value = numberOrNull(hp.value);
    const max = numberOrNull(hp.max);
    const min = numberOrNull(hp.min);
    const label = term("RMU.Terms.HitPointsLabel", "HP");
    return {
        label,
        text: `${value ?? "-"}/${max ?? "-"}`,
        percent: barPercent(value, max),
        danger: value !== null && min !== null && value <= min,
        tooltip: buildTooltip({
            title: game.i18n.localize(`${I18N_PREFIX}.Term.HitPoints`),
            value: `${value ?? "-"} / ${max ?? "-"}`,
        }),
    };
}

/**
 * The PP bar, or null when the actor has no power points. Innate power points, when the actor
 * has any, are listed in its tooltip.
 * @param {object} system - The actor's system data.
 * @returns {object|null}
 */
function powerPointsBar(system) {
    const power = system?.health?.power ?? {};
    const value = numberOrNull(power.value);
    const max = numberOrNull(power.max);
    if (!max || max <= 0) return null;
    const innate = system?.health?.innatePower ?? {};
    const innateMax = numberOrNull(innate.max);
    const innateRow = innateMax > 0
        ? [{ label: term("RMU.Terms.InnatePowerPointsLabel", "InnatePP"), value: `${numberOrNull(innate.value) ?? "-"} / ${innateMax}` }]
        : [];
    return {
        label: term("RMU.Terms.PowerPointsLabel", "PP"),
        text: `${value ?? "-"}/${max}`,
        percent: barPercent(value, max),
        danger: false,
        tooltip: buildTooltip({
            title: game.i18n.localize(`${I18N_PREFIX}.Term.PowerPoints`),
            value: `${value ?? "-"} / ${max}`,
            rows: innateRow,
        }),
    };
}

/**
 * The defensive bonus, for information only.
 * @param {object} system
 * @returns {object|null}
 */
function defensiveBonusStat(system) {
    const total = numberOrNull(system?._dbBlock?.totalDB);
    if (total === null) return null;
    return {
        id: "db",
        label: term("RMU.Terms.DB", "DB"),
        value: String(total),
        tooltip: buildTooltip({ title: game.i18n.localize(`${I18N_PREFIX}.Term.DefensiveBonus`), value: String(total) }),
    };
}

/**
 * The base movement rate in the game's units, after any cap from conditions, for information
 * only. Its tooltip names the movement mode and, when a condition caps the rate, the uncapped
 * base rate.
 * @param {object} system
 * @returns {object|null}
 */
function movementStat(system) {
    const block = system?._movementBlock;
    const capped = movementText(block?.cappedBmr);
    if (!capped) return null;
    const base = movementText(block?.baseBmr);
    const rows = [{ label: game.i18n.localize(`${I18N_PREFIX}.Term.MovementMode`), value: block?.selected ? skillName(block.selected) : "" }];
    if (base && Number(block.baseBmr) !== Number(block.cappedBmr)) {
        rows.push({ label: game.i18n.localize(`${I18N_PREFIX}.Term.BaseBmr`), value: base });
    }
    return {
        id: "bmr",
        label: term("RMU.Terms.BaseMovementRateLabel", "BMR"),
        value: capped,
        tooltip: buildTooltip({ title: game.i18n.localize(`${I18N_PREFIX}.Term.BaseMovementRate`), value: capped, rows }),
    };
}

/**
 * The injury penalty, which applies to every roll, with its parts in the tooltip and the
 * manoeuvre penalty total on a line of its own (that one applies to manoeuvres only, so it is
 * not added in).
 * @param {object} system
 * @returns {object|null}
 */
function penaltyStat(system) {
    const block = system?._injuryBlock;
    const total = numberOrNull(block?.conditionInjuryTotal);
    if (total === null) return null;
    const value = formatBonus(total);
    const maneuver = numberOrNull(block.conditionManeuverTotal);
    const maneuverNote = maneuver === null
        ? undefined
        : `${term("RMU.Conditions.ManeuverPenalties", "ManeuverPenalty")}: ${formatBonus(maneuver)}`;
    return {
        id: "penalty",
        label: game.i18n.localize(`${I18N_PREFIX}.Term.PenaltyShort`),
        value,
        danger: total < 0,
        tooltip: buildTooltip({
            title: term("RMU.Conditions.InjuryPenalties", "InjuryPenalty"),
            value,
            rows: [
                { label: term("RMU.Conditions.Criticals", "Criticals"), value: formatBonus(block.baseInjuryPenalty) },
                { label: term("RMU.Conditions.Fatigue", "Fatigue"), value: formatBonus(block.fatiguePenalty) },
                { label: term("RMU.Conditions.HitLoss", "HitLoss"), value: formatBonus(block.hitLossPenalty) },
                { label: term("RMU.Conditions.Stun", "Stun"), value: formatBonus(block.stunPenalty) },
            ],
            note: maneuverNote,
        }),
    };
}

/**
 * The condition icons row, at most CONDITION_ROWS rows. When there are more icons than fit,
 * the last place shows "+N" instead, with the names of the icons it stands for in its tooltip.
 * @param {Array<object>} icons - From buildConditionIcons, in order.
 * @returns {{icons: Array<object>, overflow: {text: string, tooltip: string}|null}|null} Null
 *   when there is nothing to show, so the row is not drawn.
 */
export function conditionRow(icons) {
    if (!icons.length) return null;
    const limit = CONDITION_ICONS_PER_ROW * CONDITION_ROWS;
    if (icons.length <= limit) return { icons, overflow: null };
    const shown = icons.slice(0, limit - 1);
    const rest = icons.slice(limit - 1);
    return {
        icons: shown,
        overflow: {
            text: `+${rest.length}`,
            tooltip: buildTooltip({
                title: game.i18n.format(`${I18N_PREFIX}.Condition.More`, { count: rest.length }),
                note: rest.map((icon) => icon.name).join(", "),
                hint: game.i18n.localize(`${I18N_PREFIX}.Tooltip.OpenConditions`),
            }),
        },
    };
}

/**
 * The portrait's view model for a token.
 * @param {Token} token
 * @param {string} [conditionDisplay] - Which effects the condition icons show (a
 *   CONDITION_DISPLAY value).
 * @returns {object}
 */
export function buildPortrait(token, conditionDisplay = CONDITION_DISPLAY.token) {
    const actor = token.actor;
    const system = actor?.system ?? {};
    const name = token.document?.name || actor?.name || "";
    const level = numberOrNull(system.experience?.level);
    const stats = [defensiveBonusStat(system), movementStat(system), penaltyStat(system)].filter(Boolean);
    const conditions = conditionRow(buildConditionIcons(actor, conditionDisplay));
    return {
        name,
        img: portraitImage(token),
        imageTooltip: buildTooltip({ title: name, hint: game.i18n.localize(`${I18N_PREFIX}.Tooltip.OpenSheet`) }),
        level,
        levelTooltip: level === null ? "" : buildTooltip({ title: game.i18n.format(`${I18N_PREFIX}.Portrait.Level`, { level }) }),
        hp: hitPointsBar(system),
        pp: powerPointsBar(system),
        stats,
        conditions,
        showStats: Boolean(stats.length || conditions),
    };
}
