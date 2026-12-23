/**
 * The HUD in a window: an ordinary Foundry window that the user can move, resize and leave open
 * beside the map, with every area inside it (the bar, the tray, the details and the Layout panel).
 * What it does with them is in hud-base.js; this file is about how they share the window.
 *
 * The window's own size decides the arrangement (see window-fit.js), and a class on the window
 * tells the stylesheet which it is. The tray is always open and fills the space it has: how many
 * columns and rows of tiles fit is measured after each render and each change of size, and the
 * tray is drawn again when that changed.
 *
 * Details show in an area of their own while there is room and the user has them on. By touch
 * (press and hold), and from the right-click menu where there is no such area, they are held open
 * instead: they then carry the tile's facts and commands too, and stay until closed.
 *
 * Foundry can detach the window into a browser window of its own (Detach Window in its menu), on
 * another screen for example. The code keeps running in the main page, so anything about the
 * page goes through _document and _view, never document or window. Rolls, sheets and notices still
 * open in the main window; while detached, the window says so in a short message of its own.
 * Detached is remembered over a reload.
 *
 * Closing the window puts the HUD back on the map, through the onModeChange option, so the HUD
 * cannot be lost. Escape does not close it.
 */

import { HUD_MODE, HUD_WINDOW, I18N_PREFIX, LOG_PREFIX, MODULE_ID, ORIENTATION, QUICK_TRAY_ID, TEMPLATE, TRAY } from "../constants.js";
import { tooltipFacts } from "../format.js";
import { getConditionDisplay, getLayout, isHudEnabled, updateLayout } from "../settings.js";
import { commandsFor } from "./context-menu.js";
import { buildWindowDetails, enrichDescription } from "./details-view.js";
import { DETAILS_TARGET, HudBase, hudThemeClasses, localize, PART, remInPixels, TOOLTIP_SCALE_PROPERTY } from "./hud-base.js";
import { buildWindowLayoutPanel } from "./layout-panel.js";
import { buildQuickView } from "./quick-actions.js";
import { bindTouch, isTouchEvent } from "./touch.js";
import { buildFlowView, buildQuickTray, messageTray, trayHasTiles } from "./trays.js";
import { ARRANGEMENT, arrangementFor, columnsFor, flowSize, isNarrow, leastPageHeight } from "./window-fit.js";

/** The windowed HUD's own part, beside those of PART. */
const DETAILS_PART = "details";

/** Every part of the windowed HUD. */
const ALL_PARTS = Object.freeze([PART.bar, PART.tray, DETAILS_PART, PART.layout]);

/** Selectors of the window's elements that code reaches. */
const SELECTOR = Object.freeze({
    content: ".window-content",
    grid: ".fhud-rmu-tray-body",
    details: ".fhud-rmu-window-details",
    tile: "[data-tile-id]",
});

/** Classes on the window: its arrangement, touch sizes, and a details area that is not shown. */
const ARRANGEMENT_CLASS_PREFIX = "arrange-";
const TOUCH_CLASS = "touch";
const NO_DETAILS_CLASS = "no-details";
const DETACHED_CLASS = "own-page";

/** Class on the short message shown while detached. */
const MESSAGE_CLASS = "fhud-rmu-window-message";

/** Class on the tile whose details are held open. */
const SHOWN_CLASS = "shown";

/** The start of the variables that give the stylesheet the tray's row sizes (see flowSize). */
const FLOW_VARIABLE = "--fhud-rmu-flow-";

/** The variable that makes the window's smallest size grow with a scale above 100%. */
const LEAST_SIZE_VARIABLE = "--fhud-rmu-window-least";

/** Decimal places the page's height is rounded to, in rem, so a hair's difference draws nothing again. */
const HEIGHT_DECIMALS = 2;

/** How often one change of size may draw the tray again before it has to settle. */
const MAX_REFITS = 3;

/** What the tray is first drawn for, before there is a window to measure. */
const FIRST_FIT = Object.freeze({ columns: 2, height: 0 });

export class HudWindow extends HudBase {
    /** @override */
    static DEFAULT_OPTIONS = {
        id: `${MODULE_ID}-window`,
        classes: ["fhud-rmu-window", "vertical", "align-left"],
        window: { frame: true, positioned: true, resizable: true, minimizable: true },
        position: { width: HUD_WINDOW.width, height: HUD_WINDOW.height },
        actions: {
            closeDetails: HudWindow.#onCloseDetails,
            rollDetails: HudWindow.#onRollDetails,
            runCommand: HudWindow.#onRunCommand,
        },
    };

