/**
 * Display names for RMU identifiers, read through the RMU system's own language keys so the
 * HUD follows the user's language and matches the character sheet.
 *
 * Each function takes the system's untranslated identifier (a skill name, a specialisation, a
 * stat, an attack table) and returns the name in the current language. An identifier the
 * system has no key for (a custom skill, a place name used as a specialisation) is shown as
 * stored.
 */

/**
 * Language key namespaces that hold spell list names, searched in order. RMU.SpellList is the
 * current structure; RMU_SL and RMU_SW_SL are older Spell Law namespaces, still searched so a
 * world whose content has not been updated keeps its translated names.
 */
const SPELL_LIST_NAMESPACES = Object.freeze(["RMU.SpellList", "RMU_SL", "RMU_SW_SL"]);

/** Key prefixes of the RMU system, for the identifiers this file translates. */
const KEY_PREFIX = Object.freeze({
    skills: "RMU.Skills",
    specializations: "RMU.Specializations",
    skillCategories: "RMU.SkillCategory",
    stats: "rmu.stats",
    attackTables: "RMU.AttackTables",
    spellListTypes: "RMU.SpellListType",
    realms: "RMU.RealmsOfMagic",
    equipmentStates: "RMU.EquipmentState",
    effects: "RMU.Effects",
});

/** Separator between a spell list's key and its spells' keys ("RMU.SpellList.Hiding.spells.Blur.name"). */
export const SPELLS_SEGMENT = "spells";

/** Separator between the realms of a hybrid spell user as the system stores them ("Essence,Mentalism"). */
const REALM_SEPARATOR = ",";

/** Category used when the system gives a skill none. */
export const NO_SKILL_CATEGORY = "Other";

/**
 * The text of a language key, or null when there is none.
 *
 * Only a string counts: a key that names a group of keys (for example a skill's key, which
 * holds .Name and .Description in recent system versions) is not text. The text is trimmed,
 * because some of the system's translations carry a stray trailing space.
 * @param {string} key
 * @param {boolean} [fallback=true] - Whether Foundry's English fallback counts.
 * @returns {string|null}
 */
export function keyText(key, fallback = true) {
    if (typeof key !== "string" || key === "" || !game.i18n.has(key, fallback)) return null;
    const text = game.i18n.localize(key);
    return typeof text === "string" && text !== key ? text.trim() : null;
}

/**
 * Localises an identifier through one of the system's prefixes. Recent system versions key an
 * entry's name as <prefix>.<id>.Name and earlier ones as <prefix>.<id>, so both are tried.
 *
 * An identifier that contains a dot cannot be reached as a key (Foundry reads dots as nesting)
 * and is returned unchanged, as is any identifier without a key.
 * @param {string} prefix
 * @param {string} id
 * @returns {string}
 */
function localizeId(prefix, id) {
    if (typeof id !== "string" || id === "") return id ?? "";
    if (id.includes(".")) return id;
    return keyText(`${prefix}.${id}.Name`) ?? keyText(`${prefix}.${id}`) ?? id;
}

/**
 * A value that may be a language key (the system mixes keys with readable text in some
 * fields), localised when it is one and returned unchanged otherwise.
 * @param {*} value
 * @returns {*}
 */
function localizeMaybeKey(value) {
    return keyText(value) ?? value;
}

/**
 * The language key of a spell list, without its trailing ".name", found by the list's
 * untranslated name in each namespace in turn. A list in none of them (a custom list, or a
 * name with a dot) has no key.
 * @param {string} list
 * @returns {string|null}
 */
export function spellListKey(list) {
    if (typeof list !== "string" || list === "" || list.includes(".")) return null;
    const namespace = SPELL_LIST_NAMESPACES.find((entry) => game.i18n.has(`${entry}.${list}.name`));
    return namespace ? `${namespace}.${list}` : null;
}

/**
 * Picks the text for a name the system stores in English and translates through a key: the
 * key's text in the current language, then the stored name, then the key's English text. A
 * renamed or custom entry has no key matching its name, so its stored name shows.
 * @param {string|null} key
 * @param {string} stored
 * @returns {string}
 */
