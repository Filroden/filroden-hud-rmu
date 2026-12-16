/**
 * Spells: reading the actor's known spells and the spells its items carry, and turning each
 * into a tray tile.
 *
 * The list is the system's derived system._spells: one group per spell list type (Base, Open,
 * ...), each holding spell lists, each holding spells. Two kinds of group are not list types:
 * the collated "All Known Spells" group (a copy of the others, skipped) and one group per item
 * that carries spells (kind "item", its groupName the item's id), which fills the Items tray.
 *
 * Spells, lists and list types are keyed and grouped by their untranslated identifiers, so a
 * spell is found again after a rebuild or a change of language; only the names shown are
 * translated.
 */

import { FAVORITES_ID, I18N_PREFIX, ID_SEPARATOR, SPELL_LIST_TYPE_ORDER, TILE_KIND } from "../constants.js";
import { buildTooltip, formatBonus, ROW_FORMAT, withLazyDetails, withLazyTooltip } from "../format.js";
import { describeItem, describeSkill, describeSpell, describeSpellList } from "./descriptions.js";
import { getActorItem, isItemHeld } from "./items.js";
import {
    attackTableName,
    compareText,
    equipmentStateName,
    realmName,
    sharedTerm,
    skillLabel,
    spellListLabel,
    spellListTypeName,
    spellName,
    systemText,
} from "./names.js";
import { findSkill, skillKey, skillTooltipRows } from "./skills.js";

/** The list type (and group name) of the system's collated list of every known spell. */
const ALL_KNOWN_SPELLS_TYPE = "All Known Spells";

/** Group kind the system uses for the spells an item carries. */
const ITEM_GROUP_KIND = "item";

/** Casting mode of an item spell whose power points the caster pays. */
const CASTER_PAYS_MODE = "emplaced";

/** The system's language key for the Favourites list type. */
const FAVORITES_SYSTEM_KEY = "RMU.SpellListType.Favorites";

/** Separator between the parts of a tile's detail line. */
const DETAIL_SEPARATOR = ", ";

/** Item type of a skill, for a list's skill that is not in the actor's skill list. */
const SKILL_ITEM_TYPE = "skill";

/** The icons of the marks on a spell's tile (classes in the module stylesheet). */
const MARK_ICON = Object.freeze({ instantaneous: "timer-off", subconscious: "snooze" });

/**
 * Shorthand for one of the module's language keys.
 * @param {string} key - The key after the module's prefix, for example "Term.Range".
 * @returns {string}
 */
function localize(key) {
    return game.i18n.localize(`${I18N_PREFIX}.${key}`);
}

/**
 * The spell groups in the actor's derived data that hold spell lists.
 * @param {Actor|null} actor
 * @returns {Array<object>}
 */
function getSpellGroups(actor) {
    const groups = actor?.system?._spells;
    if (!Array.isArray(groups)) return [];
    return groups.filter((group) => group && Array.isArray(group.spellLists));
}

/**
 * Whether a spell group holds an item's spells.
 * @param {object} group
 * @returns {boolean}
 */
function isItemGroup(group) {
    return group.kind === ITEM_GROUP_KIND;
}

/**
 * The untranslated list type of a spell list type group.
 * @param {object} group
 * @returns {string}
 */
function groupListType(group) {
    return group.listType ?? group.groupName ?? "";
}

/**
 * The actor's spell list type groups: everything but the item groups and the collated list of
 * all known spells.
 * @param {Actor|null} actor
 * @returns {Array<object>}
 */
function getListTypeGroups(actor) {
    return getSpellGroups(actor).filter((group) => !isItemGroup(group) && groupListType(group) !== ALL_KNOWN_SPELLS_TYPE);
}

/**
 * The actor's item spell groups, one per item that carries spells.
 * @param {Actor|null} actor
 * @returns {Array<object>}
 */
function getItemGroups(actor) {
    return getSpellGroups(actor).filter(isItemGroup);
}

