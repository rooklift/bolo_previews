"use strict";
/* Flip-book viewer: one map at a time, at sprite scale, centred on its land,
 * with the current folder listed down the side to pick from and move about. */

const { MAP_SIZE, DEEP_SEA, EDGE_MIN, EDGE_MAX } = BoloMap;
const RGN_LO = EDGE_MIN + 1;   /* 21, inclusive */
const RGN_HI = EDGE_MAX;       /* 236, exclusive */

const ZOOM = BoloSprites.MIN_ZOOM; /* smallest zoom that draws real tile art */

/* same flat colours as the editor (renderer.js): the underlay until the
 * sprite atlas is ready, and whatever the atlas lacks */
const TERRAIN_COLORS = {
	0: "#8a6b4a", 1: "#3f7fe0", 2: "#6b7d3f", 3: "#5a5a66", 4: "#3a3a3a",
	5: "#58a848", 6: "#857a6a", 7: "#1e5c2e", 8: "#8c8c99", 9: "#a8c4ee", 255: "#123a6b",
};
const RGB = {};
for (let t of Object.keys(TERRAIN_COLORS)) {
	let c = parseInt(TERRAIN_COLORS[t].slice(1), 16);
	RGB[t] = [(c >> 16) & 255, (c >> 8) & 255, c & 255];
}
for (let t = 10; t <= 15; t++) RGB[t] = RGB[t - 8];

let dir = null;     /* the folder on show: {path, name, parent}, as main.js lists it */

/* The sidebar, top to bottom: the parent folder, subfolders, then files.
 * Each is {kind: "up" | "dir" | "file", name, path, el}; a file also has n,
 * its number among the files, and once read is loaded, with either
 * {map, off, cx, cy} or {error}. */
let rows = [];
let index = 0;      /* the selected row */
let file_count = 0;

/* pan, in tiles, relative to the current map's land centre — kept across
 * maps so successive maps are seen from the same place */
let pan = { x: 0, y: 0 };
let drag = null;

let canvas = document.getElementById("view");
let ctx = canvas.getContext("2d");
let header = document.getElementById("header");
let dir_el = document.getElementById("dir");
let list_el = document.getElementById("list");
let copy_button = document.getElementById("copy_button");
let copy_status = document.getElementById("copy_status");
let copy_status_timer = null;

function parse(data) {
	if (BoloLegacy.is_legacy_container(data)) return BoloLegacy.parse_legacy_map(data);
	return BoloMap.parse_map(data);
}

/* 1px-per-tile image of the terrain, scaled up at draw time */
function build_offscreen(map) {
	let off = document.createElement("canvas");
	off.width = off.height = MAP_SIZE;
	let octx = off.getContext("2d");
	let img = octx.createImageData(MAP_SIZE, MAP_SIZE);
	for (let i = 0; i < MAP_SIZE * MAP_SIZE; i++) {
		let [r, g, b] = RGB[map.grid[i]] || RGB[255];
		img.data[i * 4] = r;
		img.data[i * 4 + 1] = g;
		img.data[i * 4 + 2] = b;
		img.data[i * 4 + 3] = 255;
	}
	octx.putImageData(img, 0, 0);
	return off;
}

/* centre of the land's bounding box; the map centre if there is no land */
function land_centre(map) {
	let x0 = MAP_SIZE, y0 = MAP_SIZE, x1 = -1, y1 = -1;
	for (let y = 0; y < MAP_SIZE; y++) {
		for (let x = 0; x < MAP_SIZE; x++) {
			if (map.grid[y * MAP_SIZE + x] !== DEEP_SEA) {
				if (x < x0) x0 = x;
				if (y < y0) y0 = y;
				if (x > x1) x1 = x;
				if (y > y1) y1 = y;
			}
		}
	}
	if (x1 < 0) return { cx: MAP_SIZE / 2, cy: MAP_SIZE / 2 };
	return { cx: (x0 + x1 + 1) / 2, cy: (y0 + y1 + 1) / 2 };
}

function basename(p) {
	return p.split(/[\\/]/).pop();
}

