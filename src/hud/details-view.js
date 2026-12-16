/**
 * The Details panel's view model (see details-panel.js), kept apart from the panel's application
 * so it can be checked outside Foundry.
 */

import { I18N_PREFIX, TOOLTIP_CLASS } from "../constants.js";
import { buildTooltip } from "../format.js";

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
