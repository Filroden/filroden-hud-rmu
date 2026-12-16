/**
 * Hiding bar parts while the bar is too big for the screen.
 *
 * Kept apart from the HUD's application, with no Foundry globals, so the same code can run in
 * the stand-in pages the browser checks draw.
 */

/** Class that hides a bar part while the bar is too big for the screen (see the stylesheet). */
export const FIT_HIDDEN_CLASS = "fit-hidden";

/**
 * Shows every part named in the order, then hides them one at a time, in that order, until the
 * bar fits. Parts are found by their data-fit attribute; a part the bar does not draw is
 * skipped. The test is run again after each part is hidden (each run measures the bar, which
 * makes the browser lay it out again), so it is run at most once per part, plus once.
 * @param {HTMLElement} bar
 * @param {ReadonlyArray<string>} order - data-fit ids, the first hidden first.
 * @param {() => boolean} fits - Whether the bar, as it is now drawn, fits.
 * @returns {Array<string>} The ids hidden.
 */
export function fitBarParts(bar, order, fits) {
    const parts = order.map((id) => ({ id, element: bar.querySelector(`[data-fit="${id}"]`) })).filter((part) => part.element);
    for (const part of parts) part.element.classList.remove(FIT_HIDDEN_CLASS);
    const hidden = [];
    for (const part of parts) {
        if (fits()) break;
        part.element.classList.add(FIT_HIDDEN_CLASS);
        hidden.push(part.id);
    }
    return hidden;
}
