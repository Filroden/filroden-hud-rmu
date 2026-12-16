/**
 * Skills: reading the actor's skill list and turning every skill the system lets be rolled
 * (trained or not) into a tray tile, grouped by skill category.
 *
 * Skills are keyed, grouped and found again by the system's untranslated identifiers (name,
 * specialisation, category), so nothing changes behaviour when the user's language changes;
 * only the names shown are translated.
 */

import { I18N_PREFIX, ID_SEPARATOR, TILE_KIND } from "../constants.js";
import { buildTooltip, formatBonus, ROW_FORMAT, withLazyDetails } from "../format.js";
import { describeSkill } from "./descriptions.js";
import { compareText, NO_SKILL_CATEGORY, sharedTerm, skillCategoryName, skillLabel, statAbbreviation } from "./names.js";

/**
 * Flattens the actor's skill list into skill entries (objects with a system property). The
 * system nests skills in category groups; the walk does not assume a fixed depth.
 * @param {Actor|null} actor
 * @returns {Array<object>}
 */
export function getActorSkills(actor) {
    const skills = [];
    collectSkills(actor?.system?._skills, skills);
    return skills;
}

/**
 * Adds every skill entry found in a value (an array, an object of groups, or a skill) to a
 * list.
 * @param {*} value
 * @param {Array<object>} skills - The list to add to.
 */
function collectSkills(value, skills) {
    if (!value || typeof value !== "object") return;
    if (Array.isArray(value)) {
        value.forEach((entry) => collectSkills(entry, skills));
        return;
    }
    if (value.system && typeof value.system === "object") {
        skills.push(value);
        return;
    }
    Object.values(value).forEach((entry) => collectSkills(entry, skills));
}

/**
 * A key that identifies a skill on any actor: its untranslated name and specialisation.
 *
 * The system's item id cannot be used, because unspecialised parent skills (for example
 * "Animal Handling" beside "Animal Handling (Horse)") are not items and have none. The key
 * doubles as the tile's id.
 * @param {object} skill - A skill entry.
 * @returns {string}
 */
export function skillKey(skill) {
    const system = skill?.system ?? {};
    return [TILE_KIND.skill, system.name ?? "", system.specialization ?? ""].join(ID_SEPARATOR);
}

/**
 * Finds a skill in the actor's current list by its key.
 * @param {Actor|null} actor
 * @param {string} key - From skillKey.
 * @returns {object|undefined}
 */
export function findSkill(actor, key) {
    return getActorSkills(actor).find((skill) => skillKey(skill) === key);
}

/**
 * Finds a skill by its untranslated name (for example "Body Development"), taking the
 * unspecialised entry.
 * @param {Actor|null} actor
 * @param {string} name
 * @returns {object|undefined}
 */
export function findSkillByName(actor, name) {
    return getActorSkills(actor).find((skill) => skill?.system?.name === name);
}

/**
 * Whether the system lets the skill be rolled. Untrained skills can be rolled; the system
 * disables only a few (for example Combat Styles).
 * @param {object} skill
 * @returns {boolean}
 */
export function isRollable(skill) {
    return skill?.system?._disableSkillRoll !== true;
}

/**
 * Whether the skill has at least one rank from any source.
 * @param {object} skill
 * @returns {boolean}
 */
export function isTrained(skill) {
    return Number(skill?.system?._totalRanks) > 0;
}

/**
 * The rows of a skill's bonus breakdown, in the order the character sheet shows them.
 * @param {object} system - The skill's system data.
 * @returns {Array<{label: string, value: *, format?: string}>}
 */
export function skillTooltipRows(system) {
    return [
        { label: game.i18n.localize(`${I18N_PREFIX}.Term.TotalRanks`), value: system._totalRanks },
        { label: game.i18n.localize(`${I18N_PREFIX}.Term.RankBonus`), value: system._rankBonus, format: ROW_FORMAT.BONUS },
        { label: sharedTerm("RMU.Terms.StatHeader", `${I18N_PREFIX}.Term.Stat`), value: statAbbreviation(system.stat) },
        { label: sharedTerm("RMU.Terms.StatBonus", `${I18N_PREFIX}.Term.StatBonus`), value: system._statBonus, format: ROW_FORMAT.BONUS },
        { label: game.i18n.localize(`${I18N_PREFIX}.Term.ProfessionalBonus`), value: system._professionalBonus, format: ROW_FORMAT.BONUS },
        { label: sharedTerm("RMU.Terms.Knack", `${I18N_PREFIX}.Term.Knack`), value: system._knack, format: ROW_FORMAT.BONUS },
    ];
}

/**
 * The label of a total bonus, as the user reads it.
 * @returns {string}
 */
export function totalBonusTerm() {
    return sharedTerm("RMU.Terms.TotalBonus", `${I18N_PREFIX}.Term.TotalBonus`);
}

/**
 * A skill's detail line: its category and its ranks.
 * @param {object} system - The skill's system data.
 * @param {string} category - The category's display name.
 * @returns {string}
 */
function skillDetail(system, category) {
    const ranks = Number(system._totalRanks) || 0;
    const key = ranks === 1 ? "Detail.SkillRank" : "Detail.SkillRanks";
    return game.i18n.format(`${I18N_PREFIX}.${key}`, { category, ranks });
}

/**
 * Turns one skill into a tile, with its description for the Details panel.
 * @param {object} skill
 * @returns {object}
 */
function toTile(skill) {
    const system = skill.system;
    const name = skillLabel(system);
    const category = skillCategoryName(system);
    const value = formatBonus(system._bonus);
    const tile = {
        id: skillKey(skill),
        kind: TILE_KIND.skill,
        name,
        detail: skillDetail(system, category),
        value,
        valueLabel: totalBonusTerm(),
        off: false,
        unranked: !isTrained(skill),
        tooltip: buildTooltip({
            title: name,
            value,
            subtitle: category,
            rows: skillTooltipRows(system),
            hint: game.i18n.localize(`${I18N_PREFIX}.Tooltip.ClickToRoll`),
        }),
        sort: name,
    };
    return withLazyDetails(tile, () => ({ title: name, subtitle: category, describe: () => describeSkill(skill) }));
}

/**
 * Adds a skill's tile to its category, creating the category on first use.
 * @param {Map<string, object>} categories - Untranslated category to {id, name, tiles}.
 * @param {object} skill
 * @param {object} tile
 */
function addToCategory(categories, skill, tile) {
    const category = skill.system.category || NO_SKILL_CATEGORY;
    if (!categories.has(category)) {
        categories.set(category, { id: category, name: skillCategoryName(skill.system), tiles: [] });
    }
    categories.get(category).tiles.push(tile);
}

/**
 * The actor's rollable skills as tiles, one group per skill category. Categories are sorted by
 * their translated name, and the skills in each by theirs. A category's id is the system's
 * untranslated category, so a chosen category is found again whatever the language.
 * @param {Actor} actor
 * @returns {Array<{id: string, name: string, tiles: Array<object>}>}
 */
export function buildSkillCategories(actor) {
    const categories = new Map();
    const seen = new Set();
    for (const skill of getActorSkills(actor).filter(isRollable)) {
        const tile = toTile(skill);
        // The same name and specialisation twice would give two tiles with one id.
        if (seen.has(tile.id)) continue;
        seen.add(tile.id);
        addToCategory(categories, skill, tile);
    }
    const sorted = [...categories.values()].sort((a, b) => compareText(a.name, b.name));
    sorted.forEach((category) => category.tiles.sort((a, b) => compareText(a.sort, b.sort)));
    return sorted;
}
