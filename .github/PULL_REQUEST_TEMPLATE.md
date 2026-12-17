<!--
  Pull requests: keep the spec normative — a format change without a spec change
  (or vice versa) will be requested back.
-->

## What does this PR change?

<!-- One or two sentences. -->

## Checklist

- [ ] Tests added/extended (`npm test` passes locally)
- [ ] `npm run validate:examples` passes
- [ ] Format changes include `docs/spec/VSC-FORMAT-SPEC.md` updates (incl. diagnostics table)
- [ ] New validator codes documented with `hint` strings
- [ ] `docs/IMPLEMENTATION-STATUS.md` reflects the new reality (completed / partial / planned)
- [ ] `npm run verify:sizes` passes (distributables ≤ 10 MB)
- [ ] No new runtime dependencies in `@vsc/core` (it stays zero-dependency)
- [ ] No secrets, tokens, or credentials anywhere
