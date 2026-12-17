// VSC Player — document preload (sandboxed renderer, CommonJS).
// The only bridge between a document and the Player: console and error
// reporting. It deliberately exposes nothing else — documents cannot read
// files, spawn processes, or talk to the shell.
const { ipcRenderer, contextBridge } = require("electron");

function safeSend(channel, payload) {
  try {
    ipcRenderer.send(channel, payload);
  } catch {
    /* sandbox closing */
  }
}

const origConsole = {};
for (const level of ["log", "info", "warn", "error", "debug"]) {
  origConsole[level] = console[level].bind(console);
  console[level] = (...args) => {
    safeSend("vsc:doc-console", {
      level,
      text: args
        .map((a) => {
          if (typeof a === "string") return a;
          try { return JSON.stringify(a); } catch { return String(a); }
        })
        .join(" ")
        .slice(0, 4000)
    });
    origConsole[level](...args);
  };
}

window.addEventListener("error", (ev) => {
  safeSend("vsc:doc-error", {
    message: String(ev.message || "script error").slice(0, 2000),
    source: ev.filename ? String(ev.filename).slice(0, 500) : null,
    line: ev.lineno || null
  });
});

window.addEventListener("unhandledrejection", (ev) => {
  const reason = ev.reason;
  safeSend("vsc:doc-error", {
    message: ("Unhandled rejection: " + String((reason && reason.message) || reason)).slice(0, 2000)
  });
});
