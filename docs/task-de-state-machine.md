# Groups D & E — State Machine Projection Audit

This document records the starting implementation against `TaskStateMachineDiagram--DE.docx`. It is an evidence-based checklist; **audit pass** means the source snapshot has a path worth reusing, not that the assignment requirement is complete.

## Requirement checklist

| Area | Requirement | Starting implementation / evidence | Status |
|---|---|---|---|
| Projection | Start from accepted PA plus model records, without nodes or coordinates | `src/conversion/convertDiagram.ts` now runs the SMD parser/semantic analyzer directly for fresh SMD projection; `tests/integration/processAlgebraConversion.test.ts` covers explicit pseudostates and regions | Partial: the projection still treats most interactions as state nodes and does not implement the complete IUT-driven transition/state mapping |
| States | Named and anonymous states; stable IDs | `src/types/graph.ts`, `src/model/smdAdapter.ts`, `src/editor/editorActions.ts` | Drawable/editable paths exist; full source mapping unverified |
| Containment | Composite/nested states, orthogonal regions, names and separators | `src/layout/hierarchicalLayout.ts`, `src/model/regionHierarchy.ts`, `tests/layout/umlLayout.test.ts` | Existing graph/layout support; fresh PA projection incomplete |
| Pseudostates | Initial, choice, junction, fork, join, shallow/deep history, entry/exit point, terminate; final | `src/conversion/behavior.ts`, `src/conversion/flowDocuments.ts`, `src/editor/UmlShapes.tsx`, `tests/integration/processAlgebraConversion.test.ts`, `tests/editor/umlRenderer.test.tsx` | All ten explicit pseudo expressions now project; final remains separate from terminate. Default branch guards and endpoint/boundary semantics need further acceptance coverage |
| State contents | Entry/do/exit, defer, invariant, compound behaviors, internal transitions | `src/conversion/core/language/parser.ts`, `src/conversion/core/semantic/analyzer.ts`, `src/conversion/behavior.ts`, `src/conversion/flowDocuments.ts`, `src/ui/Inspector.tsx` | Entry/do/exit now bind to the owner interaction and preserve compound expression text; defer/invariant region projection exists. Model-record owner resolution beyond interaction/process reference and fresh reprojection remain incomplete |
| Submachines | Definition binding, per-use connection-point references, collapse/expand | `src/types/graph.ts`, `src/model/umlFields.ts`, `src/ui/Inspector.tsx`, `src/model/visibleProjection.ts` | Independent entry/exit binding maps now live on each usage and survive edits/save/reload. PA projection and navigation across independently bound usages still need end-to-end coverage |
| Transitions | External/local/internal/self; typed/multiple/completion events; guard/effect/wrappers | `src/types/graph.ts`, `src/ui/Inspector.tsx`, `src/editor/umlGeometry.ts`, `src/model/umlFields.ts` | Structured call/signal/after/at/when/completion fields now edit, render and persist; PA event projection and full transition-kind distinctions remain incomplete |
| Protocol | Protocol mode/frame, operation/pre/postcondition | `src/types/graph.ts`, `src/ui/StateMachineWorkspace.tsx`, `src/ui/Inspector.tsx`, `src/editor/UmlShapes.tsx`, `src/editor/exportSvg.ts`, `src/model/umlFields.ts` | Partial: machine control/frame/export and separate edge contract fields now exist; PA/model-record projection is not complete |
| Semantic preservation | IUT and Interaction/Condition/Structure bindings, compound entry, C/© scope | `src/conversion/behavior.ts`, `src/conversion/flowDocuments.ts`, `src/conversion/core/semantic/*` | Existing converter handles a subset; no SMD-specific record-aware projection |
| Persistence | Edit → save → reopen → fresh projection from updated source | `src/model/serialization.ts`, `src/conversion/source.ts` | JSON persistence exists; graph edits mark source stale, and no reverse semantic update/reprojection path was found |
| Output | SVG agrees with editor and includes frame | `src/editor/DiagramCanvas.tsx`, `src/editor/UmlShapes.tsx`, `src/editor/exportSvg.ts` | The editor and direct SVG export now include the same `stm` frame and protocol designation; print/PDF frame integration needs verification |

## Seven acceptance scenarios

| Scenario | PA generation | Direct editing | Fresh reprojection | Evidence / gap |
|---|---|---|---|---|
| A shared destination | Partial | Yes, ordinary state/edge editing | No | Current flow builder creates path nodes but does not maintain source-to-element bindings for rename/reprojection |
| State contents | Partial | Yes | No | Entry/do/exit and compound behavior expressions now attach to owner state; direct field editing exists. Deferred event edit and fresh source reprojection are not in one acceptance fixture |
| Three transition kinds | Partial | Partial | No | `transitionKind` is a free-form interaction attribute; no complete semantic editing/reprojection contract |
| All ten pseudostates | No complete explicit mapping | Yes, symbol and selector paths | No | The graph supports all ten; `readBehavior`/`flowDocument` do not map each explicit SMD pseudo expression |
| Submachine used twice | Partial | Partial | No | Per-use entry/exit maps are editable and independent in persisted model records; fresh PA projection and definition navigation/rebind scenario are not integrated |
| Typed event labels | No complete mapping | Partial | Partial | Editor and persistence distinguish same-named call/signal, arguments/references, after/at/when and completion. Reprojection from PA and label-mode preservation are not covered end-to-end |
| Protocol contract | No | Partial | No | Direct protocol control, contract editing, independent postcondition persistence and SVG labels exist; PA/IUT projection and reproject-after-edit remain missing |

