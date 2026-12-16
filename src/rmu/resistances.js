/**
 * Resistance rolls and Endurance checks: reading them from the actor and turning each into a
 * tile of the Misc tray.
 */

import { ENDURANCE_CHECKS, I18N_PREFIX, ID_SEPARATOR, MISC_SECTION, TILE_KIND } from "../constants.js";
import { buildTooltip, formatBonus, ROW_FORMAT, withNoDescription } from "../format.js";
import { resistanceName, sharedTerm, skillName, statAbbreviation } from "./names.js";
import { findSkillByName, skillTooltipRows, totalBonusTerm } from "./skills.js";

/**
 * Turns a list-like value into an array. The system has held the resistances as a plain
 * array, but live data can expose them through a getter or a collection, so Maps (their
 * values) and other iterables are accepted too, as is a plain object keyed by resistance whose
 * entries look like resistances (they have a name or a value).
 * @param {*} value
 * @returns {Array<object>}
 */
function toList(value) {
    if (!value || typeof value !== "object") return [];
    if (Array.isArray(value)) return value;
    if (value instanceof Map) return [...value.values()];
    if (typeof value[Symbol.iterator] === "function") return Array.from(value);
    return Object.values(value).filter((entry) => entry && typeof entry === "object" && (entry.name || entry.value));
}

/**
 * The actor's resistances (Channeling, Essence, Mentalism, Physical, Fear and any others the
 * system adds). Each has name (the untranslated identifier the roll needs), label (a language
 * key), statShortName, the bonus breakdown and total.
 *
 * The resistance block's resistances property is a getter that calculates the list, and
 * _resistances is its internal store, which can be empty or out of date until the getter has
 * run. The getter is therefore read first, and the store only as a fallback.
 * @param {Actor|null} actor
 * @returns {Array<object>}
 */
export function getActorResistances(actor) {
    const system = actor?.system;
    const block = system?._resistanceBlock;
    const candidates = [block?.resistances, block?._resistances, system?.resistances, system?._resistances];
    for (const candidate of candidates) {
        const list = toList(candidate);
        if (list.length) return list;
    }
    return [];
}

/**
 * The label of a resistance's total, as the user reads it.
 * @returns {string}
 */
function totalTerm() {
    return sharedTerm("RMU.Terms.Total", `${I18N_PREFIX}.Term.Total`);
}

/**
 * The tooltip of a resistance roll.
 * @param {object} resistance
 * @param {string} name
 * @returns {string}
 */
function resistanceTooltip(resistance, name) {
    const { BONUS } = ROW_FORMAT;
    const label = (key) => game.i18n.localize(`${I18N_PREFIX}.Term.${key}`);
    return buildTooltip({
        title: name,
        value: formatBonus(resistance.total),
        subtitle: statAbbreviation(resistance.statShortName),
        rows: [
            { label: sharedTerm("RMU.Terms.StatBonus", `${I18N_PREFIX}.Term.StatBonus`), value: resistance.statBonus, format: BONUS },
            { label: label("LevelBonus"), value: resistance.levelBonus, format: BONUS },
            { label: label("RacialBonus"), value: resistance.racialBonus, format: BONUS },
            { label: label("SpecialBonus"), value: resistance.specialBonus, format: BONUS },
            { label: label("ArmorBonus"), value: resistance.armorBonus, format: BONUS },
            { label: label("HelmetBonus"), value: resistance.helmetBonus, format: BONUS },
            { label: label("SameRealmBonus"), value: resistance.sameRealmBonus, format: BONUS },
        ],
        hint: game.i18n.localize(`${I18N_PREFIX}.Tooltip.ClickToRoll`),
    });
}

/**
 * The actor's resistance rolls as tiles, in the system's order. The system has no description of
 * a resistance, so the Details panel shows only its name.
 * @param {Actor} actor
 * @returns {Array<object>}
 */
function buildResistanceTiles(actor) {
    return getActorResistances(actor)
        .filter((resistance) => resistance?.name)
        .map((resistance, index) => {
            const name = resistanceName(resistance) || resistance.name;
            const tile = {
                id: [TILE_KIND.resistance, resistance.name].join(ID_SEPARATOR),
                kind: TILE_KIND.resistance,
                name,
                detail: statAbbreviation(resistance.statShortName),
                value: formatBonus(resistance.total),
                valueLabel: totalTerm(),
                off: false,
                unranked: false,
                tooltip: resistanceTooltip(resistance, name),
                rollName: resistance.name,
                sort: index,
            };
            return withNoDescription(tile, name, tile.detail);
        });
}

