# Contributing to VSC

Thank you for considering a contribution! VSC is an ecosystem with three moving parts —
the format, the Player, and the Agent Plugin — so this guide focuses on keeping them
consistent.

## Project layout

| Path | Package | Notes |
| --- | --- | --- |
| `packages/core` | `@vsc/core` | Format reference implementation. Zero dependencies, Node ≥ 20. |
| `packages/agent` | `@vsc/agent-mcp` | MCP server + CLI. `puppeteer-core` optional. ≤ 10 MB package. |
| `packages/player` | `@vsc/player` | Electron app. `bootstrap.cjs` → ESM main. |
| `examples` | — | Every example must validate in strict mode. |
| `docs` | — | Spec is normative; guides must stay truthful (no aspirational claims). |
| `branding/svg` | — | Editable sources; PNG/ICO are generated (`npm run build:icons`). |

## Development workflow

```bash
npm install
npm test                  # core + agent + integration
npm run validate:examples # examples must stay green
node --test "packages/player/test/unit.test.mjs"
```

Before opening a PR:

1. **Tests.** Add or extend `node:test` suites. Format changes need tests in
   `packages/core/test`; tool behaviors in `packages/agent/test` or `tests/`.
2. **Spec first.** If you change the document format, update
   `docs/spec/VSC-FORMAT-SPEC.md` in the same PR — the spec is normative.
3. **Diagnostics.** New validator problems need a `VSCnnn` code and a `hint` string,
   plus a row in the spec's diagnostics table.
4. **Honesty.** New features must be reflected in `docs/IMPLEMENTATION-STATUS.md`
   (completed / partial / planned). Do not document what does not exist.
5. **Size budgets.** `npm run verify:sizes` — the Agent package and Player installer
   stay ≤ 10 MB.
6. **Self-containment.** Runtime dependencies must not reach the network.

## Commit style

Conventional Commits (`feat:`, `fix:`, `docs:`, `refactor:`, `test:`, `chore:`) keep the
changelog generateable.

## Reporting bugs

Open a [bug report](https://github.com/matinsizen/vsc-video-format/issues/new?template=bug_report.yml)
with the document (or a minimal reproduction), the component, and the exact diagnostics
output (`vsc_validate` / `vsc-agent validate`).

## Feature proposals

Check [IMPLEMENTATION-STATUS.md](docs/IMPLEMENTATION-STATUS.md) and the roadmap first;
then open a feature request describing the *user outcome*, not the implementation.

## Code of conduct

Be excellent to each other — see [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md).
