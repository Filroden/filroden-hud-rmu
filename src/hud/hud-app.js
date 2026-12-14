/**
 * The HUD: a frameless application that shows the followed token's portrait and Actions rail,
 * and the tray the rail opens.
 *
 * It is created once, when the game is ready, and rendered or closed as the followed token
 * changes. It has two parts: "bar" (grip, portrait, rail) and "tray", so the tray can be
 * re-rendered on its own. Its place on screen is managed here rather than by Foundry's window
 * positioning: see placement.js for the rules.
 */

import { HUE_CLASS, I18N_PREFIX, LOG_PREFIX, MODULE_ID, ORIENTATION, TEMPLATE, THEME_CLASS, TOOLTIP_CLASS } from "../constants.js";
import { buildTooltip, setTooltipTheme } from "../format.js";
import { deriveExtendedData } from "../rmu/derive.js";
import { getLayout, isHudEnabled, updateLayout } from "../settings.js";
import { anchorForHudBox, clampBox, defaultAnchor, hudBoxForAnchor, trayBox } from "./placement.js";
import { buildPortrait } from "./portrait.js";
import { resolveHudToken } from "./token-follow.js";
import { buildRail, buildTrayData, buildTrayFrame, trayHasTiles } from "./trays.js";

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;

/** Wait after the last change before refreshing, so a burst of changes gives one refresh. */
const REFRESH_DELAY_MS = 50;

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

/** The main mouse button, the only one that drags the HUD. */
const MAIN_BUTTON = 0;

/** Selectors of the HUD's elements that code reaches. */
const SELECTOR = Object.freeze({
    bar: ".fhud-rmu-bar",
    grip: ".fhud-rmu-grip",
    tray: ".fhud-rmu-tray",
});

/** The id of the canvas element; a press on it closes an open tray. */
const CANVAS_ELEMENT_ID = "board";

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
 * An element's size without transforms.
 * @param {HTMLElement} element
 * @returns {{width: number, height: number}}
 */
function elementSize(element) {
    return { width: element.offsetWidth, height: element.offsetHeight };
}

/**
 * The colour scheme the user chose for Foundry's interface: "dark", "light", or "" to follow the
 * browser.
 * @returns {string}
 */
function interfaceSchemeSetting() {
    try {
        return game.settings.get("core", "uiConfig")?.colorScheme?.interface ?? "";
    } catch {
        return "";
    }
}

/**
 * The colour scheme of Foundry's interface (the sidebar, hotbar and other on-screen controls),
 * which the HUD follows: the user's choice in Foundry's interface settings, then the theme class
 * Foundry gives the interface or page, then the browser's preference.
 * @returns {string} One of THEME_CLASS.
 */
function interfaceThemeClass() {
    const scheme = interfaceSchemeSetting();
    if (scheme === "light") return THEME_CLASS.light;
    if (scheme === "dark") return THEME_CLASS.dark;
    for (const element of [document.getElementById("interface"), document.body]) {
        if (element?.classList.contains(THEME_CLASS.light)) return THEME_CLASS.light;
        if (element?.classList.contains(THEME_CLASS.dark)) return THEME_CLASS.dark;
    }
    return globalThis.matchMedia?.("(prefers-color-scheme: light)").matches ? THEME_CLASS.light : THEME_CLASS.dark;
}

/**
 * The HUD's theme and hue classes, for its parts and its tooltips.
 * @returns {string}
 */
function hudThemeClasses() {
    return `${interfaceThemeClass()} ${HUE_CLASS}`;
}

export class FilrodenHud extends HandlebarsApplicationMixin(ApplicationV2) {
    /** @override */
    static DEFAULT_OPTIONS = {
        id: MODULE_ID,
        tag: "section",
        classes: ["fhud-rmu"],
        window: { frame: false, positioned: false },
        actions: {
            openSheet: FilrodenHud.#onOpenSheet,
            toggleTray: FilrodenHud.#onToggleTray,
        },
    };

    /** @override */
    static PARTS = {
        bar: { template: TEMPLATE.bar },
        tray: { template: TEMPLATE.tray },
    };

    /** The token the HUD shows, or null while it is hidden. */
    #token = null;