    /** @override */
    static PARTS = {
        [PART.bar]: { template: TEMPLATE.windowBar, scrollable: [".fhud-rmu-quick", ".fhud-rmu-window-tabs"] },
        [PART.tray]: { template: TEMPLATE.tray, scrollable: [""] },
        [DETAILS_PART]: { template: TEMPLATE.windowDetails },
        [PART.layout]: { template: TEMPLATE.layout, scrollable: [".fhud-rmu-layout-body"] },
    };

    /** The window's arrangement (ARRANGEMENT). */
    #arrangement = ARRANGEMENT.column;

    /** The columns and page height (in rem) the tray is drawn for. */
    #fit = FIRST_FIT;

    /** Renders made to fit since the window last changed for another reason (see MAX_REFITS). */
    #refits = 0;

    /** Whether the next tray drawn goes to its chosen group's page (not after turning the page). */
    #follow = true;

    /** What the details area shows ({title, subtitle, html, facts, held, source}), or null. */
    #shown = null;

    /** Counts what the details area was asked to show, so a description that arrives late is dropped. */
    #request = 0;

    /** Whether the window is being closed by the HUD itself rather than by the user. */
    #leaving = false;

    /** The timer that takes the short message away, or null. */
    #messageTimer = null;

    /** Whether the user has closed the window. It is not drawn again: the next one is a new HudWindow. */
    #closedByUser = false;

    /** Whether the window is closing, which can take a moment. */
    #closing = false;

    /** Whether the window was asked to show something while it was closing. */
    #missedDraw = false;

    /** Watches the window's content for a change of size. */
    #observer = null;

    /** Fits the tray once the window's size has settled. */
    #refitSoon = foundry.utils.debounce(() => this.#sizeChanged(), HUD_WINDOW.fitDelayMs);

    /** Saves the window's place once it has settled. */
    #savePlaceSoon = foundry.utils.debounce(() => this.#savePlace(), HUD_WINDOW.saveDelayMs);

    /** @override */
    get title() {
        const name = this._token?.document?.name;
        return name ? game.i18n.format(`${I18N_PREFIX}.Window.Title`, { name }) : game.i18n.localize(`${I18N_PREFIX}.Hud.Label`);
    }

    /**
     * Whether the window has no room for a details area.
     * @returns {boolean}
     */
    get #narrow() {
        return isNarrow(this.#arrangement);
    }

