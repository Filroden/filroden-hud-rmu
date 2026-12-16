/**
 * The actor's conditions and effects as the portrait's condition icons: one icon per effect
 * name, with the effect's own image, a count where one matters (stun rounds, bleeding hits a
 * round, staggered count), the danger tint for combat conditions, and a tooltip saying what
 * the effect is, how strong it is, how long it lasts and where it came from.
 *
 * Which effects become icons depends on the Condition icons setting (CONDITION_DISPLAY):
 *   token: the effects Foundry draws on the token, so the HUD agrees with the canvas. From
 *     v14 Foundry draws the actor's appliedEffects (which the RMU system keeps to one per name,
 *     hiding owner-only effects from other users) that pass each effect's Show Icon choice,
 *     not temporaryEffects: the system's own conditions are not temporary in Foundry's sense
 *     but are always shown, and an effect with a duration can be set never to show;
 *   all: every active effect that applies to the actor (the system leaves out effects of
 *     items that are not equipped), as on the sheet's Conditions tab, wounds aside;
 *   combat: the combat conditions among those.
 *
 * Counts come from the actor's injury block (_injuryBlock), which the system derives and
 * which sums the conditions the same way the sheet shows them.
 */

import { COMBAT_CONDITION, CONDITION_DISPLAY, I18N_PREFIX, WOUND_EFFECT_NAME } from "../constants.js";
import { buildTooltip, formatBonus } from "../format.js";
import { compareText, effectName, sharedTerm, spellListLabel, systemText } from "./names.js";

/** The stun severities the injury block counts rounds for, worst first, as penalties. */
const STUN_SEVERITIES = Object.freeze([
    { penalty: -75, key: "stun75Rds" },
    { penalty: -50, key: "stun50Rds" },
    { penalty: -25, key: "stun25Rds" },
]);

/** The kinds of effect that carry a count on their icon. */
const COUNTED_KIND = Object.freeze({ stun: "stun", bleed: "bleed", staggered: "staggered" });

/** The system's untranslated name of a bleeding wound. */
const BLEED_EFFECT_NAME = "Bleed";

/**
 * Foundry's Show Icon choices for an effect (CONST.ACTIVE_EFFECT_SHOW_ICON), repeated here so
 * the values read plainly where they are compared.
 */
const SHOW_ICON = Object.freeze({ never: 0, conditional: 1, always: 2 });

/** The system's effect type for a plain modifier (a bonus from an aura, a spell or an item). */
const MODIFIER_TYPE = "modifier";

/** Matches an HTML tag, to reduce a Handlebars helper's output to plain text. */
const HTML_TAG = /<[^>]*>/g;

/**
 * A number from the actor's data, or 0.
 * @param {*} value
 * @returns {number}
 */
function numberOrZero(value) {
    const number = Number(value);
    return Number.isFinite(number) ? number : 0;
}

/**
 * The effect's system type ("stun", "injury"), which the RMU system keeps on the effect's
 * system data and, for its own conditions, as the document type too. Modifiers leave the
 * system data's type blank, so a blank falls back to the document type.
 * @param {object} effect
 * @returns {string}
 */
function effectType(effect) {
    return effect?.system?.type || effect?.type || "";
}

/**
 * Whether an effect is one of the RMU combat conditions.
 * @param {object} effect
 * @returns {boolean}
 */
export function isCombatCondition(effect) {
    return COMBAT_CONDITION.types.has(effectType(effect)) || COMBAT_CONDITION.names.has(effect?.name);
}

/**
 * Whether an effect is in force: not disabled and not suppressed (Foundry's active).
 * @param {object} effect
 * @returns {boolean}
 */
function isActive(effect) {
    return effect?.active !== false && effect?.disabled !== true;
}

/**
 * The effects that apply to the actor and are in force. The RMU system's allApplicableEffects
 * already leaves out the effects of items that are not equipped.
 * @param {Actor} actor
 * @returns {Array<object>}
 */
function applicableEffects(actor) {
    const effects = typeof actor?.allApplicableEffects === "function" ? actor.allApplicableEffects() : (actor?.effects ?? []);
    return Array.from(effects).filter(isActive);
}

/**
 * Whether an effect's Show Icon choice puts it on the token: always, never, or only while the
 * effect is temporary (has a duration or a status).
 * @param {object} effect
 * @returns {boolean}
 */
function showsOnToken(effect) {
    const showIcon = effect?.showIcon ?? SHOW_ICON.conditional;
    if (showIcon === SHOW_ICON.always) return true;
    return showIcon === SHOW_ICON.conditional && effect.isTemporary === true;
}

/**
 * The effects Foundry draws on the actor's tokens: the applied effects (one per name, owner-only
 * effects only for owners, as the RMU system filters them) whose Show Icon choice allows it.
 * @param {Actor} actor
 * @returns {Array<object>}
 */
