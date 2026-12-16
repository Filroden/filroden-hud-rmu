/**
 * Descriptions: the full text of a spell, a spell list, a skill or an item, as the Details panel
 * shows it.
 *
 * Most of this text is not stored on the actor. The system and its book modules (Spell Law,
 * Treasure Law and so on) keep it in their language files, keyed by the untranslated names on
 * the actor: a spell by its list and name, a list by its name, a skill by its name. A text stored
 * on the actor or item (a custom spell, a renamed skill, an edited description) is shown in
 * preference to the books' text, as the system's own sheets do. Weapons and other items keep
 * their own notes.
 *
 * Every function returns HTML ready to be enriched, or "" when there is no description. Plain
 * text is escaped and broken into paragraphs; HTML (item notes, and the language files' longer
 * entries) is returned as it is.
 */

import { escapeHTML } from "../format.js";
import { systemSkillDescription } from "./api.js";
import { keyText, SPELLS_SEGMENT, spellListKey } from "./names.js";

/** Key prefix of the system's skill texts. */
const SKILL_KEY_PREFIX = "RMU.Skills";

/** The field of a skill's key that holds its description. */
const SKILL_DESCRIPTION_FIELD = "Description";

/** The field of a spell's key that holds its description, and of a list's key that holds its notes. */
const SPELL_FIELD = Object.freeze({ description: "description", notes: "notes" });

/** Item type of a skill. An unarmed attack's item is the Unarmed skill. */
const SKILL_ITEM_TYPE = "skill";

/** Text that holds an HTML tag (an opening or closing tag such as <p>, </p> or <br>). */
const HTML_TAG = /<\/?[a-z][a-z0-9]*(?:\s[^<>]*)?\/?>/i;