/**
 * The spells of a spell list.
 * @param {object} list
 * @returns {Array<object>}
 */
function listSpells(list) {
    return Array.isArray(list?.spells) ? list.spells.filter(Boolean) : [];
}

/**
 * The spells of a list that the actor knows.
 * @param {object} list
 * @returns {Array<object>}
 */
function knownSpells(list) {
    return listSpells(list).filter((spell) => spell.known === true);
}

/**
 * A key that identifies a known spell on any actor: its list type, list and name, all
 * untranslated. The key doubles as the tile's id.
 * @param {string} listType
 * @param {object} list
 * @param {object} spell
 * @returns {string}
 */
function spellKey(listType, list, spell) {
    return [TILE_KIND.spell, listType, list?.spellListName ?? "", spell?.name ?? ""].join(ID_SEPARATOR);
}

/**
 * A key that identifies a spell carried by an item: the item's id, the spell's embedded id and
 * its name. The embedded id tells apart two copies of one spell in the same item.
 * @param {string} itemId
 * @param {object} list
 * @param {object} spell
 * @returns {string}
 */
function itemSpellKey(itemId, list, spell) {
    return [TILE_KIND.itemSpell, itemId, spell?._payloadEid ?? list?.embeddedId ?? "", spell?.name ?? ""].join(ID_SEPARATOR);
}

/**
 * Finds a known spell in the actor's current data by its key.
 * @param {Actor|null} actor
 * @param {string} key - A spell tile's id.
 * @returns {object|undefined}
 */
export function findSpell(actor, key) {
    for (const group of getListTypeGroups(actor)) {
        for (const list of group.spellLists) {
            const spell = knownSpells(list).find((entry) => spellKey(groupListType(group), list, entry) === key);
            if (spell) return spell;
        }
    }
    return undefined;
}

/**
 * Finds a spell carried by an item in the actor's current data by its key, with the list it
 * belongs to (which holds the charges and whether the wearer can cast it).
 * @param {Actor|null} actor
 * @param {string} key - An item spell tile's id.
 * @returns {{spell: object, list: object}|undefined}
 */
export function findItemSpell(actor, key) {
    for (const group of getItemGroups(actor)) {
        for (const list of group.spellLists) {
            const spell = listSpells(list).find((entry) => itemSpellKey(group.groupName, list, entry) === key);
            if (spell) return { spell, list };
        }
    }
    return undefined;
}

/**
 * Why an item spell is never cast by itself, or "" when it is: a triggered spell (ammunition)
 * fires with its attack and a constant one is always on while the item is used. Such a spell
 * is still listed, so the item (and its equip menu) shows in the tray, but its click only
 * explains it.
 * @param {object} spell
 * @param {string} itemName
 * @returns {string}
 */
function passiveNote(spell, itemName) {
    const name = spellName(spell) || spell?.name || "";
    if (spell?._triggered === true) return game.i18n.format(`${I18N_PREFIX}.Notify.TriggeredSpell`, { name, item: itemName });
    if (spell?._constant === true) return game.i18n.format(`${I18N_PREFIX}.Notify.ConstantSpell`, { name, item: itemName });
    return "";
}

/**
 * The short name of a passive item spell's use, as its tile's second value ("Constant",
 * "Triggered").
 * @param {object} spell
 * @returns {string}
 */
function passiveLabel(spell) {
    if (spell._triggered === true) return sharedTerm("RMU.Enchantment.Triggered", `${I18N_PREFIX}.Term.Triggered`);
    return sharedTerm("RMU.Terms.Constant", `${I18N_PREFIX}.Term.Constant`);
}

/**
 * Whether an item spell's uses are counted and none are left.
 * @param {object} list - The item spell's list, which holds the charges.
 * @returns {boolean}
 */
function isOutOfCharges(list) {
    return Number.isFinite(list?._useMax) && !(Number(list._useLeft) > 0);
}

