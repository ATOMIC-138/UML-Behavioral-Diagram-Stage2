# Groups D & E — State Machine Projection and Editing

Task: Generate and Edit Complete State Machine Diagrams. This is the current implementation and evidence against the assigned Word specification. The shared upstream does not yet expose an agreed external IUT/Condition/Structure API; the versioned SMD record adapter below is an explicit integration boundary, **not a claim that the cross-group IUT contract is finalized**.

## Source model and projector

`generateProcessDiagram` checks accepted PA, normalizes the parsed behavior and calls `projectSmdRecords` when `context.smdRecords.version === 1`. Without those records, it retains the existing legacy SMD converter. SD/AD cross-conversions retain their previous paths.

The records contain no drawing coordinates, node list or edge list. PA determines control flow, successor entry, pseudostates and nesting; the record tables supply stable semantic identities and occurrence bindings. The projector builds the graph, then calls the existing layout backend. Ordinary interaction events label transitions, not state nodes.

| Source field | Meaning |
|---|---|
| `context.interactions` | Existing shared Interaction Library dialect, keyed by stable interaction ID. Definition guard, operation/signal references, behavior representation and wrappers remain available. General `from/to` are not treated as state endpoints. |
| `smdRecords.states` | Stable state identities and semantic properties (name, anonymity, kind, behavior compartments, internal transitions, submachine binding). `compositeRegion` references a PA region path when the owning state is a composite. |
| `smdRecords.usages` | SMD-specific usage adapter keyed by action identifier or exact occurrence path (e.g. `root/0/1`). Each record has a state ID, optional interaction/condition ID, transition kind and occurrence-local transition fields. The target comes from the entry of the remaining PA, not a stored graph edge. Path override wins over action-wide default. |
| `smdRecords.conditions` | Optional guard definitions referenced by usage condition ID. Inline PA guard takes precedence, then condition guard, then interaction guard. |
| `smdRecords.completionState` | Optional named terminal continuation state; absent means one inferred final at enclosing process completion. |
| `smdRecords.regions` | Optional region-level fields indexed by PA path. `completionState` can designate a regional final distinct from terminate. |
| `TransitionEdge.transitionKind` | External or local. Internal transitions belong to the state/composite compartment, not arrow edges. |
| `TransitionEdge.triggerEvents` | Call, signal, after, at, when, completion; names, expression, unit, argument/operation/signal IDs remain distinct. |
| `TransitionEdge.protocolContract` | Operation/ref ID, precondition and postcondition remain independent from executable effect. |
| `SubmachineReference.entryPointBindings/exitPointBindings` | Independent local-to-definition point mappings on each usage. |

The projector stores deterministic element-to-record binding metadata. The Inspector's semantic edits update state definitions or occurrence overrides; a cleared field is explicitly recorded instead of silently restoring its default. Editing a shared interaction definition uses the existing shared editor. Positions, label style, and region collapse do not change these source records. The saved document contains both the rendered view and the authoritative source, from which a new projection can be generated.

Topology changes that cannot be represented by unchanged PA (e.g., arbitrary new arrow, deletion, reconnection) deliberately flag `sourceStale` rather than falsely claiming synchronization. Manually added internal transitions are supported via the state record. A full topology-to-PA edit transaction remains required.

## Acceptance evidence

All examples in `tests/integration/smdRecordProjection.test.ts` start with PA and records only. The round-trip helper edits with the real editor action, synchronizes source, serializes/reopens, then regenerates from source rather than from saved graph coordinates.

| Instructor scenario | Fresh generation | Direct editing and fresh reprojection | Remaining restriction |
|---|---|---|---|
| Shared destination | Verified: guarded transitions share one stable named target with no merge placeholder | Verified rename, saved/reopened and fresh projection; real browser smoke test | Formal IUT adapter agreement with other groups |
| State contents | Verified entry/do/exit, deferred events, invariant and internal compartment from records | Verified defer edit and preservation of other content; manually added internal transition round-trip | Compound behavior text is retained; full independent Process Library definition-link navigation and arbitrary owner edits still need verification |
| Three transition kinds | Verified external composite self-transition, internal transition, local transition to child | Verified local effect edit plus collapse/save/reproject; kind/owner retained | More local transition validity checks and arbitrary reattachment remain unsupported |
| All ten pseudostates | Verified all ten explicit kinds; regional final separate; explicit fork/join bars with orthogonal regions | Verified occurrence guard edit then reproject without losing pseudostate kinds | History/default path and boundary entry/exit routing need richer acceptance evidence, full graphical pseudostate create/edit → PA not implemented |
| Submachine used twice | Verified two distinct uses with one reference ID | Verified one binding edit leaves the other unchanged after fresh projection | Opening/navigating the shared definition directly from PA record references needs further integration and browser proof |
| Typed event labels | Verified same-name call/signal, time/change events, multiple events, else and completion | Verified typed fields and representation modes retain identities, shared SVG formatter | Complete live label-mode interaction test and external Structure Library validation still outstanding |
| Protocol contract | Verified protocol machine and transition contract | Verified postcondition update independent of operation, precondition/effect; saved/reprojected and SVG labels | Broader browser reproduction and manual protocol transition creation-to-PA remain open |

The implementation covers substantial portions of the seven cases; it is **not yet a complete acceptance pass** for all of the instructor's end-to-end scenarios. In particular, the common IUT integration, arbitrary topology-to-PA editing, reference definition navigation, and complete browser/visual acceptance for each case remain open.

## Reproduction

1. Run `npm ci` and `npm run dev`. Open the local Vite URL.
2. Select **State Machine Diagram**, expand **Process Algebra · syntax and diagram compatibility**, and copy the `source` string from `fixtures/task-de/shared-destination.pa.json` into Process expression.
3. Expand **Model records, definitions and IOD boundaries**; paste only the fixture's `context` JSON object into Model/check context (not the whole file). Click **Generate preview**.
4. In the new tab, select Review and rename it in the Inspector. The two guarded transitions target the same state. Click **Save JSON**; use Smart Open to reopen the saved document.
5. Expand Process Algebra in that tab, click **Load current diagram** and then **Generate preview**. The newly laid-out diagram retains the edited state name; original saved geometry is not needed.
6. Run `npm test`, `npm run typecheck`, and `npm run build`. For the actual browser path, install playwright-core without changing project dependencies (e.g. `npm install --no-save --package-lock=false playwright-core`), then run `node tests/browser/task-de-records.mjs` with Chrome installed (set `CHROME_PATH` if required).

## Latest verification

- Base: upstream `64cf31911c4b2ee0bedef5bf7ee8a4bfe5368f69`; prior D&E branch head `41f89576d6e230e3eebf3ac395b6f72c63488391`.
- `npm test`: 81 files, **900 tests passed** (9 new record-projection tests).
- `npm run build`: passed including TypeScript typecheck; existing Vite chunk-size advisory remains.
- Browser smoke test: **PASS** — entering PA and records in the actual inspector, generating preview, renaming shared state, downloading JSON, Smart Open, loading updated source and fresh projection.
- No direct modification of upstream/main is part of this branch update. The professor's review/merge is a separate step.
