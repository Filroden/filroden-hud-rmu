/**
 * The HUD: a frameless application that shows the followed token's portrait and Actions rail,
 * and the tray the rail opens.
 *
 * It is created once, when the game is ready, and rendered or closed as the followed token
 * changes. It has three parts: "bar" (grip, portrait, rail, turn button, controls), "tray", so
 * the tray can be re-rendered on its own (typing in its search box, choosing a tab, a chip or a
 * list, turning a page), and "layout", the Layout panel, which opens where a tray opens and
 * takes its place. The bar is re-rendered on its own when only the combat moves on. Its place
 * on screen is managed here rather than by Foundry's window positioning: see placement.js for
 * the rules.
 *
 * The bar and the tray are drawn at the user's scale (a CSS scale from their top left corner,
 * so placement can work from their unscaled size times the scale). The Layout panel is not
 * scaled, so its scale slider keeps its size while it is dragged.
 *
 * The Details panel (details-panel.js) is an application of its own, placed apart from the bar.
 * The user turns it on in the Layout panel and off there or with the panel's own close button.
 * While it is on, the HUD opens and closes it with itself, gives it the HUD's look and scale, and
 * tells it which tile the pointer rests on.
 */

import { DETAILS, DETAILS_VISIBILITY, FIT_ORDER, HUE, I18N_PREFIX, LOG_PREFIX, MODULE_ID, ORIENTATION, TEMPLATE, THEME_CHOICE, THEME_CLASS, TOOLTIP_CLASS, TURN_PULSE_MS } from "../constants.js";
import { buildTooltip, setTooltipTheme } from "../format.js";
import { viewedCombat } from "../rmu/combat.js";
import { deriveExtendedData } from "../rmu/derive.js";
import { getActiveFilters, getConditionDisplay, getLayout, getQuickActions, isHudEnabled, normalizeScale, quickActorKey, setConditionDisplay, setFilterOn, setQuickActions, updateLayout } from "../settings.js";
import { openConditionsTab, useTile, useTurn } from "./actions.js";
import { createTileContextMenu } from "./context-menu.js";
import { DetailsPanel } from "./details-panel.js";
import { addQuick, buildQuickView, canBeQuick, isQuickFull, moveQuick, moveQuickTo, normalizeQuickList, quickIdSet, quickIndex, removeQuick } from "./quick-actions.js";
import { bindQuickDrag } from "./quick-drag.js";
import { fitBarParts } from "./fit.js";
import { barParts, buildControls, buildLayoutPanel, rangeFill, scaleText } from "./layout-panel.js";
import { anchorForHudBox, clampBox, defaultAnchor, hudBoxForAnchor, scaledSize, tooltipDirection, trayBox } from "./placement.js";
import { buildPortrait } from "./portrait.js";
import { resolveHudToken } from "./token-follow.js";
import { buildRail, buildTrayData, buildTrayView, findGroup, findTile, trayHasTiles } from "./trays.js";
import { buildTurnButton } from "./turn.js";
import { buildUtilities, useUtility } from "./utilities.js";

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

/** The CSS variable that fills a slider's track up to its thumb (see the stylesheet). */
const RANGE_PROGRESS_PROPERTY = "--fhud-rmu-range-progress";

/** The layout keys that change the HUD's colours, its tooltips' included. */
const THEME_KEYS = Object.freeze(["theme", "hue"]);

/** Class on the HUD's element while it is collapsed. */
const COLLAPSED_CLASS = "collapsed";

/** The CSS variable that scales the bar and the tray (see the stylesheet). */
const SCALE_PROPERTY = "--fhud-rmu-scale";

/**
 * The CSS variable that scales the HUD's tooltips (see the stylesheet). Foundry draws every
 * tooltip in its own element at the end of the page, outside the HUD, so the HUD's own scale
 * variable never reaches it; this one is set on the document's root element, which the tooltip
 * inherits from. Setting it there (rather than baking the scale into each tooltip's HTML) keeps
 * tooltips that were built before a scale change in step with it.
 */
const TOOLTIP_SCALE_PROPERTY = "--fhud-rmu-tooltip-scale";

/** Scale values are fractions; the Layout panel's slider works in whole percent. */
const PERCENT = 100;

/** The layout keys a segmented control of the Layout panel may set, with how each value is read. */
const LAYOUT_CHOICE = Object.freeze({
    orientation: String,
    alignment: String,
    theme: String,
    hue: String,
    columns: Number,
    details: (value) => ({ open: value === DETAILS_VISIBILITY.shown }),
});