/**
 * Why an item spell cannot be cast now, in the user's words, or "" when it can: its item is not
 * held (with the system's own "must be held" or "must be worn" text), the wearer cannot cast
 * it (the system's realm gate, for example), or it has no charges left.
 * @param {object} list - The spell's list in the item.
 * @param {object} spell
 * @param {string} itemName
 * @returns {string}
 */
export function itemSpellProblem(list, spell, itemName) {
    const name = spellName(spell) || spell?.name || "";
    if (spell?._notHeld === true) {
        const needs = systemText(spell._needsKey) || localize("Tooltip.ItemNotHeld");
        return game.i18n.format(`${I18N_PREFIX}.Notify.ItemNotHeld`, { item: itemName, needs });
    }
    if (list?.castable === false || spell?.castable === false) return game.i18n.format(`${I18N_PREFIX}.Notify.NotCastable`, { name });
    if (isOutOfCharges(list)) return game.i18n.format(`${I18N_PREFIX}.Notify.NoCharges`, { item: itemName, name });
    return "";
}

/**
 * The OB of a spell's attack, or undefined when the spell has no attack roll.
 * @param {object} spell
 * @returns {number|undefined}
 */
function spellAttackBonus(spell) {
    return spell?._hasOB === true ? spell._totalBonus : undefined;
}

/**
 * The label of a Spell Casting Roll's total.
 * @returns {string}
 */
function scrTerm() {
    return sharedTerm("RMU.Terms.SCR", `${I18N_PREFIX}.Term.SCR`);
}

/**
 * The label of a spell attack's OB.
 * @returns {string}
 */
function obTerm() {
    return sharedTerm("RMU.Terms.OB", `${I18N_PREFIX}.Term.OB`);
}

/**
 * A spell's name with its level, as shown on its tile ("Blur (1)"). The spell's own level is
 * used: the system's casting level of a known spell is the caster's level.
 * @param {object} spell
 * @param {string} [label] - The spell's translated name, when already known.
 * @returns {string}
 */
function spellTileName(spell, label = spellName(spell)) {
    const name = label || localize("Fallback.Spell");
    const level = spell?.level;
    return level === undefined || level === null || level === "" ? name : `${name} (${level})`;
}

/**
 * Compares two spells for sorting: by level, then by name in the user's language.
 * @param {{spell: object, label: string}} a - A spell with its translated name.
 * @param {{spell: object, label: string}} b
 * @returns {number}
 */
function compareSpells(a, b) {
    return (Number(a.spell.level) || 0) - (Number(b.spell.level) || 0) || compareText(a.label, b.label);
}

/**
 * The spells of a list that the actor knows, each with its translated name, by level and then
 * name. Each name is translated once, not at every comparison.
 * @param {object} list
 * @returns {Array<{spell: object, label: string}>}
 */
function sortedKnownSpells(list) {
    return knownSpells(list).map((spell) => ({ spell, label: spellName(spell) })).sort(compareSpells);
}

/**
 * The number of targets of a spell, as the system counts them after talents and the like (one
 * number, or several for a spell whose targets grow with its level).
 * @param {object} spell
 * @returns {string}
 */
function spellTargets(spell) {
    const targets = spell?._modifiedAoE?.targets;
    if (Array.isArray(targets)) return targets.join(", ");
    return targets ?? "";
}

/**
 * The tooltip rows of a spell's attack (its OB, attack table, size, fumble range and
 * targets), or none when the spell makes no attack roll.
 * @param {object} spell
 * @returns {Array<{label: string, value: *, format?: string}>}
 */
function spellAttackRows(spell) {
    const attack = spell?.spellAttack;
    if (!attack?.chart?.name) return [];
    return [
        { label: obTerm(), value: spellAttackBonus(spell), format: ROW_FORMAT.BONUS },
        { label: sharedTerm("RMU.Terms.Chart", `${I18N_PREFIX}.Term.Chart`), value: attackTableName(attack.chart.name) },
        { label: sharedTerm("RMU.Terms.Size", `${I18N_PREFIX}.Term.Size`), value: attack.size, format: ROW_FORMAT.BONUS },
        { label: sharedTerm("RMU.Terms.FumbleLabel", `${I18N_PREFIX}.Term.Fumble`), value: attack.fumble },
        { label: sharedTerm("RMU.Terms.Targets", `${I18N_PREFIX}.Term.Targets`), value: spellTargets(spell) },
    ];
}