    /**
     * Whether the window has been moved out of Foundry into a browser window of its own.
     * @returns {boolean}
     */
    get #detached() {
        return this._document !== document;
    }

    /**
     * The window's saved place and size, or its first size in the middle of the screen, as
     * options for a new window.
     * @returns {{position: object}}
     */
    static savedPosition() {
        const { width, height } = HUD_WINDOW;
        return { position: getLayout().window ?? { width: Math.min(width, window.innerWidth), height: Math.min(height, window.innerHeight) } };
    }

    /**
     * Closes the Layout panel, or details held open, whichever is open. The tray stays: the
     * window always shows one.
     * @override
     */
    closeTray() {
        if (!this.rendered || (!this._layoutOpen && !this.#shown?.held)) return false;
        if (this._layoutOpen) this._layoutOpen = false;
        else this._clearDetails();
        this._renderParts(...ALL_PARTS);
        return true;
    }

    /** @override */
    async resetPosition() {
        await updateLayout({ window: null });
        if (this.rendered && !this.#detached) {
            const { width, height } = HudWindow.savedPosition().position;
            this.setPosition({ width, height, left: (window.innerWidth - width) / 2, top: (window.innerHeight - height) / 2 });
        }
        ui.notifications.info(game.i18n.localize(`${I18N_PREFIX}.Notify.PositionReset`));
    }

    /** @override */
    async retire() {
        this.#leaving = true;
        await super.retire();
    }

    /**
     * Closes the window, except for Foundry's Escape key, which closes every window at once: the
     * HUD stays, as it does on the map.
     *
     * A detached window closes without its animation: its page has gone, so there is nothing to
     * see, and waiting for it would keep the HUD away from the map. A change that arrives while
     * the window closes is not drawn, which would open it again; if the HUD stays in this mode,
     * it is drawn afterwards.
     * @override
     */
    async close(options = {}) {
        if (options.closeKey) return this;
        if (!this.#leaving) this.#closedByUser = true;
        this.#closing = true;
        try {
            return await super.close(this.#detached ? { ...options, animate: false } : options);
        } finally {
            this.#closing = false;
            if (this.#missedDraw) this.scheduleRefresh();
            this.#missedDraw = false;
        }
    }

    /** @override */
    onNotice(text) {
        this.#say(text);
    }

    /** @override */
    onOpenedElsewhere() {
        this.#say(localize("Window.Elsewhere"));
    }

    /** @override */
    offersDetails(target) {
        if (!this.#narrow && getLayout().details.open) return false;
        return Boolean(this._detailsOf(target) ?? this._tileOf(target));
    }

    /** @override */
    showDetailsOf(target) {
        this.#show(target, true);
    }

    /** @override */
    _layout() {
        const layout = getLayout();
        return {
            ...layout,
            orientation: this.#narrow ? ORIENTATION.horizontal : ORIENTATION.vertical,
            collapsed: false,
            pinned: true,
            components: { ...layout.components, actions: true },
        };
    }

    /**
     * Draws every part. A window already open is not brought to the front of the others. One that
     * was detached before the page was loaded again is detached again.
     * @override
     */
    async _draw() {
        if (this.#closing) {
            this.#missedDraw = true;
            return;
        }
        if (this.rendered) {
            await this.render();
            return;
        }
        await this.render({ force: true });
        if (this.rendered && !this.#detached && getLayout().detached) this.#detachAgain();
    }

    /** The window stays open and says how to go on; it closes only while the HUD is turned off. @override */
    async _showNothing() {
        this._token = null;
        this._trayData = null;
        this._resetTray();
        this._clearDetails();
        if (isHudEnabled()) await this._draw();
        else if (this.rendered) await this.#closeForNow();
    }

    /**
     * Keeps the open tray while the actor (and the arrangement, for the quick actions) has it;
     * otherwise opens the first that has something in it.
     * @override
     */
    _settleTray() {
        const quick = this._openTray === QUICK_TRAY_ID && this.#narrow && getLayout().components.quick;
        if (quick || trayHasTiles(this._trayData, this._openTray)) return;
        this._resetTray();
        this._openTray = Object.values(TRAY).find(({ id }) => trayHasTiles(this._trayData, id))?.id ?? null;
    }

    /**
     * The details area gives its room to the Layout panel, so it is drawn whenever the panel is.
     * @override
     */
    _renderParts(...parts) {
        const withDetails = parts.includes(PART.layout) && !parts.includes(DETAILS_PART);
        super._renderParts(...parts, ...(withDetails ? [DETAILS_PART] : []));
    }

    /** The tray keeps its place under the Layout panel, and comes back when the panel closes. @override */
    _makeRoomForLayout() {
        this._clearDetails();
    }

    /** Opens a tray. The open tray's own button only closes what lies over it. @override */
    _toggleTray(trayId) {
        if (trayId !== this._openTray) {
            this._resetTray();
            this._openTray = trayId;
        }
        this._layoutOpen = false;
        if (this.#shown?.held) this._clearDetails();
        this._renderParts(...ALL_PARTS);
    }

    /** @override */
    _turnPage(step, section) {
        this.#follow = false;
        super._turnPage(step, section);
    }

    /** @override */
    _layoutPanel(layout) {
        return buildWindowLayoutPanel(layout, getConditionDisplay(), { narrow: this.#narrow });
    }

    /** @override */
    _trayView(filters, layout) {
        if (this._layoutOpen) return null;
        if (!this._token) return messageTray(localize("Window.NoToken"));
        const size = flowSize(layout.touchSize);
        const fit = { ...this.#fit, size };
        if (this._openTray === QUICK_TRAY_ID) return this.#quickTray(fit);
        if (!this._openTray) return messageTray(localize("Window.NoActions"));
        const state = { ...this._trayState(filters), follow: this.#follow, usePicker: this.#narrow || layout.touchSize, fit };
        this.#follow = true;
        return this._keepTrayView(buildFlowView(this._trayData, state));
    }

    /** Details follow the pointer in their own area only, and not while others are held open. @override */
    _takesDetails(event) {
        return !this.#narrow && !this._layoutOpen && !this.#shown?.held && getLayout().details.open && !isTouchEvent(event);
    }

    /** @override */
    _showDetails(element) {
        if (this._detailsOf(element)) this.#show(element, false);
    }

    /** @override */
    _clearDetails() {
        this.#request += 1;
        this.#shown = null;
    }

    /** The slider lies in the window it scales, so the scale changes once it is released. @override */
    _applyScale(released) {
        if (released && this.rendered) this.#sizeChanged();
    }

    /** @override */
    _canRender(options) {
        if (this.#closedByUser) return false;
        return super._canRender(options);
    }

    /** @override */
    _configureRenderOptions(options) {
        super._configureRenderOptions(options);
        options.window = { ...options.window, title: this.title };
    }

    /** @override */
    async _prepareContext(options) {
        if (this._token) this._settleTray();
        const context = await super._prepareContext(options);
        const controls = { ...context.controls, collapse: null };
        return { ...context, controls, details: this.#detailsView(), windowed: this.#barView(context.rail) };
    }

    /** @override */
    async _onFirstRender(context, options) {
        await super._onFirstRender(context, options);
        bindTouch(this.element, { selector: DETAILS_TARGET, onHold: (element) => this.#show(element, true) });
        this.#watchSize();
        const content = this.element.querySelector(SELECTOR.content);
        const message = this._document.createElement("div");
        message.className = MESSAGE_CLASS;
        message.setAttribute("role", "status");
        content.append(message);
    }

    /** @override */
    async _onRender(context, options) {
        await super._onRender(context, options);
        this.#applyLook();
        this.#markShown();
        this.#refit();
    }

    /** @override */
    _onDetach(from, to) {
        super._onDetach(from, to);
        // Foundry closes the window a moment after its page has gone; nothing may draw it in between.
        to.defaultView.addEventListener("pagehide", () => {
            if (this._document === to) this.#closedByUser = true;
        });
        this.#pageChanged();
        this.#saveDetached(true);
    }

    /** The window goes back to the place and size it had in Foundry, not those of its own page. @override */
    _onAttach(from, to) {
        super._onAttach(from, to);
        this.#pageChanged();
        this.#saveDetached(false);
        this.setPosition(HudWindow.savedPosition().position);
    }

    /** @override */
    _onPosition(position) {
        super._onPosition(position);
        this.#savePlaceSoon();
    }

    /** @override */
    _onClose(options) {
        super._onClose(options);
        this._cancelHover();
        this._clearDetails();
        clearTimeout(this.#messageTimer);
        this.#observer?.disconnect();
        this.#observer = null;
        this.#refits = 0;
        if (!this.#leaving) this.options.onModeChange?.(HUD_MODE.map);
    }

    /**
     * Closes the window while the HUD is turned off, keeping the choice to show it in a window.
     * @returns {Promise<void>}
     */
    async #closeForNow() {
        this.#leaving = true;
        try {
            await this.close({ animate: false });
        } finally {
            this.#leaving = false;
        }
    }

    /**
     * Saves where the window is and its size. Not while it is minimised, or detached: that place
     * is another screen's.
     */
    #savePlace() {
        if (!this.rendered || this.minimized || this.#detached) return;
        const { left, top, width, height } = this.position;
        updateLayout({ window: { left, top, width, height } }).catch((error) => console.error(`${LOG_PREFIX} Could not save the window's place:`, error));
    }

    /**
     * Saves whether the window is detached.
     * @param {boolean} detached
     */
    #saveDetached(detached) {
        updateLayout({ detached }).catch((error) => console.error(`${LOG_PREFIX} Could not save that the window was detached or attached:`, error));
    }

    /**
     * Detaches the window without a click from the user, which a browser may refuse. The window
     * then stays in Foundry, where the user can detach it from its menu.
     */
    #detachAgain() {
        this.detachWindow().catch((error) => console.warn(`${LOG_PREFIX} The window could not be detached again:`, error));
    }

    /**
     * Watches the size of the window's content, with the observer of the page it is in: another
     * page's would report nothing while that page is minimised or covered.
     */
    #watchSize() {
        this.#observer?.disconnect();
        this.#observer = new this._view.ResizeObserver(() => this.#refitSoon());
        this.#observer.observe(this.element.querySelector(SELECTOR.content));
    }

    /** The window has moved to another page: what was waiting or showing in the old one ends. */
    #pageChanged() {
        this.#watchSize();
        this._cancelHover();
        game.tooltip?.deactivate();
        this.#sizeChanged();
    }

    /**
     * Shows a short message in the window while it is detached. In Foundry, what the message
     * speaks of is in view already.
     * @param {string} text
     */
    #say(text) {
        if (!this.rendered || !this.#detached) return;
        const message = this.element.querySelector(`.${MESSAGE_CLASS}`);
        clearTimeout(this.#messageTimer);
        message.textContent = text;
        this.#messageTimer = setTimeout(() => message.replaceChildren(), HUD_WINDOW.messageMs);
    }

    /**
     * The quick actions as a tray, for the arrangements without room for them in the bar.
     * @param {object} fit - See packSections.
     * @returns {object}
     */
    #quickTray(fit) {
        const quick = buildQuickView(this._quickList(), this._trayData, ORIENTATION.vertical, { missing: localize("Quick.Missing") });
        const view = buildQuickTray(quick, { page: this._page, fit }, { title: localize("Quick.Label"), empty: localize("Quick.EmptyWindow") });
        this._page = view.page;
        return view;
    }

    /**
     * The bar's form: the tabs that stand in for the rail in a small window (narrow).
     * @param {Array<object>} rail - From buildRail.
     * @returns {{narrow: boolean, tabs: Array<object>, more: string}}
     */
    #barView(rail) {
        const quick = { id: QUICK_TRAY_ID, name: localize("Window.Quick"), icon: "bolt", active: !this._layoutOpen && this._openTray === QUICK_TRAY_ID };
        const showQuick = Boolean(this._token) && getLayout().components.quick;
        return { narrow: this.#narrow, tabs: showQuick ? [quick, ...rail] : rail, more: localize("Window.More") };
    }

    /**
     * The details area's view model, or null while it is not shown.
     * @returns {object|null}
     */
    #detailsView() {
        if (this._layoutOpen || !this._token) return null;
        const shown = this.#shown;
        if (!shown?.held && !getLayout().details.open) return null;
        const commands = shown?.held ? commandsFor(this, shown.source) : [];
        return buildWindowDetails({ shown, tile: shown?.held ? this._tileOf(shown.source) : null, commands, sheet: this.#narrow });
    }

    /**
     * Shows an element's details once its description has been read. If another is asked for
     * before then, this one is dropped.
     * @param {HTMLElement} element - A tile, a section's button or a section title.
     * @param {boolean} held - Whether to hold them open, with the facts and commands.
     * @returns {Promise<void>}
     */
    async #show(element, held) {
        const request = ++this.#request;
        this._cancelHover();
        // Held details carry the tooltip's facts; details at rest leave the tooltip open beside them.
        if (held) game.tooltip?.deactivate();
        const source = { dataset: { ...element.dataset } };
        const details = this._detailsOf(element);
        const title = details?.title ?? this._tileOf(element)?.name ?? element.innerText;
        const facts = tooltipFacts(element.dataset.tooltip);
        const raw = await details?.describe();
        const html = raw ? await enrichDescription(raw) : "";
        if (request !== this.#request) return;
        this.#shown = { title, subtitle: details?.subtitle ?? "", html, facts, held, source };
        // Over the tray, the details lie at the foot of the unscrolled window.
        if (held && this.#narrow) this.element.querySelector(SELECTOR.content).scrollTo(0, 0);
        this._renderParts(DETAILS_PART);
    }

    /** Marks the tile whose details are held open. */
    #markShown() {
        const source = this.#shown?.held ? this.#shown.source.dataset : null;
        for (const tile of this.element.querySelectorAll(SELECTOR.tile)) {
            tile.classList.toggle(SHOWN_CLASS, tile.dataset.tileId === source?.tileId && tile.dataset.trayId === source?.trayId);
        }
    }

    /**
     * Gives the window the user's theme, colour, scale and Touch size, and its arrangement. The
     * content is zoomed rather than scaled as the map HUD is, so it keeps filling the window.
     */
    #applyLook() {
        const layout = getLayout();
        const scale = this._scale(layout);
        const rem = remInPixels(this._document);
        const content = this.element.querySelector(SELECTOR.content);
        content.className = `window-content ${hudThemeClasses()}`;
        content.style.zoom = scale;
        this.element.style.setProperty(LEAST_SIZE_VARIABLE, String(Math.max(1, scale)));
        for (const [name, value] of Object.entries(flowSize(layout.touchSize))) content.style.setProperty(`${FLOW_VARIABLE}${name}`, `${value}rem`);
        content.style.setProperty(`${FLOW_VARIABLE}page`, `${leastPageHeight(flowSize(layout.touchSize))}rem`);
        this._document.documentElement.style.setProperty(TOOLTIP_SCALE_PROPERTY, String(scale));
        const box = content.getBoundingClientRect();
        if (!this.minimized && box.width > 0) this.#arrangement = arrangementFor({ width: box.width / scale, height: box.height / scale }, rem);
        for (const name of Object.values(ARRANGEMENT)) this.element.classList.toggle(`${ARRANGEMENT_CLASS_PREFIX}${name}`, name === this.#arrangement);
        this.element.classList.toggle(TOUCH_CLASS, layout.touchSize);
        this.element.classList.toggle(DETACHED_CLASS, this.#detached);
        if (this.#detached) this._document.title = this.title;
        // From what is drawn, not from what should be: the window's areas must match its parts.
        this.element.classList.toggle(NO_DETAILS_CLASS, this.element.querySelector(SELECTOR.details).hidden);
    }

    /** The window's size or scale changed: arranges it again. */
    #sizeChanged() {
        if (!this.rendered || this.minimized) return;
        this.#refits = 0;
        const before = this.#arrangement;
        this.#applyLook();
        if (this.#arrangement === before) this.#refit();
        else this.render();
    }

    /**
     * Measures the room the tray has for tiles, and draws it again if it was drawn for another
     * size. When the arrangement it was drawn for has changed too, everything is drawn again.
     */
    #refit() {
        if (this.minimized) return;
        const drawnNarrow = Boolean(this.element.querySelector(".fhud-rmu-window-tabs"));
        const fit = this.#measure();
        const sameFit = !fit || (fit.columns === this.#fit.columns && fit.height === this.#fit.height);
        if ((drawnNarrow === this.#narrow && sameFit) || this.#refits >= MAX_REFITS) {
            this.#refits = 0;
            return;
        }
        this.#refits += 1;
        if (fit) this.#fit = fit;
        if (drawnNarrow === this.#narrow) this._renderParts(PART.tray);
        else this.render();
    }

    /**
     * The columns and height the tray's tiles have now.
     * @returns {{columns: number, height: number}|null} Null while the tray is not shown.
     */
    #measure() {
        const box = this.element.querySelector(SELECTOR.grid)?.getBoundingClientRect();
        if (!box || box.width === 0) return null;
        const layout = getLayout();
        const unit = remInPixels(this._document) * this._scale(layout);
        return {
            columns: columnsFor(box.width, flowSize(layout.touchSize), unit),
            height: Number((box.height / unit).toFixed(HEIGHT_DECIMALS)),
        };
    }

    /**
     * Closes details held open.
     * @this {HudWindow}
     */
    static #onCloseDetails() {
        this._clearDetails();
        this._renderParts(DETAILS_PART);
    }

    /**
     * Rolls the tile whose details are held open, and closes them.
     * @this {HudWindow}
     */
    static #onRollDetails() {
        const source = this.#shown?.source;
        if (!source) return;
        this._clearDetails();
        this._renderParts(DETAILS_PART);
        this._useTileOf(source);
    }

    /**
     * Runs one of the commands of the tile whose details are held open. The commands are drawn
     * again after it (Add to quick actions becomes Remove); details of a tile that is gone close.
     * @this {HudWindow}
     * @param {PointerEvent} _event
     * @param {HTMLElement} target - The button, whose data-index is the command's place.
     * @returns {Promise<void>}
     */
    static async #onRunCommand(_event, target) {
        const source = this.#shown?.source;
        if (!source) return;
        await commandsFor(this, source)[Number(target.dataset.index)]?.run();
        if (!this._tileOf(source) && !this._detailsOf(source)) this._clearDetails();
        this._renderParts(DETAILS_PART);
    }
}
