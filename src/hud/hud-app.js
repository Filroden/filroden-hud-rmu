/**
 * The HUD on the map: a frameless application that shows the followed token's portrait and
 * Actions rail as a bar, and the tray the rail opens beside it. What it does with them is in
 * hud-base.js; this file is about where things go.
 *
 * It is rendered or closed as the followed token changes. Its place on screen is managed here
 * rather than by Foundry's window positioning: see placement.js for the rules.
 *
 * The bar and the tray are drawn at the user's scale (a CSS scale from their top left corner,
 * so placement can work from their unscaled size times the scale). The Layout panel, which opens
 * where a tray opens and takes its place, is not scaled, so its scale slider keeps its size while
 * it is dragged.
 *
 * The Details panel (details-panel.js) is an application of its own, placed apart from the bar.
 * The user turns it on in the Layout panel and off there or with the panel's own close button.
 * While it is on, the HUD opens and closes it with itself, gives it the HUD's look and scale, and
 * tells it which tile the pointer rests on.
 */

import { FIT_ORDER, I18N_PREFIX, LOG_PREFIX, MODULE_ID, ORIENTATION, TEMPLATE } from "../constants.js";
import { getConditionDisplay, getLayout, updateLayout } from "../settings.js";
import { DetailsPanel } from "./details-panel.js";
import { fitBarParts } from "./fit.js";
import { hudThemeClasses, HudBase, PART, remInPixels, TOOLTIP_SCALE_PROPERTY, viewportSize } from "./hud-base.js";
import { buildLayoutPanel } from "./layout-panel.js";
import { anchorForHudBox, clampBox, defaultAnchor, hudBoxForAnchor, scaledSize, trayBox } from "./placement.js";
import { buildTrayView } from "./trays.js";

/** Space kept between the HUD (or its tray) and the screen's edges, in rem. */
const SCREEN_MARGIN_REM = 0.5;

/** Space between the HUD and its open tray, in rem. */
const TRAY_GAP_REM = 0.4;

/** Space between the HUD's default place and Foundry's hotbar, in rem. */
const HOTBAR_GAP_REM = 0.5;

/** Distance of the HUD's default place from the screen's bottom when there is no hotbar, in rem. */
const NO_HOTBAR_OFFSET_REM = 5;

/** Classes on the HUD's element for each layout choice, so the stylesheet can follow them. */
const LAYOUT_CLASS_PREFIX = Object.freeze({ alignment: "align-" });

/** Class on the HUD's element while it is collapsed. */
const COLLAPSED_CLASS = "collapsed";

/** The CSS variable that scales the bar and the tray (see the stylesheet). */
const SCALE_PROPERTY = "--fhud-rmu-scale";

/** The main mouse button, the only one that drags the HUD. */
const MAIN_BUTTON = 0;

/** Selectors of the HUD's elements that code reaches. */
const SELECTOR = Object.freeze({
    bar: ".fhud-rmu-bar",
    grip: ".fhud-rmu-grip",
    tray: ".fhud-rmu-tray",
    layout: ".fhud-rmu-layout",
});

/** The id of the canvas element; a press on it closes an open tray. */
const CANVAS_ELEMENT_ID = "board";

/**
 * An element's size without transforms.
 * @param {HTMLElement} element
 * @returns {{width: number, height: number}}
 */
function elementSize(element) {
    return { width: element.offsetWidth, height: element.offsetHeight };
}

export class FilrodenHud extends HudBase {
    /** @override */
    static DEFAULT_OPTIONS = {
        id: MODULE_ID,
        window: { frame: false, positioned: false },
        actions: {
            toggleCollapse: FilrodenHud.#onToggleCollapse,
            togglePin: FilrodenHud.#onTogglePin,
            resetPosition: FilrodenHud.#onResetPosition,
        },
    };

    /** @override */
    static PARTS = {
        bar: { template: TEMPLATE.bar },
        tray: { template: TEMPLATE.tray },
        layout: { template: TEMPLATE.layout },
    };

    /** The bar parts (FIT_ORDER ids) hidden at the last placement because the bar did not fit. */
    #fitHidden = [];

    /** The HUD's saved anchor, kept here so a drag can update it at once; null means the default place. */
    #anchor = getLayout().anchor;

    /** The HUD's box while it is being dragged by its grip, or null. */
    #dragBox = null;

