# MNS BDD Integration Report

## Scope and implementation

Three independently developed group modules were merged into a single BDD/IBD workspace in the pinned upstream UML application. M provides authoritative V2 structure and persistence; N provides typed features, operations, parameters, ports, inheritance and feature controls; S provides relationships, end editing, layout and SVG. The shared React provider persists one structure snapshot and derives diagram presentations by stable IDs. Legacy V1 editors remain available.

## Reproduction

```bash
git clone -b bdd/integration https://github.com/Yeargao/MNS-BDD-Workspace.git
cd MNS-BDD-Workspace
npm ci
npm run dev
npm run typecheck
npm test
npm run build
node tests/integration/integration.test.mjs
```

BDD → Open Library BDD → Load Station example. Change Sensor to Probe, role left to primary and port data to samples; open IBD, edit a single port occurrence's side, return to BDD. Save Project and Smart Open. Export Library SVG.

## Test evidence

Latest verified: [model CI](https://github.com/Yeargao/MNS-BDD-Workspace/actions/runs/49588189971) passed 52/52 model/notation assertions and 52/52 edit/save/reload/regenerate assertions, as well as original M/N/S and integration tests. [Application CI](https://github.com/Yeargao/MNS-BDD-Workspace/actions/runs/49587313992) passed 848/848 Vitest tests, typecheck/build, and the expanded T01–T06 browser scenario. [11 core evidence files](https://github.com/Yeargao/MNS-BDD-Workspace/actions/runs/49586944044/artifacts/16900259813). The new 52-row GUI matrix is implemented; initial run 49587806255 reached the M01 frame update but failed because two title elements matched the locator. The test selector was narrowed in 3819e83808eebb184392438ba7416403fd05697e; [rerun](https://github.com/Yeargao/MNS-BDD-Workspace/actions/runs/49588189974) was in progress when checked. Do not claim all 52 GUI scenarios passed until confirmed. Standalone external Structure/Condition/Process contracts are absent in pinned upstream; the assignment-permitted canonical in-memory structure and actual upstream Interaction Library adapter are used. No main merge or deployment.

| Acceptance | Verified evidence |
|---|---|
| T01 | Station library-only projection, unique Sensor, role compositions; 52-item fixture and fresh regeneration tests |
| T02 | Shared role/type/port rename, individual geometry, project restore in independent Chromium context |
| T03 | Local inherited value redefinition in model and actual inspector |
| T04 | Actual upstream SMD Interaction context, explicit overload/role binding, preserved arguments and unused operation |
| T05 | Reflexive relationship editing, independent end bounds/navigability/label offsets, persistence |
| T06 | Explicit legacy line/type binding, original text and geometry retained, SVG and JSON |

## Deliverables

Integrated source, [shared record spec](SHARED_RECORD_SPEC.md), [reproducible Station fixture](../fixtures/integration/station.json), [integration cases](../tests/integration/cases.mjs), [52-item inventory](FEATURE_INVENTORY.md), [checkpoint](INTEGRATION_CHECKPOINT.md), [M](M_REPORT.md), [N](N_REPORT.md), [S](S_REPORT.md) group reports. All are versioned in the integration branch; PR #4 remains draft. External libraries are not assumed available, so the canonical in-memory structure library is used as allowed by the assignment. The new GUI matrix is separately gated; see the checkpoint for its live status. A third-party external library contract cannot be validated without that implementation. No official deployment or main merge.
