# Groups D & E — State Machine Projection Audit

This document records the starting implementation against `TaskStateMachineDiagram--DE.docx`. It is an evidence-based checklist; **audit pass** means the source snapshot has a path worth reusing, not that the assignment requirement is complete.

## Requirement checklist

| Area | Requirement | Starting implementation / evidence | Status |
|---|---|---|---|
| Projection | Start from accepted PA plus model records, without nodes or coordinates | `src/conversion/convertDiagram.ts` now runs the SMD parser/semantic analyzer directly for fresh SMD projection; `tests/integration/processAlgebraConversion.test.ts` covers explicit pseudostates and regions | Partial: the projection still treats most interactions as state nodes and does not implement the complete IUT-driven transition/state mapping |
| States | Named and anonymous states; stable IDs | `src/types/graph.ts`, `src/model/smdAdapter.ts`, `src/editor/editorActions.ts` | Drawable/editable paths exist; full source mapping unverified |
| Containment | Composite/nested states, orthogonal regions, names and separators | `src/layout/hierarchicalLayout.ts`, `src/model/regionHierarchy.ts`, `tests/layout/umlLayout.test.ts` | Existing graph/layout support; fresh PA projection incomplete |
| Pseudostates | Initial, choice, junction, fork, join, shallow/deep history, entry/exit point, terminate; final | `src/conversion/behavior.ts`, `src/conversion/flowDocuments.ts`, `src/editor/UmlShapes.tsx`, `tests/integration/processAlgebraConversion.test.ts`, `tests/editor/umlRenderer.test.tsx` | All ten explicit pseudo expressions now project; final remains separate from terminate. Default branch guards and endpoint/boundary semantics need further acceptance coverage |
| State contents | Entry/do/exit, defer, invariant, compound behaviors, internal transitions | `src/types/graph.ts`, `src/ui/Inspector.tsx`, `src/model/smdAdapter.ts` | Model/editor paths exist; source owner and expression preservation not demonstrated |
| Submachines | Definition binding, per-use connection-point references, collapse/expand | `src/types/graph.ts`, `src/model/visibleProjection.ts`, `src/ui/StateMachineWorkspace.tsx` | Collapse/expand exists; independent entry/exit bindings per usage are absent from the current `SubmachineReference` contract |
| Transitions | External/local/internal/self; typed/multiple/completion events; guard/effect/wrappers | `src/types/graph.ts`, `src/ui/InteractionEditor.tsx`, `src/model/transitionLabelFields.ts` | Some structured fields and editor controls exist; complete event-kind model and projection are missing/unverified |
| Protocol | Protocol mode/frame, operation/pre/postcondition | `src/types/graph.ts`, `src/ui/StateMachineWorkspace.tsx`, `src/ui/Inspector.tsx`, `src/editor/UmlShapes.tsx`, `src/editor/exportSvg.ts`, `src/model/umlFields.ts` | Partial: machine control/frame/export and separate edge contract fields now exist; PA/model-record projection is not complete |
| Semantic preservation | IUT and Interaction/Condition/Structure bindings, compound entry, C/© scope | `src/conversion/behavior.ts`, `src/conversion/flowDocuments.ts`, `src/conversion/core/semantic/*` | Existing converter handles a subset; no SMD-specific record-aware projection |
| Persistence | Edit → save → reopen → fresh projection from updated source | `src/model/serialization.ts`, `src/conversion/source.ts` | JSON persistence exists; graph edits mark source stale, and no reverse semantic update/reprojection path was found |
| Output | SVG agrees with editor and includes frame | `src/editor/DiagramCanvas.tsx`, `src/editor/UmlShapes.tsx`, `src/editor/exportSvg.ts` | The editor and direct SVG export now include the same `stm` frame and protocol designation; print/PDF frame integration needs verification |

## Seven acceptance scenarios

| Scenario | PA generation | Direct editing | Fresh reprojection | Evidence / gap |
|---|---|---|---|---|
| A shared destination | Partial | Yes, ordinary state/edge editing | No | Current flow builder creates path nodes but does not maintain source-to-element bindings for rename/reprojection |
| State contents | Partial | Partial | No | Named region, defer list and invariant now project into region behavior fields. Entry/do/exit compound behavior mapping and source updates are still missing |
| Three transition kinds | Partial | Partial | No | `transitionKind` is a free-form interaction attribute; no complete semantic editing/reprojection contract |
| All ten pseudostates | No complete explicit mapping | Yes, symbol and selector paths | No | The graph supports all ten; `readBehavior`/`flowDocument` do not map each explicit SMD pseudo expression |
| Submachine used twice | Partial | Partial | No | Usage reference is present, but per-use entry/exit bindings are not represented |
| Typed event labels | No complete mapping | Partial | No | Trigger strings cannot distinguish same-named call/signal with structured arguments and event kind |
| Protocol contract | No | Partial | No | Direct protocol control, contract editing, independent postcondition persistence and SVG labels exist; PA/IUT projection and reproject-after-edit remain missing |

## Baseline verification

Baseline commit: `64cf31911c4b2ee0bedef5bf7ee8a4bfe5368f69` (`Use AST-first reference collection in checkProcessDocument`). The checkout was clean before dependency installation. The provided specification was present in the parent working directory, not in the repository.

| Command | Result |
|---|---|
| `npm test` | Pass: 80 files, 880 tests |
| `npm run typecheck` | Pass |
| `npm run build` | Vite could not read its config inside the restricted process boundary; TypeScript phase passed. The Vite build must be rerun with normal workspace access. |

## Reproduction

From the repository root, run `npm ci`, `npm test`, `npm run typecheck`, and `npm run build`. The existing PA conversion tests are under `tests/integration/processAlgebraConversion.test.ts`; SMD graph/editor coverage is under `tests/smdAdapter.test.ts`, `tests/editor/umlRenderer.test.tsx`, `tests/layout/umlLayout.test.ts`, and `tests/serialization.test.ts`.

## Handoff status

This audit does not claim the assignment is complete. Explicit pseudostate and region fixtures now begin from PA. Protocol mode, frame and contract fields can be edited and saved, but PA/IUT projection and fresh reprojection after those edits remain unimplemented. The seven instructor scenarios still do not have complete edit/save/reload/fresh-reprojection evidence. Typed events, submachine connection-point usages, source synchronization, and complete state behavior expressions remain open.
