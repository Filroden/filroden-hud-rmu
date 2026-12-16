/**
 * Where the HUD, its open tray and the Details panel sit on screen.
 *
 * The HUD's place is saved as an anchor: the point its aligned edge sits on, as fractions of the
 * viewport, so a resized window keeps the HUD in the same relative place. The HUD grows away
 * from the anchor:
 * - across, from its left edge, its centre or its right edge (the alignment);
 * - a horizontal HUD grows up from its bottom edge in the lower half of the screen, and down
 *   from its top edge in the upper half;
 * - a vertical HUD grows down from its top edge, wherever it is, so scaling it, collapsing it
 *   or turning its components on and off never moves its grip.
 *
 * Everything here is a pure function of plain numbers (no DOM, no Foundry), so it can be
 * checked outside Foundry. Boxes are in CSS pixels of the viewport: { left, top } with a size
 * { width, height }.
 */

import { ALIGNMENT, ORIENTATION, TOOLTIP_DIRECTION } from "../constants.js";

/** How far along the HUD's width the anchor sits, for each alignment. */
const ALIGNMENT_FRACTION = Object.freeze({
    [ALIGNMENT.left]: 0,
    [ALIGNMENT.center]: 0.5,
    [ALIGNMENT.right]: 1,
});

/** Half of something: the screen's middle, a box's centre. */
const HALF = 0.5;

/**
 * Keeps a number within a range. When the range is empty (a box larger than the screen), the
 * lower bound wins, so the box's start edge stays visible.
 * @param {number} value
 * @param {number} min
 * @param {number} max
 * @returns {number}
 */
function clamp(value, min, max) {
    return Math.max(min, Math.min(value, Math.max(min, max)));
}

/**
 * How far down the HUD's height the anchor sits: the top edge for a vertical HUD (its grip is
 * at the top, and a HUD centred on the anchor would move its grip whenever its height
 * changed); for a horizontal one, the bottom edge when the given height is in the lower half
 * of the screen and the top edge when it is in the upper half.
 * @param {string} orientation
 * @param {number} y - A height on screen, in pixels.
 * @param {number} screenHeight
 * @returns {number}
 */
function verticalFraction(orientation, y, screenHeight) {
    if (orientation === ORIENTATION.vertical) return 0;
    return y > screenHeight * HALF ? 1 : 0;
}

/**
 * A size at a scale. The HUD and its tray are drawn scaled (a CSS transform), which does not
 * change their layout size, so placement works from their unscaled size times the scale.
 * @param {{width: number, height: number}} size
 * @param {number} scale
 * @returns {{width: number, height: number}}
 */
export function scaledSize(size, scale) {
    return { width: size.width * scale, height: size.height * scale };
}

/**
 * Moves a box back inside the viewport, leaving a margin.
 * @param {{left: number, top: number}} box
 * @param {{width: number, height: number}} size
 * @param {{width: number, height: number}} viewport
 * @param {number} margin
 * @returns {{left: number, top: number}}
 */
export function clampBox(box, size, viewport, margin) {
    return {
        left: clamp(box.left, margin, viewport.width - size.width - margin),
        top: clamp(box.top, margin, viewport.height - size.height - margin),
    };
}

/**
 * Where the HUD's box sits for an anchor, kept on screen.
 * @param {object} args
 * @param {{x: number, y: number}} args.anchor - Fractions of the viewport.
 * @param {{width: number, height: number}} args.size - The HUD's size.
 * @param {{width: number, height: number}} args.viewport
 * @param {{orientation: string, alignment: string}} args.layout
 * @param {number} args.margin - Space kept between the HUD and the screen's edges.
 * @returns {{left: number, top: number}}
 */
export function hudBoxForAnchor({ anchor, size, viewport, layout, margin }) {
    const x = anchor.x * viewport.width;
    const y = anchor.y * viewport.height;
    const fractionX = ALIGNMENT_FRACTION[layout.alignment] ?? HALF;
    const fractionY = verticalFraction(layout.orientation, y, viewport.height);
    return clampBox({ left: x - fractionX * size.width, top: y - fractionY * size.height }, size, viewport, margin);
}