function translatedOrStored(key, stored) {
    return keyText(key, false) ?? (stored || null) ?? keyText(key) ?? "";
}

/**
 * The name of a spell list, if the given name is one. Spell list skills (Spell Mastery and
 * similar) use the list's name as their specialisation.
 * @param {string} name
 * @returns {string|null}
 */
function spellListName(name) {
    const key = spellListKey(name);
    return key ? translatedOrStored(`${key}.name`, name) : null;
}

/**
 * A spell list's name ("Hiding"), or the stored name when the system has no key for it.
 * @param {string} list - The untranslated list name.
 * @returns {string}
 */
export function spellListLabel(list) {
    return spellListName(list) ?? list ?? "";
}

/**
 * A spell's name ("Blur").
 *
 * A spell copied onto an actor before its book moved to the current key structure can still
 * carry its own key (label); that key is used while it has text. Otherwise the key is built
 * from the list's key and the spell's untranslated name.
 * @param {object} spell - A spell from the actor's spell lists.
 * @returns {string}
 */
export function spellName(spell) {
    const stored = spell?.name ?? "";
    const own = typeof spell?.label === "string" && game.i18n.has(spell.label) ? spell.label : null;
    const listKey = spellListKey(spell?._spellListName ?? spell?.spellList);
    const built = listKey && stored && !stored.includes(".") ? `${listKey}.${SPELLS_SEGMENT}.${stored}.name` : null;
    return translatedOrStored(own ?? built, stored);
}

/**
 * A spell list type ("Base", "Open"). The system has no list type key for some types
 * (Restricted); list types are also skills, so the skill's name is the fallback.
 * @param {string} listType - The untranslated list type.
 * @returns {string}
 */
export function spellListTypeName(listType) {
    if (typeof listType !== "string" || listType === "" || listType.includes(".")) return listType ?? "";
    return keyText(`${KEY_PREFIX.spellListTypes}.${listType}`) ?? localizeId(KEY_PREFIX.skills, listType);
}

/**
 * A realm or a hybrid pair of realms ("Essence, Mentalism"). The system keys each realm and
 * each hybrid pair; without a key the realms are shown as stored, separated by a comma.
 * @param {string} realms - The untranslated realm, or realms joined by a comma.
 * @returns {string}
 */
export function realmName(realms) {
    const raw = typeof realms === "string" ? realms.trim() : "";
    if (raw === "" || raw.includes(".")) return raw;
    return keyText(`${KEY_PREFIX.realms}.${raw}`) ?? raw.split(REALM_SEPARATOR).map((realm) => realm.trim()).filter(Boolean).join(", ");
}

/**
 * An item's equipped state ("Equipped", "Carried").
 * @param {string} state - The untranslated state, as in the item's system.equipped.
 * @returns {string}
 */
export function equipmentStateName(state) {
    return localizeId(KEY_PREFIX.equipmentStates, state);
}

/**
 * Text the system gives as a language key, or "" when the key has no text (so a raw key is
 * never shown).
 * @param {string} key
 * @returns {string}
 */
export function systemText(key) {
    return keyText(key) ?? "";
}

/**
 * A skill's name ("Perception").
 * @param {string} name - The untranslated skill name.
 * @returns {string}
 */
export function skillName(name) {
    return localizeId(KEY_PREFIX.skills, name);
}

/**
 * A skill specialisation ("Blade", or a spell list's name for a spell list skill).
 * @param {string} specialization - The untranslated specialisation.
 * @returns {string}
 */
export function specializationName(specialization) {
    if (typeof specialization !== "string" || specialization === "") return "";
    if (specialization.includes(".")) return specialization;
    if (game.i18n.has(`${KEY_PREFIX.specializations}.${specialization}`)) {
        return localizeId(KEY_PREFIX.specializations, specialization);
    }
    return spellListName(specialization) ?? specialization;
}

/**
 * A skill's full label: "Name (Specialisation)" or "Name".
 * @param {object} skillSystem - The skill's system data.
 * @returns {string}
 */
