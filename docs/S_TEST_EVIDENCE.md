# S group test evidence

Executed 2026-12-15 in ChatGPT's isolated V8 JavaScript runtime. The exact engine and command functions and respective test suites were evaluated; 19/19 engine tests and 5/5 command tests passed (24 total). Reproducible Node commands:

```sh
node tests/s-group/relationship-engine.test.mjs
node tests/s-group/relationship-commands.test.mjs
```

Node CLI, CI, TypeScript/React build and browser have not yet been executed; the result is isolated code testing, not application acceptance.

- PASS: S02/T01 three compositions, one Sensor identity, two property IDs
- PASS: S09 parallel routes and stable IDs
- PASS: S01/S09 self association route
- PASS: S06/S07/S08/T05 end editing preserves other end and relationship
- PASS: S01 reconnect only target classifier
- PASS: invalid references, bounds, duplicate ID, immutable IDs rejected
- PASS: S03/S04/S05/S12/S14/S15/S16 SVG markers
- PASS: S11 generalization set validation and text
- PASS: S13 association-block and connector IDs retained
- PASS: S17 conveyed type IDs and end direction
- PASS: T02 role/type rename and view independence
- PASS: T05 label offsets and bends round trip without semantic changes
- PASS: T06 V1 migration retains legacy text, ID and geometry
- PASS: SVG escape and hide is presentation only
- PASS: fresh generation with no coordinates and empty export
- PASS: S10 shared trunk for repeated composition and separate branch selection
- PASS: S10 shared generalization trunk retains member IDs
- PASS: validated snapshot rejects malformed geometry and identities
- PASS: interactive hit areas are not present in exported SVG
- PASS: direct add/edit/end/reconnect with undo/redo
- PASS: view hide/reveal and geometry-only command leave semantic records intact
- PASS: invalid command is atomic; redo cleared by new command
- PASS: delete preview, remove relationship and restore via undo
- PASS: delete removes only its branch membership

## Cross-group adapter test

Actual M source and Station fixture fetched from `61d636fd239cf78ece231aaaaf00e8bbbefc57fd`; executed 7/7 in isolated V8. Reproduce after M is available: `node tests/s-group/m-adapter.test.mjs [M-model-path] [Station-fixture-path]`.

- PASS: M/S actual Station model: three relationships, two Sensor role references, existing end IDs
- PASS: M/S edit end writes authoritative role, leaves second role untouched and survives M save/reopen
- PASS: M/S rename shared classifier in M refreshes labels without duplicating role/type
- PASS: M/S composition direct creation creates authoritative role and relation atomically
- PASS: M/S view edits persist without semantic mutation and hide/reveal preserves role records
- PASS: M/S separate delete policy rejects linked role removal without authority
- PASS: M/S legacy migration preserves text and layout through actual M reader

## GitHub Actions verification

[Run 49579655385](https://github.com/Yeargao/MNS-BDD-Workspace/actions/runs/49579655385), commit `2afbd20f8ada687eec380bff5f69a5cd667ae2d1`: model job SUCCESS, Node 22 syntax checks and all 31 tests (19 + 5 + 7) confirmed in job logs. Browser job failed before running any browser test: `Playwright does not support chromium on ubuntu26.04-x64`. Pin S workflow runner to ubuntu-24.04 to resolve runner incompatibility; browser acceptance remains pending rerun.
