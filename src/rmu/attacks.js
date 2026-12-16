/**
 * Attacks: reading the actor's attack list and turning each attack into a tray tile.
 *
 * The list is the system's derived system._attacks. Sections come from the system's own flags
 * (isShield, type, isRanged, isThrown) rather than from skill or weapon names, which change with
 * the user's language.
 */

import { ATTACK_SECTION, I18N_PREFIX, ID_SEPARATOR, TILE_KIND } from "../constants.js";
import { buildTooltip, formatBonus, ROW_FORMAT, withLazyDetails } from "../format.js";
import { describeAttackItem } from "./descriptions.js";
import { getActorItem } from "./items.js";
import { attackTableName, compareText, sharedTerm, skillName, specializationName } from "./names.js";
import { distanceText } from "./units.js";

/** Attack types the system uses for attacks made without a weapon. */
const NATURAL_ATTACK_TYPES = Object.freeze(new Set(["unarmed", "natural"]));

/** Separator between the parts of a tile's detail line. */
const DETAIL_SEPARATOR = ", ";

/**
 * The attacks in an actor's derived data.
 * @param {Actor|null} actor
 * @returns {Array<object>}
 */
export function getActorAttacks(actor) {
    const list = actor?.system?._attacks;
    return Array.isArray(list) ? list : [];
}

/**
 * The item an attack belongs to.
 * @param {object} attack
 * @returns {string|undefined}
 */
export function attackItemId(attack) {
    return attack?.itemId ?? attack?._id ?? attack?.id;
}

/**
 * A key that identifies one attack across rebuilds of the attack list.
 *
 * The system rebuilds the list when equipment changes, and an attack's index (attackId) can
 * shift, so the key also holds what makes this use of the weapon distinct: handedness, attack
 * table, specialisation, and whether it is ranged. The key doubles as the tile's id, so a click
 * finds the same attack again after the list was rebuilt.
 * @param {object} attack
 * @returns {string}
 */
export function attackKey(attack) {
    return [
        TILE_KIND.attack,
        attackItemId(attack),
        attack?.attackId,
        attack?.handed,
        attack?.chart?.name,
        attack?.specialization,
        attack?.isRanged === true,
    ].join(ID_SEPARATOR);
}

/**
 * Finds an attack in the actor's current list by its key.
 * @param {Actor|null} actor
 * @param {string} key - From attackKey.
 * @returns {object|undefined}
 */
export function findAttack(actor, key) {
    return getActorAttacks(actor).find((attack) => attackKey(attack) === key);
}

/**
 * Whether an attack's weapon is equipped. The system reports isEquipped; readyState is the
 * older name for the same flag.
 * @param {object|undefined} attack
 * @returns {boolean}
 */
export function isAttackEquipped(attack) {
    return Boolean(attack?.isEquipped ?? attack?.readyState ?? false);
}

/**
 * An attack's section: "shield", "natural", "ranged" or "melee".
 * @param {object} attack
 * @returns {string}
 */
export function attackCategory(attack) {
    if (attack?.isShield === true) return ATTACK_SECTION.shield.id;
    if (NATURAL_ATTACK_TYPES.has(attack?.type) || attack?.isNatural === true) return ATTACK_SECTION.natural.id;
    if (attack?.isRanged === true || attack?.isThrown === true) return ATTACK_SECTION.ranged.id;
    return ATTACK_SECTION.melee.id;
}

/**
 * An attack's name as the user reads it.
 * @param {object} attack
 * @returns {string}
 */
export function attackName(attack) {
    return attack?.attackName ?? attack?.name ?? game.i18n.localize(`${I18N_PREFIX}.Fallback.Attack`);
}

/**
 * The names that more than one attack in the list share. A weapon used one-handed and
 * two-handed gives two attacks of the same name; those get their handedness added.
 * @param {Array<object>} attacks
 * @returns {Set<string>}
 */
function sharedNames(attacks) {
    const seen = new Set();
    const shared = new Set();
    for (const attack of attacks) {
        const name = attackName(attack);
        if (seen.has(name)) shared.add(name);
        seen.add(name);
    }
    return shared;
}

/**
 * Whether an attack is made at range (fired or thrown).
 * @param {object} attack
 * @returns {boolean}
 */
function isRangedAttack(attack) {
    return attack?.isRanged === true || attack?.isThrown === true;
}

/**
 * The reach of a melee attack, or "" when the system gives none.
 * @param {object} attack
 * @returns {string}
 */
function meleeReach(attack) {
    const feet = Number(attack?.meleeRange);
    return Number.isFinite(feet) && feet > 0 ? distanceText(feet) : "";
}

/**
 * The short range of a ranged attack, as the system formats it (with the actor's modifiers and
 * the game's units), or "" when it gives none.
 * @param {object} attack
 * @returns {string}
 */
function shortRange(attack) {
    return attack?.usage?.range?._shortRange ?? "";
}

/**
 * An attack's distance: its short range when it is ranged or thrown, its reach otherwise.
 * @param {object} attack
 * @returns {string}
 */
function attackDistance(attack) {
    return isRangedAttack(attack) ? shortRange(attack) : meleeReach(attack);
}

