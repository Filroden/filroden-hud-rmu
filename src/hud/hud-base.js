/**
 * What the HUD does wherever it is shown: which token it follows, its trays and what the user
 * chose in them, clicks, quick actions, the turn button, the utilities and the choices of the
 * Layout panel.
 *
 * There are two ways to show it, each an application of its own that builds on this class: on
 * the map (hud-app.js) and in a window (hud-window.js). Each decides where its parts go, which
 * tray view it draws and where descriptions show, through the members marked abstract here.
 *
 * It has the parts "bar" (portrait, rail, turn button, quick actions, utilities, controls),
 * "tray", so the tray can be re-rendered on its own (typing in its search box, choosing a tab, a
 * chip or a list, turning a page), and "layout", the Layout panel. The bar is re-rendered on its
 * own when only the combat moves on.
 *
 * Members that start with an underscore are shared with the two applications; the rest of the
 * state is private to this class.
 */

import { DETAILS, DETAILS_VISIBILITY, HUE, I18N_PREFIX, LOG_PREFIX, ORIENTATION, THEME_CHOICE, THEME_CLASS, TOOLTIP_CLASS, TOUCH_SIZE, TURN_PULSE_MS } from "../constants.js";
import { buildTooltip, setTooltipTheme } from "../format.js";
import { showNotice } from "../notices.js";
import { viewedCombat } from "../rmu/combat.js";
import { deriveExtendedData } from "../rmu/derive.js";
import { getActiveFilters, getConditionDisplay, getLayout, getQuickActions, isHudEnabled, normalizeScale, quickActorKey, setConditionDisplay, setFilterOn, setQuickActions, updateLayout } from "../settings.js";
import { openConditionsTab, useTile, useTurn } from "./actions.js";
import { createTileContextMenu } from "./context-menu.js";
import { barParts, buildControls, rangeFill, scaleText } from "./layout-panel.js";
import { tooltipDirection } from "./placement.js";
import { buildPortrait } from "./portrait.js";
import { addQuick, buildQuickView, canBeQuick, isQuickFull, moveQuick, moveQuickTo, normalizeQuickList, quickIdSet, quickIndex, removeQuick } from "./quick-actions.js";
import { bindQuickDrag } from "./quick-drag.js";
import { resolveHudToken } from "./token-follow.js";
import { buildRail, buildTrayData, findGroup, findTile, trayHasTiles } from "./trays.js";
import { buildTurnButton } from "./turn.js";
import { buildUtilities, useUtility } from "./utilities.js";

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;

/** Wait after the last change before refreshing, so a burst of changes gives one refresh. */
const REFRESH_DELAY_MS = 50;

/** The CSS variable that fills a slider's track up to its thumb (see the stylesheet). */
const RANGE_PROGRESS_PROPERTY = "--fhud-rmu-range-progress";

/** The layout keys that change the HUD's colours, its tooltips' included. */
const THEME_KEYS = Object.freeze(["theme", "hue"]);

/**
 * The CSS variable that scales the HUD's tooltips (see the stylesheet). Foundry draws every
 * tooltip in its own element at the end of the page, outside the HUD, so the HUD's own scale
 * variable never reaches it; this one is set on the document's root element, which the tooltip
 * inherits from. Setting it there (rather than baking the scale into each tooltip's HTML) keeps
 * tooltips that were built before a scale change in step with it.
 */
export const TOOLTIP_SCALE_PROPERTY = "--fhud-rmu-tooltip-scale";

/** Scale values are fractions; the Layout panel's slider works in whole percent. */
const PERCENT = 100;

/** The layout keys a segmented control of the Layout panel may set, with how each value is read. */
const LAYOUT_CHOICE = Object.freeze({
    orientation: String,
    alignment: String,
    theme: String,
    hue: String,
    columns: Number,
    mode: String,
    touchSize: (value) => value === TOUCH_SIZE.on,
    details: (value) => ({ open: value === DETAILS_VISIBILITY.shown }),
});

/** Selectors of the HUD's elements that code reaches. */
const SELECTOR = Object.freeze({
    search: ".fhud-rmu-search-input",
    picker: ".fhud-rmu-picker-select",
    seal: ".fhud-rmu-seal",
    layout: ".fhud-rmu-layout",
    layoutSelect: ".fhud-rmu-layout-select",
    scaleInput: ".fhud-rmu-layout .fhud-rmu-range-input",
    scaleValue: ".fhud-rmu-layout .fhud-rmu-range-value",
});

/**
 * What the Details panel can show while the pointer rests on it: a tile (in a tray or the bar's
 * quick actions), a section's button (Spell Mastery), or a section's title that names its group
 * (a spell list, a magic item).
 */
export const DETAILS_TARGET = "[data-tile-id], .fhud-rmu-section-title[data-group-id]";

/** Class that runs the turn button's pulse (see the stylesheet). */
const TURN_START_CLASS = "turn-start";

/** The HUD's parts, for renders of only some of them. */
export const PART = Object.freeze({ bar: "bar", tray: "tray", layout: "layout" });

/** The key that clears the search box, or closes the tray when the box is empty. */
const ESCAPE_KEY = "Escape";

/**
 * Pixels in one rem, read from a page's root font size.
 * @param {Document} [page] - The main page when not given.
 * @returns {number}
 */
export function remInPixels(page = document) {
    return Number.parseFloat((page.defaultView ?? window).getComputedStyle(page.documentElement).fontSize) || 16;
}

