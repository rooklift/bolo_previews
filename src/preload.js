"use strict";
const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("api", {
	list_dir: p => ipcRenderer.invoke("list_dir", p),
	read_file: p => ipcRenderer.invoke("read_file", p),
	copy_to_desktop: p => ipcRenderer.invoke("copy_to_desktop", p),
});