/** A line that ends a sentence: a full stop, question or exclamation mark or colon, then any closing quotes or brackets. */
const SENTENCE_END = /[.!?:]["'’”)\]]*$/;

/**
 * How much shorter than the text's longest line a line must be to end a paragraph. The books'
 * text is wrapped at a fixed width, so a line that ends a sentence well short of that width is
 * the last line of its paragraph, while one that reaches it was only wrapped there.
 */
const PARAGRAPH_END_FRACTION = 0.8;

/**
 * Whether a value is missing or only white space.
 * @param {*} value
 * @returns {boolean}
 */
function isBlank(value) {
    return typeof value !== "string" || value.trim() === "";
}

/**
 * The English text of a language key, whatever the user's language, or null when it has none.
 * Foundry keeps English as the fallback of every other language.
 * @param {string|null} key
 * @returns {string|null}
 */
function englishText(key) {
    if (!key) return null;
    const i18n = game.i18n;
    const english = i18n.lang === "en" ? i18n.translations : i18n._fallback;
    const value = foundry.utils.getProperty(english ?? {}, key);
    return typeof value === "string" ? value.trim() : null;
}

/**
 * The text shown for a language key where the actor or item also stores its own copy: the key's
 * text in the user's language (English when that language has none), unless the stored copy
 * differs from the key's English text, which means it was written or edited by hand. Without a
 * key, the stored copy is shown. This is the system's own rule for its sheets.
 * @param {string|null} key
 * @param {*} own - The stored text.
 * @returns {string}
 */
function shownText(key, own) {
    const stored = isBlank(own) ? "" : own.trim();
    const translated = key ? keyText(key) : null;
    if (!translated) return stored;
    if (!stored || stored === englishText(key)) return translated;
    return stored;
}

/**
 * Whether a text is HTML rather than plain text.
 * @param {string} text
 * @returns {boolean}
 */
export function isHTML(text) {
    return HTML_TAG.test(text);
}

/**
 * Breaks plain text into paragraphs.
 *
 * The books' text keeps the line breaks of the printed page, so a paragraph is spread over
 * several lines. A blank line always ends a paragraph; otherwise a line ends one when it ends a
 * sentence and is clearly shorter than the text's longest line (see PARAGRAPH_END_FRACTION).
 * Text without line breaks is one paragraph.
 * @param {string} text
 * @returns {Array<string>}
 */
export function textParagraphs(text) {
    const lines = String(text ?? "").split(/\r?\n/).map((line) => line.trim());
    const longest = Math.max(0, ...lines.map((line) => line.length));
    const paragraphs = [];
    let current = [];
    const close = () => {
        if (current.length) paragraphs.push(current.join(" "));
        current = [];
    };
    for (const line of lines) {
        if (!line) {
            close();
            continue;
        }
        current.push(line);
        if (SENTENCE_END.test(line) && line.length < longest * PARAGRAPH_END_FRACTION) close();
    }
    close();
    return paragraphs;
}

/**
 * A description as HTML: HTML as it is, plain text escaped and broken into paragraphs, and ""
 * for no text.
 * @param {*} text
 * @returns {string}
 */
export function descriptionHTML(text) {
    if (isBlank(text)) return "";
    const trimmed = text.trim();
    if (isHTML(trimmed)) return trimmed;
    return textParagraphs(trimmed).map((paragraph) => `<p>${escapeHTML(paragraph)}</p>`).join("");
}

/**
 * The language key of a spell's description, or null when it has none (a custom list).
 *
 * A spell copied onto an actor before its book moved to the current key structure can still
 * carry its own key (descriptionLabel); that key is used while it has text. Otherwise the key is
 * built from the list's key and the spell's untranslated name.
 * @param {object} spell
 * @param {string} [listName] - The spell's list, for a spell that does not carry it.
 * @returns {string|null}
 */
function spellDescriptionKey(spell, listName) {
    const own = spell?.descriptionLabel;
    if (typeof own === "string" && keyText(own)) return own;
    const listKey = spellListKey(spell?._spellListName ?? spell?.spellList ?? listName);
    const name = spell?.name;
    if (!listKey || typeof name !== "string" || name === "" || name.includes(".")) return null;
    return `${listKey}.${SPELLS_SEGMENT}.${name}.${SPELL_FIELD.description}`;
}

/**
 * A spell's description as text (plain or HTML), or "": its own when it was written or edited
 * by hand, otherwise its book's, in the user's language where the book has it.
 * @param {object} spell - A known spell, or a spell an item carries.
 * @param {string} [listName] - The spell's list, for a spell that does not carry it.
 * @returns {string}
 */
export function spellDescriptionText(spell, listName) {
    return shownText(spellDescriptionKey(spell, listName), spell?.description);
}

/**
 * A spell's description as HTML, or "".
 * @param {object} spell
 * @param {string} [listName]
 * @returns {string}
 */
export function describeSpell(spell, listName) {
    return descriptionHTML(spellDescriptionText(spell, listName));
}

/**
 * A spell list's notes as text, or "": the book's notes, or the list's own when written by
 * hand (or when the book has none).
 * @param {object} list - A spell list from the actor's spell groups.
 * @returns {string}
 */
export function spellListNotesText(list) {
    const listKey = spellListKey(list?.spellListName);
    return shownText(listKey ? `${listKey}.${SPELL_FIELD.notes}` : null, list?.notes);
}

/**
 * A spell list's notes as HTML, or "".
 * @param {object} list
 * @returns {string}
 */
export function describeSpellList(list) {
    return descriptionHTML(spellListNotesText(list));
}

/**
 * A skill's description from the language files alone (RMU.Skills.<name>.Description), or its
 * own text: what the system's reader finds when the skill did not come from a compendium.
 * @param {object} skill - A skill item, or an entry of the actor's skill list.
 * @returns {string}
 */
export function skillDescriptionText(skill) {
    const system = skill?.system ?? {};
    const name = system.name ?? skill?.name;
    const valid = typeof name === "string" && name !== "" && !name.includes(".");
    return shownText(valid ? `${SKILL_KEY_PREFIX}.${name}.${SKILL_DESCRIPTION_FIELD}` : null, system.description);
}

/**
 * A skill's description as HTML, or "": through the system's own reader where it has one (which
 * also finds the text of compendium skills such as Spell Mastery), otherwise from the language
 * files.
 * @param {object} skill - A skill item, or an entry of the actor's skill list.
 * @returns {Promise<string>}
 */
export async function describeSkill(skill) {
    if (!skill) return "";
    const fromSystem = await systemSkillDescription(skill);
    return descriptionHTML(isBlank(fromSystem) ? skillDescriptionText(skill) : fromSystem);
}

/**
 * An item's notes (the text its sheet shows) as HTML, or "".
 * @param {Item|null} item
 * @returns {string}
 */
export function describeItem(item) {
    return descriptionHTML(item?.system?.notes);
}

/**
 * An attack's description: the notes of its weapon (or shield), or, for an attack made without
 * one (Strikes, Crush), whose item is the Unarmed skill, that skill's description.
 * @param {Item|null} item - The attack's item.
 * @returns {Promise<string>}
 */
export async function describeAttackItem(item) {
    if (item?.type === SKILL_ITEM_TYPE) return describeSkill(item);
    return describeItem(item);
}