/**
 * A browser window's size.
 * @param {Window} [view] - The main window when not given.
 * @returns {{width: number, height: number}}
 */
export function viewportSize(view = window) {
    return { width: view.innerWidth, height: view.innerHeight };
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
 * A localised text of the module's.
 * @param {string} key - The key after the module's prefix.
 * @returns {string}
 */
export function localize(key) {
    return game.i18n.localize(`${I18N_PREFIX}.${key}`);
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
 * The HUD's theme and hue classes, for its parts and its tooltips: the user's Theme choice
 * (Foundry's interface theme unless they chose dark or light) and Colour choice.
 * @returns {string}
 */
export function hudThemeClasses() {
    const { theme, hue } = getLayout();
    const themeClass = theme === THEME_CHOICE.foundry ? interfaceThemeClass() : THEME_CLASS[theme];
    return `${themeClass} ${HUE[hue].cssClass}`;
}

export class HudBase extends HandlebarsApplicationMixin(ApplicationV2) {
    /** @override */
    static DEFAULT_OPTIONS = {
        tag: "section",
        classes: ["fhud-rmu"],
        actions: {
            openSheet: HudBase.#onOpenSheet,
            toggleTray: HudBase.#onToggleTray,
            useTile: HudBase.#onUseTile,
            chooseTab: HudBase.#onChooseTab,
            chooseGroup: HudBase.#onChooseGroup,
            turnPage: HudBase.#onTurnPage,
            toggleFilter: HudBase.#onToggleFilter,
            useTurn: HudBase.#onUseTurn,
            openConditions: HudBase.#onOpenConditions,
            toggleLayout: HudBase.#onToggleLayout,
            setLayout: HudBase.#onSetLayout,
            toggleComponent: HudBase.#onToggleComponent,
            useUtility: HudBase.#onUseUtility,
        },
    };

    /** The token the HUD shows, or null while it is hidden. */
    _token = null;

    /** The tiles of every tray for the shown actor (see trays.js), rebuilt on each refresh. */
    _trayData = null;

    /** The id of the open tray, or null. */
    _openTray = null;

    /**
     * The tab chosen in each tray with tabs (the Spells tray's list type), by actor and tray, so
     * switching tokens and back keeps each actor's choice for the session.
     */
    #chosenTabs = new Map();

    /**
     * The group chosen in each tray that shows one group at a time (the Skills tray's category,
     * the Spells tray's list), by actor, tray and tab, so each tab remembers its own list and
     * switching tokens and back keeps each actor's choice for the session.
     */
    #chosenGroups = new Map();

    /** The open tray's page, from 0. */
    _page = 0;

    /**
     * The page of each section of the open tray, by section id, for a tray that shows every
     * section at once (Attacks, Items, Misc), where each long section pages on its own.
     */
    _sectionPages = {};

    /** Whether the Layout panel is open. Not saved: the panel is closed after a reload. */
    _layoutOpen = false;

    /**
     * The scale shown while the Layout panel's slider is being dragged, or null. The slider only
     * saves its value when it is released, so the HUD follows the pointer without a settings
     * write (or a render, which would replace the slider under the pointer) at every step.
     */
    _scalePreview = null;

    /**
     * The focus key of the Layout panel control that had keyboard focus when a render began, or
     * null. A render replaces the panel's controls, so focus is put back afterwards.
     */
    #layoutFocus = null;

    /** The open tray's search text. */
    _search = "";

    /**
     * Where the caret was in the search box when a render began, or null when the box did not
     * have focus. A render replaces the box, so focus and caret are put back afterwards.
     */
    #searchFocus = null;

    /** Counts refreshes, so a slow refresh that a newer one has overtaken does not render. */
    #refreshCount = 0;

    /** Whether the HUD was closed for good (see retire). */
    #retired = false;

    /** Whether a click on the turn button is still being handled, so a double click acts once. */
    #turnBusy = false;

    /** The key of the token's turn the turn button last pulsed for (see turnKey in combat.js). */
    #pulseKey = null;

    /** When that pulse started, in milliseconds since the epoch. */
    #pulseStart = 0;

    /** The element the pointer rests on, waiting for the Details panel's delay, or null. */
    #hoverTarget = null;

    /** The timer that shows #hoverTarget in the Details panel once the pointer has rested on it. */
    #hoverTimer = null;

    /** Refreshes the HUD once a burst of changes has settled. */
    scheduleRefresh = foundry.utils.debounce(() => this.refresh(), REFRESH_DELAY_MS);

    /**
     * Re-renders the bar alone once a burst of combat changes has settled. A combat change
     * alters only the turn button (and the condition icons' time left), so the actor is not
     * derived again and the trays are not rebuilt: a caster with thousands of spells is not
     * rebuilt at every turn.
     */
    scheduleBarRefresh = foundry.utils.debounce(() => {
        if (this._token) this._renderParts(PART.bar);
    }, REFRESH_DELAY_MS);

    /**
     * Works out which token to show, derives its extended data and renders the HUD, or shows
     * nothing when there is no token (see _showNothing).
     * @returns {Promise<void>}
     */
    async refresh() {
        if (this.#retired) return;
        const count = ++this.#refreshCount;
        const token = isHudEnabled() ? resolveHudToken() : null;
        if (!token) {
            await this._showNothing();
            return;
        }
        await deriveExtendedData(token, token.actor);
        if (count !== this.#refreshCount) return;
        if (token !== this._token) {
            this._page = 0;
            this._sectionPages = {};
            this._search = "";
            this._clearDetails();
        }
        this._token = token;
        setTooltipTheme(hudThemeClasses());
        this._trayData = buildTrayData(token.actor);
        this._settleTray();
        try {
            await this._draw();
        } catch (error) {
            console.error(`${LOG_PREFIX} The HUD could not be rendered:`, error);
        }
    }

    /**
     * Closes the HUD for good, because the user switched to the other way of showing it. A
     * refresh still waiting to run does nothing. It is closed even while it does not count as
     * rendered, which is so while it is being drawn.
     * @returns {Promise<void>}
     */
    async retire() {
        this.#retired = true;
        this._cancelHover();
        await this.close({ animate: false });
    }

    /**
     * The HUD's theme and hue classes, for elements outside the HUD that should look like it
     * (its right-click menu).
     * @returns {string}
     */
    themeClasses() {
        return hudThemeClasses();
    }

    /**
     * The token the HUD shows, or null while it is hidden.
     * @returns {Token|null}
     */
    get shownToken() {
        return this._token;
    }

    /**
     * Whether an actor is the one the HUD shows. A token that is not linked to its actor has its
     * own copy of the actor, which shares the actor's id, so ids are compared.
     * @param {Actor|null} actor
     * @returns {boolean}
     */
    isShowingActor(actor) {
        const shown = this._token?.actor;
        return Boolean(shown && actor && (actor === shown || actor.id === shown.id));
    }

    /**
     * Whether a token document is the one the HUD shows.
     * @param {TokenDocument|null} tokenDocument
     * @returns {boolean}
     */
    isShowingToken(tokenDocument) {
        return Boolean(this._token && tokenDocument && tokenDocument.id === this._token.id);
    }

    /**
     * Draws the bar (its quick actions) and the tray (its quick action marks) again after the
     * user's quick actions change, from this computer or another.
     */
    onQuickActionsChanged() {
        if (this._token) this._renderParts(PART.bar, PART.tray);
    }

    /**
     * What a tile's right-click menu needs to know about quick actions: whether the tile can be
     * one, whether it is one (and where), and whether the list is full.
     * @param {HTMLElement} target - A tile, or a section's button.
     * @returns {{canAdd: boolean, isQuick: boolean, inBar: boolean, index: number, count: number}}
     */
    quickMenuState(target) {
        const list = this._quickList();
        const tileId = target?.dataset?.tileId ?? "";
        const index = quickIndex(list, tileId);
        return {
            canAdd: index === -1 && canBeQuick(this._tileOf(target)),
            isQuick: index !== -1,
            inBar: "quickIndex" in (target?.dataset ?? {}),
            index,
            count: list.length,
        };
    }

    /**
     * Adds a tile to the user's quick actions, at the end. A full list is left as it is, with a
     * notice that says why.
     * @param {HTMLElement} target - A tile, or a section's button.
     * @returns {Promise<void>}
     */
    async addQuickAction(target) {
        await this.#dropQuickAction({ trayId: target.dataset.trayId, tileId: target.dataset.tileId, fromQuick: false });
    }

    /**
     * Removes a tile from the user's quick actions.
     * @param {HTMLElement} target
     * @returns {Promise<void>}
     */
    async removeQuickAction(target) {
        await this.#saveQuick(removeQuick(this._quickList(), target.dataset.tileId));
    }

    /**
     * Moves a quick action one place earlier (step -1) or later (step 1).
     * @param {HTMLElement} target
     * @param {number} step
     * @returns {Promise<void>}
     */
    async moveQuickAction(target, step) {
        await this.#saveQuick(moveQuick(this._quickList(), target.dataset.tileId, step));
    }

    /**
     * Closes the open tray, or the Layout panel, whichever is open (a pinned tray too).
     * @returns {boolean} True if either was open.
     */
    closeTray() {
        if (!this._openTray && !this._layoutOpen) return false;
        this._resetTray();
        this._layoutOpen = false;
        this._renderParts(PART.bar, PART.tray, PART.layout);
        return true;
    }

    /**
     * Applies a changed layout: closes the tray if the rail it belongs to is no longer shown,
     * then draws every part again.
     */
    applyLayout() {
        if (!barParts(this._layout()).actions) this._resetTray();
        if (this.rendered) this.render();
    }

    /**
     * Applies a changed place on screen.
     * @abstract
     */
    reposition() {}

    /**
     * Moves the HUD back to its default place.
     * @abstract
     * @returns {Promise<void>}
     */
    async resetPosition() {}

    /**
     * Hears a press anywhere in the main window (see init.js).
     * @abstract
     * @param {PointerEvent} _event
     */
    onDocumentPointerDown(_event) {}

    /**
     * Hears a notice the module has shown in the main window.
     * @abstract
     * @param {string} _text
     */
    onNotice(_text) {}

    /**
     * Hears that something the user did in the HUD has opened, or is about to open, in the main
     * window: a roll's dialogue, a sheet, another module's window.
     * @abstract
     */
    onOpenedElsewhere() {}

    /**
     * The page the HUD is in: the main window's, or its own once it has been detached.
     * @returns {Document}
     */
    get _document() {
        return this.element?.ownerDocument ?? document;
    }

    /**
     * The browser window the HUD is in.
     * @returns {Window}
     */
    get _view() {
        return this._document.defaultView ?? window;
    }

    /**
     * The layout the HUD is drawn with. The windowed HUD replaces the choices that only make
     * sense on the map.
     * @returns {object} See normalizeLayout.
     */
    _layout() {
        return getLayout();
    }

    /** Draws every part, opening the HUD if it is closed. */
    async _draw() {
        await this.render({ force: true });
    }

    /**
     * Shows that there is no token to act for.
     * @abstract
     * @returns {Promise<void>}
     */
    async _showNothing() {}

    /** Makes sure the open tray is one the shown actor has: an open tray that emptied closes. */
    _settleTray() {
        if (this._openTray && !trayHasTiles(this._trayData, this._openTray)) this._resetTray();
    }

    /** Clears the way for the Layout panel, which opens where a tray opens. */
    _makeRoomForLayout() {
        this._resetTray();
    }

    /**
     * The Layout panel's view model.
     * @abstract
     * @param {object} _layout - From _layout.
     * @returns {object|null}
     */
    _layoutPanel(_layout) {
        return null;
    }

    /**
     * The open tray's view model.
     * @abstract
     * @param {Array<string>} _filters - The ids of the filters turned on.
     * @param {object} _layout - From _layout.
     * @returns {object|null}
     */
    _trayView(_filters, _layout) {
        return null;
    }

    /**
     * Whether resting on an element (or focusing it) shows its details now.
     * @abstract
     * @param {Event} _event
     * @returns {boolean}
     */
    _takesDetails(_event) {
        return false;
    }

    /**
     * Shows an element's details.
     * @abstract
     * @param {HTMLElement} _element
     */
    _showDetails(_element) {}

    /**
     * Whether a tile's right-click menu offers Show details.
     * @param {HTMLElement} _target
     * @returns {boolean}
     */
    offersDetails(_target) {
        return false;
    }

    /**
     * Shows a tile's details from its right-click menu.
     * @abstract
     * @param {HTMLElement} _target
     */
    showDetailsOf(_target) {}

    /** Forgets the details shown. @abstract */
    _clearDetails() {}

    /**
     * Applies the scale while its slider is dragged, and when it is released.
     * @abstract
     * @param {boolean} _released
     */
    _applyScale(_released) {}

    /** @override */
    async _prepareContext(options) {
        const context = await super._prepareContext(options);
        const themeClasses = hudThemeClasses();
        setTooltipTheme(themeClasses);
        const filters = getActiveFilters();
        const layout = this._layout();
        const quickList = this._quickList();
        return {
            ...context,
            parts: barParts(layout),
            controls: buildControls(layout, this._layoutOpen),
            layoutPanel: this._layoutOpen ? this._layoutPanel(layout) : null,
            themeClasses,
            tooltipClass: TOOLTIP_CLASS,
            hudLabel: game.i18n.localize(`${I18N_PREFIX}.Hud.Label`),
            railLabel: game.i18n.localize(`${I18N_PREFIX}.Hud.Actions`),
            gripLabel: game.i18n.localize(`${I18N_PREFIX}.Tooltip.Drag`),
            gripTooltip: buildTooltip({ title: game.i18n.localize(`${I18N_PREFIX}.Tooltip.Drag`) }),
            portrait: this._token ? buildPortrait(this._token, getConditionDisplay()) : null,
            turn: this._token ? buildTurnButton(this._token, viewedCombat()) : null,
            rail: buildRail(this._trayData, this._layoutOpen ? null : this._openTray, filters),
            quick: this._token ? buildQuickView(quickList, this._trayData, layout.orientation, { missing: localize("Quick.Missing") }) : null,
            quickIds: quickIdSet(quickList),
            utilities: buildUtilities(this._token),
            tray: this._trayView(filters, layout),
            labels: {
                previousPage: localize("Tray.PreviousPage"),
                nextPage: localize("Tray.NextPage"),
                quick: localize("Quick.Label"),
                quickEmpty: localize("Quick.Empty"),
                quickMark: localize("Quick.Mark"),
                utilities: localize("Utility.Label"),
            },
        };
    }

    /** @override */
    async _preRender(context, options) {
        await super._preRender(context, options);
        this.#searchFocus = this.#readSearchFocus();
        this.#layoutFocus = this.#readLayoutFocus();
    }

    /** @override */
    async _onFirstRender(context, options) {
        await super._onFirstRender(context, options);
        createTileContextMenu(this, this.element);
        bindQuickDrag(this.element, {
            canDrag: (source) => canBeQuick(this._tileOf(source)),
            onDrop: (data, index) => this.#dropQuickAction(data, index),
        });
        this.element.addEventListener("pointerover", (event) => {
            this.#aimTooltip(event);
            this.#onDetailsPointerOver(event);
        });
        this.element.addEventListener("pointerout", (event) => this.#onDetailsPointerOut(event));
        this.element.addEventListener("focusin", (event) => {
            this.#aimTooltip(event);
            this.#onDetailsFocus(event);
        });
    }

    /** A HUD the user has switched away from is never drawn again, whatever asked for it. @override */
    _canRender(options) {
        if (this.#retired) return false;
        return super._canRender(options);
    }

    /** @override */
    async _onRender(context, options) {
        await super._onRender(context, options);
        this.element.setAttribute("aria-label", context.hudLabel);
        // Listeners go on the parts this render replaced; a part not re-rendered keeps its own.
        const parts = options.parts ?? Object.values(PART);
        if (parts.includes(PART.bar)) this.#applyTurnPulse(context.turn);
        if (parts.includes(PART.tray)) {
            this.#bindSearch();
            this.#bindPicker();
        }
        if (parts.includes(PART.layout)) this.#bindLayoutPanel();
    }

    /**
     * The element of the HUD a pointer or focus event is on that the Details panel can show, or
     * null (also while the panel is closed).
     * @param {Event} event
     * @returns {HTMLElement|null}
     */
    _detailsTargetOf(event) {
        if (!this._takesDetails(event)) return null;
        return event.target?.closest?.(DETAILS_TARGET) ?? null;
    }

    /**
     * Sets the side the tooltip of the element under the pointer (or focus) opens on, before
     * Foundry shows it: the side with more room (see tooltipDirection). Left to Foundry, a tall
     * tooltip on a low tile could open below it and be pushed back up over the tile.
     * @param {Event} event
     */
    #aimTooltip(event) {
        const target = event.target?.closest?.("[data-tooltip]");
        if (!target) return;
        const sideways = this._layout().orientation === ORIENTATION.vertical && Boolean(target.closest(".fhud-rmu-bar"));
        target.dataset.tooltipDirection = tooltipDirection({ rect: target.getBoundingClientRect(), viewport: viewportSize(this._view), sideways });
    }

    /**
     * The pointer moved onto an element: once it has rested there for the panel's delay, the
     * panel shows it. Moving on to another element before then starts the wait again, so
     * sweeping across tiles on the way to the panel leaves it showing what it showed.
     * @param {PointerEvent} event
     */
    #onDetailsPointerOver(event) {
        const target = this._detailsTargetOf(event);
        if (!target || target === this.#hoverTarget) return;
        this._cancelHover();
        this.#hoverTarget = target;
        this.#hoverTimer = setTimeout(() => {
            this.#hoverTimer = null;
            this._showDetails(target);
        }, DETAILS.hoverDelayMs);
    }

    /**
     * The pointer left an element: if the panel was still waiting to show it, it no longer does.
     * Leaving an element the panel already shows keeps it shown, so the pointer can travel to the
     * panel to scroll it or follow a link.
     * @param {PointerEvent} event
     */
    #onDetailsPointerOut(event) {
        const target = event.target?.closest?.(DETAILS_TARGET);
        if (!target || target !== this.#hoverTarget || target.contains(event.relatedTarget)) return;
        this._cancelHover();
    }

    /**
     * Keyboard focus moved onto an element: the panel shows it at once.
     * @param {FocusEvent} event
     */
    #onDetailsFocus(event) {
        const target = this._detailsTargetOf(event);
        if (!target) return;
        this._cancelHover();
        this._showDetails(target);
    }

    /** Stops waiting to show an element in the Details panel. */
    _cancelHover() {
        if (this.#hoverTimer) clearTimeout(this.#hoverTimer);
        this.#hoverTimer = null;
        this.#hoverTarget = null;
    }

    /**
     * What the Details panel shows for an element: a section title's group, or a tile. A missing
     * quick action (a tile the actor no longer has) has none.
     * @param {HTMLElement} element
     * @returns {{title: string, subtitle: string, describe: () => Promise<string>}|null}
     */
    _detailsOf(element) {
        const groupId = element.dataset.groupId;
        const found = groupId ? findGroup(this._trayData, this._openTray, groupId) : this._tileOf(element);
        return found?.details ?? null;
    }

    /**
     * Pulses the turn button when the token's turn starts (each action phase is a turn).
     *
     * The bar is often re-rendered just after a turn starts (the system credits action points
     * to the combatant, which updates it), and a re-render replaces the button. So the pulse is
     * keyed by the turn rather than tied to one render: the first render that sees a new turn
     * of the token starts it, and any render within the pulse's length continues it from where
     * it had got to (a negative animation delay), so it runs its three pulses once and is never
     * replayed by a later render of the same turn.
     * @param {object|null} turn - The turn button's view model.
     */
    #applyTurnPulse(turn) {
        const seal = this.element.querySelector(SELECTOR.seal);
        if (!seal || !turn?.turnKey) return;
        const now = Date.now();
        if (turn.turnKey !== this.#pulseKey) {
            this.#pulseKey = turn.turnKey;
            this.#pulseStart = now;
        }
        const elapsed = now - this.#pulseStart;
        if (elapsed >= TURN_PULSE_MS) return;
        seal.style.animationDelay = `-${elapsed}ms`;
        seal.classList.add(TURN_START_CLASS);
    }

    /**
     * The user's quick actions for the shown token's actor, cleaned.
     * @returns {Array<{trayId: string, tileId: string, name: string}>}
     */
    _quickList() {
        return normalizeQuickList(getQuickActions(quickActorKey(this._token)));
    }

    /**
     * Saves the user's quick actions for the shown token's actor. The user's update draws them
     * again (onQuickActionsChanged), here and on the user's other computers.
     * @param {Array<object>} list
     * @returns {Promise<void>}
     */
    async #saveQuick(list) {
        if (!this._token) return;
        await setQuickActions(quickActorKey(this._token), list);
    }

    /**
     * The tray tile an element stands for: a tile or a section's button, read by its tray (its
     * own data-tray-id, which a quick action carries, or else the open tray) and tile id.
     * @param {HTMLElement|null} element
     * @returns {object|null}
     */
    _tileOf(element) {
        const tileId = element?.dataset?.tileId;
        if (!tileId) return null;
        return findTile(this._trayData, element.dataset.trayId || this._openTray, tileId);
    }

    /**
     * Drops a dragged tile into the quick actions at a position: a quick action moves there; a
     * tray tile is added there, unless it is one already (then it moves) or the list is full
     * (then a notice says so).
     * @param {{trayId: string, tileId: string, fromQuick: boolean}} data
     * @param {number} [index] - The position, from 0; the end when not given.
     * @returns {Promise<void>}
     */
    async #dropQuickAction(data, index) {
        const list = this._quickList();
        if (quickIndex(list, data.tileId) !== -1) {
            if (Number.isInteger(index)) await this.#saveQuick(moveQuickTo(list, data.tileId, index));
            return;
        }
        const tile = findTile(this._trayData, data.trayId, data.tileId);
        if (!canBeQuick(tile)) return;
        if (isQuickFull(list)) {
            showNotice("warn", game.i18n.format(`${I18N_PREFIX}.Quick.Full`, { limit: list.length }));
            return;
        }
        await this.#saveQuick(addQuick(list, { trayId: data.trayId, tileId: tile.id, name: tile.name }, index));
    }

    /**
     * What the user asked the open tray to show, for buildTrayView and buildFlowView.
     * @param {Array<string>} filters - The ids of the filters turned on.
     * @returns {object}
     */
    _trayState(filters) {
        const tabId = this.#chosenTabs.get(this.#trayKey()) ?? null;
        return {
            trayId: this._openTray,
            tabId,
            groupId: this.#chosenGroups.get(this.#groupKey(tabId)) ?? null,
            page: this._page,
            sectionPages: this._sectionPages,
            search: this._search,
            filters,
        };
    }

    /**
     * Keeps the tab, group and pages the open tray actually shows (the asked-for ones may no
     * longer exist after a change to the actor, a filter or the columns).
     * @param {object|null} view - From buildTrayView or buildFlowView.
     * @returns {object|null} The same view.
     */
    _keepTrayView(view) {
        if (!view) return null;
        this._page = view.page;
        this._sectionPages = view.sectionPages;
        if (view.tabId) this.#chosenTabs.set(this.#trayKey(), view.tabId);
        if (view.groupId) this.#chosenGroups.set(this.#groupKey(view.tabId), view.groupId);
        return view;
    }

    /**
     * The key of the open tray for the shown actor, in #chosenTabs.
     * @returns {string}
     */
    #trayKey() {
        return `${this._token?.actor?.id ?? ""}:${this._openTray ?? ""}`;
    }

    /**
     * The key of a tab's chosen group in #chosenGroups; a tray without tabs has one per tray.
     * @param {string|null} [tabId] - The tab; the open tray's chosen tab when not given.
     * @returns {string}
     */
    #groupKey(tabId = this.#chosenTabs.get(this.#trayKey()) ?? null) {
        return tabId ? `${this.#trayKey()}:${tabId}` : this.#trayKey();
    }

    /** Closes the tray in the HUD's state, forgetting its pages and search (not its chosen group). */
    _resetTray() {
        this._openTray = null;
        this._page = 0;
        this._sectionPages = {};
        this._search = "";
    }

    /**
     * The caret in the search box, if the box has focus.
     * @returns {{start: number|null, end: number|null}|null}
     */
    #readSearchFocus() {
        const input = this.element?.querySelector(SELECTOR.search);
        if (!input || this._document.activeElement !== input) return null;
        return { start: input.selectionStart, end: input.selectionEnd };
    }

    /**
     * The focus key of the Layout panel control that has keyboard focus, if any.
     * @returns {string|null}
     */
    #readLayoutFocus() {
        const active = this._document.activeElement;
        if (!active || !this.element?.querySelector(SELECTOR.layout)?.contains(active)) return null;
        return active.dataset?.focusKey ?? null;
    }

    /**
     * Listens to the Layout panel's drop-down and scale slider (ApplicationV2 actions are clicks
     * only), and puts keyboard focus back on the control that had it before the panel was drawn
     * again.
     *
     * The slider moves the HUD as it is dragged (input) and saves its value once, when it is
     * released (change).
     */
    #bindLayoutPanel() {
        const panel = this.element.querySelector(SELECTOR.layout);
        if (!panel || panel.hidden) return;
        const select = panel.querySelector(SELECTOR.layoutSelect);
        select?.addEventListener("change", () => setConditionDisplay(select.value));
        const slider = this.element.querySelector(SELECTOR.scaleInput);
        slider?.addEventListener("input", () => this.#previewScale(slider.value));
        slider?.addEventListener("change", () => this.#saveScale(slider.value));
        if (this.#layoutFocus) {
            const target = [...panel.querySelectorAll("[data-focus-key]")].find((element) => element.dataset.focusKey === this.#layoutFocus);
            target?.focus({ preventScroll: true });
        }
        this.#layoutFocus = null;
    }

    /**
     * Shows the HUD at the scale the slider is on, without saving it.
     * @param {string} percent - The slider's value, in whole percent.
     */
    #previewScale(percent) {
        this._scalePreview = normalizeScale(Number(percent) / PERCENT);
        const output = this.element?.querySelector(SELECTOR.scaleValue);
        if (output) output.textContent = scaleText(Math.round(this._scalePreview * PERCENT));
        const slider = this.element?.querySelector(SELECTOR.scaleInput);
        if (slider) {
            const fill = rangeFill(Number(slider.value), Number(slider.min), Number(slider.max));
            slider.style.setProperty(RANGE_PROGRESS_PROPERTY, `${fill}%`);
        }
        this._applyScale(false);
    }

    /**
     * Saves the scale the slider was released on. Nothing is drawn again: the HUD already shows
     * that scale.
     * @param {string} percent - The slider's value, in whole percent.
     * @returns {Promise<void>}
     */
    async #saveScale(percent) {
        const scale = normalizeScale(Number(percent) / PERCENT);
        this._scalePreview = scale;
        try {
            await updateLayout({ scale });
        } finally {
            this._scalePreview = null;
            this._applyScale(true);
        }
    }

    /**
     * The scale the HUD is drawn at: the slider's while it is dragged, otherwise the saved one.
     * @param {object} layout - From getLayout.
     * @returns {number}
     */
    _scale(layout) {
        return this._scalePreview ?? layout.scale;
    }

    /**
     * Listens to the search box (when the open tray has one) and puts back its focus and caret
     * after a render.
     *
     * Typing re-renders only the tray. Escape in the box clears the text, or closes the tray when
     * the box is already empty; it is stopped there, because Foundry does not hand keys typed in
     * a text box to its keybindings.
     */
    #bindSearch() {
        const input = this.element.querySelector(SELECTOR.search);
        if (!input) return;
        input.addEventListener("input", () => {
            this._search = input.value;
            this._page = 0;
            this._renderParts(PART.tray);
        });
        input.addEventListener("keydown", (event) => this.#onSearchKeyDown(event, input));
        if (this.#searchFocus) {
            input.focus({ preventScroll: true });
            input.setSelectionRange(this.#searchFocus.start, this.#searchFocus.end);
        }
        this.#searchFocus = null;
    }

    /**
     * Listens to the list picker (shown in place of chips when a tab has too many lists): choosing
     * a list shows it, as a chip would.
     */
    #bindPicker() {
        const select = this.element.querySelector(SELECTOR.picker);
        select?.addEventListener("change", () => this.#chooseGroup(select.value));
    }

    /**
     * Shows another group of the open tray, from its first page.
     * @param {string} groupId
     */
    #chooseGroup(groupId) {
        this.#chosenGroups.set(this.#groupKey(), groupId);
        this._page = 0;
        this._renderParts(PART.tray);
    }

    /**
     * Escape in the search box: clears the text, or closes the tray when it is already empty.
     * @param {KeyboardEvent} event
     * @param {HTMLInputElement} input
     */
    #onSearchKeyDown(event, input) {
        if (event.key !== ESCAPE_KEY) return;
        event.preventDefault();
        event.stopPropagation();
        if (!input.value) {
            this.closeTray();
            return;
        }
        this._search = "";
        this._page = 0;
        this._renderParts(PART.tray);
    }

    /**
     * Re-renders some of the HUD's parts: the tray alone when only its content changes, the bar
     * too when the rail's active button or counts change.
     * @param {...string} parts - Values of PART.
     */
    _renderParts(...parts) {
        if (this.rendered) this.render({ parts });
    }

    /**
     * Opens the shown actor's sheet (the portrait image's click).
     * @this {HudBase}
     */
    static #onOpenSheet() {
        this._token?.actor?.sheet?.render({ force: true });
        this.onOpenedElsewhere();
    }

    /**
     * Uses the turn button: Rest, roll initiative or end the turn. Clicks that come while the
     * last one is still being handled (the roll, or the GM's client advancing the turn) are
     * ignored, so a double click cannot end two turns.
     * @this {HudBase}
     * @param {PointerEvent} _event
     * @param {HTMLElement} target - The button, whose data-state names the state it showed.
     * @returns {Promise<void>}
     */
    static async #onUseTurn(_event, target) {
        const token = this._token;
        if (!token || this.#turnBusy) return;
        this.#turnBusy = true;
        try {
            game.tooltip?.deactivate();
            await useTurn(token, target.dataset.state, () => this.onOpenedElsewhere());
        } finally {
            this.#turnBusy = false;
        }
    }

    /**
     * Opens the shown actor's sheet on its Conditions tab (a condition icon's click).
     * @this {HudBase}
     * @returns {Promise<void>}
     */
    static async #onOpenConditions() {
        this.onOpenedElsewhere();
        await openConditionsTab(this._token?.actor ?? null);
    }

    /**
     * Opens a tray from the Actions rail, or closes it when it is already open.
     * @this {HudBase}
     * @param {PointerEvent} _event
     * @param {HTMLElement} target - The rail button, whose data-tray names the tray.
     */
    static #onToggleTray(_event, target) {
        this._toggleTray(target.dataset.tray);
    }

    /**
     * Opens a tray, or closes it when it is already open.
     * @param {string} trayId
     */
    _toggleTray(trayId) {
        const opening = this._openTray !== trayId;
        this._resetTray();
        if (opening) this._openTray = trayId;
        this._layoutOpen = false;
        this._renderParts(PART.bar, PART.tray, PART.layout);
    }

    /**
     * Rolls a tile. The tray closes once the roll passes its checks, just before the system
     * rolls, so the roll's dialogue or chat card is not hidden behind it; a warning (no target,
     * weapon not equipped) leaves the tray open, and so does pinning it.
     * @this {HudBase}
     * @param {PointerEvent} _event
     * @param {HTMLElement} target - The tile, whose data-tile-id names it.
     */
    static #onUseTile(_event, target) {
        this._useTileOf(target);
    }

    /**
     * Rolls the tile an element stands for.
     * @param {HTMLElement|{dataset: object}} target - The tile, or an object with a copy of its
     *   data attributes.
     */
    _useTileOf(target) {
        const tile = this._tileOf(target);
        const token = this._token;
        if (!tile || !token) return;
        const fromBar = "quickIndex" in target.dataset;
        useTile(token, tile, () => {
            // The tile may be about to be removed with the tray, which would leave its tooltip showing.
            game.tooltip?.deactivate();
            if (!fromBar && !this._layout().pinned) this.closeTray();
            this.onOpenedElsewhere();
        });
    }

    /**
     * Uses a Utilities button.
     * @this {HudBase}
     * @param {PointerEvent} _event
     * @param {HTMLElement} target - The button, whose data-utility names the utility.
     * @returns {Promise<void>}
     */
    static async #onUseUtility(_event, target) {
        game.tooltip?.deactivate();
        const opened = await useUtility(target.dataset.utility, this._token, { button: target, orientation: this._layout().orientation });
        if (opened) this.onOpenedElsewhere();
    }

    /**
     * Shows another tab of the open tray (a Spells list type), on the list last chosen in it or
     * its first, from the first page.
     * @this {HudBase}
     * @param {PointerEvent} _event
     * @param {HTMLElement} target - The tab, whose data-tab names it.
     */
    static #onChooseTab(_event, target) {
        this.#chosenTabs.set(this.#trayKey(), target.dataset.tab);
        this._page = 0;
        this._renderParts(PART.tray);
    }

    /**
     * Shows another group of the open tray (a Skills category or Spells list chip), from its
     * first page.
     * @this {HudBase}
     * @param {PointerEvent} _event
     * @param {HTMLElement} target - The chip, whose data-group names the group.
     */
    static #onChooseGroup(_event, target) {
        this.#chooseGroup(target.dataset.group);
    }

    /**
     * Turns the open tray's page, or one section's page in a tray that shows every section.
     * @this {HudBase}
     * @param {PointerEvent} _event
     * @param {HTMLElement} target - The pager button, whose data-step is -1 or 1, and whose
     *   data-section names its section when the section pages on its own.
     */
    static #onTurnPage(_event, target) {
        const step = Number(target.dataset.step) || 0;
        this._turnPage(step, target.dataset.section);
    }

    /**
     * Turns the open tray's page, or one section's page.
     * @param {number} step - -1 or 1.
     * @param {string} [section] - The section's id, when it pages on its own.
     */
    _turnPage(step, section) {
        if (section) this._sectionPages = { ...this._sectionPages, [section]: (this._sectionPages[section] ?? 0) + step };
        else this._page += step;
        this._renderParts(PART.tray);
    }

    /**
     * Turns one of the open tray's filters (Ranked only, Instantaneous, Subconscious) on or off,
     * saving the choice, and goes back to the first page. The rail's count follows, so the bar
     * is re-rendered too. The tray stays open even when the filter hides everything, so the
     * filter can be turned off again.
     * @this {HudBase}
     * @param {PointerEvent} _event
     * @param {HTMLElement} target - The toggle, whose data-filter names the filter.
     * @returns {Promise<void>}
     */
    static async #onToggleFilter(_event, target) {
        const filterId = target.dataset.filter;
        await setFilterOn(filterId, !getActiveFilters().includes(filterId));
        this._page = 0;
        this._renderParts(PART.bar, PART.tray);
    }

    /**
     * Saves a layout change, then applies it.
     * @param {object} changes - Any of the layout's keys.
     * @returns {Promise<void>}
     */
    async _changeLayout(changes) {
        await updateLayout(changes);
        // Tray tiles keep the tooltip HTML they were built with, theme classes included, until
        // the tray's data is next built. A new theme or colour therefore rebuilds it (as a change
        // of Foundry's interface theme does), so the tooltips change with the HUD.
        if (THEME_KEYS.some((key) => Object.hasOwn(changes, key))) await this.refresh();
        else this.applyLayout();
    }

    /**
     * Opens the Layout panel, or closes it when it is open. It opens where a tray opens and
     * takes the tray's place, so an open tray (pinned or not) closes.
     * @this {HudBase}
     */
    static #onToggleLayout() {
        this._layoutOpen = !this._layoutOpen;
        if (this._layoutOpen) this._makeRoomForLayout();
        this._renderParts(PART.bar, PART.tray, PART.layout);
    }

    /**
     * Sets a layout choice from one of the Layout panel's segmented controls: orientation,
     * alignment, the Details panel, tray columns, theme or colour. New columns change what a page
     * holds, so the tray's pages go back to the first; hiding the Details panel forgets what it
     * showed.
     * @this {HudBase}
     * @param {PointerEvent} _event
     * @param {HTMLElement} target - The segment, whose data-key and data-value name the choice.
     * @returns {Promise<void>}
     */
    static async #onSetLayout(_event, target) {
        const { key, value } = target.dataset;
        const read = LAYOUT_CHOICE[key];
        if (!read) return;
        if (key === "columns") {
            this._page = 0;
            this._sectionPages = {};
        }
        const change = read(value);
        if (key === "mode") {
            this.options.onModeChange?.(change);
            return;
        }
        if (key === "details" && !change.open) this._clearDetails();
        await this._changeLayout({ [key]: change });
    }

    /**
     * Turns a part of the bar on or off (a Layout panel toggle).
     * @this {HudBase}
     * @param {PointerEvent} _event
     * @param {HTMLElement} target - The toggle, whose data-component names the part.
     * @returns {Promise<void>}
     */
    static async #onToggleComponent(_event, target) {
        const id = target.dataset.component;
        const components = getLayout().components;
        if (!(id in components)) return;
        await this._changeLayout({ components: { [id]: !components[id] } });
    }
}