/**
 * The anchor for a HUD box, the reverse of hudBoxForAnchor. Used when a drag ends: the HUD has
 * been moved as a box, and its new anchor is the aligned edge. Which of a horizontal HUD's
 * edges is the anchor follows the half of the screen its centre is in, so the box does not jump
 * when it is placed again from the anchor.
 * @param {object} args
 * @param {{left: number, top: number}} args.box
 * @param {{width: number, height: number}} args.size
 * @param {{width: number, height: number}} args.viewport
 * @param {{orientation: string, alignment: string}} args.layout
 * @returns {{x: number, y: number}} Fractions of the viewport.
 */
export function anchorForHudBox({ box, size, viewport, layout }) {
    const fractionX = ALIGNMENT_FRACTION[layout.alignment] ?? HALF;
    const centreY = box.top + size.height * HALF;
    const fractionY = verticalFraction(layout.orientation, centreY, viewport.height);
    return {
        x: (box.left + fractionX * size.width) / viewport.width,
        y: (box.top + fractionY * size.height) / viewport.height,
    };
}

/**
 * The anchor used until the user moves the HUD: centred across the screen, with the HUD's
 * bottom edge just above the hotbar (or near the bottom of the screen when there is no hotbar).
 * @param {object} args
 * @param {{width: number, height: number}} args.viewport
 * @param {number|null} args.hotbarTop - The top of Foundry's hotbar, in pixels, if it is shown.
 * @param {number} args.gap - Space between the HUD and the hotbar.
 * @param {number} args.fallbackOffset - Distance from the screen's bottom when there is no hotbar.
 * @returns {{x: number, y: number}}
 */
export function defaultAnchor({ viewport, hotbarTop, gap, fallbackOffset }) {
    const bottom = Number.isFinite(hotbarTop) && hotbarTop > 0 ? hotbarTop - gap : viewport.height - fallbackOffset;
    return { x: HALF, y: bottom / viewport.height };
}

/**
 * Where the open tray sits: towards the middle of the screen from the HUD, lined up with the
 * HUD's aligned edge, and kept on screen.
 * - A horizontal HUD opens its tray above itself in the lower half of the screen and below
 *   itself in the upper half. The tray's left edge, centre or right edge lines up with the
 *   HUD's, by the alignment.
 * - A vertical HUD opens its tray beside itself, on the side nearer the middle of the screen,
 *   centred on the HUD's height.
 * @param {object} args
 * @param {{left: number, top: number}} args.hudBox
 * @param {{width: number, height: number}} args.hudSize
 * @param {{width: number, height: number}} args.traySize
 * @param {{width: number, height: number}} args.viewport
 * @param {{orientation: string, alignment: string}} args.layout
 * @param {number} args.gap - Space between the HUD and the tray.
 * @param {number} args.margin - Space kept between the tray and the screen's edges.
 * @returns {{left: number, top: number}}
 */
export function trayBox({ hudBox, hudSize, traySize, viewport, layout, gap, margin }) {
    const box = layout.orientation === ORIENTATION.vertical
        ? besideHud(hudBox, hudSize, traySize, viewport, gap)
        : aboveOrBelowHud(hudBox, hudSize, traySize, viewport, layout.alignment, gap);
    return clampBox(box, traySize, viewport, margin);
}

/**
 * A horizontal HUD's tray, before it is kept on screen.
 * @param {{left: number, top: number}} hudBox
 * @param {{width: number, height: number}} hudSize
 * @param {{width: number, height: number}} traySize
 * @param {{width: number, height: number}} viewport
 * @param {string} alignment
 * @param {number} gap
 * @returns {{left: number, top: number}}
 */
function aboveOrBelowHud(hudBox, hudSize, traySize, viewport, alignment, gap) {
    const inLowerHalf = hudBox.top + hudSize.height * HALF > viewport.height * HALF;
    const top = inLowerHalf ? hudBox.top - gap - traySize.height : hudBox.top + hudSize.height + gap;
    const fraction = ALIGNMENT_FRACTION[alignment] ?? HALF;
    const left = hudBox.left + fraction * (hudSize.width - traySize.width);
    return { left, top };
}

