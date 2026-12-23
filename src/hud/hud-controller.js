/**
 * Holds the HUD in use, on the map or in a window, and changes from one to the other. The hooks,
 * settings and keybindings call the controller, which passes each call to the HUD in use, so they
 * need not know which that is.
 *
 * Whether an application has a window frame is fixed when it is created, so changing the mode
 * closes one application and creates the other.
 */

import { HUD_MODE, LOG_PREFIX } from "../constants.js";
import { listenToNotices } from "../notices.js";
import { getLayout, updateLayout } from "../settings.js";
import { FilrodenHud } from "./hud-app.js";
import { HudWindow } from "./hud-window.js";

/**
 * A new HUD for a mode.
 * @param {string} mode - One of HUD_MODE.
 * @param {(mode: string) => void} onModeChange - Called when the user asks for the other mode.
 * @returns {import("./hud-base.js").HudBase}
 */
function createHud(mode, onModeChange) {
    if (mode === HUD_MODE.window) return new HudWindow({ onModeChange, ...HudWindow.savedPosition() });
    return new FilrodenHud({ onModeChange });
}

export class HudController {
    /** The mode of the HUD in use. */
    #mode = getLayout().mode;

    /** The HUD in use. */
    #hud = createHud(this.#mode, (mode) => this.#onModeChange(mode));

    constructor() {
        listenToNotices((text) => this.#hud.onNotice(text));
    }

    /**
     * Shows the HUD on the map or in a window, and saves the choice. A window opened this way
     * starts inside Foundry, whether or not the last one was detached.
     * @param {string} mode - One of HUD_MODE.
     * @returns {Promise<void>}
     */
    async setMode(mode) {
        if (mode === this.#mode) return;
        const previous = this.#hud;
        this.#mode = mode;
        this.#hud = createHud(mode, (next) => this.#onModeChange(next));
        await previous.retire();
        await updateLayout({ mode, detached: false });
        await this.#hud.refresh();
    }

    /**
     * Hears the HUD in use ask for the other mode.
     * @param {string} mode
     */
    #onModeChange(mode) {
        this.setMode(mode).catch((error) => console.error(`${LOG_PREFIX} The HUD could not be moved:`, error));
    }

    /** Refreshes the HUD soon (see HudBase). */
    scheduleRefresh() {
        this.#hud.scheduleRefresh();
    }

    /** Draws the bar again soon (see HudBase). */
    scheduleBarRefresh() {
        this.#hud.scheduleBarRefresh();
    }

    /**
     * Whether an actor is the one the HUD shows.
     * @param {Actor|null} actor
     * @returns {boolean}
     */
    isShowingActor(actor) {
        return this.#hud.isShowingActor(actor);
    }

    /**
     * Whether a token document is the one the HUD shows.
     * @param {TokenDocument|{id: string}} tokenDocument
     * @returns {boolean}
     */
    isShowingToken(tokenDocument) {
        return this.#hud.isShowingToken(tokenDocument);
    }

    /** Draws the user's changed quick actions again. */
    onQuickActionsChanged() {
        this.#hud.onQuickActionsChanged();
    }

    /**
     * Closes the HUD's open tray or Layout panel.
     * @returns {boolean} True if either was open.
     */
    closeTray() {
        return this.#hud.closeTray();
    }

    /** Applies a changed screen size. */
    reposition() {
        this.#hud.reposition();
    }

    /**
     * Moves the HUD back to its default place.
     * @returns {Promise<void>}
     */
    async resetPosition() {
        await this.#hud.resetPosition();
    }

    /**
     * Hears a press anywhere in the main window.
     * @param {PointerEvent} event
     */
    onDocumentPointerDown(event) {
        this.#hud.onDocumentPointerDown(event);
    }
}