/**
 * The tooltip rows every spell shares: realm, level, spell type, range, area, duration and
 * power point cost, then the attack's facts for a spell that makes an attack roll. The range,
 * area and duration after talents and the like are shown when the system gives them.
 * @param {object} spell
 * @param {object} list - The spell's list.
 * @returns {Array<{label: string, value: *, format?: string}>}
 */
function spellRows(spell, list) {
    return [
        { label: sharedTerm("RMU.Terms.Realm", `${I18N_PREFIX}.Term.Realm`), value: realmName(spell._realms || list?.realms) },
        { label: sharedTerm("RMU.Terms.Level", `${I18N_PREFIX}.Term.Level`), value: spell.level },
        { label: sharedTerm("RMU.Terms.SpellType", `${I18N_PREFIX}.Term.SpellType`), value: spell.spellType },
        { label: sharedTerm("RMU.Terms.Range", `${I18N_PREFIX}.Term.Range`), value: spell._modifiedRange?.range ?? spell.range },
        { label: sharedTerm("RMU.Terms.AoEHeader", `${I18N_PREFIX}.Term.Area`), value: spell._modifiedAoE?.aoe ?? spell.aoe },
        { label: sharedTerm("RMU.Terms.DurationHeader", `${I18N_PREFIX}.Term.Duration`), value: spell._modifiedDuration?.duration ?? spell.duration },
        { label: sharedTerm("RMU.Enchantment.PPCost", `${I18N_PREFIX}.Term.PPCost`), value: spell._ppCost },
        ...spellAttackRows(spell),
    ];
}

/**
 * A line naming a spell's casting flags (instantaneous, subconscious), or "" when it has
 * none.
 * @param {object} spell
 * @returns {string}
 */
function spellFlagsNote(spell) {
    const flags = [];
    if (spell.isInstantaneous === true) flags.push(sharedTerm("RMU.Terms.Instantaneous", `${I18N_PREFIX}.Term.Instantaneous`));
    if (spell.isSubconscious === true) flags.push(sharedTerm("RMU.Filter.Subconscious", `${I18N_PREFIX}.Term.Subconscious`));
    return flags.join(DETAIL_SEPARATOR);
}

/**
 * The marks every spell tile may show, translated once per build: a small icon for an
 * instantaneous spell and one for a subconscious spell.
 * @returns {{instantaneous: {icon: string, label: string}, subconscious: {icon: string, label: string}}}
 */
function markTerms() {
    return {
        instantaneous: { icon: MARK_ICON.instantaneous, label: sharedTerm("RMU.Terms.Instantaneous", `${I18N_PREFIX}.Term.Instantaneous`) },
        subconscious: { icon: MARK_ICON.subconscious, label: sharedTerm("RMU.Filter.Subconscious", `${I18N_PREFIX}.Term.Subconscious`) },
    };
}

/**
 * The marks on a spell's tile, from markTerms.
 * @param {object} spell
 * @param {object} marks - From markTerms.
 * @returns {Array<{icon: string, label: string}>}
 */
function spellMarks(spell, marks) {
    const shown = [];
    if (spell.isInstantaneous === true) shown.push(marks.instantaneous);
    if (spell.isSubconscious === true) shown.push(marks.subconscious);
    return shown;
}

/**
 * Extra words a spell tile is found by in search: its casting flags, so typing
 * "instantaneous" or "subconscious" lists those spells.
 * @param {Array<{label: string}>} marks - The tile's marks.
 * @returns {string}
 */
function markKeywords(marks) {
    return marks.map((mark) => mark.label).join(" ");
}

