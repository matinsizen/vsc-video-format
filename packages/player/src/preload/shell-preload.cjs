// VSC Player — shell preload (sandboxed renderer, CommonJS).
// Exposes a narrow, reviewed API to the Player UI shell.
const { ipcRenderer, contextBridge } = require("electron");

contextBridge.exposeInMainWorld("vscPlayer", {
  version: () => ipcRenderer.invoke("vsc:version"),
  openDialog: () => ipcRenderer.invoke("vsc:open-dialog"),
  docInfo: () => ipcRenderer.invoke("vsc:doc-info"),
  control: (cmd, arg) => ipcRenderer.invoke("vsc:control", cmd, arg),
  presentation: (on) => ipcRenderer.invoke("vsc:presentation", on),
  chooseOutput: (defaultName) => ipcRenderer.invoke("vsc:choose-output", { defaultName }),
  exportDoc: (opts) => ipcRenderer.invoke("vsc:export", opts),
  cancelExport: () => ipcRenderer.invoke("vsc:export-cancel"),
  environment: () => ipcRenderer.invoke("vsc:environment"),

  onDocEvent: (cb) => ipcRenderer.on("vsc:doc-event", (_e, payload) => cb(payload)),
  onMenu: (cb) => ipcRenderer.on("vsc:menu", (_e, payload) => cb(payload))
});