/**
 * The distance row of an attack's tooltip.
 * @param {object} attack
 * @returns {{label: string, value: string}}
 */
function distanceRow(attack) {
    const term = isRangedAttack(attack) ? "ShortRange" : "Reach";
    return { label: game.i18n.localize(`${I18N_PREFIX}.Term.${term}`), value: attackDistance(attack) };
}

/**
 * The label of an attack's total offensive bonus, as the user reads it.
 * @returns {string}
 */
function totalObTerm() {
    return sharedTerm("RMU.Terms.ArmsTotalOBHeader", `${I18N_PREFIX}.Term.TotalOB`);
}

/**
 * The tooltip of an attack: its name and total OB, then the combat facts.
 * @param {object} attack
 * @param {string} name - The name shown on the tile.
 * @param {boolean} equipped
 * @param {boolean} hasItem - Whether the attack is made with one of the actor's items, which
 *   gives the tile a right-click menu.
 * @returns {string}
 */
function attackTooltip(attack, name, equipped, hasItem) {
    return buildTooltip({
        title: name,
        value: formatBonus(attack.totalBonus),
        subtitle: skillName(attack.skill?.name ?? attack.skillName),
        rows: [
            { label: sharedTerm("RMU.Terms.Specialization", `${I18N_PREFIX}.Term.Specialization`), value: specializationName(attack.specialization) },
            { label: sharedTerm("RMU.Terms.Chart", `${I18N_PREFIX}.Term.Chart`), value: attackTableName(attack.chart?.name) },
            { label: game.i18n.localize(`${I18N_PREFIX}.Term.Handed`), value: attack.handed },
            { label: sharedTerm("RMU.Terms.Size", `${I18N_PREFIX}.Term.Size`), value: attack.usage?.size, format: ROW_FORMAT.BONUS },
            distanceRow(attack),
            { label: sharedTerm("RMU.Terms.FumbleLabel", `${I18N_PREFIX}.Term.Fumble`), value: attack.fumble },
            { label: sharedTerm("RMU.Terms.RanksHeader", `${I18N_PREFIX}.Term.Ranks`), value: attack.skill?.ranks },
            { label: game.i18n.localize(`${I18N_PREFIX}.Term.ItemBonus`), value: attack.itemBonus, format: ROW_FORMAT.BONUS },
        ],
        note: equipped ? undefined : game.i18n.localize(`${I18N_PREFIX}.Tooltip.NotEquipped`),
        hint: game.i18n.localize(`${I18N_PREFIX}.Tooltip.${hasItem ? "ClickToRollOrMenu" : "ClickToRoll"}`),
    });
}

/**
 * An attack's detail line: handedness, attack table, and reach or short range.
 * @param {object} attack
 * @returns {string}
 */
function attackDetail(attack) {
    return [attack.handed, attackTableName(attack.chart?.name), attackDistance(attack)].filter(Boolean).join(DETAIL_SEPARATOR);
}

/**
 * Turns one attack into a tile. An attack made with one of the actor's items carries the item's
 * id, so the tile can offer to equip, unequip or open it. Its description for the Details panel
 * is its weapon's notes, or for an attack made without a weapon (whose item is the Unarmed
 * skill) that skill's description.
 * @param {object} attack
 * @param {Set<string>} duplicateNames - Names shared by more than one attack.
 * @param {Actor} actor
 * @returns {object}
 */
function toTile(attack, duplicateNames, actor) {
    const baseName = attackName(attack);
    const name = duplicateNames.has(baseName) && attack.handed ? `${baseName} (${attack.handed})` : baseName;
    const equipped = isAttackEquipped(attack);
    const item = getActorItem(actor, attackItemId(attack));
    const itemId = item ? attackItemId(attack) : null;
    const tile = {
        id: attackKey(attack),
        kind: TILE_KIND.attack,
        name,
        detail: attackDetail(attack),
        value: formatBonus(attack.totalBonus),
        valueLabel: totalObTerm(),
        off: !equipped,
        unranked: false,
        tooltip: attackTooltip(attack, name, equipped, Boolean(itemId)),
        itemId,
        sort: name,
    };
    return withLazyDetails(tile, () => ({
        title: name,
        subtitle: skillName(attack.skill?.name ?? attack.skillName),
        describe: () => describeAttackItem(item),
    }));
}

/**
 * The actor's attacks as tiles, one section per attack category in ATTACK_SECTION's order, each
 * sorted by name. Every section is returned, empty or not.
 * @param {Actor} actor
 * @returns {Array<{id: string, name: string, tiles: Array<object>}>}
 */
export function buildAttackSections(actor) {
    const attacks = getActorAttacks(actor);
    const duplicateNames = sharedNames(attacks);
    const sections = Object.values(ATTACK_SECTION).map((section) => ({ id: section.id, name: game.i18n.localize(section.nameKey), tiles: [] }));
    const byId = new Map(sections.map((section) => [section.id, section]));
    for (const attack of attacks) byId.get(attackCategory(attack)).tiles.push(toTile(attack, duplicateNames, actor));
    for (const section of sections) section.tiles.sort((a, b) => compareText(a.sort, b.sort));
    return sections;
}
