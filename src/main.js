"use strict";
/* Usage: electron . [mapfolder]
 * The renderer asks for one folder listing at a time (non-recursive, sorted
 * by name) and for a file's bytes only when that file is selected. With no
 * folder given, it starts in the home folder. */
const { app, BrowserWindow, ipcMain } = require("electron");
const fs = require("fs");
const path = require("path");

const MAX_MAP_BYTES = 1 << 20;

/* Stands in for a path: the list of drives, which on Windows is what lies
 * above a drive root. Never a real path, as those are always absolute. */
const DRIVES = "";

function find_dir_arg() {
	for (let arg of process.argv.slice(1)) {
		if (arg.startsWith("-")) continue;
		if (path.resolve(arg) === app.getAppPath()) continue;    /* the app dir itself, from `electron . mapfolder` */
		try {
			if (fs.statSync(arg).isDirectory()) return path.resolve(arg);
		} catch { /* not a directory */ }
	}
	return null;
}

function by_name(a, b) {
	return a.name.localeCompare(b.name, undefined, { numeric: true });
}

function list_drives() {
	let dirs = [];
	for (let c = 65; c <= 90; c++) {
		let root = String.fromCharCode(c) + ":\\";
		if (fs.existsSync(root)) dirs.push({ name: root, path: root });
	}
	return { path: DRIVES, name: "Drives", parent: null, dirs, files: [] };
}

/* One folder's subfolders and regular files, dot-names left out. parent is
 * the folder above, DRIVES above a Windows drive root, or null at the top. */
function list_dir(dir_path) {
	if (dir_path === DRIVES) return list_drives();
	dir_path = path.resolve(dir_path);
	let dirs = [], files = [];
	for (let d of fs.readdirSync(dir_path, { withFileTypes: true })) {
		if (d.name.startsWith(".")) continue;
		let p = path.join(dir_path, d.name);
		let is_dir = d.isDirectory(), is_file = d.isFile();
		if (d.isSymbolicLink()) {    /* which covers Windows junctions */
			try {
				let stat = fs.statSync(p);
				is_dir = stat.isDirectory();
				is_file = stat.isFile();
			} catch {
				continue;    /* dangling, or not ours to follow */
			}
		}
		if (is_dir) dirs.push({ name: d.name, path: p });
		else if (is_file) files.push({ name: d.name, path: p });
	}
	dirs.sort(by_name);
	files.sort(by_name);
	let parent = path.dirname(dir_path);
	if (parent === dir_path) parent = process.platform === "win32" ? DRIVES : null;
	return { path: dir_path, name: path.basename(dir_path) || dir_path, parent, dirs, files };
}

function read_file(p) {
	let size = fs.statSync(p).size;
	if (size > MAX_MAP_BYTES) throw new Error(`${size} bytes, far larger than any Bolo map`);
	return new Uint8Array(fs.readFileSync(p));
}

/* Copies the file to the desktop, never overwriting: "foo.map", then
 * "foo (2).map", "foo (3).map"... Returns the destination path. */
function copy_to_desktop(src) {
	let desktop = app.getPath("desktop");
	let ext = path.extname(src);
	let stem = path.basename(src, ext);
	for (let n = 1; ; n++) {
		let dst = path.join(desktop, n === 1 ? `${stem}${ext}` : `${stem} (${n})${ext}`);
		try {
			fs.copyFileSync(src, dst, fs.constants.COPYFILE_EXCL);
			return dst;
		} catch (err) {
			if (err.code !== "EEXIST") throw err;
		}
	}
}

/* Every request answers {ok: true, value} or {ok: false, error}. */
function reply(fn) {
	return (e, arg) => {
		try {
			return { ok: true, value: fn(arg) };
		} catch (err) {
			return { ok: false, error: String(err.message || err) };
		}
	};
}

/* a null path asks for the folder to start in */
ipcMain.handle("list_dir", reply(p => list_dir(p === null ? find_dir_arg() || app.getPath("home") : p)));
ipcMain.handle("read_file", reply(read_file));
ipcMain.handle("copy_to_desktop", reply(copy_to_desktop));

function create_window() {
	let win = new BrowserWindow({
		width: 1400,
		height: 1100,
		backgroundColor: "#10131a",
		autoHideMenuBar: true,
		webPreferences: {
			preload: path.join(__dirname, "preload.js"),
			contextIsolation: true,
			nodeIntegration: false,
		},
	});
	win.loadFile("index.html");
}

app.whenReady().then(create_window);
app.on("window-all-closed", () => app.quit());