/**
 * A list's name with its type, as a known spell's detail line and tooltip subtitle show it
 * ("Hiding (Base)").
 * @param {object} list
 * @param {string} listType - The untranslated list type.
 * @returns {string}
 */
function listWithType(list, listType) {
    return `${spellListLabel(list.spellListName)} (${spellListTypeName(listType)})`;
}

/**
 * What every tile of one spell list shares, worked out once per list rather than per spell (a
 * high-level caster can know thousands of spells): the list, its type, the detail line, and
 * the terms and marks the tiles show.
 * @param {object} list
 * @param {string} listType - The untranslated list type.
 * @param {object} terms - From spellTerms.
 * @returns {object}
 */
function listContext(list, listType, terms) {
    return { list, listType, subtitle: listWithType(list, listType), ...terms };
}

/**
 * The terms every spell tile shows, translated once per build.
 * @returns {{scr: string, ob: string, marks: object}}
 */
function spellTerms() {
    return { scr: scrTerm(), ob: obTerm(), marks: markTerms() };
}

/**
 * Turns one known spell into a tile: its SCR as the value and, for a spell that makes an
 * attack roll, its OB as the second value. Its tooltip and its details (its description, for the
 * Details panel) are built only when first shown.
 * @param {object} spell
 * @param {string} label - The spell's translated name.
 * @param {object} context - From listContext.
 * @returns {object}
 */
function toSpellTile(spell, label, context) {
    const { list, listType, subtitle } = context;
    const name = spellTileName(spell, label);
    const value = formatBonus(spell.scr);
    const marks = spellMarks(spell, context.marks);
    const tile = {
        id: spellKey(listType, list, spell),
        kind: TILE_KIND.spell,
        name,
        detail: subtitle,
        value,
        valueLabel: context.scr,
        second: formatBonus(spellAttackBonus(spell)),
        secondLabel: context.ob,
        marks,
        keywords: markKeywords(marks),
        instantaneous: spell.isInstantaneous === true,
        subconscious: spell.isSubconscious === true,
        off: false,
        unranked: false,
        sort: name,
    };
    withLazyDetails(tile, () => ({ title: label || name, subtitle, describe: () => describeSpell(spell, list.spellListName) }));
    return withLazyTooltip(tile, () => buildTooltip({
        title: label || name,
        value,
        subtitle,
        rows: spellRows(spell, list),
        note: spellFlagsNote(spell),
        hint: localize("Tooltip.ClickToCast"),
    }));
}

/**
 * The Spell Mastery button of a list: a roll of the list's own spellcasting skill, the same
 * roll as that skill in the Skills tray. None when the list has no skill or the system does not
 * let it be rolled. Its description for the Details panel is the skill's (the actor's own skill
 * entry, which the system's reader needs to find the compendium text).
 * @param {object} list
 * @param {string} listType - The untranslated list type.
 * @param {Actor} actor
 * @returns {object|null}
 */
function toListSkillTile(list, listType, actor) {
    const skill = list?.skill;
    if (!skill || typeof skill !== "object" || skill._disableSkillRoll === true) return null;
    const name = sharedTerm("RMU.Skills.Spell Mastery.Name", `${I18N_PREFIX}.Tray.SpellMastery`);
    const value = formatBonus(skill._bonus);
    const skillId = skillKey({ system: skill });
    const title = `${name}: ${skillLabel(skill)}`;
    const tile = {
        id: [TILE_KIND.listSkill, listType, list.spellListName ?? ""].join(ID_SEPARATOR),
        kind: TILE_KIND.listSkill,
        skillId,
        name,
        value,
        tooltip: buildTooltip({
            title,
            value,
            subtitle: localize("Tooltip.SpellMastery"),
            rows: skillTooltipRows(skill),
            hint: game.i18n.localize(`${I18N_PREFIX}.Tooltip.ClickToRoll`),
        }),
    };
    return withLazyDetails(tile, () => ({
        title,
        subtitle: listWithType(list, listType),
        describe: () => describeSkill(findSkill(actor, skillId) ?? { type: SKILL_ITEM_TYPE, name: skill.name, system: skill }),
    }));
}

