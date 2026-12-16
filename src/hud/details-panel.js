/**
 * The Details panel: a frameless panel, apart from the HUD's bar, that shows the full
 * description of the tile the pointer rests on (a spell, a skill, an attack's weapon, a magic
 * item, a spell list's notes). Tooltips keep the short facts beside the pointer; the panel shows
 * the name and the description only.
 *
 * The HUD creates the panel, opens and closes it with itself (the user turns it on in the Layout
 * panel), and passes it the tile to show, its theme classes and its scale. The panel's close
 * button calls the HUD back (the `onDismiss` option), which turns it off. The panel places itself: the user
 * moves it by its own grip, and its place is saved with the layout (its top left corner as
 * fractions of the viewport; see placement.js). It has the HUD's look and is drawn at the HUD's
 * scale.
 */

import { DETAILS, LOG_PREFIX, MODULE_ID, TEMPLATE } from "../constants.js";
import { getLayout, updateLayout } from "../settings.js";
import { buildDetailsView } from "./details-view.js";
import { anchorForPanelBox, clampBox, defaultPanelBox, panelBoxForAnchor, scaledSize } from "./placement.js";

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;

/** Space kept between the panel and the screen's edges, in rem. */
const SCREEN_MARGIN_REM = 0.5;

/** The CSS variable that scales the panel (see the stylesheet). */
const SCALE_PROPERTY = "--fhud-rmu-scale";

/** The main mouse button, the only one that drags the panel. */
const MAIN_BUTTON = 0;

/** Selectors of the panel's elements that code reaches. */
const SELECTOR = Object.freeze({
    panel: ".fhud-rmu-details",
    grip: ".fhud-rmu-details-grip",
    sidebar: "#sidebar",
});

/** How Foundry enriches the descriptions: as the system's sheets do, so links and inline rolls work. */
const ENRICH_OPTIONS = Object.freeze({ secrets: false, documents: true, rolls: true });

/**
 * Pixels in one rem, read from the document's root font size.
 * @returns {number}
 */
function remInPixels() {
    return Number.parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
}

/**
 * The viewport's size.
 * @returns {{width: number, height: number}}
 */
function viewportSize() {
    return { width: window.innerWidth, height: window.innerHeight };
}

/**
 * The left edge of Foundry's sidebar, or null when it is not shown.
 * @returns {number|null}
 */
function sidebarLeft() {
    const rect = document.querySelector(SELECTOR.sidebar)?.getBoundingClientRect();
    return rect && rect.width > 0 ? rect.left : null;
}

/**
 * Enriches a description as Foundry does for a sheet, so content links and inline rolls work.
 * Foundry's own page-wide listeners handle clicks on them. A failure leaves the text as it was.
 * @param {string} html
 * @returns {Promise<string>}
 */
async function enrich(html) {
    try {
        return await foundry.applications.ux.TextEditor.implementation.enrichHTML(html, ENRICH_OPTIONS);
    } catch (error) {
        console.warn(`${LOG_PREFIX} A description could not be enriched:`, error);
        return html;
    }
}

export class DetailsPanel extends HandlebarsApplicationMixin(ApplicationV2) {
    /** @override */
    static DEFAULT_OPTIONS = {
        id: `${MODULE_ID}-details`,
        tag: "section",
        classes: ["fhud-rmu", "fhud-rmu-details-app"],
        window: { frame: false, positioned: false },
        actions: {
            dismiss: DetailsPanel.#onDismiss,
        },
    };

    /** @override */
    static PARTS = {
        panel: { template: TEMPLATE.details },
    };

    /** What the panel shows ({title, subtitle, html}), or null for the prompt. */
    #shown = null;

    /** Counts what the panel was asked to show, so a description that arrives late is dropped. */
    #request = 0;

    /** The HUD's theme and hue classes. */
    #themeClasses = "";

    /** The scale the panel is drawn at (the HUD's). */
    #scale = 1;

    /** The panel's box while it is being dragged by its grip, or null. */
    #dragBox = null;

    /** Whether the panel's first render is under way, so a second call to open waits for it. */
    #opening = false;

    /** Whether the panel was asked to close while its first render was under way. */
    #closeWhenOpen = false;