/**
 * An Endurance check's bonus as the character sheet shows it: the skill's bonus plus the
 * racial modifier, which the system keeps in the actor's injury block. The skill's own bonus
 * and the racial part are returned too, for the tooltip and the detail line.
 * @param {Actor} actor
 * @param {object} check - An entry of ENDURANCE_CHECKS.
 * @param {object|undefined} skill - The check's underlying skill.
 * @returns {{total: number|undefined, skillBonus: number|undefined, racial: number|undefined}}
 */
export function enduranceValues(actor, check, skill) {
    const block = actor?.system?._injuryBlock?.[check.injuryKey];
    const skillBonus = skill?.system?._bonus ?? block?._bonus;
    const total = block?._bonusWithRacial ?? skillBonus;
    const racial = Number.isFinite(total) && Number.isFinite(skillBonus) ? total - skillBonus : undefined;
    return { total, skillBonus, racial };
}

/**
 * The tooltip of an Endurance check: the skill's breakdown, then the skill bonus and racial
 * modifier when there is one, so it adds up to the sheet's value.
 * @param {object} skill
 * @param {string} name
 * @param {{total: *, skillBonus: *, racial: *}} values
 * @returns {string}
 */
function enduranceTooltip(skill, name, values) {
    const { BONUS } = ROW_FORMAT;
    const rows = skill ? skillTooltipRows(skill.system) : [];
    if (values.racial) {
        rows.push(
            { label: game.i18n.localize(`${I18N_PREFIX}.Term.SkillBonus`), value: values.skillBonus, format: BONUS },
            { label: game.i18n.localize(`${I18N_PREFIX}.Term.RacialBonus`), value: values.racial, format: BONUS },
        );
    }
    return buildTooltip({
        title: name,
        value: formatBonus(values.total),
        subtitle: skillName(skill?.system?.name),
        rows,
        hint: game.i18n.localize(`${I18N_PREFIX}.Tooltip.ClickToRoll`),
    });
}

/**
 * An Endurance check's detail line: the skill and its bonus, and the racial part when there is
 * one ("Body Development +30, racial +8").
 * @param {object} skill
 * @param {{skillBonus: *, racial: *}} values
 * @returns {string}
 */
function enduranceDetail(skill, values) {
    const skillPart = `${skillName(skill.system.name)} ${formatBonus(values.skillBonus)}`.trim();
    if (!values.racial) return skillPart;
    return game.i18n.format(`${I18N_PREFIX}.Detail.WithRacial`, { skill: skillPart, racial: formatBonus(values.racial) });
}

/**
 * The actor's Endurance checks (Physical and Mental) as tiles. A check whose skill the actor
 * does not have is left out. The system has no description of a check, so the Details panel
 * shows only its name.
 * @param {Actor} actor
 * @returns {Array<object>}
 */
function buildEnduranceTiles(actor) {
    const tiles = [];
    for (const [index, check] of ENDURANCE_CHECKS.entries()) {
        const skill = findSkillByName(actor, check.skillName);
        if (!skill) continue;
        const name = sharedTerm(check.systemKey, check.nameKey);
        const values = enduranceValues(actor, check, skill);
        const tile = {
            id: [TILE_KIND.endurance, check.id].join(ID_SEPARATOR),
            kind: TILE_KIND.endurance,
            name,
            detail: enduranceDetail(skill, values),
            value: formatBonus(values.total),
            valueLabel: totalBonusTerm(),
            off: false,
            unranked: false,
            tooltip: enduranceTooltip(skill, name, values),
            checkId: check.id,
            sort: index,
        };
        tiles.push(withNoDescription(tile, name, skillName(skill.system.name)));
    }
    return tiles;
}

/**
 * A Misc section's name: the system's term, or the module's when the system has none.
 * @param {{nameKey: string, systemKey: string}} section - From MISC_SECTION.
 * @returns {string}
 */
function sectionName(section) {
    return sharedTerm(section.systemKey, section.nameKey);
}

/**
 * The Misc tray's sections: resistance rolls, then Endurance checks. Both sections are
 * returned, empty or not.
 * @param {Actor} actor
 * @returns {Array<{id: string, name: string, tiles: Array<object>}>}
 */
export function buildMiscSections(actor) {
    return [
        { id: MISC_SECTION.resistances.id, name: sectionName(MISC_SECTION.resistances), tiles: buildResistanceTiles(actor) },
        { id: MISC_SECTION.endurance.id, name: sectionName(MISC_SECTION.endurance), tiles: buildEnduranceTiles(actor) },
    ];
}
