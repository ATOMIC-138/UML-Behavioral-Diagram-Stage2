# Groups D & E — State Machine Projection and Editing

Task: Generate and Edit Complete State Machine Diagrams. This is the current implementation and evidence against the assigned Word specification. The shared upstream does not yet expose an agreed external IUT/Condition/Structure API; the versioned SMD record adapter below is an explicit integration boundary, **not a claim that the cross-group IUT contract is finalized**.

## Source model and projector

`generateProcessDiagram` checks accepted PA, normalizes the parsed behavior and calls `projectSmdRecords` when `context.smdRecords.version === 1`. Without those records, it retains the existing legacy SMD converter. SD/AD cross-conversions retain their previous paths.

The records contain no drawing coordinates or explicit edge endpoints. In ordinary projection PA determines control flow and successor entry; the record tables supply stable semantic identities, explicit state/region information and occurrence bindings. The projector builds the graph, then calls the existing layout backend. Ordinary interaction events label transitions, not state nodes.

| Source field | Meaning |
|---|---|
| `context.interactions` | Existing shared Interaction Library dialect, keyed by stable interaction ID. Definition guard, operation/signal references, behavior representation and wrappers remain available. General `from/to` are not treated as state endpoints. |
| `smdRecords.states` | Stable state identities and semantic properties (name, anonymity, kind, behavior compartments, internal transitions, submachine binding). `compositeRegion` references a PA region path when the owning state is a composite. |
| `smdRecords.usages` | SMD-specific usage adapter keyed by action identifier or exact occurrence path (e.g. `root/0/1`). Each record has a state ID, optional interaction/condition ID, transition kind and occurrence-local transition fields. The target comes from the entry of the remaining PA, not a stored graph edge. Path override wins over action-wide default. |
| `smdRecords.conditions` | Optional guard definitions referenced by usage condition ID. Inline PA guard takes precedence, then condition guard, then interaction guard. |
| `smdRecords.completionState` | Optional named terminal continuation state; absent means one inferred final at enclosing process completion. |
| `context.structureLibrary` | Optional existing version-2 Structure Library; the adapter validates operation and signal IDs against the appropriate shared record kind, rejects unconfirmed `state: "proposed"` operations, and rejects unsupported library versions when resolving references. `ProcessInspector` can attach the live BDD Structure Library via **Attach active Structure Library**, and the Inspector provides `<datalist>` suggestions for declared operations and signals. This does not finalize a cross-group API. |
| `context.definitions` | Shared SMD definitions are opened by ID; bindings on each usage are independent. |
| `smdRecords.regions` | Optional region-level fields indexed by PA path. `completionState` can designate a regional final distinct from terminate. |
| `TransitionEdge.transitionKind` | External or local. Internal transitions belong to the state/composite compartment, not arrow edges. |
| `TransitionEdge.triggerEvents` | Call, signal, after, at, when, completion; names, expression, unit, argument/operation/signal IDs remain distinct. |
| `TransitionEdge.protocolContract` | Operation/ref ID, precondition and postcondition remain independent from executable effect. |
| `SubmachineReference.entryPointBindings/exitPointBindings` | Independent local-to-definition point mappings on each usage. |

The projector stores deterministic element-to-record binding metadata. The Inspector's semantic edits update state definitions or occurrence overrides; a cleared field is explicitly recorded instead of silently restoring its default. Editing a shared interaction definition uses the existing shared editor. Positions, label style, and region collapse do not change these source records. The saved document contains both the rendered view and the authoritative source, from which a new projection can be generated.

Topology edits (including creating/deleting states and transitions, reconnecting arrows and self-loops) use an editor-authored structural PA path set: individual vertices and transition continuations are represented as PA alternatives. Stable records carry their semantic identity, region ownership and behavior fields. The original source and records are retained in provenance. A fresh parse and projection verify the updated source before synchronization. The structural PA representation is intentionally not advertised as a behaviorally equivalent synthesis of arbitrary executable PA; cross-diagram conversion of this special representation is rejected rather than making an unsupported semantic claim. Internal transitions remain state compartments.

## Acceptance evidence

The scenarios in `tests/integration/smdRecordProjection.test.ts` use PA and records, editor actions, save/reopen, and fresh source projection. Browser tests exercise selected end-to-end workflows in the actual UI.

