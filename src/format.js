/**
 * Formatting helpers for the HUD's values and tooltips. Nothing here reads RMU data.
 */

/** Characters that change meaning in HTML, and their entity replacements. */
const HTML_ESCAPES = Object.freeze({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" });

/**
 * Classes given to every tooltip's body: the theme and hue classes of the HUD, so the tooltip
 * takes the HUD's colours. They go on the tooltip's own content rather than on Foundry's tooltip
 * element, because Foundry may give that element theme classes of its own, which would then
 * compete with the HUD's. Set by the HUD before it builds its view models.
 */
let tooltipThemeClasses = "";

/**
 * Sets the theme and hue classes of the tooltips built from now on.
 * @param {string} classes - Space-separated class names.
 */
export function setTooltipTheme(classes) {
    tooltipThemeClasses = classes ?? "";
}

/** How a tooltip row's value is shown: as a signed bonus (+5, 0, -5), or as it is. */
export const ROW_FORMAT = Object.freeze({
    BONUS: "bonus",
    TEXT: "text",
});

/**
 * Escapes text for safe insertion into HTML. Foundry renders an HTML tooltip as it is, so every
 * name or value that comes from an actor, an item or the system is escaped first.
 * @param {*} value
 * @returns {string}
 */
export function escapeHTML(value) {
    if (value === null || value === undefined) return "";
    return String(value).replaceAll(/[&<>"']/g, (character) => HTML_ESCAPES[character]);
}

/**
 * Formats a number as a bonus, with a plus sign when positive. A value that is not a number is
 * returned as text, unchanged.
 * @param {*} value
 * @returns {string}
 */
export function formatBonus(value) {
    if (value === null || value === undefined || value === "") return "";
    const number = Number(value);
    if (Number.isNaN(number)) return String(value);
    return number > 0 ? `+${number}` : String(number);
}

/**
 * Whether a tooltip row has something to show.
 * @param {{value: *}} row
 * @returns {boolean}
 */
function hasValue(row) {
    return row.value !== null && row.value !== undefined && row.value !== "";
}

/**
 * One row of a tooltip's table, escaped.
 * @param {{label: string, value: *, format?: string}} row
 * @returns {string}
 */
function rowHTML(row) {
    const value = row.format === ROW_FORMAT.BONUS ? formatBonus(row.value) : row.value;
    return `<dt>${escapeHTML(row.label)}</dt><dd>${escapeHTML(value)}</dd>`;
}

/**
 * The tooltip's title line: the name, and its value when it has one.
 * @param {string} title
 * @param {string} [value] - Shown after the name, already formatted.
 * @returns {string}
 */
function titleHTML(title, value) {
    const shownValue = value ? ` <span class="fhud-rmu-tooltip-value">${escapeHTML(value)}</span>` : "";
    return `<h4 class="fhud-rmu-tooltip-title">${escapeHTML(title)}${shownValue}</h4>`;
}

/**
 * Builds a tooltip's HTML: a title (with its value), an optional subtitle, a table of labelled
 * values, optional notes, and an optional hint on what clicking does. Rows without a value are
 * left out, so callers can list every possible row.
 * @param {object} data
 * @param {string} data.title
 * @param {string} [data.value] - The title's value, already formatted (for example "+45").
 * @param {string} [data.subtitle]
 * @param {Array<{label: string, value: *, format?: string}>} [data.rows]
 * @param {string|Array<string>} [data.note] - One or more lines shown after the table (for
 *   example a warning). Empty lines are left out.
 * @param {string} [data.hint] - What a click does, shown last in a muted style.
 * @returns {string}
 */
export function buildTooltip({ title, value, subtitle, rows = [], note, hint }) {
    const parts = [titleHTML(title, value)];
    if (subtitle) parts.push(`<p class="fhud-rmu-tooltip-subtitle">${escapeHTML(subtitle)}</p>`);
    const shownRows = rows.filter(hasValue);
    if (shownRows.length) parts.push(`<dl class="fhud-rmu-tooltip-rows">${shownRows.map(rowHTML).join("")}</dl>`);
    const notes = [note].flat().filter(Boolean);
    for (const line of notes) parts.push(`<p class="fhud-rmu-tooltip-note">${escapeHTML(line)}</p>`);
    if (hint) parts.push(`<p class="fhud-rmu-tooltip-hint">${escapeHTML(hint)}</p>`);
    return `<div class="fhud-rmu-tooltip-body ${escapeHTML(tooltipThemeClasses)}">${parts.join("")}</div>`;
}

/** The parts of a tooltip that hold facts: its table and its notes, not its title or hint. */
const TOOLTIP_FACTS = /<dl class="fhud-rmu-tooltip-rows">.*?<\/dl>|<p class="fhud-rmu-tooltip-note">.*?<\/p>/gsu;

/**
 * The facts of a tooltip built by buildTooltip, as HTML without its title, subtitle and hint, for
 * the places that show them without a tooltip (a held tile, where nothing hovers).
 * @param {string} [html]
 * @returns {string} "" when it has none.
 */
export function tooltipFacts(html = "") {
    return (html.match(TOOLTIP_FACTS) ?? []).join("");
}

/**
 * Gives a tile a tooltip that is built the first time it is read, then kept. A tray with
 * thousands of tiles (a high-level caster's spells) then builds only the tooltips of the tiles
 * it draws, not all of them on every refresh. The tooltip takes the theme in use when it is
 * first read.
 * @param {object} tile
 * @param {() => string} build - Builds the tooltip's HTML (with buildTooltip).
 * @returns {object} The same tile.
 */
export function withLazyTooltip(tile, build) {
    let html = null;
    Object.defineProperty(tile, "tooltip", { enumerable: true, configurable: true, get: () => (html ??= build()) });
    return tile;
}

/**
 * Gives a tile (or a tray group) details for the Details panel: its name, a subtitle, and its
 * description, read only when the panel first asks for it and then kept until the tile is
 * rebuilt. The details are built the first time they are read, like the tooltip, so a tray with
 * thousands of spells builds only those the user rests the pointer on.
 *
 * The property is not enumerable, so it stays out of anything that copies or serialises a tile's
 * own data, but it is still copied with the tile's property descriptors (as quick actions are).
 * @param {object} target - A tile or a group.
 * @param {() => {title: string, subtitle?: string, describe: () => (string|Promise<string>)}} build
 *   Builds the details; describe returns the description as HTML, or "" when there is none.
 * @returns {object} The same tile or group.
 */
export function withLazyDetails(target, build) {
    let details = null;
    const read = () => {
        const built = build();
        let description = null;
        const describe = () => (description ??= Promise.resolve().then(built.describe).then((html) => html ?? "", () => ""));
        return { title: built.title, subtitle: built.subtitle ?? "", describe };
    };
    Object.defineProperty(target, "details", { enumerable: false, configurable: true, get: () => (details ??= read()) });
    return target;
}

/**
 * Details for a tile that has no description (a resistance, an Endurance check): the panel shows
 * its name and says there is none.
 * @param {object} target
 * @param {string} title
 * @param {string} [subtitle]
 * @returns {object} The same tile.
 */
export function withNoDescription(target, title, subtitle = "") {
    return withLazyDetails(target, () => ({ title, subtitle, describe: () => "" }));
}
