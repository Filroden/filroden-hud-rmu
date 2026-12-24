# Filroden's HUD for Rolemaster Unified (RMU)

![Latest Version](https://img.shields.io/badge/Version-1.1.0-blue)
![Foundry Version](https://img.shields.io/badge/Foundry_VTT-v14-orange)
![License](https://img.shields.io/badge/License-MIT-yellow)
![Languages](https://img.shields.io/badge/Languages-1-blueviolet)
![Download Count](https://img.shields.io/github/downloads/Filroden/filroden-hud-rmu/filroden-hud-rmu.zip)
![Download Count](https://img.shields.io/github/downloads/Filroden/filroden-hud-rmu/latest/filroden-hud-rmu.zip)
![Last Commit](https://img.shields.io/github/last-commit/Filroden/filroden-hud-rmu)
![Issues](https://img.shields.io/github/issues/Filroden/filroden-hud-rmu)

## Welcome to Filroden's HUD for Rolemaster Unified (RMU)

A compact HUD for the Rolemaster Unified (RMU) system that puts your character's actions and important information on screen, so you rarely need to open the character sheet. Select a token and the HUD shows its portrait, hits, power points and conditions, with trays for its attacks, skills, spells, magic items and resistance rolls. Every roll goes through the RMU system, so you get the same dialogues, chat cards and results as if you rolled from the sheet. Keep the HUD on the map, or open it in a window that you can move to a second screen and use with mouse or by touch.

![The HUD along the bottom of the screen with the Spells tray open](https://raw.githubusercontent.com/wiki/Filroden/filroden-hud-rmu/screenshots/hero-horizontal.png)

![The HUD down the left of the screen with the Details panel open](https://raw.githubusercontent.com/wiki/Filroden/filroden-hud-rmu/screenshots/hero-vertical-details.png)

The full guide is in the [wiki](https://github.com/Filroden/filroden-hud-rmu/wiki).

## At a glance

- **The portrait:** image, level, name, HP and PP bars, DB, BMR, penalties and condition icons. ([The portrait](https://github.com/Filroden/filroden-hud-rmu/wiki/The-portrait))
- **Trays** for **Attacks**, **Skills**, **Spells**, **Items** and **Misc** (resistance rolls and endurance checks), with search, paging and filters, and no scrollbars. Click a tile to roll; right-click to equip or open its item. ([Trays](https://github.com/Filroden/filroden-hud-rmu/wiki/Trays))
- **The turn button:** **Rest**, **Initiative**, **End turn** or **Waiting**, depending on the combat, with your rolled initiative and action points left. ([Turn button](https://github.com/Filroden/filroden-hud-rmu/wiki/Turn-button))
- **Quick actions:** up to nine of your own favourite actions on the bar, added by right-click or drag and drop. ([Quick actions](https://github.com/Filroden/filroden-hud-rmu/wiki/Quick-actions))
- **The Layout panel:** horizontal or vertical, left, centre or right, which parts to show, tray columns, scale, dark or light, gold or blue. Each player sets their own. ([Layout panel](https://github.com/Filroden/filroden-hud-rmu/wiki/Layout-panel))
- **The Details panel:** the full description of the spell, skill, weapon or item under the pointer, in a panel you can move. ([Details panel](https://github.com/Filroden/filroden-hud-rmu/wiki/Details-panel))
- **In a window:** the HUD in a window of its own, which fits itself to any size and can be detached onto another screen. Tap to roll, press and hold for details, and turn on **Touch size** for larger buttons. ([The HUD in a window](https://github.com/Filroden/filroden-hud-rmu/wiki/The-HUD-in-a-window))
- **Utilities:** buttons for Filroden's companion modules, when you have them. ([Utilities](https://github.com/Filroden/filroden-hud-rmu/wiki/Utilities))

## Requirements

- Foundry VTT v14 (14.365 or later) and the RMU system (1.5.19 or later). No other module is needed.
- Spell descriptions in the Details panel are read from the RMU official book modules (Spell Law, Treasure Law).
- The Utilities buttons need their own modules installed, all optional: Visage, Movement Range Finder for RMU, Combat Zones for RMU, Complementary Skills Calculator for RMU and Character Sheet Exporter for RMU (1.9.0 or later).

## Third-party licences

Filroden's HUD for RMU is released under the [MIT Licence](LICENSE.md). It also includes the following third-party code, icons and fonts. Each is kept in its own folder together with its licence, and that licence covers every file in the folder.

| Dependency | Folder | Licence file | Licence |
| :--- | :--- | :--- | :--- |
| [Google Material Design icons](https://fonts.google.com/icons) (the interface icons) | [`assets/icons/`](assets/icons/) | [`icons-licence.md`](assets/icons/icons-licence.md) | Apache 2.0 |
| [Atkinson Hyperlegible](https://github.com/googlefonts/atkinson-hyperlegible) (the interface font; Latin and Latin Extended, weights 400 and 700, upright and italic) | [`assets/fonts/atkinson-hyperlegible/`](assets/fonts/atkinson-hyperlegible/) | [`OFL.txt`](assets/fonts/atkinson-hyperlegible/OFL.txt) | SIL Open Font License 1.1 |
| [Sora](https://github.com/sora-xor/sora-font) (titles; Latin and Latin Extended, weights 400, 600 and 700) | [`assets/fonts/sora/`](assets/fonts/sora/) | [`OFL.txt`](assets/fonts/sora/OFL.txt) | SIL Open Font License 1.1 |

## Disclaimer and IP Notice

Filroden's HUD for Rolemaster Unified (RMU) module is an unofficial, community-developed tool designed to enhance the Rolemaster Unified experience on Foundry Virtual Tabletop.

This module is completely independent and is not affiliated with, endorsed, sponsored, or approved by Iron Crown Enterprises (ICE). "Rolemaster", "Rolemaster Unified", and the "RMU" acronym are trademarks of Iron Crown Enterprises.

This project does not distribute any proprietary text, artwork, or core rulebook content belonging to ICE. It functions strictly as a mechanical, workflow, and user interface enhancement for the official RMU system on Foundry VTT. Any use of specific system terminology or mechanical values is for functional compatibility purposes only.
