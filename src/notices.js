/**
 * The module's own notices to the user (a warning that stops a roll, for example). Foundry shows
 * them in its main window. The HUD hears them too, so it can repeat them when it is in a browser
 * window of its own, where the main window may be out of sight.
 */

/** Called with each notice's text, or null while nobody listens. */
let listener = null;

/**
 * Sets who hears the module's notices, beside the user.
 * @param {(text: string) => void} onNotice
 */
export function listenToNotices(onNotice) {
    listener = onNotice;
}

/**
 * Shows a notice.
 * @param {"info"|"warn"|"error"} type
 * @param {string} text - Already in the user's language.
 */
export function showNotice(type, text) {
    ui.notifications[type](text);
    listener?.(text);
}