function escape_html(s) {
	return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function set_header(e) {
	let line1;
	if (e.kind === "file") {
		line1 = `[${e.n}/${file_count}] <b>${escape_html(e.name)}</b>`;
		if (e.error) {
			line1 += ` <span class="err">— ${escape_html(e.error)}</span>`;
		} else if (e.loaded) {
			line1 += ` &nbsp; pills ${e.map.pills.length} · bases ${e.map.bases.length} · spawns ${e.map.starts.length}`;
		}
	} else {
		line1 = `<b>${escape_html(e.name)}</b> &nbsp; ${e.kind === "up" ? "parent folder" : "folder"} · Enter to open`;
	}
	header.innerHTML = `${line1}<br><span class="path">${escape_html(e.path) || "&nbsp;"}</span>`;
}

function draw() {
	let w = canvas.clientWidth, h = canvas.clientHeight;
	canvas.width = Math.round(w * devicePixelRatio);
	canvas.height = Math.round(h * devicePixelRatio);
	ctx.setTransform(devicePixelRatio, 0, 0, devicePixelRatio, 0, 0);
	ctx.fillStyle = "#0a0e16";
	ctx.fillRect(0, 0, w, h);

	let e = rows[index];
	copy_button.disabled = !e || e.kind !== "file";
	if (!e) {
		if (dir) header.innerHTML = "Nothing here.<br>&nbsp;";
		return;
	}
	set_header(e);
	if (e.kind !== "file" || !e.loaded || e.error) return;

	let z = ZOOM;
	/* view origin in tiles: the land centre (plus pan) lands mid-canvas */
	let view = {
		zoom: z,
		ox: e.cx + pan.x - w / (2 * z),
		oy: e.cy + pan.y - h / (2 * z),
	};
	let sx = tx => (tx - view.ox) * z;
	let sy = ty => (ty - view.oy) * z;

	ctx.imageSmoothingEnabled = false;
	ctx.drawImage(e.off, view.ox, view.oy, w / z, h / z, 0, 0, w, h);
	let sprites_drawn = BoloSprites.draw_view(ctx, e.map.grid, view, w, h);

	/* region outline */
	ctx.strokeStyle = "rgba(255,120,120,0.5)";
	ctx.lineWidth = 1;
	ctx.strokeRect(sx(RGN_LO) + 0.5, sy(RGN_LO) + 0.5, (RGN_HI - RGN_LO) * z - 1, (RGN_HI - RGN_LO) * z - 1);

	/* mine dots, until the atlas supplies the real mine graphic */
	if (!sprites_drawn) {
		let mr = z * 0.2;
		ctx.fillStyle = "#ffeb3b";
		for (let ty = 0; ty < MAP_SIZE; ty++) {
			for (let tx = 0; tx < MAP_SIZE; tx++) {
				let t = e.map.grid[ty * MAP_SIZE + tx];
				if (t >= 10 && t <= 15) {
					ctx.beginPath();
					ctx.arc(sx(tx) + z / 2, sy(ty) + z / 2, mr, 0, Math.PI * 2);
					ctx.fill();
				}
			}
		}
	}

	/* objects */
	let r = z * 0.45;
	ctx.lineWidth = 1.5;
	let blob = (o, fill, stroke) => {
		ctx.fillStyle = fill;
		ctx.strokeStyle = stroke;
		ctx.beginPath();
		ctx.arc(sx(o.x) + z / 2, sy(o.y) + z / 2, r, 0, Math.PI * 2);
		ctx.fill();
		ctx.stroke();
	};
	for (let b of e.map.bases) blob(b, "#f0b429", "#7a5200");
	for (let p of e.map.pills) blob(p, "#e33", "#600");
	ctx.fillStyle = "#fff";
	ctx.strokeStyle = "#333";
	for (let s of e.map.starts) {
		/* as in the editor: file dir 0 = east, counter-clockwise, but canvas
		 * rotation is clockwise-from-north, so mirror: (4 - dir) mod 16 */
		let ang = (((4 - s.dir) & 15) / 16) * Math.PI * 2;
		ctx.save();
		ctx.translate(sx(s.x) + z / 2, sy(s.y) + z / 2);
		ctx.rotate(ang);
		ctx.beginPath();
		ctx.moveTo(0, -r);
		ctx.lineTo(r * 0.8, r);
		ctx.lineTo(-r * 0.8, r);
		ctx.closePath();
		ctx.fill();
		ctx.stroke();
		ctx.restore();
	}

	/* numbers in a second pass so no object can be drawn over them (as the editor) */
	ctx.fillStyle = "#fff";
	ctx.font = `${Math.max(8, Math.round(z * 0.6))}px sans-serif`;
	ctx.textAlign = "center";
	let label = (i, o) => ctx.fillText(String(i + 1), sx(o.x) + z / 2, sy(o.y) + z / 2 - r - 3);
	for (let [i, b] of e.map.bases.entries()) label(i, b);
	for (let [i, p] of e.map.pills.entries()) label(i, p);
	for (let [i, s] of e.map.starts.entries()) label(i, s);
}

async function read(e) {
	if (e.reading) return;
	e.reading = true;
	let result = await api.read_file(e.path);
	try {
		if (!result.ok) throw new Error(result.error);
		e.map = parse(result.value);
		e.off = build_offscreen(e.map);
		Object.assign(e, land_centre(e.map));
	} catch (err) {
		e.error = err.message;
	}
	e.loaded = true;
	if (rows[index] === e) draw();
}

/* Select a row. A file not yet read is drawn once its bytes arrive, the
 * last picture staying up until then. */
function go(i) {
	index = Math.max(0, Math.min(rows.length - 1, i));
	let e = rows[index];
	let old = list_el.querySelector(".selected");
	if (old) old.classList.remove("selected");
	if (e) {
		e.el.classList.add("selected");
		e.el.scrollIntoView({ block: "nearest" });
	}
	if (e && e.kind === "file" && !e.loaded) read(e);
	else draw();
}

/* Show a folder, selecting the row for select_path if it has one (the
 * folder just left, on the way up), else its first file. A null dir_path
 * is the folder to start in. */
async function load_dir(dir_path, select_path) {
	let result = await api.list_dir(dir_path);
	if (!result.ok) {
		if (dir) show_status(`Could not open folder: ${result.error}`, true);
		else header.innerHTML = `<span class="err">Could not open folder: ${escape_html(result.error)}</span><br>&nbsp;`;
		return;
	}
	dir = result.value;
	dir_el.innerHTML = `<b>${escape_html(dir.name)}</b><br><span class="path">${escape_html(dir.path) || "&nbsp;"}</span>`;
	dir_el.title = dir.path;
	rows = [];
	if (dir.parent !== null) rows.push({ kind: "up", name: "..", path: dir.parent });
	for (let d of dir.dirs) rows.push({ kind: "dir", ...d });
	for (let [i, f] of dir.files.entries()) rows.push({ kind: "file", n: i + 1, ...f });
	file_count = dir.files.length;
	list_el.textContent = "";
	for (let [i, e] of rows.entries()) {
		e.el = document.createElement("div");
		e.el.className = `row ${e.kind}`;
		e.el.textContent = e.name;
		e.el.title = e.name;
		e.el.dataset.i = i;
		list_el.appendChild(e.el);
	}
	let i = select_path === undefined ? -1 : rows.findIndex(e => e.kind === "dir" && e.path === select_path);
	if (i < 0) i = rows.findIndex(e => e.kind === "file");
	go(i);
}

/* Returns whether the row was a folder to open. */
function open_folder(e) {
	if (!e || e.kind === "file") return false;
	load_dir(e.path, e.kind === "up" ? dir.path : undefined);
	return true;
}

list_el.addEventListener("click", ev => {
	let el = ev.target.closest(".row");
	if (!el) return;
	let i = Number(el.dataset.i);
	if (!open_folder(rows[i])) go(i);
});

document.addEventListener("keydown", ev => {
	switch (ev.key) {
		case "ArrowRight": case "ArrowDown": go(index + 1); break;
		case "ArrowLeft": case "ArrowUp": go(index - 1); break;
		case "Home": go(rows.findIndex(e => e.kind === "file")); break;
		case "End": go(rows.length - 1); break;
		case "Enter": if (!open_folder(rows[index])) return; break;
		case "Backspace": if (!open_folder(rows.find(e => e.kind === "up"))) return; break;
		case "c": case "C": pan = { x: 0, y: 0 }; draw(); break;
		default: return;
	}
	ev.preventDefault();
});

canvas.addEventListener("mousedown", ev => {
	drag = { mx: ev.clientX, my: ev.clientY, px: pan.x, py: pan.y };
});
window.addEventListener("mousemove", ev => {
	if (!drag) return;
	pan.x = drag.px - (ev.clientX - drag.mx) / ZOOM;
	pan.y = drag.py - (ev.clientY - drag.my) / ZOOM;
	draw();
});
window.addEventListener("mouseup", () => { drag = null; });

function show_status(text, is_error) {
	copy_status.textContent = text;
	copy_status.className = is_error ? "err" : "";
	clearTimeout(copy_status_timer);
	copy_status_timer = setTimeout(() => { copy_status.textContent = ""; }, 4000);
}

copy_button.addEventListener("click", async () => {
	let e = rows[index];
	if (!e || e.kind !== "file") return;
	copy_button.disabled = true;
	try {
		let result = await api.copy_to_desktop(e.path);
		if (result.ok) {
			show_status(`Copied to ${basename(result.value)}`, false);
		} else {
			show_status(`Copy failed: ${result.error}`, true);
		}
	} finally {
		let now = rows[index];    /* the selection may have moved on meanwhile */
		copy_button.disabled = !now || now.kind !== "file";
	}
});

window.addEventListener("resize", draw);

BoloSprites.load(draw);

load_dir(null);