| Instructor scenario | Evidence | Remaining qualification |
|---|---|---|
| Shared destination | Independent guarded transitions converge on one named state; rename, save/open and fresh projection verified in browser | Formal cross-group IUT adapter agreement |
| State contents | Entry/do/exit, defer, invariant, internal compartment and stable behavior IDs; compound do label edit preserves references (`task-de-full-acceptance.mjs` [1]) | Independent Process Library navigation not exhaustively verified |
| Three transition kinds | External self, internal and nested local transition; `data-transition-kind` marker, local effect, collapse/expand hierarchy and fresh projection (`task-de-full-acceptance.mjs` [2]); direct state/transition/self-loop/delete tests ([7]) | No claim that every graphical routing gesture is covered by browser tests |
| Ten pseudostates | Explicit kinds rendered in live DOM and exported SVG (`task-de-full-acceptance.mjs` [3]); nested history defaults and boundary port placement ([4]); regional final, terminate, fork/join bars; source reprojection | Full live visual aesthetic review remains manual |
| Submachine used twice | Shared SMD definition, UML submachine icon (`data-submachine-icon`), independent point bindings, edit one usage, preserve sibling, open definition by ID in browser (`task-de-records.mjs`, `task-de-full-acceptance.mjs` [5]) | External naming/definition API agreement |
| Typed event labels | Same-name call/signal, timed/change/multiple events, else/completion, behavior display mode switching (`signature`/`paRef`/`paExpression`), event-kind field cleanup, typed shared Structure IDs (`task-de-full-acceptance.mjs` [6]) | Full live gesture coverage not exhaustive |
| Protocol contract | Separate operation/pre/post/effect, postcondition edit, SVG export and fresh projection in browser (`task-de-records.mjs`) | Arbitrary protocol behavior synthesis is outside structural editing |
| Live Structure Library handoff | `ProcessInspector` attaches active v2 BDD Structure Library ([8]); `Inspector` suggests declared ops/signals via `<datalist>`; `smdRecords` rejects `proposed` operations and non-v2 catalogs; `collectBehaviorEvidence` reads SMD interactions | Formal cross-group IUT contract remains open |

The implementation has local evidence for all seven scenario families, including direct creation, self-loop, and deletion, and has been audited line-by-line against all 8 pages of the assigned `Task: Generate and Edit Complete State Machine Diagrams` specification. It has not been independently accepted by the professor, and the official cross-group IUT/Condition/Structure API is not finalized in the tested upstream. The structural editing representation is not a general reverse compiler for executable behavioral PA. These qualifications remain even when the regression suite passes.

## Reproduction

1. Run `npm ci` and `npm run dev`. Open the local Vite URL.
2. Select **State Machine Diagram**, expand **Process Algebra · syntax and diagram compatibility**, and copy the `source` string from `fixtures/task-de/shared-destination.pa.json` into Process expression.
3. Expand **Model records, definitions and IOD boundaries**; paste only the fixture's `context` JSON object into Model/check context (not the whole file). Click **Generate preview**.
4. In the new tab, select Review and rename it in the Inspector. The two guarded transitions target the same state. Click **Save JSON**; use Smart Open to reopen the saved document.
5. Expand Process Algebra in that tab, click **Load current diagram** and then **Generate preview**. The newly laid-out diagram retains the edited state name; original saved geometry is not needed.
6. Run `npm test`, `npm run typecheck`, and `npm run build`. For the actual browser suites, install playwright-core without changing project dependencies (e.g. `npm install --no-save --package-lock=false playwright-core`), then run `node tests/browser/task-de-records.mjs` and `node tests/browser/task-de-full-acceptance.mjs` with Chrome installed (set `CHROME_PATH` if required).

## Latest verification

