# Tac-Net

A Lancer combat tracker for [Owlbear Rodeo](https://www.owlbear.rodeo). Mech stats live on the token, so the map, the token menu and the panel always agree.

- Import COMP/CON pilots (v2 and v3), NPCs and whole encounters
- HP, heat, structure, stress, effects with turn timers and burn drawn on tokens; hide any token's stats from players
- Damage helper (armor, AP, resistance, Exposed) with editable results and undo
- Attacks, damage, checks, skill triggers and NPC features roll from the sheet, with accuracy, critical hits and typed-in dice
- A shared roll log. NPCs the GM has not revealed only show the total, and the GM can roll in secret
- The GM reveals each NPC piece by piece
- COMP/CON content packs (.lcp), kept in your browser
- Structure and overheating checks
- Rounds and turns: move, quick and full actions, reactions and overcharge, with every action the unit has. It warns about the limits but never blocks
- Counters from talents, frames and systems, and your own
- Rest and End scene (beta)

## Install

In your Owlbear Rodeo profile, add this custom extension, then turn it on in your room:

    https://mxl6w94.github.io/tac-net/manifest.json

Or [try the demo](https://mxl6w94.github.io/tac-net/demo.html) without Owlbear.

## Develop

    npx pnpm install
    npx pnpm dev      # demo: http://localhost:5173/demo.html
    npx pnpm test
    npx pnpm build
    npx pnpm test:room   # after a build: the real pages in a stand-in for Owlbear (needs Chrome)

To test local changes in Owlbear, add `http://localhost:5173/manifest.json` as a custom extension.
Set `TACNET_SAMPLES` to one or more folders (separated by `;`) of COMP/CON exports to test the importer on them.

## Credits and license

GPL-3.0-or-later. Based on [Owl Trackers](https://github.com/SeamusFinlayson/owl-trackers), Copyright (C) 2024 Seamus Finlayson, GPLv3. Importer and stat formulas adapted from [Witchdice](https://github.com/wickworks/witchdice) by Olive Perry, GPL-3.0. Game data from `@massif/lancer-data`.

Tac-Net is unofficial and not affiliated with Massif Press, Owlbear Rodeo, Owl Trackers or Witchdice. Lancer is copyright Massif Press.
