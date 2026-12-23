/**
 * Touch on the windowed HUD's tiles. A tap is a click, as the browser makes it: it rolls. Press
 * and hold shows the tile's details instead, where a mouse would rest on it or right-click.
 *
 * Mouse and touch are told apart at each press, by the pointer event itself, so both work side by
 * side with nothing to switch. The listeners go on the HUD's element once, in the capture phase,
 * so a held press is dealt with before Foundry's own click, right-click and drag handling sees it.
 */

/** How long a finger must stay on a tile, in milliseconds. */
const HOLD_MS = 500;

/** How far a finger may move, in pixels, and still be holding rather than scrolling. */
const MOVE_LIMIT = 10;

/** Class on the element under a finger until the hold is recognised (see the stylesheet). */
const HOLDING_CLASS = "holding";

/** The pointer types that count as touch. */
const TOUCH_TYPES = Object.freeze(["touch", "pen"]);

/**
 * Whether an event comes from a finger or a pen.
 * @param {Event} event
 * @returns {boolean}
 */
export function isTouchEvent(event) {
    return TOUCH_TYPES.includes(event.pointerType);
}

/**
 * Listens for press and hold on the HUD's element.
 * @param {HTMLElement} root - The HUD's element.
 * @param {object} options
 * @param {string} options.selector - The elements that can be held.
 * @param {(element: HTMLElement) => void} options.onHold - Called once when a hold is recognised.
 */
export function bindTouch(root, { selector, onHold }) {
    let press = null;
    let byTouch = false;
    let held = false;

    const endPress = () => {
        if (!press) return;
        clearTimeout(press.timer);
        press.element.classList.remove(HOLDING_CLASS);
        press = null;
    };
    const hold = () => {
        const element = press?.element;
        endPress();
        if (!element) return;
        held = true;
        onHold(element);
    };
    const block = (event) => {
        event.preventDefault();
        event.stopImmediatePropagation();
    };

    root.addEventListener("pointerdown", (event) => {
        endPress();
        held = false;
        byTouch = isTouchEvent(event);
        const element = byTouch && event.isPrimary ? event.target.closest?.(selector) : null;
        if (!element) return;
        element.classList.add(HOLDING_CLASS);
        press = { element, id: event.pointerId, x: event.clientX, y: event.clientY, timer: setTimeout(hold, HOLD_MS) };
    }, { capture: true });
    root.addEventListener("pointermove", (event) => {
        if (press?.id === event.pointerId && Math.hypot(event.clientX - press.x, event.clientY - press.y) > MOVE_LIMIT) endPress();
    }, { capture: true });
    for (const type of ["pointerup", "pointercancel", "pointerleave"]) root.addEventListener(type, endPress);
    // The click that follows lifting the finger after a hold is not a tap.
    root.addEventListener("click", (event) => {
        if (held) block(event);
        held = false;
    }, { capture: true });
    // The browser's own long press opens a menu or starts a drag: details take their place.
    root.addEventListener("contextmenu", (event) => {
        if (!byTouch) return;
        block(event);
        hold();
    }, { capture: true });
    root.addEventListener("dragstart", (event) => {
        if (byTouch) block(event);
    }, { capture: true });
}
