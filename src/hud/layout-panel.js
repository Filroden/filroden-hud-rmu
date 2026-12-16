/**
 * The HUD's layout choices as the HUD draws them: which parts of the bar show (from the
 * components the user turned on and whether the HUD is collapsed), the bar's Layout, Details and
 * Collapse buttons, and the Layout panel, where the user makes every layout choice.
 *
 * Everything here is a pure function of the layout object (see settings.js) and the language
 * files: the HUD applies each change itself, so the same view models can be checked outside
 * Foundry.
 */

import { ALIGNMENT, COMPONENT, CONDITION_DISPLAY, HUE, I18N_PREFIX, ORIENTATION, SCALE, THEME_CHOICE, TRAY_COLUMN_CHOICES } from "../constants.js";
import { buildTooltip } from "../format.js";

/** Scale values are fractions; the slider and its label work in whole percent. */
const PERCENT = 100;

/**
 * Which parts of the bar are drawn.
 *
 * A collapsed HUD is for a user who does not want the HUD but cannot deselect their only token:
 * it keeps the grip, the portrait image and the Collapse button, so it stays small even in
 * combat. A vertical HUD keeps its width when collapsed, so it also keeps the name and the HP and
 * PP bars, which fill that width. Only the parts the user turned on are kept: with the image off,
 * a collapsed horizontal HUD is the grip and the Collapse button alone.
 * @param {object} layout - From getLayout.
 * @returns {{portrait: boolean, portraitImage: boolean, portraitInfo: boolean,
 *   portraitStats: boolean, actions: boolean, quick: boolean, turn: boolean, utilities: boolean,
 *   layoutButton: boolean, detailsButton: boolean}}
 */
export function barParts(layout) {
    const { components, collapsed } = layout;
    const expanded = !collapsed;
    const portraitImage = components.portraitImage;
    const portraitInfo = components.portraitInfo && (expanded || layout.orientation === ORIENTATION.vertical);
    return {
        portrait: portraitImage || portraitInfo,
        portraitImage,
        portraitInfo,
        portraitStats: components.portraitInfo && expanded,
        actions: components.actions && expanded,
        quick: components.quick && expanded,
        turn: components.turn && expanded,
        utilities: components.utilities && expanded,
        layoutButton: expanded,
        detailsButton: expanded,
    };
}

/**
 * A localised text of the module's.
 * @param {string} key - The key after the module's prefix.
 * @returns {string}
 */
function text(key) {
    return game.i18n.localize(`${I18N_PREFIX}.${key}`);
}

/**
 * The bar's Details button, which opens and closes the Details panel (lit while it is open), or
 * null while the HUD is collapsed.
 * @param {object} layout - From getLayout.
 * @returns {{label: string, active: boolean, tooltip: string}|null}
 */
function detailsControl(layout) {
    if (!barParts(layout).detailsButton) return null;
    const open = layout.details.open;
    return {
        label: text("Controls.Details"),
        active: open,
        tooltip: buildTooltip({ title: text("Controls.Details"), subtitle: text(open ? "Controls.DetailsHideHint" : "Controls.DetailsHint") }),
    };
}

/**
 * The bar's controls: Layout and Details (both hidden while collapsed) and Collapse or Expand.
 * @param {object} layout - From getLayout.
 * @param {boolean} layoutOpen - Whether the Layout panel is open.
 * @returns {{label: string, layout: object|null, details: object|null, collapse: object}}
 */
export function buildControls(layout, layoutOpen) {
    const collapseKey = layout.collapsed ? "Expand" : "Collapse";
    return {
        label: text("Controls.Label"),
        layout: barParts(layout).layoutButton
            ? {
                label: text("Controls.Layout"),
                active: layoutOpen,
                tooltip: buildTooltip({ title: text("Controls.Layout"), subtitle: text("Controls.LayoutHint") }),
            }
            : null,
        details: detailsControl(layout),
        collapse: {
            label: text(`Controls.${collapseKey}`),
            icon: layout.collapsed ? "unfold-more" : "unfold-less",
            collapsed: layout.collapsed,
            tooltip: buildTooltip({ title: text(`Controls.${collapseKey}`), subtitle: text(`Controls.${collapseKey}Hint`) }),
        },
    };
}

/**
 * A segmented control of the panel: one button per choice, the current one pressed. Each
 * button names the layout key and value it sets, and a focus key, so the HUD can put keyboard
 * focus back on it after the panel is drawn again.
 * @param {string} key - The layout key the control sets.
 * @param {Array<string|number>} values - The choices, in order.
 * @param {string|number} current
 * @param {(value: string|number) => string} labelOf
 * @returns {{key: string, label: string, options: Array<object>}}
 */
function segmented(key, values, current, labelOf) {
    return {
        key,
        label: text(`Layout.${key[0].toUpperCase()}${key.slice(1)}.Name`),
        options: values.map((value) => ({
            value: String(value),
            label: labelOf(value),
            active: value === current,
            focusKey: `${key}:${value}`,
        })),
    };
}

