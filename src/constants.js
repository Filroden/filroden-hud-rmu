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
    turn: `${TEMPLATE_ROOT}/parts/turn.hbs`,
    controls: `${TEMPLATE_ROOT}/parts/controls.hbs`,
    layout: `${TEMPLATE_ROOT}/parts/layout-panel.hbs`,
    range: `${TEMPLATE_ROOT}/parts/range.hbs`,
    quick: `${TEMPLATE_ROOT}/parts/quick.hbs`,
    utilities: `${TEMPLATE_ROOT}/parts/utilities.hbs`,
    details: `${TEMPLATE_ROOT}/details-panel.hbs`,
    description: `${TEMPLATE_ROOT}/parts/description.hbs`,
    windowBar: `${TEMPLATE_ROOT}/hud-window.hbs`,
    windowDetails: `${TEMPLATE_ROOT}/parts/window-details.hbs`,
});

/** RMU actor types the HUD is shown for. Any other type (for example Loot) hides it. */
export const SUPPORTED_ACTOR_TYPES = Object.freeze(new Set(["Character", "Creature"]));

/** The kinds of tile a tray can hold. A tile's kind decides what clicking it does. */
export const TILE_KIND = Object.freeze({
    attack: "attack",
    skill: "skill",
    resistance: "resistance",
    endurance: "endurance",
    spell: "spell",
    itemSpell: "itemSpell",
    itemEffect: "itemEffect",
    listSkill: "listSkill",
});

/** Separator between the parts of a tile's id. */
export const ID_SEPARATOR = ">";

/**
 * The trays the Actions rail opens, in the rail's order. The icon names a class in the module
 * stylesheet that draws the icon.
 *
 * A tray whose groups are chosen (chosenGroup) shows one group at a time, picked with chips and
 * paged, because it is too long to show whole without a scroll bar; the others show every
 * group at once. A tray with tabs sorts its groups into tabs (each group names its tab), and
 * shows only the chosen tab's groups as chips; with listPicker, a tab with more groups than
 * CHIP_LIMIT shows one drop-down instead. A searchable tray has a search box (searchKey
 * names its label, if not the default), and filters names the TRAY_FILTER toggles its head
 * offers. Where systemKey is given, the name is the system's own term, with nameKey as the
 * module's fallback.
 */
