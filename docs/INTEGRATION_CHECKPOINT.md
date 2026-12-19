# MNS integration checkpoint

- Base: 5f074db9c97f1bc325a64aecd7546208457968c9 (M/N/S merge); original group branches unchanged.
- M V2 authoritative, N and S derived projections. Normalized port kinds, bounds, inherited operation parameters, role-to-composition mapping, persisted IBD occurrence IDs and connector links, view-only port positions. Added joint Station fixture and ten integration case groups.
- Actual execution: 10/10 integration cases passed in connector JS isolate using the actual fetched modules with imports/exports adapted in memory. Node CI has been configured; Node/browser results are not yet verified at this checkpoint.
- M CI previous model job passed; browser job failed because ubuntu-latest became Ubuntu 26.04, unsupported by Playwright 1.57. Pin Ubuntu 24.04 in both existing group workflows.
- Remaining: import pinned upstream app, connect actual React BDD and IBD workspace, real external Library/Interaction/Condition/Process adapters, complete visual inventory/acceptance. Upstream is ATOMIC-138/UML-Behavioral-Diagram-Stage2@991f52933eea724e36b02014e9746b593503e033. No main merge or deployment.

## Application integration checkpoint

- Source imported at `e8f212be86e6829f4c427aff2c8d41735af6f014`; upstream pinned SHA unchanged. No original repo/main modifications.
- CI [49581931946](https://github.com/Yeargao/MNS-BDD-Workspace/actions/runs/49581931946): npm ci, typecheck, 77 test files / 846 tests, Vite build and M/N/S/integration node checks passed. Chromium started; BDD rename, SVG export and IBD role/port projection passed before a click on the SVG group center hit a connector. Two partial artifacts uploaded. Port square/label hit area and browser selector corrected; rerun pending.
- Additional inspector controls: nested children, bound path, subset/redefinition, local inherited value/reference override, compartment order. New controls require browser verification.
- Remaining: external live Library contracts, specialized visual/inspector completeness, explicit legacy feature binding UI, per-feature GUI acceptance; no full acceptance claim. Maintain the 52-row inventory as SSOT.

## Verified integration candidate

- Source SHA: `2734379efdbef440098f24ab28d0b6d3b1a823a3` (all changes through port-hit and inspector improvement). Both [application CI](https://github.com/Yeargao/MNS-BDD-Workspace/actions/runs/49583022488) and [model CI](https://github.com/Yeargao/MNS-BDD-Workspace/actions/runs/49583022608) concluded success. 77 test files / 846 upstream tests; typecheck, build, group regression and 10 integration cases passed. Playwright Chromium on Ubuntu 24.04 logged PASS integrated actual BDD/IBD edits, SVG, project save and Smart Open. [Four evidence files](https://github.com/Yeargao/MNS-BDD-Workspace/actions/runs/49583022488/artifacts/16902086349): bdd.png, ibd.png, station.svg, project.json. The reopen check uses the existing browser session; independent fresh-session restore and exhaustive GUI feature coverage remain desirable.
- Draft PR: https://github.com/Yeargao/MNS-BDD-Workspace/pull/4 . No main merge or production deployment. Group branches intact.
- The following documentation commit changes no runtime sources. Remaining acceptance gaps: external shared library / interaction / condition / process contracts; independent fresh-session restore; review specialized rendering/editing and migration binding; per-row graphical acceptance. No claim of complete 52/52 teacher acceptance.

## Follow-up implementation (verification pending)
- Added explicit V1 line-to-value binding with original text and geometry preservation, reversible binding, duplicate-line IDs.
- Added actual upstream Interaction Library context reader, explicit receiver/overload selection, source evidence and proposal workflow; no inferred attributes from guards. External standalone Condition/Process/Structure APIs not present in pinned source; no fabricated contract.
- Added independent Chromium context restore and legacy migration browser scenario; new node cases cover migration and binding. CI pending.

## Feature inventory expansion
- Source cbdb5ff3975f51a63f22e6874b34542da28efda5: [model CI 49586650608](https://github.com/Yeargao/MNS-BDD-Workspace/actions/runs/49586650608) passed, including 52 feature-specific model/notation assertions and fresh regeneration. New all-features fixture exercises specialized classifiers and relationships.
- Source f75fd38aa701b186a7dbb425b43af1ce3013c491: 848/848 Vitest cases, typecheck, build and independent context restore succeeded; browser stopped at a strict selector matching both hidden V1 canvas and active V2 canvas. Scoped selector to active workspace and exact structured value text. Added browser cases for inheritance, reflexive ends and actual upstream SMD Interaction context; new CI pending.

## Remaining-work follow-up checkpoint

Latest verified: [model CI](https://github.com/Yeargao/MNS-BDD-Workspace/actions/runs/49588189971) passed 52/52 model/notation assertions and 52/52 edit/save/reload/regenerate assertions, as well as original M/N/S and integration tests. [Application CI](https://github.com/Yeargao/MNS-BDD-Workspace/actions/runs/49587313992) passed 848/848 Vitest tests, typecheck/build, and the expanded T01–T06 browser scenario. [11 core evidence files](https://github.com/Yeargao/MNS-BDD-Workspace/actions/runs/49586944044/artifacts/16900259813). The new 52-row GUI matrix is implemented; initial run 49587806255 reached the M01 frame update but failed because two title elements matched the locator. The test selector was narrowed in 3819e83808eebb184392438ba7416403fd05697e; [rerun](https://github.com/Yeargao/MNS-BDD-Workspace/actions/runs/49588189974) was in progress when checked. Do not claim all 52 GUI scenarios passed until confirmed. Standalone external Structure/Condition/Process contracts are absent in pinned upstream; the assignment-permitted canonical in-memory structure and actual upstream Interaction Library adapter are used. No main merge or deployment.

- Added explicit compatible type/name/port-kind selection at feature creation, package rename, ordered enumeration/default literal support, specialized rendering and connector-property reference validation.
- Reproducible full fixture: `fixtures/integration/all-features.json`; real upstream behavior fixture: `fixtures/integration/station-interactions.smd.json`.
- No changes to original branches, no external-group coordination, no paid resources.

## Final verified release (main merged)

- Post-integration P0–P2 fixes (`6fc03c0`): connected BDD `freshView` and IBD `projectIBD` to shared layout/collision spacing (`0` box overlaps), synced canvas block selection with Structure Library, fixed `FeatureInspector` checkbox label visibility, wired Task 4 `InteractionEditor` BDD Operation/Signal binding via `StructureContext`, restored Shared IBD direct part drag & connector selection, enabled reflexive composition and BDD border port rendering, preserved zoom/selection across `Save declaration`, added wheel zoom, and supported direct dragging of relationship end labels and bend handles.
- CI selector/accessibility fix (`dd53933`): converted `<label>`-wrapped `<select>` controls in `classifierInspector.mjs`, `FeatureInspector.jsx`, and `relationship-editor.mjs` to explicit `label[for]` associations so exact Playwright `getByLabel(..., { exact: true })` queries match cleanly.
- All **5 GitHub Actions workflows / 7 CI jobs** passed on `dd53933`:
  - [Application CI (`49798396166`)](https://github.com/Yeargao/MNS-BDD-Workspace/actions/runs/49798396166): `npm run typecheck`, `851/851` Vitest (`79` files), `npm run build`, all 9 M/N/S/integration Node suites, `workspace.browser.mjs`, and `feature-matrix.browser.mjs` (`52/52` GUI scenarios). [Evidence artifact (`mns-app-evidence`)](https://github.com/Yeargao/MNS-BDD-Workspace/actions/runs/49798396166/artifacts/16997869503).
  - [MNS integration checks push (`49798396192`)](https://github.com/Yeargao/MNS-BDD-Workspace/actions/runs/49798396192) & [PR (`49798411140`)](https://github.com/Yeargao/MNS-BDD-Workspace/actions/runs/49798411140), [M model checks (`49798411166`)](https://github.com/Yeargao/MNS-BDD-Workspace/actions/runs/49798411166) (`model` + `browser`), and [S relationship checks (`49798411121`)](https://github.com/Yeargao/MNS-BDD-Workspace/actions/runs/49798411121) (`model` + `browser`) all passed.
- Merged `bdd/integration` into `main` via [PR #4](https://github.com/Yeargao/MNS-BDD-Workspace/pull/4) (`12cbc7f6d266973b4a41376b64df0a3fed8b7c94`) and verified end-to-end in real Chromium (`1440×900`, `0` overlaps, `0` console/page/network errors).
