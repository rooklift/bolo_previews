# Bolo previews

Flip between all the Bolo maps in a folder, by Fable (with human oversight).

Needs [Electron](https://www.electronjs.org). Give it a folder, or none to start in your home folder:

```
electron src mapfolder
```

On Windows, `start.pyw` does the same without a console window (drop a folder on it, or just open it).

The sidebar lists the current folder: the way up, its subfolders, then its files (names starting with a dot are left out). The selected file is shown at sprite scale, centred on its land. Arrow keys move through the list, Home / End jump to the first / last file, dragging pans, C re-centres, and the button copies the current map to the Desktop.

Click a folder to open it, or select it and press Enter; Backspace goes up to the parent. On Windows, going up from a drive lists the drives.

## Shared with LGM

`src/format.js`, `src/legacy.js`, `src/sprites.js` and `src/sprites/` are copies of the same files in [LGM](https://github.com/rooklift/lgm), the map editor this viewer was split out of. Fixes to them belong there first.

The terrain sprites in `src/sprites/`, and the neighbour rules in `src/sprites.js` that select them (ported from `screencalc.c`), come from [WinBolo](https://github.com/kippandrew/winbolo) by John Morrison, GPL v2.