/**
 * The rank of a list type in the tab order; types not in the order come after it.
 * @param {string} listType
 * @returns {number}
 */
function listTypeRank(listType) {
    const index = SPELL_LIST_TYPE_ORDER.indexOf(listType);
    return index === -1 ? SPELL_LIST_TYPE_ORDER.length : index;
}

/**
 * Compares two spell list groups for sorting: by list type (the tab order, then the type's
 * name), then by the list's name.
 * @param {object} a
 * @param {object} b
 * @returns {number}
 */
function compareListGroups(a, b) {
    return listTypeRank(a.tab) - listTypeRank(b.tab) || compareText(a.tabName, b.tabName) || compareText(a.name, b.name);
}

/**
 * One spell list as a tray group: its known spells by level, its Spell Mastery button, and the
 * tab of its list type. Its count names the list type and the spells known, and how many of
 * them are shown when a filter hides some ("Base list, 2 of 6 known"). Its details, for the
 * Details panel when the pointer rests on its title, are the list's notes.
 * @param {object} list
 * @param {string} listType - The untranslated list type.
 * @param {Array<object>} tiles - The list's spell tiles, sorted.
 * @param {Actor} actor
 * @returns {object}
 */
function toListGroup(list, listType, tiles, actor) {
    const typeName = spellListTypeName(listType);
    const name = spellListLabel(list.spellListName);
    const group = {
        id: [listType, list.spellListName ?? ""].join(ID_SEPARATOR),
        tab: listType,
        tabName: typeName,
        name,
        countLabel: (shown) => (shown === tiles.length
            ? game.i18n.format(`${I18N_PREFIX}.Section.ListKnown`, { type: typeName, count: tiles.length })
            : game.i18n.format(`${I18N_PREFIX}.Section.ListShown`, { type: typeName, shown, count: tiles.length })),
        action: toListSkillTile(list, listType, actor),
        tiles,
    };
    return withLazyDetails(group, () => ({
        title: name,
        subtitle: sharedTerm("RMU.Terms.SpellListNotesTitle", `${I18N_PREFIX}.Details.ListNotes`),
        describe: () => describeSpellList(list),
    }));
}

/**
 * The Favourites section's count: the number of favourites, or how many of them are shown when
 * a filter hides some.
 * @param {number} shown
 * @param {number} count
 * @returns {string}
 */
function favoriteCount(shown, count) {
    if (shown !== count) return game.i18n.format(`${I18N_PREFIX}.Section.FavoriteShown`, { shown, count });
    if (count === 1) return game.i18n.localize(`${I18N_PREFIX}.Section.FavoriteCountOne`);
    return game.i18n.format(`${I18N_PREFIX}.Section.FavoriteCount`, { count });
}

/**
 * The Favourites group: the spells starred on the character sheet, from every list, ordered by
 * list type, list, then level. Its tiles also stay in their own lists, so the group is marked
 * as repeating them (search and counts skip it), and it shows each tile's detail line (the
 * list), since its spells come from several lists. Its tab counts its spells, and its title
 * says how many are shown when a filter hides some.
 * @param {Array<{group: object, tile: object}>} favorites
 * @returns {object}
 */
function toFavoritesGroup(favorites) {
    // The sort is stable, so each list's favourites keep their order (level, then name).
    favorites.sort((a, b) => compareListGroups(a.group, b.group));
    const name = sharedTerm(FAVORITES_SYSTEM_KEY, `${I18N_PREFIX}.Tray.Favorites`);
    return {
        id: FAVORITES_ID,
        tab: FAVORITES_ID,
        tabName: name,
        tabCountsTiles: true,
        name,
        countLabel: (shown) => favoriteCount(shown, favorites.length),
        action: null,
        repeats: true,
        showDetail: true,
        tiles: favorites.map((entry) => entry.tile),
    };
}