/**
 * The component a part hidden for lack of room belongs to (the key numbers are part of the
 * portrait information), and the name the panel's note gives it.
 */
const FIT_PART = Object.freeze({
    utilities: { component: COMPONENT.utilities.id, key: "Layout.Component.utilities" },
    quick: { component: COMPONENT.quick.id, key: "Layout.Component.quick" },
    portraitStats: { component: COMPONENT.portraitInfo.id, key: "Layout.Fit.portraitStats" },
});

/**
 * The component toggles, in COMPONENT's order, leaving out parts the HUD does not offer yet. A
 * component the user turned on but the HUD hides for lack of room is marked (squeezed).
 * @param {Record<string, boolean>} components
 * @param {Array<string>} fitHidden - Parts hidden for lack of room (FIT_ORDER ids).
 * @returns {Array<{id: string, label: string, on: boolean, squeezed: boolean, focusKey: string}>}
 */
function componentToggles(components, fitHidden) {
    const squeezed = new Set(fitHidden.map((id) => FIT_PART[id]?.component));
    return Object.values(COMPONENT)
        .filter((component) => component.offered)
        .map(({ id }) => ({ id, label: text(`Layout.Component.${id}`), on: components[id], squeezed: Boolean(components[id] && squeezed.has(id)), focusKey: `component:${id}` }));
}

/**
 * The note under the component toggles naming the parts hidden for lack of room, or "" when
 * everything fits.
 * @param {Array<string>} fitHidden - FIT_ORDER ids.
 * @returns {string}
 */
function fitNote(fitHidden) {
    const names = fitHidden.filter((id) => FIT_PART[id]).map((id) => text(FIT_PART[id].key));
    if (!names.length) return "";
    return game.i18n.format(`${I18N_PREFIX}.Layout.Fit.Note`, { parts: names.join(", ") });
}

/**
 * The scale slider, in whole percent, as the range partial takes it.
 * @param {number} scale
 * @returns {object}
 */
function scaleSlider(scale) {
    const value = Math.round(scale * PERCENT);
    const min = Math.round(SCALE.min * PERCENT);
    const max = Math.round(SCALE.max * PERCENT);
    return {
        name: "scale",
        label: text("Layout.Scale.Name"),
        value,
        min,
        max,
        step: Math.round(SCALE.step * PERCENT),
        display: scaleText(value),
        fill: rangeFill(value, min, max),
    };
}

/**
 * How far along its track a slider's value sits, in percent, for the track's filled part.
 * @param {number} value
 * @param {number} min
 * @param {number} max
 * @returns {number}
 */
export function rangeFill(value, min, max) {
    if (max <= min) return 0;
    return Math.min(PERCENT, Math.max(0, ((value - min) / (max - min)) * PERCENT));
}

/**
 * The Layout panel: orientation, alignment, components, tray columns, scale, theme, colour,
 * condition icons and Reset position. Components the HUD hides because the bar does not fit the
 * screen are marked, and a note names them, so a part that vanished does not look broken.
 * @param {object} layout - From getLayout.
 * @param {string} conditionDisplay - The Condition icons choice (CONDITION_DISPLAY).
 * @param {Array<string>} [fitHidden] - Parts hidden for lack of room (FIT_ORDER ids).
 * @returns {object}
 */
export function buildLayoutPanel(layout, conditionDisplay, fitHidden = []) {
    return {
        title: text("Layout.Title"),
        orientation: segmented("orientation", Object.values(ORIENTATION), layout.orientation, (value) => text(`Layout.Orientation.${value}`)),
        alignment: segmented("alignment", Object.values(ALIGNMENT), layout.alignment, (value) => text(`Layout.Alignment.${value}`)),
        components: { label: text("Layout.Components.Name"), toggles: componentToggles(layout.components, fitHidden), fitNote: fitNote(fitHidden) },
        columns: segmented("columns", TRAY_COLUMN_CHOICES, layout.columns, (value) => String(value)),
        scale: scaleSlider(layout.scale),
        theme: segmented("theme", Object.values(THEME_CHOICE), layout.theme, (value) => text(`Layout.Theme.${value}`)),
        hue: segmented("hue", Object.keys(HUE), layout.hue, (value) => text(`Layout.Hue.${value}`)),
        conditionIcons: {
            label: text("Layout.ConditionIcons.Name"),
            options: Object.values(CONDITION_DISPLAY).map((value) => ({
                value,
                label: text(`Layout.ConditionIcons.${value}`),
                active: value === conditionDisplay,
            })),
        },
        reset: { label: text("Layout.ResetPosition"), tooltip: buildTooltip({ title: text("Layout.ResetPosition"), subtitle: text("Layout.ResetPositionHint") }) },
    };
}

/**
 * The text of the scale slider's value, for a value in whole percent.
 * @param {number} percent
 * @returns {string}
 */
export function scaleText(percent) {
    return game.i18n.format(`${I18N_PREFIX}.Layout.Scale.Value`, { value: percent });
}