    /** The Details panel, opened and closed with the HUD while the user has it turned on. */
    #details = new DetailsPanel({ onDismiss: () => this.#dismissDetails() });

    /**
     * Places the HUD again (after the window was resized, for example). The saved anchor is kept,
     * so making the window larger again puts the HUD back where it was.
     */
    reposition() {
        if (this.rendered) this.#place();
    }

    /**
     * Moves the HUD and the Details panel back to their default places.
     * @returns {Promise<void>}
     */
    async resetPosition() {
        this.#anchor = null;
        await updateLayout({ anchor: null, details: { anchor: null } });
        this.reposition();
        this.#details.place();
        ui.notifications.info(game.i18n.localize(`${I18N_PREFIX}.Notify.PositionReset`));
    }

    /**
     * Closes the Layout panel, and the open tray unless it is pinned, when the user presses on
     * the canvas. Registered on the document, in the capture phase, so it sees the press before
     * the canvas handles it.
     * @param {PointerEvent} event
     */
    onDocumentPointerDown(event) {
        if (event.target?.id !== CANVAS_ELEMENT_ID) return;
        const closeTray = Boolean(this._openTray) && !getLayout().pinned;
        if (!closeTray && !this._layoutOpen) return;
        if (closeTray) this._resetTray();
        this._layoutOpen = false;
        this._renderParts(PART.bar, PART.tray, PART.layout);
    }

    /** @override */
    async retire() {
        await super.retire();
        await this.#details.hide();
    }

    /** @override */
    async _showNothing() {
        await this.#hide();
    }

    /** @override */
    _layoutPanel(layout) {
        return buildLayoutPanel(layout, getConditionDisplay(), this.#fitHidden);
    }

    /** @override */
    _trayView(filters, layout) {
        return this._keepTrayView(buildTrayView(this._trayData, { ...this._trayState(filters), columns: layout.columns, pinned: layout.pinned }));
    }

    /** @override */
    _takesDetails(_event) {
        return this.#details.rendered;
    }

    /** @override */
    _showDetails(element) {
        const details = this._detailsOf(element);
        if (details) this.#details.show(details);
    }

    /** @override */
    _clearDetails() {
        this.#details.clear();
    }

    /** @override */
    _applyScale(_released) {
        this.#place();
    }

    /** @override */
    async _onRender(context, options) {
        await super._onRender(context, options);
        this.#applyLayoutClasses();
        const parts = options.parts ?? Object.values(PART);
        if (parts.includes(PART.bar)) this.element.querySelector(SELECTOR.grip)?.addEventListener("pointerdown", (event) => this.#onGripPointerDown(event));
        this.#place();
        this.#syncDetails();
    }

    /**
     * Opens the Details panel while the user has it turned on and the HUD is expanded, and closes
     * it otherwise, giving it the HUD's look.
     */
    #syncDetails() {
        const layout = getLayout();
        const wanted = Boolean(this._token) && layout.details.open && !layout.collapsed;
        if (!wanted) {
            this._cancelHover();
            this.#details.hide();
            return;
        }
        this.#details.setLook({ themeClasses: hudThemeClasses(), scale: this._scale(layout) });
        this.#details.open();
    }

    /** Sets the classes the stylesheet uses for the orientation, alignment and collapsed state. */
    #applyLayoutClasses() {
        const { orientation, alignment, collapsed } = getLayout();
        const classes = this.element.classList;
        for (const value of Object.values(ORIENTATION)) classes.toggle(value, value === orientation);
        for (const name of [...classes]) {
            if (name.startsWith(LAYOUT_CLASS_PREFIX.alignment)) classes.remove(name);
        }
        classes.add(`${LAYOUT_CLASS_PREFIX.alignment}${alignment}`);
        classes.toggle(COLLAPSED_CLASS, collapsed);
    }

