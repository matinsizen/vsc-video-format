// VSC Player — application entry (CommonJS bootstrap).
//
// Note: `registerSchemesAsPrivileged` is not exposed by this Electron
// version's module map (verified at runtime). The vscdoc:// handler therefore
// runs as a plain intercepted scheme — isolation is still enforced through
// per-response Content-Security-Policy headers and the sandboxed,
// context-isolated document view (see docserver.mjs / window.mjs).
import("./main.mjs");