/**
 * The actor's known spells as tray groups: the Favourites first (only when there are any),
 * then one group per spell list, ordered by list type and then list name; the spells in each
 * by level, then name. Lists with no known spells are left out.
 * @param {Actor} actor
 * @returns {Array<object>}
 */
export function buildSpellGroups(actor) {
    const groups = [];
    const favorites = [];
    const seen = new Set();
    const terms = spellTerms();
    for (const typeGroup of getListTypeGroups(actor)) {
        const listType = groupListType(typeGroup);
        for (const list of typeGroup.spellLists) {
            const entries = [];
            const context = listContext(list, listType, terms);
            for (const { spell, label } of sortedKnownSpells(list)) {
                const tile = toSpellTile(spell, label, context);
                // The same spell twice in one list would give two tiles with one id.
                if (seen.has(tile.id)) continue;
                seen.add(tile.id);
                entries.push({ spell, tile });
            }
            if (!entries.length) continue;
            const group = toListGroup(list, listType, entries.map((entry) => entry.tile), actor);
            groups.push(group);
            for (const entry of entries) {
                if (entry.spell.favorite === true) favorites.push({ group, ...entry });
            }
        }
    }
    groups.sort(compareListGroups);
    return favorites.length ? [toFavoritesGroup(favorites), ...groups] : groups;
}

/**
 * An item spell's charges as shown on its tile ("100/100"), or "" when its uses are not
 * counted.
 * @param {object} list - The item spell's list, which holds the charges.
 * @returns {string}
 */
function chargesText(list) {
    if (!Number.isFinite(list?._useMax)) return "";
    return `${list._useLeft ?? 0}/${list._useMax}`;
}

/**
 * The label of an item's charges.
 * @returns {string}
 */
function chargesTerm() {
    return sharedTerm("RMU.Enchantment.Charges", `${I18N_PREFIX}.Term.Charges`);
}

/**
 * An item spell's second value: its charges, "PP" when the caster pays its power points, or
 * nothing for a spell cast at will.
 * @param {object} list
 * @param {object} spell
 * @returns {{second: string, secondLabel: string}}
 */
function itemSpellSecond(list, spell) {
    const charges = chargesText(list);
    if (charges) return { second: charges, secondLabel: chargesTerm() };
    if (spell.castingMode === CASTER_PAYS_MODE) return { second: localize("Term.PP"), secondLabel: localize("Tooltip.CasterPays") };
    return { second: "", secondLabel: "" };
}

/**
 * The parts of an item spell's tile that depend on whether it is cast: a castable spell has
 * its kind, its second value (charges or PP) and, when it cannot be cast now, the reason; a
 * passive spell (constant or triggered) has its own kind, its use as the second value, and the
 * note its click shows. A passive spell is dimmed only while its item is not held, since it
 * then does nothing.
 * @param {object} list
 * @param {object} spell
 * @param {string} itemName
 * @returns {{kind: string, second: string, secondLabel: string, problem: string, note: string, off: boolean}}
 */
function itemSpellUse(list, spell, itemName) {
    const note = passiveNote(spell, itemName);
    if (note) {
        const label = passiveLabel(spell);
        return { kind: TILE_KIND.itemEffect, second: label, secondLabel: label, problem: "", note, off: spell._notHeld === true };
    }
    const problem = itemSpellProblem(list, spell, itemName);
    return { kind: TILE_KIND.itemSpell, ...itemSpellSecond(list, spell), problem, note: "", off: Boolean(problem) };
}

/**
 * Turns one spell an item carries into a tile. A castable spell is dimmed while it cannot be
 * cast (a click then says why); a constant or triggered one is shown for information. The
 * item's equip menu is on the item's section title, not on its spells.
 * @param {object} spell
 * @param {object} list - The spell's list in the item.
 * @param {{id: string, name: string}} item
 * @param {object} marks - From markTerms.
 * @returns {object}
 */
