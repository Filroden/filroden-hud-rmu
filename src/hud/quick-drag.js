/**
 * Drag and drop for quick actions: a tray tile dragged onto the bar's quick actions is added
 * where it is dropped, and a quick action dragged within the group moves there.
 *
 * The drag carries only the module's own data type (DRAG_TYPE), never Foundry's text data, so
 * Foundry's own drop targets (the canvas, the hotbar, sheets) ignore it, and a drop anywhere but
 * the quick actions does nothing (an action is only removed from its menu, so a slip never loses
 * one). The browser only starts a drag once the pointer has moved, so a click still rolls.
 *
 * The listeners go on the HUD's element once and find their targets as events arrive, so the
 * bar and the tray can be drawn again freely.
 */

import { DRAG_TYPE } from "../constants.js";

/** The elements that can be dragged: tiles that have a tile id, and a section's button. */
const DRAG_SOURCE = ".fhud-rmu-tile[data-tile-id][draggable='true'], .fhud-rmu-section-action[data-tile-id]";

/** The drop target, and the tiles in it. */
const DROP_TARGET = "[data-quick-drop]";
const DROP_TILE = ".fhud-rmu-tile[data-quick-index]";

/** Classes that show where a dragged tile will land: before or after a tile, or at the end. */
const MARK = Object.freeze({ before: "drop-before", after: "drop-after", end: "drop-end" });

/** Class on the drop target while something can be dropped on it. */
const DROP_READY_CLASS = "drop-ready";

/**
 * Whether a drag carries one of the HUD's tiles.
 * @param {DragEvent} event
 * @returns {boolean}
 */
function carriesTile(event) {
    return Boolean(event.dataTransfer?.types?.includes(DRAG_TYPE));
}

/**
 * Takes every drop mark off the HUD.
 * @param {HTMLElement} root
 */
function clearMarks(root) {
    for (const element of root.querySelectorAll(`.${MARK.before}, .${MARK.after}, .${MARK.end}, .${DROP_READY_CLASS}`)) {
        element.classList.remove(MARK.before, MARK.after, MARK.end, DROP_READY_CLASS);
    }
}

/**
 * Where in the quick actions a drop at the pointer lands, and the element and class that mark
 * it. Over a tile, the drop goes before it if the pointer is in the tile's first half (its top
 * half: the group fills down each column first, so the next tile is usually the one below),
 * after it otherwise; anywhere else in the group (the empty box, a gap), at the end.
 * @param {HTMLElement} group - The drop target.
 * @param {DragEvent} event
 * @returns {{index: number, element: HTMLElement, mark: string}}
 */
export function dropPlace(group, event) {
    const tiles = [...group.querySelectorAll(DROP_TILE)];
    const tile = event.target instanceof Element ? event.target.closest(DROP_TILE) : null;
    if (!tile) return { index: tiles.length, element: group, mark: MARK.end };
    const index = Number(tile.dataset.quickIndex);
    const box = tile.getBoundingClientRect();
    const before = event.clientY < box.top + box.height / 2;
    return { index: before ? index : index + 1, element: tile, mark: before ? MARK.before : MARK.after };
}

/**
 * Listens for drags on the HUD's element.
 * @param {HTMLElement} root - The HUD's element.
 * @param {object} handlers
 * @param {(source: HTMLElement) => boolean} handlers.canDrag - Whether the element's tile can be a
 *   quick action.
 * @param {(data: {trayId: string, tileId: string, fromQuick: boolean}, index: number) => void} handlers.onDrop
 */
export function bindQuickDrag(root, { canDrag, onDrop }) {
    root.addEventListener("dragstart", (event) => {
        const source = event.target instanceof Element ? event.target.closest(DRAG_SOURCE) : null;
        if (!source || !root.contains(source) || !canDrag(source)) {
            if (source) event.preventDefault();
            return;
        }
        const data = { trayId: source.dataset.trayId, tileId: source.dataset.tileId, fromQuick: "quickIndex" in source.dataset };
        event.dataTransfer.setData(DRAG_TYPE, JSON.stringify(data));
        event.dataTransfer.effectAllowed = "move";
        game.tooltip?.deactivate();
    });
    root.addEventListener("dragover", (event) => {
        const group = event.target instanceof Element ? event.target.closest(DROP_TARGET) : null;
        if (!group || !carriesTile(event)) return;
        event.preventDefault();
        event.dataTransfer.dropEffect = "move";
        const place = dropPlace(group, event);
        clearMarks(root);
        group.classList.add(DROP_READY_CLASS);
        place.element.classList.add(place.mark);
    });
    root.addEventListener("dragleave", (event) => {
        const group = event.target instanceof Element ? event.target.closest(DROP_TARGET) : null;
        if (group && !group.contains(event.relatedTarget)) clearMarks(root);
    });
    root.addEventListener("drop", (event) => {
        const group = event.target instanceof Element ? event.target.closest(DROP_TARGET) : null;
        if (!group || !carriesTile(event)) return;
        event.preventDefault();
        const place = dropPlace(group, event);
        clearMarks(root);
        try {
            onDrop(JSON.parse(event.dataTransfer.getData(DRAG_TYPE)), place.index);
        } catch {
            // Not a tile this HUD wrote: nothing to drop.
        }
    });
    root.addEventListener("dragend", () => clearMarks(root));
}