export function skillLabel(skillSystem) {
    const name = skillName(skillSystem?.name ?? "");
    const specialization = specializationName(skillSystem?.specialization);
    return specialization ? `${name} (${specialization})` : name;
}

/**
 * A skill category's name. The system gives each skill the language key of its category
 * (_i18nCategoryLabel); the RMU.SkillCategory.<category> key is the fallback.
 * @param {object} skillSystem - The skill's system data.
 * @returns {string}
 */
export function skillCategoryName(skillSystem) {
    const label = keyText(skillSystem?._i18nCategoryLabel);
    if (label) return label;
    return localizeId(KEY_PREFIX.skillCategories, skillSystem?.category ?? NO_SKILL_CATEGORY);
}

/**
 * A stat's abbreviation (SD becomes Ad in French).
 * @param {string} stat - The untranslated abbreviation.
 * @returns {string}
 */
export function statAbbreviation(stat) {
    return localizeId(KEY_PREFIX.stats, stat);
}

/**
 * An attack table's name ("Scimitar", "Shield Bash").
 * @param {string} chart - The untranslated table name.
 * @returns {string}
 */
export function attackTableName(chart) {
    return localizeId(KEY_PREFIX.attackTables, chart);
}

/**
 * A resistance's name. Each resistance carries its own language key (label); the untranslated
 * name is the fallback.
 * @param {object} resistance - An entry of the actor's resistance list.
 * @returns {string}
 */
export function resistanceName(resistance) {
    const label = localizeMaybeKey(resistance?.label);
    return label && label !== resistance?.label ? label : (resistance?.name ?? "");
}

/**
 * A term the HUD shares with the RMU system ("Total", "Stat Bonus").
 *
 * The system's translation in the current language comes first, then the module's own string
 * (which has the current language, or English), then the system's English. Preferring the
 * current language from either package means a British English user sees the module's British
 * spelling rather than the system's US English, while a French user sees the system's French
 * even where the module has no French file.
 * @param {string} systemKey - The system's language key.
 * @param {string} moduleKey - This module's language key for the same term.
 * @returns {string}
 */
export function sharedTerm(systemKey, moduleKey) {
    return keyText(systemKey, false) ?? keyText(moduleKey, false) ?? keyText(systemKey) ?? game.i18n.localize(moduleKey);
}

/**
 * Text the HUD shares with the RMU system and fills with values ("Round {round}"), in the same
 * order of preference as sharedTerm: the system's text in the current language, the module's
 * own, then the system's English.
 * @param {string} systemKey - The system's language key.
 * @param {string} moduleKey - This module's language key for the same text.
 * @param {object} data - Values for the placeholders.
 * @returns {string}
 */
export function sharedFormat(systemKey, moduleKey, data) {
    const candidates = [
        { key: systemKey, fallback: false },
        { key: moduleKey, fallback: false },
        { key: systemKey, fallback: true },
    ];
    const chosen = candidates.find((candidate) => keyText(candidate.key, candidate.fallback))?.key ?? moduleKey;
    return game.i18n.format(chosen, data);
}

/**
 * An active effect's name ("Bleeding" for the system's Bleed effect), through the system's
 * RMU.Effects terms, so condition names follow the user's language; an effect without a term
 * (a spell's effect, one added by hand) is shown by its own name.
 * @param {object} effect - An ActiveEffect.
 * @returns {string}
 */
export function effectName(effect) {
    const name = effect?.name ?? "";
    if (typeof name !== "string" || name === "" || name.includes(".")) return name ?? "";
    return keyText(`${KEY_PREFIX.effects}.${name}`) ?? name;
}

/**
 * Compares two display strings in the current language's alphabetical order.
 * @param {string} a
 * @param {string} b
 * @returns {number}
 */
export function compareText(a, b) {
    const left = String(a ?? "");
    const right = String(b ?? "");
    try {
        return left.localeCompare(right, game.i18n.lang || undefined);
    } catch {
        // A language code the browser does not recognise as a locale makes localeCompare
        // throw a RangeError; the browser's default order is used instead.
        return left.localeCompare(right);
    }
}