/**
 * A vertical HUD's tray, before it is kept on screen.
 * @param {{left: number, top: number}} hudBox
 * @param {{width: number, height: number}} hudSize
 * @param {{width: number, height: number}} traySize
 * @param {{width: number, height: number}} viewport
 * @param {number} gap
 * @returns {{left: number, top: number}}
 */
function besideHud(hudBox, hudSize, traySize, viewport, gap) {
    const onLeftHalf = hudBox.left + hudSize.width * HALF < viewport.width * HALF;
    const left = onLeftHalf ? hudBox.left + hudSize.width + gap : hudBox.left - gap - traySize.width;
    const top = hudBox.top + (hudSize.height - traySize.height) * HALF;
    return { left, top };
}

/**
 * Where the Details panel's box sits for its saved anchor (its top left corner, as fractions of
 * the viewport), kept on screen at its size. The panel is placed on its own, not beside the HUD.
 * @param {object} args
 * @param {{x: number, y: number}} args.anchor - Fractions of the viewport.
 * @param {{width: number, height: number}} args.size - The panel's size on screen (scaled).
 * @param {{width: number, height: number}} args.viewport
 * @param {number} args.margin - Space kept between the panel and the screen's edges.
 * @returns {{left: number, top: number}}
 */
export function panelBoxForAnchor({ anchor, size, viewport, margin }) {
    return clampBox({ left: anchor.x * viewport.width, top: anchor.y * viewport.height }, size, viewport, margin);
}

/**
 * The anchor for a Details panel box, the reverse of panelBoxForAnchor: its top left corner as
 * fractions of the viewport.
 * @param {object} args
 * @param {{left: number, top: number}} args.box
 * @param {{width: number, height: number}} args.viewport
 * @returns {{x: number, y: number}}
 */
export function anchorForPanelBox({ box, viewport }) {
    return { x: box.left / viewport.width, y: box.top / viewport.height };
}

/**
 * The Details panel's first place, before the user moves it: near the top of the screen, just
 * left of Foundry's sidebar (or of the screen's right edge when there is no sidebar), kept on
 * screen. It is worked out at each placement, so it follows the sidebar as it opens and closes.
 * @param {object} args
 * @param {{width: number, height: number}} args.size - The panel's size on screen (scaled).
 * @param {{width: number, height: number}} args.viewport
 * @param {number|null} args.sidebarLeft - The left edge of Foundry's sidebar, in pixels, if it is shown.
 * @param {number} args.top - Distance from the top of the screen.
 * @param {number} args.gap - Space between the panel and the sidebar.
 * @param {number} args.margin - Space kept between the panel and the screen's edges.
 * @returns {{left: number, top: number}}
 */
export function defaultPanelBox({ size, viewport, sidebarLeft, top, gap, margin }) {
    const right = Number.isFinite(sidebarLeft) && sidebarLeft > 0 ? sidebarLeft - gap : viewport.width - margin;
    return clampBox({ left: right - size.width, top }, size, viewport, margin);
}

/**
 * The side of an element its tooltip opens on: the side with more room, so Foundry never has to
 * push a tall tooltip back over the element to keep it on screen. Along the bar of a vertical HUD
 * the tooltip opens to the side away from the nearer screen edge; everywhere else, above or below.
 * @param {object} args
 * @param {{top: number, bottom: number, left: number, right: number}} args.rect - The element's box.
 * @param {{width: number, height: number}} args.viewport
 * @param {boolean} args.sideways - Whether the tooltip opens to the side.
 * @returns {string} A TOOLTIP_DIRECTION value.
 */
export function tooltipDirection({ rect, viewport, sideways }) {
    if (sideways) return rect.left > viewport.width - rect.right ? TOOLTIP_DIRECTION.left : TOOLTIP_DIRECTION.right;
    return rect.top > viewport.height - rect.bottom ? TOOLTIP_DIRECTION.up : TOOLTIP_DIRECTION.down;
}
