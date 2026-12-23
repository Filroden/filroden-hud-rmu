/**
 * What the Details panel (details-panel.js) and the windowed HUD's details area (hud-window.js)
 * show: their view models, kept apart from the applications so they can be checked outside
 * Foundry, and how a description is enriched.
 */

import { I18N_PREFIX, LOG_PREFIX, TILE_KIND, TOOLTIP_CLASS } from "../constants.js";
import { buildTooltip } from "../format.js";

/** How Foundry enriches the descriptions: as the system's sheets do, so links and inline rolls work. */
const ENRICH_OPTIONS = Object.freeze({ secrets: false, documents: true, rolls: true });

/** The kinds of tile that are cast rather than rolled. */
const CAST_KINDS = Object.freeze([TILE_KIND.spell, TILE_KIND.itemSpell]);

/**
 * A localised text of the module's.
 * @param {string} key - The key after the module's prefix.
 * @returns {string}
 */
function localize(key) {
    return game.i18n.localize(`${I18N_PREFIX}.${key}`);
}

/**
 * The panel's view model: its head (grip, title and close button), then either the prompt (nothing shown yet)
 * or the name, subtitle and description of what is shown ("No description." when it has none).
 * @param {object} args
 * @param {{title: string, subtitle: string, html: string}|null} args.shown - What the panel
 *   shows, with its description already enriched, or null.
 * @param {string} args.themeClasses - The HUD's theme and hue classes.
 * @returns {object}
 */
export function buildDetailsView({ shown, themeClasses }) {
    const gripLabel = localize("Details.Drag");
    return {
        themeClasses,
        tooltipClass: TOOLTIP_CLASS,
        title: localize("Details.Title"),
        gripLabel,
        gripTooltip: buildTooltip({ title: gripLabel }),
        closeLabel: localize("Details.Close"),
        closeTooltip: buildTooltip({ title: localize("Details.Close"), subtitle: localize("Details.CloseHint") }),
        prompt: shown ? "" : localize("Details.Empty"),
        name: shown?.title ?? "",
        subtitle: shown?.subtitle ?? "",
        html: shown?.html ?? "",
        none: shown && !shown.html ? localize("Details.None") : "",
    };
}

/**
 * Enriches a description as Foundry does for a sheet, so content links and inline rolls work.
 * Foundry's own page-wide listeners handle clicks on them. A failure leaves the text as it was.
 * @param {string} html
 * @returns {Promise<string>}
 */
export async function enrichDescription(html) {
    try {
        return await foundry.applications.ux.TextEditor.implementation.enrichHTML(html, ENRICH_OPTIONS);
    } catch (error) {
        console.warn(`${LOG_PREFIX} A description could not be enriched:`, error);
        return html;
    }
}

/**
 * The windowed HUD's details area.
 *
 * Shown because the pointer rested on a tile, it has the name and description, like the Details
 * panel. Held open (press and hold, or Show details in the menu), it stands in for the tooltip
 * and the menu too: it adds the tile's facts, a button that rolls it, and its commands.
 * @param {object} args
 * @param {object|null} args.shown - { title, subtitle, html, facts, held }, or null for the prompt.
 * @param {object|null} args.tile - The tile shown, when it can still be used.
 * @param {Array<{label: string}>} args.commands - From commandsFor.
 * @param {boolean} args.sheet - Whether the area lies over the tray, for want of room beside it.
 * @returns {object|null} Null when nothing should show (a closed sheet).
 */
export function buildWindowDetails({ shown, tile, commands, sheet }) {
    if (sheet && !shown?.held) return null;
    const held = Boolean(shown?.held);
    const rollKey = CAST_KINDS.includes(tile?.kind) ? "Details.Cast" : "Details.Roll";
    const rolls = held && tile && tile.kind !== TILE_KIND.itemEffect;
    return {
        sheet,
        label: localize("Layout.Details.Name"),
        close: held ? localize("Details.Close") : "",
        prompt: shown ? "" : localize("Details.EmptyWindow"),
        name: shown?.title ?? "",
        subtitle: shown?.subtitle ?? "",
        facts: held ? shown.facts : "",
        html: shown?.html ?? "",
        none: shown && !shown.html ? localize("Details.None") : "",
        roll: rolls ? game.i18n.format(`${I18N_PREFIX}.${rollKey}`, { value: tile.value }) : "",
        commands: held ? commands.map(({ label }, index) => ({ label, index })) : [],
    };
}
