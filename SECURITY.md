# Security Policy

VSC documents contain executable code. The ecosystem treats that fact as the central
security problem and answers it with isolation, not trust.

## Reporting a vulnerability

**Do not open a public issue for security problems.** Use GitHub's private vulnerability
reporting: *Security* tab → *Report a vulnerability*, or contact the maintainer directly.
You will get a response within 7 days. Fixes land in patch releases; credit is given
unless you prefer otherwise.

## Security model

| Component | Model |
| --- | --- |
| VSC documents | Fully self-contained by spec; external references are a validator **error** (strict mode). |
| VSC Player | Documents run in a sandboxed, context-isolated view with **no Node access** and a strict CSP (`default-src 'none'` + embedded-data sources only) — the network is unreachable at runtime. The document's only bridge to the app forwards console/error messages. |
| VSC Player export | Runs in a separate hidden window; reads the document read-only; deletes partial output on failure; never elevates privileges. |
| Agent Plugin | Renders in disposable headless-browser sessions; tool inputs are schema-validated; file writes are confined to explicit paths supplied by the agent. |
| Distribution | Release artifacts carry SHA-256 checksums; CI builds installers from tagged commits only; installers do not run arbitrary scripts (NSIS assisted mode). |

## What VSC deliberately does *not* do

- No UAC bypass, no silent elevation, no weakening of Windows security.
- No execution of documents outside the sandbox (e.g., no "open in system browser" shortcut).
- No silent downloads: the Player installer communicates its runtime download clearly; the
  Agent Plugin never downloads a browser at runtime.

## Scope notes

- The Player executes *local, user-chosen* documents with user-level privileges, like any
  browser renders a local HTML file — the sandbox keeps the damage model equivalent to a
  browser tab, not to a shell.
- If you find a way to escape the CSP or sandbox from a document, that is a **critical**
  severity report — please tell us.