function tokenEffects(actor) {
    const applied = actor?.appliedEffects ?? applicableEffects(actor);
    return Array.from(applied).filter(showsOnToken);
}

/**
 * The effects shown for a Condition icons choice.
 * @param {Actor} actor
 * @param {string} display - A CONDITION_DISPLAY value.
 * @returns {Array<object>}
 */
function effectsFor(actor, display) {
    if (display === CONDITION_DISPLAY.token) return tokenEffects(actor);
    const sheetEffects = applicableEffects(actor).filter((effect) => effect.name !== WOUND_EFFECT_NAME);
    return display === CONDITION_DISPLAY.combat ? sheetEffects.filter(isCombatCondition) : sheetEffects;
}

/**
 * Whether an effect is a plain modifier. The system names every modifier "Modifier" and keeps
 * what it is (Aura, Blur) as its source, so the source is the useful name.
 * @param {object} effect
 * @returns {boolean}
 */
function isModifier(effect) {
    return effectType(effect) === MODIFIER_TYPE && typeof effect.system?.source === "string" && effect.system.source !== "";
}

/**
 * The name an icon shows: a modifier's source, otherwise the effect's own name in the current
 * language.
 * @param {object} effect
 * @returns {string}
 */
function displayName(effect) {
    return isModifier(effect) ? effect.system.source : effectName(effect);
}

/**
 * The key that decides which effects share an icon. Effects of one name share (two bleeding
 * wounds make one Bleed icon); modifiers share only with the same source from the same item,
 * because every modifier has the same name and merging them would hide different bonuses.
 * @param {object} effect
 * @returns {string}
 */
function groupKey(effect) {
    if (isModifier(effect)) return `${MODIFIER_TYPE}:${effect.system.source}:${effect.parent?.id ?? ""}`;
    return effect.name ?? effect.id;
}

/**
 * The effects grouped by groupKey, in their first-seen order, so several effects of one name
 * make one icon.
 * @param {Array<object>} effects
 * @returns {Array<Array<object>>}
 */
function groupByName(effects) {
    const groups = new Map();
    for (const effect of effects) {
        const key = groupKey(effect);
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key).push(effect);
    }
    return [...groups.values()];
}

/**
 * Which counted kind an effect is, if any.
 * @param {object} effect
 * @returns {string|null}
 */
function countedKind(effect) {
    if (effect.name === BLEED_EFFECT_NAME) return COUNTED_KIND.bleed;
    const type = effectType(effect);
    return Object.values(COUNTED_KIND).includes(type) ? type : null;
}

/**
 * The rounds of stun left at each severity, from the injury block (which knows which rounds
 * belong to which severity).
 * @param {object} block - The actor's _injuryBlock.
 * @returns {Array<{penalty: number, rounds: number}>}
 */
function stunRounds(block) {
    return STUN_SEVERITIES.map((severity) => ({ penalty: severity.penalty, rounds: numberOrZero(block?.[severity.key]) }));
}

/**
 * The stun icon's count and rows: rounds left in all, with a row for each severity. When the
 * injury block has not counted the stun yet, the effect's own rounds give the total.
 * @param {object} block
 * @param {object} effect - The stun effect.
 * @returns {{count: number|null, rows: Array<object>}}
 */
function stunCount(block, effect) {
    const severities = stunRounds(block).filter((entry) => entry.rounds > 0);
    const rows = severities.map((entry) => ({
        label: game.i18n.format(`${I18N_PREFIX}.Condition.StunAt`, { penalty: entry.penalty }),
        value: game.i18n.format(`${I18N_PREFIX}.Condition.Rounds`, { rounds: entry.rounds }),
    }));
    const fromBlock = severities.reduce((sum, entry) => sum + entry.rounds, 0);
    const own = (effect?.system?.rounds ?? []).reduce((sum, rounds) => sum + numberOrZero(rounds), 0);
    return { count: fromBlock || own || null, rows };
}

/**
 * Hits lost to bleeding each round: the injury block's total, or the sum of the actor's bleeding
 * wounds when the block has none (the token's list keeps one bleed per name, so the sum is
 * taken over every applicable bleed, not just the one shown).
 * @param {Actor} actor
 * @param {object} block
 * @returns {number}
 */
function bleedingHits(actor, block) {
    const total = numberOrZero(block?.bleedingTotal);
    if (total > 0) return total;
    return applicableEffects(actor)
        .filter((effect) => effect.name === BLEED_EFFECT_NAME)
        .reduce((sum, effect) => sum + numberOrZero(effect.system?.value), 0);
}

/**
 * The number on a counted icon and its tooltip rows.
 * @param {string|null} kind
 * @param {object} args
 * @param {Actor} args.actor
 * @param {object} args.block - The actor's _injuryBlock.
 * @param {Array<object>} args.group - The effects of one name.
 * @returns {{count: number|null, rows: Array<object>}}
 */