/** The main mouse button, the only one that drags the HUD. */
const MAIN_BUTTON = 0;

/** Selectors of the HUD's elements that code reaches. */
const SELECTOR = Object.freeze({
    bar: ".fhud-rmu-bar",
    grip: ".fhud-rmu-grip",
    tray: ".fhud-rmu-tray",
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
const DETAILS_TARGET = "[data-tile-id], .fhud-rmu-section-title[data-group-id]";

/** Class that runs the turn button's pulse (see the stylesheet). */
const TURN_START_CLASS = "turn-start";

/** The HUD's parts, for renders of only some of them. */
const PART = Object.freeze({ bar: "bar", tray: "tray", layout: "layout" });

/** The key that clears the search box, or closes the tray when the box is empty. */
const ESCAPE_KEY = "Escape";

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
 * A localised text of the module's.
 * @param {string} key - The key after the module's prefix.
 * @returns {string}
 */
function localize(key) {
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
function hudThemeClasses() {
    const { theme, hue } = getLayout();
    const themeClass = theme === THEME_CHOICE.foundry ? interfaceThemeClass() : THEME_CLASS[theme];
    return `${themeClass} ${HUE[hue].cssClass}`;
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
            useTile: FilrodenHud.#onUseTile,
            chooseTab: FilrodenHud.#onChooseTab,
            chooseGroup: FilrodenHud.#onChooseGroup,
            turnPage: FilrodenHud.#onTurnPage,
            toggleFilter: FilrodenHud.#onToggleFilter,
            useTurn: FilrodenHud.#onUseTurn,
            openConditions: FilrodenHud.#onOpenConditions,
            toggleLayout: FilrodenHud.#onToggleLayout,
            toggleCollapse: FilrodenHud.#onToggleCollapse,
            togglePin: FilrodenHud.#onTogglePin,
            setLayout: FilrodenHud.#onSetLayout,
            toggleComponent: FilrodenHud.#onToggleComponent,
            resetPosition: FilrodenHud.#onResetPosition,
            useUtility: FilrodenHud.#onUseUtility,
        },
    };

    /** @override */
    static PARTS = {
        bar: { template: TEMPLATE.bar },
        tray: { template: TEMPLATE.tray },
        layout: { template: TEMPLATE.layout },
    };

    /** The token the HUD shows, or null while it is hidden. */
    #token = null;

    /** The tiles of every tray for the shown actor (see trays.js), rebuilt on each refresh. */
    #trayData = null;

    /** The id of the open tray, or null. */
    #openTray = null;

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
    #page = 0;

    /**
     * The page of each section of the open tray, by section id, for a tray that shows every
     * section at once (Attacks, Items, Misc), where each long section pages on its own.
     */
    #sectionPages = {};

    /** Whether the Layout panel is open. Not saved: the panel is closed after a reload. */
    #layoutOpen = false;

    /** The bar parts (FIT_ORDER ids) hidden at the last placement because the bar did not fit. */
    #fitHidden = [];

    /**
     * The scale shown while the Layout panel's slider is being dragged, or null. The slider only
     * saves its value when it is released, so the HUD follows the pointer without a settings
     * write (or a render, which would replace the slider under the pointer) at every step.
     */
    #scalePreview = null;

    /**
     * The focus key of the Layout panel control that had keyboard focus when a render began, or
     * null. A render replaces the panel's controls, so focus is put back afterwards.
     */
    #layoutFocus = null;

    /** The open tray's search text. */
    #search = "";

    /**
     * Where the caret was in the search box when a render began, or null when the box did not
     * have focus. A render replaces the box, so focus and caret are put back afterwards.
     */
    #searchFocus = null;

    /** Counts refreshes, so a slow refresh that a newer one has overtaken does not render. */
    #refreshCount = 0;

    /** The HUD's saved anchor, kept here so a drag can update it at once; null means the default place. */
    #anchor = getLayout().anchor;

    /** The HUD's box while it is being dragged by its grip, or null. */
    #dragBox = null;

    /** Whether a click on the turn button is still being handled, so a double click acts once. */
    #turnBusy = false;

    /** The key of the token's turn the turn button last pulsed for (see turnKey in combat.js). */
    #pulseKey = null;

    /** When that pulse started, in milliseconds since the epoch. */
    #pulseStart = 0;

    /** The Details panel, opened and closed with the HUD while the user has it turned on. */
    #details = new DetailsPanel({ onDismiss: () => this.#dismissDetails() });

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
        if (this.rendered && this.#token) this.#renderParts(PART.bar);
    }, REFRESH_DELAY_MS);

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
        if (token !== this.#token) {
            this.#page = 0;
            this.#sectionPages = {};
            this.#search = "";
            this.#details.clear();
        }
        this.#token = token;
        setTooltipTheme(hudThemeClasses());
        this.#trayData = buildTrayData(token.actor);
        if (this.#openTray && !trayHasTiles(this.#trayData, this.#openTray)) this.#resetTray();
        try {
            await this.render({ force: true });
        } catch (error) {
            console.error(`${LOG_PREFIX} The HUD could not be rendered:`, error);
        }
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
        return this.#token;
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
     * Draws the bar (its quick actions) and the tray (its quick action marks) again after the
     * user's quick actions change, from this computer or another.
     */
    onQuickActionsChanged() {
        if (this.rendered && this.#token) this.#renderParts(PART.bar, PART.tray);
    }

    /**
     * What a tile's right-click menu needs to know about quick actions: whether the tile can be
     * one, whether it is one (and where), and whether the list is full.
     * @param {HTMLElement} target - A tile, or a section's button.
     * @returns {{canAdd: boolean, isQuick: boolean, inBar: boolean, index: number, count: number}}
     */
    quickMenuState(target) {
        const list = this.#quickList();
        const tileId = target?.dataset?.tileId ?? "";
        const index = quickIndex(list, tileId);
        return {
            canAdd: index === -1 && canBeQuick(this.#tileOf(target)),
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
        await this.#saveQuick(removeQuick(this.#quickList(), target.dataset.tileId));
    }

    /**
     * Moves a quick action one place earlier (step -1) or later (step 1).
     * @param {HTMLElement} target
     * @param {number} step
     * @returns {Promise<void>}
     */
    async moveQuickAction(target, step) {
        await this.#saveQuick(moveQuick(this.#quickList(), target.dataset.tileId, step));
    }

    /**
     * Closes the open tray, or the Layout panel, whichever is open (a pinned tray too).
     * @returns {boolean} True if either was open.
     */
    closeTray() {
        if (!this.#openTray && !this.#layoutOpen) return false;
        this.#resetTray();
        this.#layoutOpen = false;
        this.#renderParts(PART.bar, PART.tray, PART.layout);
        return true;
    }

    /**
     * Places the HUD again (after the window was resized, for example). The saved anchor is kept,
     * so making the window larger again puts the HUD back where it was.
     */
    reposition() {
        if (this.rendered) this.#place();
    }

    /**
     * Applies a changed layout: closes the tray if the rail it belongs to is no longer shown,
     * then draws every part again.
     */
    applyLayout() {
        if (!barParts(getLayout()).actions) this.#resetTray();
        if (this.rendered) this.render();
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
        const closeTray = Boolean(this.#openTray) && !getLayout().pinned;
        if (!closeTray && !this.#layoutOpen) return;
        if (closeTray) this.#resetTray();
        this.#layoutOpen = false;
        this.#renderParts(PART.bar, PART.tray, PART.layout);
    }

    /** @override */
    async _prepareContext(options) {
        const context = await super._prepareContext(options);
        const themeClasses = hudThemeClasses();
        setTooltipTheme(themeClasses);
        const filters = getActiveFilters();
        const layout = getLayout();
        const quickList = this.#quickList();
        return {
            ...context,
            parts: barParts(layout),
            controls: buildControls(layout, this.#layoutOpen),
            layoutPanel: this.#layoutOpen ? buildLayoutPanel(layout, getConditionDisplay(), this.#fitHidden) : null,
            themeClasses,
            tooltipClass: TOOLTIP_CLASS,
            hudLabel: game.i18n.localize(`${I18N_PREFIX}.Hud.Label`),
            railLabel: game.i18n.localize(`${I18N_PREFIX}.Hud.Actions`),
            gripLabel: game.i18n.localize(`${I18N_PREFIX}.Tooltip.Drag`),
            gripTooltip: buildTooltip({ title: game.i18n.localize(`${I18N_PREFIX}.Tooltip.Drag`) }),
            portrait: this.#token ? buildPortrait(this.#token, getConditionDisplay()) : null,
            turn: this.#token ? buildTurnButton(this.#token, viewedCombat()) : null,
            rail: buildRail(this.#trayData, this.#openTray, filters),
            quick: this.#token ? buildQuickView(quickList, this.#trayData, layout.orientation, { missing: localize("Quick.Missing") }) : null,
            quickIds: quickIdSet(quickList),
            utilities: buildUtilities(this.#token),
            tray: this.#trayView(filters, layout),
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
            canDrag: (source) => canBeQuick(this.#tileOf(source)),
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

    /** @override */
    async _onRender(context, options) {
        await super._onRender(context, options);
        this.#applyLayoutClasses();
        this.element.setAttribute("aria-label", context.hudLabel);
        // Listeners go on the parts this render replaced; a part not re-rendered keeps its own.
        const parts = options.parts ?? Object.values(PART);
        if (parts.includes(PART.bar)) {
            this.element.querySelector(SELECTOR.grip)?.addEventListener("pointerdown", (event) => this.#onGripPointerDown(event));
            this.#applyTurnPulse(context.turn);
        }
        if (parts.includes(PART.tray)) {
            this.#bindSearch();
            this.#bindPicker();
        }
        if (parts.includes(PART.layout)) this.#bindLayoutPanel();
        this.#place();
        this.#syncDetails();
    }

    /**
     * Opens the Details panel while the user has it turned on and the HUD is expanded, and closes
     * it otherwise, giving it the HUD's look.
     */
    #syncDetails() {
        const layout = getLayout();
        const wanted = Boolean(this.#token) && layout.details.open && !layout.collapsed;
        if (!wanted) {
            this.#cancelHover();
            this.#details.hide();
            return;
        }
        this.#details.setLook({ themeClasses: hudThemeClasses(), scale: this.#scale(layout) });
        this.#details.open();
    }

    /**
     * The element of the HUD a pointer or focus event is on that the Details panel can show, or
     * null (also while the panel is closed).
     * @param {Event} event
     * @returns {HTMLElement|null}
     */
    #detailsTargetOf(event) {
        if (!this.#details.rendered) return null;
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
        const sideways = getLayout().orientation === ORIENTATION.vertical && Boolean(target.closest(".fhud-rmu-bar"));
        target.dataset.tooltipDirection = tooltipDirection({ rect: target.getBoundingClientRect(), viewport: viewportSize(), sideways });
    }

    /**
     * The pointer moved onto an element: once it has rested there for the panel's delay, the
     * panel shows it. Moving on to another element before then starts the wait again, so
     * sweeping across tiles on the way to the panel leaves it showing what it showed.
     * @param {PointerEvent} event
     */
    #onDetailsPointerOver(event) {
        const target = this.#detailsTargetOf(event);
        if (!target || target === this.#hoverTarget) return;
        this.#cancelHover();
        this.#hoverTarget = target;
        this.#hoverTimer = setTimeout(() => {
            this.#hoverTimer = null;
            this.#showDetails(target);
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
        this.#cancelHover();
    }

    /**
     * Keyboard focus moved onto an element: the panel shows it at once.
     * @param {FocusEvent} event
     */
    #onDetailsFocus(event) {
        const target = this.#detailsTargetOf(event);
        if (!target) return;
        this.#cancelHover();
        this.#showDetails(target);
    }

    /** Stops waiting to show an element in the Details panel. */
    #cancelHover() {
        if (this.#hoverTimer) clearTimeout(this.#hoverTimer);
        this.#hoverTimer = null;
        this.#hoverTarget = null;
    }

    /**
     * Shows an element's details in the Details panel: a section title's group, or a tile. A
     * missing quick action (a tile the actor no longer has) has none, and is ignored.
     * @param {HTMLElement} element
     */
    #showDetails(element) {
        const groupId = element.dataset.groupId;
        const details = groupId ? findGroup(this.#trayData, this.#openTray, groupId)?.details : this.#tileOf(element)?.details;
        if (details) this.#details.show(details);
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
    #quickList() {
        return normalizeQuickList(getQuickActions(quickActorKey(this.#token)));
    }

    /**
     * Saves the user's quick actions for the shown token's actor. The user's update draws them
     * again (onQuickActionsChanged), here and on the user's other computers.
     * @param {Array<object>} list
     * @returns {Promise<void>}
     */
    async #saveQuick(list) {
        if (!this.#token) return;
        await setQuickActions(quickActorKey(this.#token), list);
    }

    /**
     * The tray tile an element stands for: a tile or a section's button, read by its tray (its
     * own data-tray-id, which a quick action carries, or else the open tray) and tile id.
     * @param {HTMLElement|null} element
     * @returns {object|null}
     */
    #tileOf(element) {
        const tileId = element?.dataset?.tileId;
        if (!tileId) return null;
        return findTile(this.#trayData, element.dataset.trayId || this.#openTray, tileId);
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
        const list = this.#quickList();
        if (quickIndex(list, data.tileId) !== -1) {
            if (Number.isInteger(index)) await this.#saveQuick(moveQuickTo(list, data.tileId, index));
            return;
        }
        const tile = findTile(this.#trayData, data.trayId, data.tileId);
        if (!canBeQuick(tile)) return;
        if (isQuickFull(list)) {
            ui.notifications.warn(game.i18n.format(`${I18N_PREFIX}.Quick.Full`, { limit: list.length }));
            return;
        }
        await this.#saveQuick(addQuick(list, { trayId: data.trayId, tileId: tile.id, name: tile.name }, index));
    }

    /**
     * The open tray's view, keeping the group and pages it actually shows (the asked-for ones
     * may no longer exist after a change to the actor, a filter or the columns).
     * @param {Array<string>} filters - The ids of the filters turned on.
     * @param {object} layout - From getLayout (columns, pinned).
     * @returns {object|null}
     */
    #trayView(filters, layout) {
        const tabId = this.#chosenTabs.get(this.#trayKey()) ?? null;
        const view = buildTrayView(this.#trayData, {
            trayId: this.#openTray,
            tabId,
            groupId: this.#chosenGroups.get(this.#groupKey(tabId)) ?? null,
            page: this.#page,
            sectionPages: this.#sectionPages,
            search: this.#search,
            filters,
            columns: layout.columns,
            pinned: layout.pinned,
        });
        if (!view) return null;
        this.#page = view.page;
        this.#sectionPages = view.sectionPages;
        if (view.tabId) this.#chosenTabs.set(this.#trayKey(), view.tabId);
        if (view.groupId) this.#chosenGroups.set(this.#groupKey(view.tabId), view.groupId);
        return view;
    }

    /**
     * The key of the open tray for the shown actor, in #chosenTabs.
     * @returns {string}
     */
    #trayKey() {
        return `${this.#token?.actor?.id ?? ""}:${this.#openTray ?? ""}`;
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
    #resetTray() {
        this.#openTray = null;
        this.#page = 0;
        this.#sectionPages = {};
        this.#search = "";
    }

    /**
     * The caret in the search box, if the box has focus.
     * @returns {{start: number|null, end: number|null}|null}
     */
    #readSearchFocus() {
        const input = this.element?.querySelector(SELECTOR.search);
        if (!input || document.activeElement !== input) return null;
        return { start: input.selectionStart, end: input.selectionEnd };
    }

    /**
     * The focus key of the Layout panel control that has keyboard focus, if any.
     * @returns {string|null}
     */
    #readLayoutFocus() {
        const active = document.activeElement;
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
        this.#scalePreview = normalizeScale(Number(percent) / PERCENT);
        const output = this.element?.querySelector(SELECTOR.scaleValue);
        if (output) output.textContent = scaleText(Math.round(this.#scalePreview * PERCENT));
        const slider = this.element?.querySelector(SELECTOR.scaleInput);
        if (slider) {
            const fill = rangeFill(Number(slider.value), Number(slider.min), Number(slider.max));
            slider.style.setProperty(RANGE_PROGRESS_PROPERTY, `${fill}%`);
        }
        this.#place();
    }

    /**
     * Saves the scale the slider was released on. Nothing is drawn again: the HUD already shows
     * that scale.
     * @param {string} percent - The slider's value, in whole percent.
     * @returns {Promise<void>}
     */
    async #saveScale(percent) {
        const scale = normalizeScale(Number(percent) / PERCENT);
        this.#scalePreview = scale;
        try {
            await updateLayout({ scale });
        } finally {
            this.#scalePreview = null;
            this.#place();
        }
    }

    /**
     * The scale the HUD is drawn at: the slider's while it is dragged, otherwise the saved one.
     * @param {object} layout - From getLayout.
     * @returns {number}
     */
    #scale(layout) {
        return this.#scalePreview ?? layout.scale;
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
            this.#search = input.value;
            this.#page = 0;
            this.#renderParts(PART.tray);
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
        this.#page = 0;
        this.#renderParts(PART.tray);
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
        this.#search = "";
        this.#page = 0;
        this.#renderParts(PART.tray);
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
        this.#token = null;
        this.#trayData = null;
        const pinnedTray = getLayout().pinned ? this.#openTray : null;
        this.#resetTray();
        this.#openTray = pinnedTray;
        this.#layoutOpen = false;
        this.#cancelHover();
        await this.#details.hide();
        if (this.rendered) await this.close({ animate: false });
    }

    /**
     * Re-renders some of the HUD's parts: the tray alone when only its content changes, the bar
     * too when the rail's active button or counts change.
     * @param {...string} parts - Values of PART.
     */
    #renderParts(...parts) {
        if (this.rendered) this.render({ parts });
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
        const scale = this.#scale(layout);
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
        if (changed && this.#layoutOpen && this.#scalePreview === null) this.#renderParts(PART.layout);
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
        const scale = this.#scale(getLayout());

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
        this.#anchor = anchorForHudBox({ box, size: this.#barSize(bar, this.#scale(layout)), viewport: viewportSize(), layout });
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
     * Uses the turn button: Rest, roll initiative or end the turn. Clicks that come while the
     * last one is still being handled (the roll, or the GM's client advancing the turn) are
     * ignored, so a double click cannot end two turns.
     * @this {FilrodenHud}
     * @param {PointerEvent} _event
     * @param {HTMLElement} target - The button, whose data-state names the state it showed.
     * @returns {Promise<void>}
     */
    static async #onUseTurn(_event, target) {
        const token = this.#token;
        if (!token || this.#turnBusy) return;
        this.#turnBusy = true;
        try {
            game.tooltip?.deactivate();
            await useTurn(token, target.dataset.state);
        } finally {
            this.#turnBusy = false;
        }
    }

    /**
     * Opens the shown actor's sheet on its Conditions tab (a condition icon's click).
     * @this {FilrodenHud}
     * @returns {Promise<void>}
     */
    static async #onOpenConditions() {
        await openConditionsTab(this.#token?.actor ?? null);
    }

    /**
     * Opens a tray from the Actions rail, or closes it when it is already open.
     * @this {FilrodenHud}
     * @param {PointerEvent} _event
     * @param {HTMLElement} target - The rail button, whose data-tray names the tray.
     */
    static #onToggleTray(_event, target) {
        const trayId = target.dataset.tray;
        const opening = this.#openTray !== trayId;
        this.#resetTray();
        if (opening) this.#openTray = trayId;
        this.#layoutOpen = false;
        this.#renderParts(PART.bar, PART.tray, PART.layout);
    }

    /**
     * Rolls a tile. The tray closes once the roll passes its checks, just before the system
     * rolls, so the roll's dialogue or chat card is not hidden behind it; a warning (no target,
     * weapon not equipped) leaves the tray open, and so does pinning it.
     * @this {FilrodenHud}
     * @param {PointerEvent} _event
     * @param {HTMLElement} target - The tile, whose data-tile-id names it.
     */
    static #onUseTile(_event, target) {
        const tile = this.#tileOf(target);
        const token = this.#token;
        if (!tile || !token) return;
        const fromBar = "quickIndex" in target.dataset;
        useTile(token, tile, () => {
            // The tile may be about to be removed with the tray, which would leave its tooltip showing.
            game.tooltip?.deactivate();
            if (!fromBar && !getLayout().pinned) this.closeTray();
        });
    }

    /**
     * Uses a Utilities button.
     * @this {FilrodenHud}
     * @param {PointerEvent} _event
     * @param {HTMLElement} target - The button, whose data-utility names the utility.
     * @returns {Promise<void>}
     */
    static async #onUseUtility(_event, target) {
        game.tooltip?.deactivate();
        await useUtility(target.dataset.utility, this.#token, target);
    }

    /**
     * Shows another tab of the open tray (a Spells list type), on the list last chosen in it or
     * its first, from the first page.
     * @this {FilrodenHud}
     * @param {PointerEvent} _event
     * @param {HTMLElement} target - The tab, whose data-tab names it.
     */
    static #onChooseTab(_event, target) {
        this.#chosenTabs.set(this.#trayKey(), target.dataset.tab);
        this.#page = 0;
        this.#renderParts(PART.tray);
    }

    /**
     * Shows another group of the open tray (a Skills category or Spells list chip), from its
     * first page.
     * @this {FilrodenHud}
     * @param {PointerEvent} _event
     * @param {HTMLElement} target - The chip, whose data-group names the group.
     */
    static #onChooseGroup(_event, target) {
        this.#chooseGroup(target.dataset.group);
    }

    /**
     * Turns the open tray's page, or one section's page in a tray that shows every section.
     * @this {FilrodenHud}
     * @param {PointerEvent} _event
     * @param {HTMLElement} target - The pager button, whose data-step is -1 or 1, and whose
     *   data-section names its section when the section pages on its own.
     */
    static #onTurnPage(_event, target) {
        const step = Number(target.dataset.step) || 0;
        const section = target.dataset.section;
        if (section) this.#sectionPages = { ...this.#sectionPages, [section]: (this.#sectionPages[section] ?? 0) + step };
        else this.#page += step;
        this.#renderParts(PART.tray);
    }

    /**
     * Turns one of the open tray's filters (Ranked only, Instantaneous, Subconscious) on or off,
     * saving the choice, and goes back to the first page. The rail's count follows, so the bar
     * is re-rendered too. The tray stays open even when the filter hides everything, so the
     * filter can be turned off again.
     * @this {FilrodenHud}
     * @param {PointerEvent} _event
     * @param {HTMLElement} target - The toggle, whose data-filter names the filter.
     * @returns {Promise<void>}
     */
    static async #onToggleFilter(_event, target) {
        const filterId = target.dataset.filter;
        await setFilterOn(filterId, !getActiveFilters().includes(filterId));
        this.#page = 0;
        this.#renderParts(PART.bar, PART.tray);
    }

    /**
     * Saves a layout change, then applies it.
     * @param {object} changes - Any of the layout's keys.
     * @returns {Promise<void>}
     */
    async #changeLayout(changes) {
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
     * @this {FilrodenHud}
     */
    static #onToggleLayout() {
        this.#layoutOpen = !this.#layoutOpen;
        if (this.#layoutOpen) this.#resetTray();
        this.#renderParts(PART.bar, PART.tray, PART.layout);
    }

    /**
     * The Details panel's close button: turns the panel off, as the Layout panel's Hidden does.
     * The choice is saved with the layout, and the panel forgets what it showed.
     * @returns {Promise<void>}
     */
    async #dismissDetails() {
        this.#details.clear();
        game.tooltip?.deactivate();
        await this.#changeLayout({ details: { open: false } });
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
            this.#resetTray();
            this.#layoutOpen = false;
        }
        game.tooltip?.deactivate();
        await this.#changeLayout({ collapsed });
    }

    /**
     * Pins the open tray, or unpins it. The choice is saved with the layout, so it applies to
     * every tray and survives a reload.
     * @this {FilrodenHud}
     * @returns {Promise<void>}
     */
    static async #onTogglePin() {
        await updateLayout({ pinned: !getLayout().pinned });
        this.#renderParts(PART.tray);
    }

    /**
     * Sets a layout choice from one of the Layout panel's segmented controls: orientation,
     * alignment, the Details panel, tray columns, theme or colour. New columns change what a page
     * holds, so the tray's pages go back to the first; hiding the Details panel forgets what it
     * showed.
     * @this {FilrodenHud}
     * @param {PointerEvent} _event
     * @param {HTMLElement} target - The segment, whose data-key and data-value name the choice.
     * @returns {Promise<void>}
     */
    static async #onSetLayout(_event, target) {
        const { key, value } = target.dataset;
        const read = LAYOUT_CHOICE[key];
        if (!read) return;
        if (key === "columns") {
            this.#page = 0;
            this.#sectionPages = {};
        }
        const change = read(value);
        if (key === "details" && !change.open) this.#details.clear();
        await this.#changeLayout({ [key]: change });
    }

    /**
     * Turns a part of the bar on or off (a Layout panel toggle).
     * @this {FilrodenHud}
     * @param {PointerEvent} _event
     * @param {HTMLElement} target - The toggle, whose data-component names the part.
     * @returns {Promise<void>}
     */
    static async #onToggleComponent(_event, target) {
        const id = target.dataset.component;
        const components = getLayout().components;
        if (!(id in components)) return;
        await this.#changeLayout({ components: { [id]: !components[id] } });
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
