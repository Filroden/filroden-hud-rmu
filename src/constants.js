/**
 * Fixed values shared across the module: identifiers, the actor types the HUD supports, the
 * trays and their sections, layout choices and setting keys.
 */

/** This module's id, as in module.json. Also the id of the HUD's element. */
export const MODULE_ID = "filroden-hud-rmu";

/** Start of every console message the module writes, so its messages are easy to find. */
export const LOG_PREFIX = "Filroden's HUD for RMU |";

/** The RMU system's id, used to read its settings. */
export const SYSTEM_ID = "rmu";

/** Prefix of this module's language keys. */
export const I18N_PREFIX = "FHUD-RMU";

/** Folder of the module's Handlebars templates. */
const TEMPLATE_ROOT = `modules/${MODULE_ID}/templates`;

/** The templates the HUD renders: one per application part, and the partials they include. */
export const TEMPLATE = Object.freeze({
    bar: `${TEMPLATE_ROOT}/hud.hbs`,
    tray: `${TEMPLATE_ROOT}/parts/tray.hbs`,
    portrait: `${TEMPLATE_ROOT}/parts/portrait.hbs`,
    rail: `${TEMPLATE_ROOT}/parts/rail.hbs`,
    tile: `${TEMPLATE_ROOT}/parts/tile.hbs`,
});

/** RMU actor types the HUD is shown for. Any other type (for example Loot) hides it. */
export const SUPPORTED_ACTOR_TYPES = Object.freeze(new Set(["Character", "Creature"]));

/** The kinds of tile a tray can hold. A tile's kind decides what clicking it does. */
export const TILE_KIND = Object.freeze({
    attack: "attack",
    skill: "skill",
    resistance: "resistance",
    endurance: "endurance",
});

/** Separator between the parts of a tile's id. */
export const ID_SEPARATOR = ">";

/**
 * The trays the Actions rail opens, in the rail's order. The icon names a class in the module
 * stylesheet that draws the icon.
 *
 * A tray whose groups are chosen (chosenGroup) shows one group at a time, picked with chips and
 * paged, because it is too long to show whole without a scroll bar; the others show every
 * group at once. A searchable tray has a search box, and a tray with rankedFilter offers the
 * Ranked only toggle, which hides tiles marked unranked.
 */
export const TRAY = Object.freeze({
    attacks: { id: "attacks", nameKey: `${I18N_PREFIX}.Tray.Attacks`, icon: "swords" },
    skills: {
        id: "skills",
        nameKey: `${I18N_PREFIX}.Tray.Skills`,
        icon: "psychology",
        chosenGroup: true,
        searchable: true,
        rankedFilter: true,
    },
    misc: { id: "misc", nameKey: `${I18N_PREFIX}.Tray.Misc`, icon: "more-horiz" },
});

/**
 * The sections of the Attacks tray, in the order they are shown. Each attack goes into one,
 * chosen from the system's own flags rather than from weapon or skill names, which change with
 * the user's language.
 */
export const ATTACK_SECTION = Object.freeze({
    melee: { id: "melee", nameKey: `${I18N_PREFIX}.Section.Melee` },
    ranged: { id: "ranged", nameKey: `${I18N_PREFIX}.Section.Ranged` },
    natural: { id: "natural", nameKey: `${I18N_PREFIX}.Section.Natural` },
    shield: { id: "shield", nameKey: `${I18N_PREFIX}.Section.Shield` },
});

/** The sections of the Misc tray. */
export const MISC_SECTION = Object.freeze({
    resistances: { id: "resistances", nameKey: `${I18N_PREFIX}.Section.Resistances` },
    endurance: { id: "endurance", nameKey: `${I18N_PREFIX}.Section.Endurance` },
});

/**
 * The two Endurance checks. Each is a roll of an ordinary skill with the system's special
 * manoeuvre option, which turns it into a Physical (Endurance) or Mental (Concentration)
 * check. The skill names are the system's untranslated identifiers; injuryKey names the entry
 * of the actor's injury block that holds the check's bonus including the racial modifier.
 */
export const ENDURANCE_CHECKS = Object.freeze([
    {
        id: "physical",
        nameKey: `${I18N_PREFIX}.Endurance.Physical`,
        skillName: "Body Development",
        specialManeuver: "Endurance",
        injuryKey: "_endurance",
    },
    {
        id: "mental",
        nameKey: `${I18N_PREFIX}.Endurance.Mental`,
        skillName: "Mental Focus",
        specialManeuver: "Concentration",
        injuryKey: "_concentration",
    },
]);

/** Rows of tiles on one page of a paged tray section, whatever the number of columns. */
export const ROWS_PER_PAGE = 6;

/** Columns of tiles in a tray. */
export const TRAY_COLUMNS = 2;

/** The HUD's orientations. */
export const ORIENTATION = Object.freeze({
    horizontal: "horizontal",
    vertical: "vertical",
});

/** Which edge of the HUD stays put: the HUD grows away from it as its content changes. */
export const ALIGNMENT = Object.freeze({
    left: "left",
    center: "center",
    right: "right",
});

/** The interface themes the HUD can follow, as the theme stylesheet's class names. */
export const THEME_CLASS = Object.freeze({
    dark: "theme-dark",
    light: "theme-light",
});

/** The colour hue of the HUD's accents, as the theme stylesheet's class name. */
export const HUE_CLASS = "fhud-rmu-hue-gold";

/** CSS class added to every tooltip the HUD shows, so the module's styles reach only those. */
export const TOOLTIP_CLASS = "fhud-rmu-tooltip";

/** Keys of this module's settings and settings menus. */
export const SETTING = Object.freeze({
    enabled: "enabled",
    layout: "layout",
    orientation: "orientation",
    alignment: "alignment",
    resetPosition: "resetPosition",
    rankedOnly: "rankedOnly",
});

/** Keys of this module's keybindings. */
export const KEYBINDING = Object.freeze({
    closeTray: "closeTray",
});
