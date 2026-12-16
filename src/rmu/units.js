/**
 * Distances in the game's units. The RMU system keeps every distance in feet and converts it for
 * display when its measurement setting is metric.
 */

import { SYSTEM_ID } from "../constants.js";

/** The system's setting for the units distances are shown in. */
const MEASUREMENT_SETTING = "measurementSystem";

/** The value of that setting for feet. */
const IMPERIAL_MEASUREMENT = "English";

/** Metres in one foot. */
const METRES_PER_FOOT = 0.3048;

/** Most decimal places of a distance shown in feet. */
const FEET_DECIMALS = 2;

/** Decimal places of a distance shown in metres (rounded down, as the system does). */
const METRE_DECIMALS = 1;

/**
 * The Handlebars helper the system registers for the distances on its character sheet. Using
 * it makes the HUD show a movement rate exactly as the sheet does.
 */
const SYSTEM_DISTANCE_HELPER = "localizeDistance";

/**
 * Whether the game shows distances in metres.
 * @returns {boolean}
 */
function usesMetres() {
    try {
        return game.settings.get(SYSTEM_ID, MEASUREMENT_SETTING) !== IMPERIAL_MEASUREMENT;
    } catch {
        return false;
    }
}

/**
 * A distance in feet as the game shows short distances: in feet (3.25') or in metres (0.9 m),
 * whichever the system is set to.
 * @param {number} feet
 * @returns {string}
 */
export function distanceText(feet) {
    if (usesMetres()) {
        const metres = Math.floor(feet * METRES_PER_FOOT * 10 ** METRE_DECIMALS) / 10 ** METRE_DECIMALS;
        return `${metres.toFixed(METRE_DECIMALS)} m`;
    }
    return `${Number(feet.toFixed(FEET_DECIMALS))}'`;
}

/**
 * A movement distance as the character sheet shows it, through the system's own helper. When the
 * helper is missing (a system version without it) or fails, the HUD's own conversion is used.
 * @param {*} feet
 * @returns {string} "" when the value is not a number.
 */
export function movementText(feet) {
    const value = Number(feet);
    if (feet === null || feet === undefined || feet === "" || !Number.isFinite(value)) return "";
    const helper = globalThis.Handlebars?.helpers?.[SYSTEM_DISTANCE_HELPER];
    if (typeof helper === "function") {
        try {
            const text = helper(value);
            if (typeof text === "string" && text !== "") return text;
        } catch {
            // The helper is the system's; if it fails the HUD's own conversion still applies.
        }
    }
    return distanceText(value);
}
