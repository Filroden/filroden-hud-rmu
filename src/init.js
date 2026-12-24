/**
 * Starts the HUD.
 *
 * During init the settings, keybindings and template partials are registered. Once the game is
 * ready (and only in an RMU world), the HUD is created, the hooks that keep it current are
 * registered, and it shows the token the user controls, if any.
 */

import { SYSTEM_ID, TEMPLATE } from "./constants.js";
import { HudController } from "./hud/hud-controller.js";
import { registerRefreshHooks } from "./hud/token-follow.js";
import { utilitySettingKeys } from "./hud/utilities.js";
import { registerKeybindings, registerSettings } from "./settings.js";

/** Wait after the window stops resizing before placing the HUD again. */
const RESIZE_DELAY_MS = 100;

/** Foundry's interface settings, whose colour scheme the HUD follows. */
const UI_CONFIG_SETTING = "core.uiConfig";

/** Holds the HUD in use, once the game is ready. */
let hud = null;

Hooks.once("init", () => {
    registerSettings({
        onEnabledChange: () => hud?.scheduleRefresh(),
        onResetPosition: () => hud?.resetPosition(),
        onDisplayChange: () => hud?.scheduleBarRefresh(),
    });
    registerKeybindings({ onCloseTray: () => hud?.closeTray() ?? false });
    foundry.applications.handlebars.loadTemplates([TEMPLATE.portrait, TEMPLATE.rail, TEMPLATE.tile, TEMPLATE.turn, TEMPLATE.controls, TEMPLATE.range, TEMPLATE.quick, TEMPLATE.utilities, TEMPLATE.description]);
});

Hooks.once("ready", () => {
    if (game.system.id !== SYSTEM_ID) return;
    hud = new HudController();
    registerRefreshHooks(hud);
    // The companion modules' toggles are their own client settings; a change from their
    // keybinding or scene control redraws the bar, so the Utilities buttons stay lit or unlit with them.
    const utilityKeys = utilitySettingKeys();
    Hooks.on("clientSettingChanged", (key) => {
        if (key === UI_CONFIG_SETTING) hud.scheduleRefresh();
        else if (utilityKeys.has(key)) hud.scheduleBarRefresh();
    });
    window.addEventListener("resize", foundry.utils.debounce(() => hud.reposition(), RESIZE_DELAY_MS));
    document.addEventListener("pointerdown", (event) => hud.onDocumentPointerDown(event), { capture: true });
    hud.scheduleRefresh();
});