## Baseline verification

Baseline commit: `64cf31911c4b2ee0bedef5bf7ee8a4bfe5368f69` (`Use AST-first reference collection in checkProcessDocument`). The checkout was clean before dependency installation. The provided specification was present in the parent working directory, not in the repository.

| Command | Result |
|---|---|
| `npm test` | Pass: 80 files, 880 tests |
| `npm run typecheck` | Pass |
| `npm run build` | Vite could not read its config inside the restricted process boundary; TypeScript phase passed. The Vite build must be rerun with normal workspace access. |

## Implemented model fields in this branch

| Field | Meaning and update path | Compatibility |
|---|---|---|
| `StateMachineMeta.protocol` | Machine-level protocol designation; edited in the workspace control, persisted with the document, and read by the editor/SVG machine frame | Optional; absent means ordinary state machine |
| `TransitionEdge.triggerEvents[]` | Typed `call`, `signal`, `after`, `at`, `when` or `completion`; call/signal names, arguments and operation/signal IDs remain distinct. The Inspector updates this list and the SVG label formats it without flattening the stored records | Optional; existing `triggers[]` remains supported and is used when no typed events exist |
| `TransitionEdge.protocolContract` | Operation/ref ID, precondition and postcondition. Inspector edits the contract separately from `effect`; transition label and persistence retain both | Optional; existing transitions load unchanged |
| `SubmachineReference.entryPointBindings/exitPointBindings` | Per-usage maps from local point IDs to definition point IDs; the Inspector changes one usage and save/reload retains siblings unchanged | Optional; existing submachine references load unchanged |
| `RegionNode.behaviors.defer/invariant` | Region-contained defer list and invariant projected from the accepted region expression | Optional; existing region behavior fields are retained |
| `StateNode.behaviors.entry/do/exit` | Explicit `entry(expr : owner)`, `do(expr : owner)`, and `exit(expr : owner)` expressions resolve the owner interaction and store compound expression text on its state | Optional; existing state behavior fields are retained |

The current projector is `generateProcessDiagram` → `analyzeSource` → `readBehavior` → `flowDocument` for SMD. It starts from PA source and model context without nodes or coordinates. It does **not** yet update PA/IUT source records after every graphical edit; structural/behavioral editor changes continue to use the existing stale-source classification. Typed event and protocol contract fields are currently directly editable and persistent, but their complete projection from interaction/condition/structure records is not implemented.

## Reproduction

From the repository root, run `npm ci`, `npm test`, `npm run typecheck`, and `npm run build`. The existing PA conversion tests are under `tests/integration/processAlgebraConversion.test.ts`; SMD graph/editor coverage is under `tests/smdAdapter.test.ts`, `tests/editor/umlRenderer.test.tsx`, `tests/layout/umlLayout.test.ts`, and `tests/serialization.test.ts`.

## Handoff status

This audit does not claim the assignment is complete. Explicit pseudostate and region fixtures now begin from PA. Protocol mode, frame and contract fields can be edited and saved, but PA/IUT projection and fresh reprojection after those edits remain unimplemented. The seven instructor scenarios still do not have complete edit/save/reload/fresh-reprojection evidence. Typed events, submachine connection-point usages, source synchronization, and complete state behavior expressions remain open.

## Latest verification and delivery status

| Command | Result |
|---|---|
| `npm test` | Pass: 80 files, 891 tests |
| `npm run typecheck` | Pass |
| `npm run build` | Pass: Vite transformed 482 modules. Existing bundle-size warning remains (881 kB main chunk). |
| `git diff --check` | Pass |

The final branch commit is `43ecf903635a71d40e9765d805be079d655f0006`. It is pushed to `origin/task/de-complete-state-machine-diagram`, whose base still matches `upstream/main` at `64cf31911c4b2ee0bedef5bf7ee8a4bfe5368f69`. GitHub CLI is unavailable in this environment, so a PR was not created or checked. Open the PR from [the Fork branch](https://github.com/KyleLee0921/UML-Behavioral-Diagram-Stage2/tree/task/de-complete-state-machine-diagram) using [this compare link](https://github.com/ATOMIC-138/UML-Behavioral-Diagram-Stage2/compare/main...KyleLee0921:task/de-complete-state-machine-diagram?expand=1).

Suggested PR title: `Implement Groups D&E state machine projection and editing support`.

The PR description must state that the current branch is a partial implementation: complete IUT-driven semantic projection, all seven end-to-end edit/save/reload/reprojection acceptance scenarios, and source model synchronization are still open. Do not describe those requirements as passed.
