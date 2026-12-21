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
| `context.structureLibrary` | Optional existing version-2 Structure Library; the adapter validates operation and signal IDs against the appropriate shared record kind. This does not finalize a cross-group API. |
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
| State contents | Entry/do/exit, defer, invariant, internal compartment and stable behavior IDs; compound do label edit preserves references | Independent Process Library navigation not exhaustively verified |
| Three transition kinds | External self, internal and nested local transition; local effect, collapse and fresh projection; direct arrow creation/reconnection and self-loop tests | No claim that every graphical routing gesture is covered by browser tests |
| Ten pseudostates | Explicit kinds, regional final, terminate, fork/join bars, nested history defaults and boundary points; source reprojection | Full live visual acceptance of all ten is not automated |
| Submachine used twice | Shared SMD definition, independent point bindings, edit one usage, preserve sibling, open definition by ID in browser | External naming/definition API agreement |
| Typed event labels | Same-name call/signal, timed/change/multiple events, else/completion, representation modes, typed shared Structure IDs | Full live gesture coverage not exhaustive |
| Protocol contract | Separate operation/pre/post/effect, postcondition edit, SVG export and fresh projection in browser | Arbitrary protocol behavior synthesis is outside structural editing |

The implementation has local evidence for all seven scenario families, including direct creation and deletion. It has not been independently accepted by the professor, and the official cross-group IUT/Condition/Structure API is not finalized in the tested upstream. The structural editing representation is not a general reverse compiler for executable behavioral PA. These qualifications remain even when the regression suite passes.

## Reproduction

1. Run `npm ci` and `npm run dev`. Open the local Vite URL.
2. Select **State Machine Diagram**, expand **Process Algebra · syntax and diagram compatibility**, and copy the `source` string from `fixtures/task-de/shared-destination.pa.json` into Process expression.
3. Expand **Model records, definitions and IOD boundaries**; paste only the fixture's `context` JSON object into Model/check context (not the whole file). Click **Generate preview**.
4. In the new tab, select Review and rename it in the Inspector. The two guarded transitions target the same state. Click **Save JSON**; use Smart Open to reopen the saved document.
5. Expand Process Algebra in that tab, click **Load current diagram** and then **Generate preview**. The newly laid-out diagram retains the edited state name; original saved geometry is not needed.
6. Run `npm test`, `npm run typecheck`, and `npm run build`. For the actual browser path, install playwright-core without changing project dependencies (e.g. `npm install --no-save --package-lock=false playwright-core`), then run `node tests/browser/task-de-records.mjs` with Chrome installed (set `CHROME_PATH` if required).

## Latest verification

- Base: upstream `64cf31911c4b2ee0bedef5bf7ee8a4bfe5368f69`; prior D&E branch head `41f89576d6e230e3eebf3ac395b6f72c63488391`.
- `npm test`: 81 files, **905 tests passed** (14 record-projection tests).
- `npm run build`: passed including TypeScript typecheck; existing Vite chunk-size advisory remains.
- Browser acceptance: **4 workflows passed** — record-backed edit/save/Smart Open/fresh projection; directly create a state and arrow and regenerate; shared submachine binding edit, preserve sibling and navigate definition; typed event and protocol contract edit, SVG export and fresh projection.
- No direct modification of upstream/main is part of this branch update. The professor's review/merge is a separate step.