function toItemSpellTile(spell, list, item, marks) {
    const name = spellTileName(spell);
    const value = formatBonus(spell.scr);
    const use = itemSpellUse(list, spell, item.name);
    const listName = spellListLabel(list.spellListName);
    const tile = {
        id: itemSpellKey(item.id, list, spell),
        kind: use.kind,
        name,
        detail: [item.name, listName].filter(Boolean).join(DETAIL_SEPARATOR),
        value,
        valueLabel: scrTerm(),
        second: use.second,
        secondLabel: use.secondLabel,
        marks: spellMarks(spell, marks),
        instantaneous: spell.isInstantaneous === true,
        subconscious: spell.isSubconscious === true,
        off: use.off,
        unranked: false,
        note: use.note,
        spellName: spell.name,
        embedId: spell._payloadEid ?? null,
        tooltip: buildTooltip({
            title: spellName(spell) || name,
            value,
            subtitle: item.name,
            rows: [
                { label: sharedTerm("RMU.Terms.SpellListLabel", `${I18N_PREFIX}.Term.SpellList`), value: listName },
                ...spellRows(spell, list),
                { label: localize("Term.Usage"), value: systemText(list._usageKey) },
                { label: chargesTerm(), value: chargesText(list) },
            ],
            note: [spellFlagsNote(spell), use.problem, use.note],
            hint: use.note ? "" : localize("Tooltip.ClickToCast"),
        }),
        sort: name,
    };
    return withLazyDetails(tile, () => ({
        title: spellName(spell) || name,
        subtitle: [item.name, listName].filter(Boolean).join(DETAIL_SEPARATOR),
        describe: () => describeSpell(spell, list.spellListName),
    }));
}

/**
 * The name of an item's state, for its section ("Equipped", "Carried").
 * @param {Item|null} item
 * @returns {string}
 */
function itemStateLabel(item) {
    if (!item) return "";
    const state = item.system?.equipped;
    if (typeof state === "string" && state !== "") return equipmentStateName(state);
    return localize(isItemHeld(item) ? "Item.Held" : "Item.NotHeld");
}

/**
 * The tooltip of an item's section title, which carries the item's right-click menu.
 * @param {string} name
 * @param {string} state - The item's state ("Equipped", "Carried").
 * @returns {string}
 */
function itemTitleTooltip(name, state) {
    return buildTooltip({ title: name, subtitle: state, hint: localize("Tooltip.ItemMenu") });
}

/**
 * The actor's magic items (the items the system lists with spells), as one tray group per item:
 * every spell in the system's order, castable or not, with the item's state as the section's
 * count. An item with only constant or triggered spells is listed too, so it can be equipped or
 * unequipped from its section title. Items are sorted by name. Each group's details, for the
 * Details panel when the pointer rests on its title, are the item's notes.
 * @param {Actor} actor
 * @returns {Array<{id: string, name: string, countLabel: string, itemId: string|null, tiles: Array<object>}>}
 */
export function buildItemSpellGroups(actor) {
    const groups = [];
    const marks = markTerms();
    for (const group of getItemGroups(actor)) {
        const itemId = group.groupName;
        const item = getActorItem(actor, itemId);
        const name = item?.name || group.groupLabel || localize("Fallback.MagicItem");
        const itemInfo = { id: itemId, name };
        const tiles = group.spellLists.flatMap((list) => listSpells(list).map((spell) => toItemSpellTile(spell, list, itemInfo, marks)));
        if (!tiles.length) continue;
        const state = itemStateLabel(item);
        const itemGroup = {
            id: [TILE_KIND.itemSpell, itemId].join(ID_SEPARATOR),
            name,
            countLabel: state,
            itemId: item ? itemId : null,
            titleTooltip: item ? itemTitleTooltip(name, state) : null,
            tiles,
        };
        groups.push(withLazyDetails(itemGroup, () => ({ title: name, subtitle: state, describe: () => describeItem(item) })));
    }
    return groups.sort((a, b) => compareText(a.name, b.name));
}