    /**
     * Closes the HUD and forgets the token it showed. An open tray is closed too, so the HUD
     * does not reappear with a tray open the next time a token is selected, unless it is pinned:
     * a pinned tray opens again for the next token that has it (switching tokens can pass
     * through a moment with none selected). The Layout panel always closes.
     */
    async #hide() {
        this._token = null;
        this._trayData = null;
        const pinnedTray = getLayout().pinned ? this._openTray : null;
        this._resetTray();
        this._openTray = pinnedTray;
        this._layoutOpen = false;
        this._cancelHover();
        await this.#details.hide();
        if (this.rendered) await this.close({ animate: false });
    }

    /**
     * The anchor in use: the one saved or moved to, or the default place.
     * @param {number} rem - Pixels in one rem.
     * @returns {{x: number, y: number}}
     */
    #currentAnchor(rem) {
        if (this.#anchor) return this.#anchor;
        const hotbarTop = document.getElementById("hotbar")?.getBoundingClientRect().top ?? null;
        return defaultAnchor({
            viewport: viewportSize(),
            hotbarTop,
            gap: HOTBAR_GAP_REM * rem,
            fallbackOffset: NO_HOTBAR_OFFSET_REM * rem,
        });
    }

    /**
     * The bar's size on screen: its unscaled size times the scale it is drawn at.
     * @param {HTMLElement} bar
     * @param {number} scale
     * @returns {{width: number, height: number}}
     */
    #barSize(bar, scale) {
        return scaledSize(elementSize(bar), scale);
    }

    /** Places the HUD on its anchor (or where it is being dragged), then its tray and Layout panel. */
    #place() {
        const bar = this.element?.querySelector(SELECTOR.bar);
        if (!bar) return;
        const layout = getLayout();
        const scale = this._scale(layout);
        this.element.style.setProperty(SCALE_PROPERTY, String(scale));
        document.documentElement.style.setProperty(TOOLTIP_SCALE_PROPERTY, String(scale));
        const rem = remInPixels();
        // A drag only moves the bar, so what fits is left as it was at the drag's start.
        if (!this.#dragBox) this.#fitBar(bar, scale, layout, SCREEN_MARGIN_REM * rem);
        const size = this.#barSize(bar, scale);
        const box = this.#dragBox ?? hudBoxForAnchor({
            anchor: this.#currentAnchor(rem),
            size,
            viewport: viewportSize(),
            layout,
            margin: SCREEN_MARGIN_REM * rem,
        });
        this.element.style.left = `${box.left}px`;
        this.element.style.top = `${box.top}px`;
        const placing = { hudBox: box, hudSize: size, layout, rem };
        this.#placeBeside(this.element.querySelector(SELECTOR.tray), scale, placing);
        this.#placeBeside(this.element.querySelector(SELECTOR.layout), 1, placing);
        if (!this.#dragBox) this.#details.setLook({ themeClasses: hudThemeClasses(), scale });
    }

    /**
     * Hides bar parts, in FIT_ORDER, until the bar fits the screen at its scale: its width in a
     * horizontal HUD, its height in a vertical one, inside the screen's margins. Every part is
     * shown again first, so a larger window or a smaller scale brings them back.
     *
     * The parts are hidden with a class rather than by drawing the bar again: this runs while
     * the HUD is placed, before the browser paints, so the bar never shows at a size that does
     * not fit, and nothing is saved (the user's components are unchanged).
     * @param {HTMLElement} bar
     * @param {number} scale
     * @param {object} layout - From getLayout.
     * @param {number} margin - Space kept between the HUD and the screen's edges, in pixels.
     */
    #fitBar(bar, scale, layout, margin) {
        const vertical = layout.orientation === ORIENTATION.vertical;
        const viewport = viewportSize();
        const room = (vertical ? viewport.height : viewport.width) - 2 * margin;
        const fits = () => {
            const size = this.#barSize(bar, scale);
            return (vertical ? size.height : size.width) <= room;
        };
        this.#setFitHidden(fitBarParts(bar, FIT_ORDER, fits));
    }

    /**
     * Keeps the list of parts hidden for lack of room, and draws the Layout panel again when it
     * changes, since the panel names them. While the scale slider is being dragged the panel is
     * left alone (drawing it again would replace the slider under the pointer); releasing the
     * slider places the HUD again, which catches up.
     * @param {Array<string>} hidden - FIT_ORDER ids.
     */
    #setFitHidden(hidden) {
        const changed = hidden.join() !== this.#fitHidden.join();
        this.#fitHidden = hidden;
        if (changed && this._layoutOpen && this._scalePreview === null) this._renderParts(PART.layout);
    }

    /**
     * Places the open tray, or the Layout panel, beside the HUD where a tray opens, in the HUD's
     * own coordinates (both are inside the HUD's element). The tray is drawn at the HUD's scale;
     * the panel at its normal size.
     * @param {HTMLElement|null} element
     * @param {number} scale - The scale the element is drawn at.
     * @param {{hudBox: object, hudSize: object, layout: object, rem: number}} placing
     */
    #placeBeside(element, scale, { hudBox, hudSize, layout, rem }) {
        if (!element || element.hidden) return;
        const box = trayBox({
            hudBox,
            hudSize,
            traySize: scaledSize(elementSize(element), scale),
            viewport: viewportSize(),
            layout,
            gap: TRAY_GAP_REM * rem,
            margin: SCREEN_MARGIN_REM * rem,
        });
        element.style.left = `${box.left - hudBox.left}px`;
        element.style.top = `${box.top - hudBox.top}px`;
    }

    /**
     * Starts dragging the HUD by its grip. The HUD follows the pointer as a box, kept on screen;
     * when the drag ends, the box's aligned edge becomes the saved anchor. Saving only at the end
     * keeps the drag smooth and writes the setting once.
     *
     * The move and end listeners are on the window rather than the grip: a refresh can re-render
     * the HUD during a drag (an actor update from another user, for example), which replaces the
     * grip element, and listeners on the old grip would then never hear the drag end.
     * @param {PointerEvent} event
     */
    #onGripPointerDown(event) {
        if (event.button !== MAIN_BUTTON) return;
        event.preventDefault();
        const rect = this.element.getBoundingClientRect();
        const start = { x: event.clientX, y: event.clientY, left: rect.left, top: rect.top };
        const margin = SCREEN_MARGIN_REM * remInPixels();
        const scale = this._scale(getLayout());

        const onMove = (moveEvent) => {
            const bar = this.element?.querySelector(SELECTOR.bar);
            if (!bar) return;
            const moved = { left: start.left + moveEvent.clientX - start.x, top: start.top + moveEvent.clientY - start.y };
            this.#dragBox = clampBox(moved, this.#barSize(bar, scale), viewportSize(), margin);
            this.#place();
        };
        const onEnd = () => {
            window.removeEventListener("pointermove", onMove);
            window.removeEventListener("pointerup", onEnd);
            window.removeEventListener("pointercancel", onEnd);
            this.#finishDrag();
        };
        window.addEventListener("pointermove", onMove);
        window.addEventListener("pointerup", onEnd);
        window.addEventListener("pointercancel", onEnd);
    }

    /**
     * Ends a drag: turns the dragged box into an anchor, saves it and places the HUD from it.
     * A drag that ends after the HUD was closed only forgets the box.
     */
    #finishDrag() {
        const box = this.#dragBox;
        this.#dragBox = null;
        const bar = this.element?.querySelector(SELECTOR.bar);
        if (!box || !bar) return;
        const layout = getLayout();
        this.#anchor = anchorForHudBox({ box, size: this.#barSize(bar, this._scale(layout)), viewport: viewportSize(), layout });
        updateLayout({ anchor: this.#anchor }).catch((error) => console.error(`${LOG_PREFIX} Could not save the HUD's place:`, error));
        this.#place();
    }

    /**
     * The Details panel's close button: turns the panel off, as the Layout panel's Hidden does.
     * The choice is saved with the layout, and the panel forgets what it showed.
     * @returns {Promise<void>}
     */
    async #dismissDetails() {
        this.#details.clear();
        game.tooltip?.deactivate();
        await this._changeLayout({ details: { open: false } });
    }

    /**
     * Collapses the HUD to its grip, portrait and Collapse button, or expands it again. The open
     * tray (pinned or not) and the Layout panel close.
     * @this {FilrodenHud}
     * @returns {Promise<void>}
     */
    static async #onToggleCollapse() {
        const collapsed = !getLayout().collapsed;
        if (collapsed) {
            this._resetTray();
            this._layoutOpen = false;
        }
        game.tooltip?.deactivate();
        await this._changeLayout({ collapsed });
    }

    /**
     * Pins the open tray, or unpins it. The choice is saved with the layout, so it applies to
     * every tray and survives a reload.
     * @this {FilrodenHud}
     * @returns {Promise<void>}
     */
    static async #onTogglePin() {
        await updateLayout({ pinned: !getLayout().pinned });
        this._renderParts(PART.tray);
    }

    /**
     * Moves the HUD back to its default place (the Layout panel's Reset position).
     * @this {FilrodenHud}
     * @returns {Promise<void>}
     */
    static async #onResetPosition() {
        await this.resetPosition();
    }
}