function countFor(kind, { actor, block, group }) {
    if (kind === COUNTED_KIND.stun) return stunCount(block, group[0]);
    if (kind === COUNTED_KIND.bleed) {
        const hits = bleedingHits(actor, block);
        return { count: hits || null, rows: [{ label: game.i18n.localize(`${I18N_PREFIX}.Condition.BleedHits`), value: hits || null }] };
    }
    if (kind === COUNTED_KIND.staggered) {
        const count = numberOrZero(block?.staggerCount) || group.length;
        return { count, rows: [] };
    }
    return { count: null, rows: [] };
}

/**
 * The effect's bonus or penalty and what it applies to ("+10 DB"), as the sheet's Effects
 * table shows it.
 * @param {object} effect
 * @returns {string}
 */
function bonusText(effect) {
    const system = effect.system ?? {};
    const bonus = system.summary?.bonus ?? system.penalty;
    if (bonus === null || bonus === undefined || bonus === "") return "";
    const target = system.summary?.sub1Label;
    const appliesTo = target ? systemText(target) || String(target) : "";
    return [formatBonus(bonus), appliesTo].filter(Boolean).join(" ");
}

/**
 * The time the effect has left, as the sheet shows it: the system's durationRemaining
 * Handlebars helper (reduced to plain text), or Foundry's own duration label while the effect
 * has time left.
 * @param {object} effect
 * @returns {string}
 */
export function durationText(effect) {
    const helper = globalThis.Handlebars?.helpers?.durationRemaining;
    if (typeof helper === "function") {
        try {
            const shown = String(helper(effect) ?? "").replaceAll(HTML_TAG, "").trim();
            if (shown) return shown;
        } catch {
            // The helper may expect Handlebars' own call options; Foundry's label is used then.
        }
    }
    const remaining = Number(effect.duration?.remaining);
    return Number.isFinite(remaining) && remaining > 0 ? (effect.duration?.label ?? "") : "";
}

/**
 * Where the effect came from: its named source, the spell list of the spell that made it, the
 * item that carries it, or the system's source note.
 * @param {object} effect
 * @returns {string}
 */
function sourceText(effect) {
    const system = effect.system ?? {};
    if (system.sourceName) return String(system.sourceName);
    if (system.spellList) return spellListLabel(String(system.spellList));
    if (effect.parent?.documentName === "Item") return effect.parent.name ?? "";
    return typeof system.source === "string" ? system.source : "";
}

/**
 * The effect's source for the tooltip, left out when it only repeats the icon's name (a
 * modifier named after its source).
 * @param {object} effect
 * @param {string} name - The icon's name.
 * @returns {string}
 */
function sourceOrBlank(effect, name) {
    const source = sourceText(effect);
    return source === name ? "" : source;
}

/**
 * One icon for the effects of one name.
 * @param {Actor} actor
 * @param {Array<object>} group
 * @returns {object}
 */
function conditionIcon(actor, group) {
    const effect = group[0];
    const name = displayName(effect);
    const block = actor?.system?._injuryBlock ?? {};
    const { count, rows } = countFor(countedKind(effect), { actor, block, group });
    const danger = group.some(isCombatCondition);
    return {
        id: effect.id ?? name,
        name,
        img: effect.img || effect.icon || "",
        count,
        danger,
        tooltip: buildTooltip({
            title: name,
            value: count === null ? undefined : String(count),
            rows: [
                { label: sharedTerm("RMU.Terms.BonusLabel", `${I18N_PREFIX}.Term.Bonus`), value: bonusText(effect) },
                ...rows,
                { label: sharedTerm("RMU.Terms.DurationHeader", `${I18N_PREFIX}.Term.Duration`), value: durationText(effect) },
                { label: game.i18n.localize(`${I18N_PREFIX}.Term.Source`), value: sourceOrBlank(effect, name) },
            ],
            hint: game.i18n.localize(`${I18N_PREFIX}.Tooltip.OpenConditions`),
        }),
    };
}

/**
 * Orders icons: combat conditions first, then by name.
 * @param {object} a
 * @param {object} b
 * @returns {number}
 */
function compareIcons(a, b) {
    return Number(b.danger) - Number(a.danger) || compareText(a.name, b.name);
}

/**
 * The actor's condition icons for a Condition icons choice, combat conditions first.
 * @param {Actor} actor
 * @param {string} display - A CONDITION_DISPLAY value.
 * @returns {Array<{id: string, name: string, img: string, count: number|null, danger: boolean, tooltip: string}>}
 */
export function buildConditionIcons(actor, display) {
    return groupByName(effectsFor(actor, display).filter(isActive))
        .map((group) => conditionIcon(actor, group))
        .sort(compareIcons);
}