export const TRAY = Object.freeze({
    attacks: { id: "attacks", nameKey: `${I18N_PREFIX}.Tray.Attacks`, icon: "swords" },
    skills: {
        id: "skills",
        nameKey: `${I18N_PREFIX}.Tray.Skills`,
        systemKey: "RMU.Terms.Skills",
        icon: "psychology",
        chosenGroup: true,
        pickerKey: "Tray.ChooseCategory",
        searchable: true,
        filters: ["ranked"],
    },
    spells: {
        id: "spells",
        nameKey: `${I18N_PREFIX}.Tray.Spells`,
        systemKey: "RMU.Terms.Spells",
        icon: "auto-awesome",
        chosenGroup: true,
        tabs: true,
        listPicker: true,
        searchable: true,
        searchKey: "Tray.SearchSpells",
        filters: ["instantaneous", "subconscious"],
    },
    items: { id: "items", nameKey: `${I18N_PREFIX}.Tray.Items`, icon: "diamond" },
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

/** The sections of the Misc tray, named with the system's terms (nameKey is the fallback). */
export const MISC_SECTION = Object.freeze({
    resistances: { id: "resistances", nameKey: `${I18N_PREFIX}.Section.Resistances`, systemKey: "RMU.Terms.Resistances" },
    endurance: { id: "endurance", nameKey: `${I18N_PREFIX}.Section.Endurance`, systemKey: "RMU.Endurance.Label" },
});

/**
 * The two Endurance checks. Each is a roll of an ordinary skill with the system's special
 * manoeuvre option, which turns it into a Physical (Endurance) or Mental (Concentration)
 * check. The skill names are the system's untranslated identifiers; injuryKey names the entry
 * of the actor's injury block that holds the check's bonus including the racial modifier.
 * Each check is named with the system's term for it (systemKey), with nameKey as the fallback.
 */
export const ENDURANCE_CHECKS = Object.freeze([
    {
        id: "physical",
        nameKey: `${I18N_PREFIX}.Endurance.Physical`,
        systemKey: "RMU.SkillCategory.Endurance",
        skillName: "Body Development",
        specialManeuver: "Endurance",
        injuryKey: "_endurance",
    },
    {
        id: "mental",
        nameKey: `${I18N_PREFIX}.Endurance.Mental`,
        systemKey: "RMU.SkillCategory.Concentration",
        skillName: "Mental Focus",
        specialManeuver: "Concentration",
        injuryKey: "_concentration",
    },
]);

/**
 * The order of the Spells tray's list type tabs, by the system's untranslated list types. A
 * list type not named here comes after these, in alphabetical order.
 */
export const SPELL_LIST_TYPE_ORDER = Object.freeze(["Base", "Open", "Closed", "Arcane", "Evil", "Innate", "Restricted"]);

/** The id of the Spells tray's Favourites tab and of its one group. */
export const FAVORITES_ID = "favorites";

/**
 * The most groups a tab shows as chips (about three rows). A tab with more shows one list
 * picker instead, so a caster with a hundred lists of one type still gets a single line.
 */
export const CHIP_LIMIT = 18;

/** The same limit in the windowed HUD, whose tray is wider: enough for every Skills category. */
export const WINDOW_CHIP_LIMIT = 24;

/** Rows of tiles on one page of a paged tray section, whatever the number of columns. */
export const ROWS_PER_PAGE = 6;

/** The tray column counts the user can choose in the Layout panel, and the one used until they do. */
export const TRAY_COLUMN_CHOICES = Object.freeze([1, 2, 3]);
export const DEFAULT_TRAY_COLUMNS = 2;

/**
 * The HUD's scale (the Layout panel's slider), as a fraction of its normal size: the range, the
 * step the slider moves in, and the value used until the user changes it.
 */
export const SCALE = Object.freeze({ min: 0.7, max: 1.5, step: 0.05, default: 1 });

/**
 * The parts of the bar the user can turn on and off in the Layout panel, in the panel's order.
 * The grip and the Layout and Collapse buttons are always shown, so the HUD can always be moved
 * and its layout changed back. A component kept with the layout but not yet offered in the
 * panel would carry offered: false.
 */
export const COMPONENT = Object.freeze({
    portraitImage: { id: "portraitImage", offered: true },
    portraitInfo: { id: "portraitInfo", offered: true },
    actions: { id: "actions", offered: true },
    quick: { id: "quick", offered: true },
    turn: { id: "turn", offered: true },
    utilities: { id: "utilities", offered: true },
});

/**
 * Quick actions: the most a user keeps for one actor, and the columns of the bar's group in a
 * horizontal HUD (two columns below threeColumnsFrom actions, three from there). A vertical
 * HUD always shows one column.
 */
export const QUICK = Object.freeze({ limit: 9, threeColumnsFrom: 5, flag: "quickActions" });

/**
 * The bar's parts the HUD hides, in this order, while the bar is too wide (horizontal) or too
 * tall (vertical) for the screen at the user's scale: Utilities, then Quick actions, then the
 * portrait's key numbers and condition icons. The grip, portrait, rail, turn button and
 * controls always stay, so the Layout button can always be reached. Each id is the part's
 * data-fit attribute in the templates.
 */
export const FIT_ORDER = Object.freeze(["utilities", "quick", "portraitStats"]);

/**
 * The Details panel: how long the pointer must rest on a tile before the panel shows it (so
 * sweeping across tiles on the way to the panel does not replace what it shows), and its first
 * place, before the user moves it: this far below the top of the screen and this far left of
 * Foundry's sidebar, in rem. Its size is set in the stylesheet.
 */
export const DETAILS = Object.freeze({ hoverDelayMs: 250, topRem: 1, sidebarGapRem: 0.75 });

/** The Layout panel's choices for the Details panel (saved as `layout.details.open`). */
export const DETAILS_VISIBILITY = Object.freeze({ hidden: "hidden", shown: "shown" });

/** Where the HUD is shown (the Layout panel's Show the HUD): on the map, or in a window. */
export const HUD_MODE = Object.freeze({ map: "map", window: "window" });

/**
 * The windowed HUD: its size the first time it opens (pixels), the wait after it is moved or
 * resized before its place is saved, or its tray is drawn again to fit, and how long its short
 * message shows while it is detached.
 */
export const HUD_WINDOW = Object.freeze({ width: 900, height: 700, saveDelayMs: 500, fitDelayMs: 50, messageMs: 5000 });

/** The id of the windowed HUD's own tray, which shows the quick actions where the bar has no room for them. */
export const QUICK_TRAY_ID = "quick";

/** The Layout panel's choices for Touch size (saved as `layout.touchSize`). */
export const TOUCH_SIZE = Object.freeze({ off: "off", on: "on" });

/** The data type a dragged tile carries, so only the HUD's own drop target accepts it. */
export const DRAG_TYPE = "application/x-filroden-hud-rmu-tile";

/**
 * The companion modules the Utilities group offers, in the group's order.
 *   module: the module's id; icon: its icon class; kind: "toggle" (lit while on) or "open";
 *   setting: for a toggle, the module's own client setting that holds its state (used when
 *   the module has no API); gmOnly: shown to GMs only unless the module's API says otherwise;
 *   needsApi: the module has no entry point without its API (older versions are greyed).
 */
export const UTILITY = Object.freeze({
    visage: { id: "visage", module: "visage", icon: "domino-mask", kind: "open" },
    movement: { id: "movement", module: "rmu-movement-range-finder", icon: "footprint", kind: "toggle", setting: "enabled" },
    zones: { id: "zones", module: "rmu-combat-zones", icon: "adjust", kind: "toggle", setting: "showZones" },
    complementary: { id: "complementary", module: "rmu-complementary-skills", icon: "family-group", kind: "open", gmOnly: true },
    exporter: { id: "exporter", module: "rmu-character-sheet-exporter", icon: "file-export", kind: "open", needsApi: true },
});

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

/**
 * The HUD's colour scheme (the Layout panel's Theme choice): Foundry's interface theme, or dark
 * or light whatever Foundry uses. Dark and light name their THEME_CLASS.
 */
export const THEME_CHOICE = Object.freeze({
    foundry: "foundry",
    dark: "dark",
    light: "light",
});

/**
 * The colour of the HUD's accents (the Layout panel's Colour choice), each with the theme
 * stylesheet's hue class. Blue uses the stylesheet's teal palette.
 */
export const HUE = Object.freeze({
    gold: { id: "gold", cssClass: "fhud-rmu-hue-gold" },
    blue: { id: "blue", cssClass: "fhud-rmu-hue-teal" },
});

/** CSS class added to every tooltip the HUD shows, so the module's styles reach only those. */
export const TOOLTIP_CLASS = "fhud-rmu-tooltip";

/** The sides Foundry's tooltip can open on (its `data-tooltip-direction` values). */
export const TOOLTIP_DIRECTION = Object.freeze({
    up: "UP",
    down: "DOWN",
    left: "LEFT",
    right: "RIGHT",
});

/** Keys of this module's settings and settings menus. */
export const SETTING = Object.freeze({
    enabled: "enabled",
    layout: "layout",
    resetPosition: "resetPosition",
    rankedOnly: "rankedOnly",
    instantaneousOnly: "instantaneousOnly",
    subconsciousOnly: "subconsciousOnly",
    conditionIcons: "conditionIcons",
});

/**
 * The filter toggles a tray's head can offer (TRAY's filters). A filter that is on keeps only
 * the tiles it matches, in its tray's sections, tab and chip counts, search results and rail
 * count; with several on, a tile must match them all. Each is saved as the user's own setting,
 * so it stays on across reloads until turned off. The icon names a class in the module
 * stylesheet; systemKey, where given, names the system's term for the filter, with nameKey as
 * the fallback; hintKey explains it in the toggle's tooltip.
 */
export const TRAY_FILTER = Object.freeze({
    ranked: {
        id: "ranked",
        setting: SETTING.rankedOnly,
        icon: "military-tech",
        nameKey: `${I18N_PREFIX}.Tray.RankedOnly`,
        hintKey: `${I18N_PREFIX}.Tooltip.RankedOnly`,
    },
    instantaneous: {
        id: "instantaneous",
        setting: SETTING.instantaneousOnly,
        icon: "timer-off",
        nameKey: `${I18N_PREFIX}.Term.Instantaneous`,
        systemKey: "RMU.Filter.Instantaneous",
        hintKey: `${I18N_PREFIX}.Tooltip.InstantaneousOnly`,
    },
    subconscious: {
        id: "subconscious",
        setting: SETTING.subconsciousOnly,
        icon: "snooze",
        nameKey: `${I18N_PREFIX}.Term.Subconscious`,
        systemKey: "RMU.Filter.Subconscious",
        hintKey: `${I18N_PREFIX}.Tooltip.SubconsciousOnly`,
    },
});

/**
 * The turn button's states. Each names the class that gives the button its colours (cssClass),
 * the icon class drawn on it, and whether a click does anything (a state that cannot act still
 * shows its tooltip, which says why).
 *   rest: no combat in view has started.
 *   restBlocked: the viewed combat has started but the token is not in it.
 *   initiative: the token's combatant has no initiative yet.
 *   endTurn: it is the token's turn.
 *   waiting: another combatant's turn, or the initiative dice are still settling.
 */
export const TURN_STATE = Object.freeze({
    rest: { id: "rest", cssClass: "rest", icon: "bedtime", actionable: true },
    restBlocked: { id: "restBlocked", cssClass: "rest blocked", icon: "bedtime", actionable: false },
    initiative: { id: "initiative", cssClass: "initiative", icon: "swords", actionable: true },
    endTurn: { id: "endTurn", cssClass: "end-turn", icon: "hourglass-bottom", actionable: true },
    waiting: { id: "waiting", cssClass: "waiting", icon: "hourglass-empty", actionable: false },
});

/** How long the turn button pulses when the token's turn starts: three pulses of 0.8 seconds. */
export const TURN_PULSE_MS = 2400;

/**
 * Which effects the portrait's condition icons show (the Condition icons setting).
 *   token: the icons Foundry draws on the token (each effect's own Show Icon choice).
 *   all: every active effect on the sheet's Conditions tab, wounds aside.
 *   combat: the combat conditions only (COMBAT_CONDITION).
 */
export const CONDITION_DISPLAY = Object.freeze({
    token: "token",
    all: "all",
    combat: "combat",
});

/** Icons in one row of the portrait's condition icons, and the most rows shown. */
export const CONDITION_ICONS_PER_ROW = 6;
export const CONDITION_ROWS = 2;

/**
 * The RMU combat conditions, which take the danger tint and come first in the row. Most are
 * recognised by the effect's system type; bleeding and dying share the type "injury" with
 * ordinary wounds, so those two are recognised by the system's untranslated effect name.
 */
export const COMBAT_CONDITION = Object.freeze({
    types: Object.freeze(new Set(["stun", "prone", "staggered", "off-balance", "grappled", "sleep", "paralyzed"])),
    names: Object.freeze(new Set(["Bleed", "Dying"])),
});

/**
 * The untranslated name of the system's wound effects. Each wound is one row of the sheet's
 * injury table, and their penalties are summed in the portrait's penalty figure, so they get no
 * icon of their own.
 */
export const WOUND_EFFECT_NAME = "Wound";

/** The tab of the RMU actor sheet that lists the actor's conditions and effects. */
export const SHEET_CONDITIONS_TAB = Object.freeze({ group: "primary", tab: "conditions" });

/** Keys of this module's keybindings. */
export const KEYBINDING = Object.freeze({
    closeTray: "closeTray",
});
