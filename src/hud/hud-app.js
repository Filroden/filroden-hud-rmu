/**
 * The HUD: a frameless application that shows the followed token's portrait and Actions rail,
 * and the tray the rail opens.
 *
 * It is created once, when the game is ready, and rendered or closed as the followed token
 * changes. It has two parts: "bar" (grip, portrait, rail, turn button) and "tray", so the tray can be
 * re-rendered on its own (typing in its search box, choosing a tab, a chip or a list, turning a
 * page), and the bar on its own when only the combat moves on. Its place on screen is managed
 * here rather than by Foundry's window positioning: see placement.js for the rules.
 */

import { HUE_CLASS, I18N_PREFIX, LOG_PREFIX, MODULE_ID, ORIENTATION, TEMPLATE, THEME_CLASS, TOOLTIP_CLASS, TURN_PULSE_MS } from "../constants.js";
import { buildTooltip, setTooltipTheme } from "../format.js";
import { viewedCombat } from "../rmu/combat.js";
import { deriveExtendedData } from "../rmu/derive.js";
import { getActiveFilters, getConditionDisplay, getLayout, isHudEnabled, setFilterOn, updateLayout } from "../settings.js";
import { openConditionsTab, useTile, useTurn } from "./actions.js";
import { createTileContextMenu } from "./context-menu.js";
import { anchorForHudBox, clampBox, defaultAnchor, hudBoxForAnchor, trayBox } from "./placement.js";
import { buildPortrait } from "./portrait.js";
import { resolveHudToken } from "./token-follow.js";
import { buildRail, buildTrayData, buildTrayView, findTile, trayHasTiles } from "./trays.js";
import { buildTurnButton } from "./turn.js";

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
    search: ".fhud-rmu-search-input",
    picker: ".fhud-rmu-picker-select",
    seal: ".fhud-rmu-seal",
});

/** Class that runs the turn button's pulse (see the stylesheet). */
const TURN_START_CLASS = "turn-start";

/** The HUD's parts, for renders of only some of them. */
const PART = Object.freeze({ bar: "bar", tray: "tray" });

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
            useTile: FilrodenHud.#onUseTile,
            chooseTab: FilrodenHud.#onChooseTab,
            chooseGroup: FilrodenHud.#onChooseGroup,
            turnPage: FilrodenHud.#onTurnPage,
            toggleFilter: FilrodenHud.#onToggleFilter,
            useTurn: FilrodenHud.#onUseTurn,
            openConditions: FilrodenHud.#onOpenConditions,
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
            this.#search = "";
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
     * Closes the open tray.
     * @returns {boolean} True if a tray was open.
     */
    closeTray() {
        if (!this.#openTray) return false;
        this.#resetTray();
        this.#renderParts(PART.bar, PART.tray);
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
        const filters = getActiveFilters();
        return {
            ...context,
            themeClasses,
            tooltipClass: TOOLTIP_CLASS,
            hudLabel: game.i18n.localize(`${I18N_PREFIX}.Hud.Label`),
            railLabel: game.i18n.localize(`${I18N_PREFIX}.Hud.Actions`),
            gripLabel: game.i18n.localize(`${I18N_PREFIX}.Tooltip.Drag`),
            gripTooltip: buildTooltip({ title: game.i18n.localize(`${I18N_PREFIX}.Tooltip.Drag`) }),
            portrait: this.#token ? buildPortrait(this.#token, getConditionDisplay()) : null,
            turn: this.#token ? buildTurnButton(this.#token, viewedCombat()) : null,
            rail: buildRail(this.#trayData, this.#openTray, filters),
            tray: this.#trayView(filters),
            labels: {
                previousPage: game.i18n.localize(`${I18N_PREFIX}.Tray.PreviousPage`),
                nextPage: game.i18n.localize(`${I18N_PREFIX}.Tray.NextPage`),
            },
        };
    }

    /** @override */
    async _preRender(context, options) {
        await super._preRender(context, options);
        this.#searchFocus = this.#readSearchFocus();
    }

    /** @override */
    async _onFirstRender(context, options) {
        await super._onFirstRender(context, options);
        createTileContextMenu(this, this.element);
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
        this.#place();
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
     * The open tray's view, keeping the group and page it actually shows (the asked-for ones
     * may no longer exist after a change to the actor or a filter).
     * @param {Array<string>} filters - The ids of the filters turned on.
     * @returns {object|null}
     */
    #trayView(filters) {
        const tabId = this.#chosenTabs.get(this.#trayKey()) ?? null;
        const view = buildTrayView(this.#trayData, {
            trayId: this.#openTray,
            tabId,
            groupId: this.#chosenGroups.get(this.#groupKey(tabId)) ?? null,
            page: this.#page,
            search: this.#search,
            filters,
        });
        if (!view) return null;
        this.#page = view.page;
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

    /** Closes the tray in the HUD's state, forgetting its page and search (not its chosen group). */
    #resetTray() {
        this.#openTray = null;
        this.#page = 0;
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
        this.#resetTray();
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
        this.#renderParts(PART.bar, PART.tray);
    }

    /**
     * Rolls a tile. The tray closes once the roll passes its checks, just before the system
     * rolls, so the roll's dialogue or chat card is not hidden behind it; a warning (no target,
     * weapon not equipped) leaves the tray open.
     * @this {FilrodenHud}
     * @param {PointerEvent} _event
     * @param {HTMLElement} target - The tile, whose data-tile-id names it.
     */
    static #onUseTile(_event, target) {
        const tile = findTile(this.#trayData, this.#openTray, target.dataset.tileId);
        const token = this.#token;
        if (!tile || !token) return;
        useTile(token, tile, () => {
            // The tile is about to be removed with the tray, which would leave its tooltip showing.
            game.tooltip?.deactivate();
            this.closeTray();
        });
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
     * Turns the open tray's page.
     * @this {FilrodenHud}
     * @param {PointerEvent} _event
     * @param {HTMLElement} target - The pager button, whose data-step is -1 or 1.
     */
    static #onTurnPage(_event, target) {
        this.#page += Number(target.dataset.step) || 0;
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
}