- Base: upstream `9cf709a` (merged cleanly after PR #26 `checkProcessDocument` and PR #27 Named Views); prior D&E commits `c479312`, `767ffe2`, `2371485`.
- `npm test`: **87 files, 994 tests passed** (18 record-projection tests, 31 renderer/Inspector tests, 4 reference-window integration tests, plus all upstream PR #26/#27 tests).
- `npm run typecheck` and `npm run build`: passed; existing Vite chunk-size advisory remains.
- Browser acceptance: **13 workflows passed** — 4 in `tests/browser/task-de-records.mjs` and 9 in `tests/browser/task-de-full-acceptance.mjs` (covering ⊕ indicator, opening `do` process definition, `update(x, y)` balanced trigger splitting, all 10 pseudostates, history/ports, collapse/expand, submachine icon, display modes, event-kind cleanup, manual create/self-loop/delete, live Structure Library attachment, layout-only node/label drags, and unified `.project.json` round-trip).
- Visual & gesture audit (headless Chrome, 7 rendered screenshots inspected):
  - State node drag and transition label drag verified as layout-only edits (do not set `meta.sourceStale = true`).
  - Unified `.project.json` Save Project & Smart Open round-trip verified alongside merged PR #27 Named Views shell (`showCompositeIndicator` preserved).
  - Screenshots confirm clean rendering of `{protocol}` frame, typed event labels, compartments, `⊕` compact indicator, UML submachine double-box icon, `H`/`H*` history glyphs, boundary ports on composite borders, and all 10 pseudostates. Minor visual note: on an auto-layouted composite self-loop (`Running`), the arrowhead touches behind the white backing plate of the composite title label (shared layout routing behavior, not altered to avoid affecting Task 2 tests).
- Fixes added after auditing the 8-page official specification:
  - Add **Open `<phase>` definition** buttons in `Inspector.tsx` for referenced `entry`/`do`/`exit` process definitions (p. 4).
  - Preserve parenthesized parameter lists like `update(x, y)` as single triggers and arguments via balanced comma splitting in `Inspector.tsx` (p. 5).
  - Support optional `showCompositeIndicator` (`⊕`) on compact states across model, serialization, Inspector, and SVG renderer (p. 4).
  - Support per-lane `completionState` (regional initial/final vertices distinct from `terminate`) inside `parallel` orthogonal regions in `src/conversion/smdRecords.ts` (p. 2).
  - Replace the naive `split('>>')` adapter in `src/editor/sequenceReferenceGraph.ts` with AST traversal from the shared `analyzeSource` PA parser (p. 8 Appendix).
- Earlier hardening in `767ffe2`:
  - Reject unconfirmed `state: "proposed"` operations and unsupported Structure Library versions in `src/conversion/smdRecords.ts`.
  - Allow forward-referenced `compositeRegion` across alternative/sibling branches by validating region scope after `build()`.
  - Move `ProcessInspector` inside `StructureProvider` in `src/App.tsx` and add explicit **Attach active Structure Library** button in `src/ui/ProcessInspector.tsx`.
  - Add optional declared operation/signal `<datalist>` suggestions, isolate `call` vs `signal` reference inputs, clean stale event fields on kind switch, and sync `ListField` on external edits in `src/ui/Inspector.tsx`.
  - Add `data-transition-kind` attribute, `[local]` hover label, and UML submachine icon (`data-submachine-icon`) in `src/editor/UmlShapes.tsx`.
- No direct modification of upstream/main is part of this branch update. The professor's review/merge is a separate step.

## 2026-12-25 final-review remediation (Group E)

The reconstructed noon baseline is `6813f9f3bedee2b65034d8769270124b7161feddd` (first-parent main before 12:00 UTC+8); its 1,077 tests in 92 files match the review count, but the professor's actual ZIP was not supplied. The remediation is based on upstream `000bda0de7dcbb8a97ea7b907eedb4038a06282d`.

- Keep compound state-content owners and their continuation in both projections, with occurrence-level record bindings (e.g. `root/owner/1`). Explicit recorded compartment content continues to take precedence.
- Retain explicit revised-parser alternative guards when projecting record-backed SMDs, including pseudostate branches. Ordinary legacy-normalized interaction guards remain on their semantic transitions.
- Preserve full child-definition contexts and records in the generation pipeline, including Process Library entries; checker summaries are not authoritative model data. Local definitions take precedence over library entries. The two independent usages and their bindings remain independent.
- Correct the browser locator to select the inspector containing the target selector; keep strict definition ID assertions and add an actual Process Library update / fresh parent / child navigation regression. No weakening of acceptance conditions.

Verification at the tested revision: **159 files, 1,885 tests passed**, including 24 SMD record projection tests; type checking and production build passed (existing bundle-size warning). Chrome acceptance: **5 record workflows and 9 full acceptance workflows passed**. Existing same-type edit/save/reopen/regenerate support remains distinct from cross-diagram executable PA conversion, which is not an Assignment 4 requirement. A saved parent with an explicit embedded definition is a snapshot; fresh generation against the library uses the saved library entry if no local definition overrides it. Broader cross-group IUT/Condition/Structure contracts and arbitrary behavioral execution are not certified by these tests.

## 2026-12-26 second-review remediation (Group E)

The professor's new review identifies the previous snapshot as `6813f9f3bedee2b65034d8769270124b7161feddd` and the new reviewed revision as `f7482794675e74b4a7e66f0075aa26c14a69910b`. The plain-PA defect was reproduced in the new reviewed revision and in the latest tested shared main, `2ac9c6d1d7dd888ba91a813e2bac41e21ab42944`: ordinary interaction names appear on inferred states and not on their corresponding transitions, even though guards and branch topology are present. Record-backed SMDs already store transition bindings and explicit state names correctly.

- Restrict the fix to direct ordinary SMD generation: preserve the existing topology, make inferred ordinary states anonymous, and attach the interaction ID, name and applicable semantic fields to the incoming transition. References retain their submachine identities and explicit region names remain intact. The existing record-backed projector and cross-diagram conversion mapping are not replaced.
- Render a bound transition's name with its guard when no explicit trigger/effect overrides its label; retain existing structured-label behavior.
- On first semantic edit of a marked plain projection, promote it to the established authored-path record representation, with original source provenance and a fresh projection consistency check. Untouched ordinary PA remains record-free, and previously imported diagrams without the marker do not change their source-sync policy.
- Add eight integration regressions (`tests/integration/smdPlainProjection.test.ts`) and three actual browser acceptance flows (`tests/browser/task-de-plain-pa.mjs`); update four direct-preview assertions that previously depended on interaction-on-state mapping. Cross-diagram tests retain their existing assertions.

Verification on the candidate based on the latest main: **172 files, 2,043 tests passed**; typecheck and production build passed (existing bundle-size warning). Browser: 3 new plain-PA flows, 5 SMD record flows, 9 comprehensive SMD flows, 11 Assignment 2 hierarchical navigation flows passed. This targeted remediation does not assert equivalence of general cross-diagram translations, finalize the C group's IUT library, or certify arbitrary behavioral PA execution.
Cross-group checks additionally passed: all 69 unified process-algebra conversion tests, both R&S browser preview cases, all three existing SMD label-classification checks, and all 13 Task 5 keyboard workflows. Browser launchers hard-coded to Edge were adapted only in temporary execution copies to use the available Chromium executable; their test assertions were unchanged.
