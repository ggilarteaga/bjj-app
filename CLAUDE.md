# BJJ App: how this project works

Phone web app (PWA) that turns Brazilian Jiu-Jitsu class notes into a connected map of techniques. The owner is not a developer: explain in plain words and give a recommendation, not only options.

## This repository is public
Never commit the owner's class notes, backups, spreadsheet or feedback. Those live in his "BJJ App" folder and Claude Project. Read the brief, v1 spec, data model and prototype log there before changing scope or data. If you can't reach them, ask for them.

## Structure (no build step, no dependencies)
- `js/store.js`: saves on the phone (IndexedDB). A batch is saved whole or not at all.
- `js/model.js`: the rules (cards, connections, search, capture, backup). No screens.
- `js/edit.js`: the rules of the card editor. It works on a copy of the card (meta `edit`) that is saved whole.
- `js/app.js`: the screens. Each is a function returning HTML; taps go through the `DO` table.
- `js/catalog.js`: generated from the owner's spreadsheet. Don't edit by hand.
- `sw.js`: offline copy and updates.
- `tests/flow.py`: walks through capture and backup at phone size. `tests/map.py`: My map, filter, path view and card. `tests/edit.py`: the card editor.
- Each step in the phone's history keeps its own state (`history.state`): where you came from, the side, the variation and the scroll. Move with `visit`, change with `note`.

## Rules to protect
- The keyboard opens only when the user taps a text box. Never call `focus()` on one.
- Capture must take under 2 minutes for 2 or 3 techniques. Flag anything that adds a tap.
- Catalog cards are read-only; adding one makes a full copy with its own IDs. IDs are never reused.
- One key point per side and variation.
- Details: the user's own first, newest on top. Once a line is moved, that order stays (`placed`) and only new lines go above it.
- Cards, lines and variations are hidden with `deleted`, never erased. A deleted card keeps its moves, not connected. Undo brings it back as it was; adding a catalog card again makes a clean copy, and its moves connect to it.
- Each variation has its own video. A new variation starts with a copy of it. Only catalog cards that were never edited still have one video for the whole card.
- Anything that lists cards must skip deleted ones.
- Saved data must survive every update. Old backups (format 1) must always restore. Only add fields; if a field must change, write a migration and test it with an old backup.
- Everything works offline. Nothing the user writes leaves the phone, except the backup file.
- Escape user text before putting it in HTML (`esc`).
- Screens in English. User notes in any language.
- Don't host or copy content from athletes. Link only.

## Releasing
1. Run `python3 tests/flow.py`, `python3 tests/map.py` and `python3 tests/edit.py`; every line must say PASS.
2. Change `VERSION` in both `sw.js` and `js/app.js`, and add new files to `FILES` in `sw.js`.
3. Push to `main`. GitHub Pages publishes it, and phones offer the update on My map.