    /** The tiles of every tray for the shown actor (see trays.js), rebuilt on each refresh. */
    #trayData = null;

    /** The id of the open tray, or null. */
    #openTray = null;

    /** Counts refreshes, so a slow refresh that a newer one has overtaken does not render. */
    #refreshCount = 0;

    /** The HUD's saved anchor, kept here so a drag can update it at once; null means the default place. */
    #anchor = getLayout().anchor;

    /** The HUD's box while it is being dragged by its grip, or null. */
    #dragBox = null;

    /** Refreshes the HUD once a burst of changes has settled. */
    scheduleRefresh = foundry.utils.debounce(() => this.refresh(), REFRESH_DELAY_MS);

    /**
     * Works out which token to show, derives its extended data and renders the HUD, or closes
     * the HUD when there is nothing to show.
     * @returns {Promise<void>}
     */
    async refresh() {
        const count = ++this.#refreshCount;
        const token = isHudEnabled() ? resolveHudToken() : null;
        if (!token) {
            await this.#hide();
            return;
        }
        await deriveExtendedData(token, token.actor);
        if (count !== this.#refreshCount) return;
        this.#token = token;
        setTooltipTheme(hudThemeClasses());
        this.#trayData = buildTrayData(token.actor);
        if (this.#openTray && !trayHasTiles(this.#trayData, this.#openTray)) this.#openTray = null;
        try {
            await this.render({ force: true });
        } catch (error) {
            console.error(`${LOG_PREFIX} The HUD could not be rendered:`, error);
        }
    }

    /**
     * Whether an actor is the one the HUD shows. A token that is not linked to its actor has its
     * own copy of the actor, which shares the actor's id, so ids are compared.
     * @param {Actor|null} actor
     * @returns {boolean}
     */
    isShowingActor(actor) {
        const shown = this.#token?.actor;
        return Boolean(shown && actor && (actor === shown || actor.id === shown.id));
    }

    /**
     * Whether a token document is the one the HUD shows.
     * @param {TokenDocument|null} tokenDocument
     * @returns {boolean}
     */
    isShowingToken(tokenDocument) {
        return Boolean(this.#token && tokenDocument && tokenDocument.id === this.#token.id);
    }

    /**
     * Closes the open tray.
     * @returns {boolean} True if a tray was open.
     */
    closeTray() {
        if (!this.#openTray) return false;
        this.#openTray = null;
        this.#renderTrayParts();
        return true;
    }

    /**
     * Places the HUD again (after the window was resized, for example). The saved anchor is kept,
     * so making the window larger again puts the HUD back where it was.
     */
    reposition() {
        if (this.rendered) this.#place();
    }

    /** Applies a changed orientation or alignment. */
    applyLayout() {
        if (this.rendered) this.render();
    }

    /**
     * Moves the HUD back to its default place.
     * @returns {Promise<void>}
     */
    async resetPosition() {
        this.#anchor = null;
        await updateLayout({ anchor: null });
        this.reposition();
        ui.notifications.info(game.i18n.localize(`${I18N_PREFIX}.Notify.PositionReset`));
    }

    /**
     * Closes the open tray when the user presses on the canvas. Registered on the document, in
     * the capture phase, so it sees the press before the canvas handles it.
     * @param {PointerEvent} event
     */
    onDocumentPointerDown(event) {
        if (this.#openTray && event.target?.id === CANVAS_ELEMENT_ID) this.closeTray();
    }

    /** @override */
    async _prepareContext(options) {
        const context = await super._prepareContext(options);
        const themeClasses = hudThemeClasses();
        setTooltipTheme(themeClasses);
        return {
            ...context,
            themeClasses,
            tooltipClass: TOOLTIP_CLASS,
            hudLabel: game.i18n.localize(`${I18N_PREFIX}.Hud.Label`),
            railLabel: game.i18n.localize(`${I18N_PREFIX}.Hud.Actions`),
            gripLabel: game.i18n.localize(`${I18N_PREFIX}.Tooltip.Drag`),
            gripTooltip: buildTooltip({ title: game.i18n.localize(`${I18N_PREFIX}.Tooltip.Drag`) }),
            portrait: this.#token ? buildPortrait(this.#token) : null,
            rail: buildRail(this.#trayData, this.#openTray),
            tray: buildTrayFrame(this.#trayData, this.#openTray),
        };
    }

    /** @override */
    async _onRender(context, options) {
        await super._onRender(context, options);
        this.#applyLayoutClasses();
        this.element.setAttribute("aria-label", context.hudLabel);
        this.element.querySelector(SELECTOR.grip)?.addEventListener("pointerdown", (event) => this.#onGripPointerDown(event));
        this.#place();
    }

    /** Sets the classes the stylesheet uses for the orientation and alignment. */
    #applyLayoutClasses() {
        const { orientation, alignment } = getLayout();
        const classes = this.element.classList;
        for (const value of Object.values(ORIENTATION)) classes.toggle(value, value === orientation);
        for (const name of [...classes]) {
            if (name.startsWith(LAYOUT_CLASS_PREFIX.alignment)) classes.remove(name);
        }
        classes.add(`${LAYOUT_CLASS_PREFIX.alignment}${alignment}`);
    }

    /**
     * Closes the HUD and forgets the token it showed. An open tray is closed too, so the HUD
     * does not reappear with a tray open the next time a token is selected.
     */
    async #hide() {
        this.#token = null;
        this.#trayData = null;
        this.#openTray = null;
        if (this.rendered) await this.close({ animate: false });
    }

    /** Re-renders the rail (for its active button) and the tray. */
    #renderTrayParts() {
        if (this.rendered) this.render({ parts: ["bar", "tray"] });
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

    /** Places the HUD on its anchor (or where it is being dragged), then its tray. */
    #place() {
        const bar = this.element?.querySelector(SELECTOR.bar);
        if (!bar) return;
        const rem = remInPixels();
        const size = elementSize(bar);
        const box = this.#dragBox ?? hudBoxForAnchor({
            anchor: this.#currentAnchor(rem),
            size,
            viewport: viewportSize(),
            layout: getLayout(),
            margin: SCREEN_MARGIN_REM * rem,
        });
        this.element.style.left = `${box.left}px`;
        this.element.style.top = `${box.top}px`;
        this.#placeTray(box, size, rem);
    }

    /**
     * Places the open tray beside the HUD, in the HUD's own coordinates (the tray is inside the
     * HUD's element).
     * @param {{left: number, top: number}} hudBox
     * @param {{width: number, height: number}} hudSize
     * @param {number} rem
     */
    #placeTray(hudBox, hudSize, rem) {
        const tray = this.element.querySelector(SELECTOR.tray);
        if (!tray || tray.hidden) return;
        const box = trayBox({
            hudBox,
            hudSize,
            traySize: elementSize(tray),
            viewport: viewportSize(),
            layout: getLayout(),
            gap: TRAY_GAP_REM * rem,
            margin: SCREEN_MARGIN_REM * rem,
        });
        tray.style.left = `${box.left - hudBox.left}px`;
        tray.style.top = `${box.top - hudBox.top}px`;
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

        const onMove = (moveEvent) => {
            const bar = this.element?.querySelector(SELECTOR.bar);
            if (!bar) return;
            const moved = { left: start.left + moveEvent.clientX - start.x, top: start.top + moveEvent.clientY - start.y };
            this.#dragBox = clampBox(moved, elementSize(bar), viewportSize(), margin);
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
        this.#anchor = anchorForHudBox({ box, size: elementSize(bar), viewport: viewportSize(), layout: getLayout() });
        updateLayout({ anchor: this.#anchor }).catch((error) => console.error(`${LOG_PREFIX} Could not save the HUD's place:`, error));
        this.#place();
    }

    /**
     * Opens the shown actor's sheet (the portrait image's click).
     * @this {FilrodenHud}
     */
    static #onOpenSheet() {
        this.#token?.actor?.sheet?.render({ force: true });
    }

    /**
     * Opens a tray from the Actions rail, or closes it when it is already open.
     * @this {FilrodenHud}
     * @param {PointerEvent} _event
     * @param {HTMLElement} target - The rail button, whose data-tray names the tray.
     */
    static #onToggleTray(_event, target) {
        const trayId = target.dataset.tray;
        this.#openTray = this.#openTray === trayId ? null : trayId;
        this.#renderTrayParts();
    }
}