    /**
     * Shows a tile's details: its name and subtitle, and its description once it has been read
     * and enriched. If another tile is asked for before then, this one is dropped.
     * @param {{title: string, subtitle: string, describe: () => Promise<string>}} details
     * @returns {Promise<void>}
     */
    async show(details) {
        const request = ++this.#request;
        const raw = await details.describe();
        const html = raw ? await enrich(raw) : "";
        if (request !== this.#request) return;
        this.#shown = { title: details.title, subtitle: details.subtitle, html };
        this.#draw();
    }

    /** Goes back to the prompt (another token was chosen, or the panel was closed). */
    clear() {
        this.#request += 1;
        if (!this.#shown) return;
        this.#shown = null;
        this.#draw();
    }

    /**
     * Takes the HUD's look: its theme classes (drawn again when they change) and its scale
     * (placed again).
     * @param {{themeClasses: string, scale: number}} look
     */
    setLook({ themeClasses, scale }) {
        const themeChanged = themeClasses !== this.#themeClasses;
        this.#themeClasses = themeClasses;
        this.#scale = scale;
        if (!this.rendered) return;
        if (themeChanged) this.#draw();
        else this.place();
    }

    /**
     * Opens the panel if it is not open.
     * @returns {Promise<void>}
     */
    async open() {
        this.#closeWhenOpen = false;
        if (this.rendered || this.#opening) return;
        this.#opening = true;
        try {
            await this.render({ force: true });
        } catch (error) {
            console.error(`${LOG_PREFIX} The details panel could not be rendered:`, error);
        } finally {
            this.#opening = false;
        }
        if (this.#closeWhenOpen) await this.hide();
    }

    /**
     * Closes the panel if it is open.
     * @returns {Promise<void>}
     */
    async hide() {
        this.#closeWhenOpen = this.#opening;
        if (this.rendered) await this.close({ animate: false });
    }

    /**
     * The close button: hands the choice to the HUD (the `onDismiss` option), which turns the
     * panel off with the layout, so the Layout panel shows Hidden.
     * @this {DetailsPanel}
     */
    static #onDismiss() {
        this.options.onDismiss?.();
    }

    /** @override */
    async _prepareContext(options) {
        const context = await super._prepareContext(options);
        return { ...context, ...buildDetailsView({ shown: this.#shown, themeClasses: this.#themeClasses }) };
    }

    /** @override */
    async _onRender(context, options) {
        await super._onRender(context, options);
        this.element.setAttribute("aria-label", context.title);
        this.element.querySelector(SELECTOR.grip)?.addEventListener("pointerdown", (event) => this.#onGripPointerDown(event));
        this.place();
    }

    /**
     * Places the panel on its saved anchor (or where it is being dragged), at its scaled size and
     * kept on screen; without an anchor, at its first place beside Foundry's sidebar.
     */
    place() {
        const panel = this.element?.querySelector(SELECTOR.panel);
        if (!panel) return;
        this.element.style.setProperty(SCALE_PROPERTY, String(this.#scale));
        const rem = remInPixels();
        const size = this.#size(panel);
        const viewport = viewportSize();
        const margin = SCREEN_MARGIN_REM * rem;
        const anchor = getLayout().details.anchor;
        let box = this.#dragBox;
        if (!box && anchor) box = panelBoxForAnchor({ anchor, size, viewport, margin });
        box ??= defaultPanelBox({ size, viewport, sidebarLeft: sidebarLeft(), top: DETAILS.topRem * rem, gap: DETAILS.sidebarGapRem * rem, margin });
        this.element.style.left = `${box.left}px`;
        this.element.style.top = `${box.top}px`;
    }

    /** Draws the panel again if it is open. */
    #draw() {
        if (this.rendered) this.render();
    }

    /**
     * The panel's size on screen: its unscaled size times its scale.
     * @param {HTMLElement} panel
     * @returns {{width: number, height: number}}
     */
    #size(panel) {
        return scaledSize({ width: panel.offsetWidth, height: panel.offsetHeight }, this.#scale);
    }

    /**
     * Starts dragging the panel by its grip. The panel follows the pointer, kept on screen; when
     * the drag ends, its top left corner is saved as its anchor. The move and end listeners are
     * on the window, since a render during the drag replaces the grip.
     * @param {PointerEvent} event
     */
    #onGripPointerDown(event) {
        if (event.button !== MAIN_BUTTON) return;
        event.preventDefault();
        const rect = this.element.getBoundingClientRect();
        const start = { x: event.clientX, y: event.clientY, left: rect.left, top: rect.top };
        const margin = SCREEN_MARGIN_REM * remInPixels();

        const onMove = (moveEvent) => {
            const panel = this.element?.querySelector(SELECTOR.panel);
            if (!panel) return;
            const moved = { left: start.left + moveEvent.clientX - start.x, top: start.top + moveEvent.clientY - start.y };
            this.#dragBox = clampBox(moved, this.#size(panel), viewportSize(), margin);
            this.place();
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

    /** Ends a drag: saves the dragged box's top left corner as the panel's anchor. */
    #finishDrag() {
        const box = this.#dragBox;
        if (!box) return;
        const anchor = anchorForPanelBox({ box, viewport: viewportSize() });
        updateLayout({ details: { anchor } })
            .catch((error) => console.error(`${LOG_PREFIX} Could not save the details panel's place:`, error))
            .finally(() => {
                this.#dragBox = null;
                this.place();
            });
    }
}
