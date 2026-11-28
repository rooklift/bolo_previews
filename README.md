# Bolo previews

Flip between all the Bolo maps in a folder, by Fable (with human oversight).

Needs [Electron](https://www.electronjs.org). Give it a folder:

```
electron src mapfolder
```

On Windows, `start.pyw` does the same without a console window (drop a folder on it).

Every file in the folder (non-recursive) is shown as one page, at sprite scale, centred on its land. Arrow keys flip between maps, Home / End jump to the first / last, dragging pans, C re-centres, and the button copies the current map to the Desktop.

## Shared with LGM

`src/format.js`, `src/legacy.js`, `src/sprites.js` and `src/sprites/` are copies of the same files in [LGM](https://github.com/rooklift/lgm), the map editor this viewer was split out of. Fixes to them belong there first.

The terrain sprites in `src/sprites/`, and the neighbour rules in `src/sprites.js` that select them (ported from `screencalc.c`), come from [WinBolo](https://github.com/kippandrew/winbolo) by John Morrison, GPL v2.
