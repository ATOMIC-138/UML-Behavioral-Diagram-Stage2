# Task 4 — Consolidation of Interaction Representations

**Groups:** L and Q (assignment allocation). **Status:** Q-side integration candidate for joint review; L-group approval and current-main integration have not been verified.

## Scope and baseline

This implementation is based on `UML-Behavioral-Diagram-Stage2-main.zip` supplied on 11 December 2026 (SHA-256 `734fd8ff868e56c235cafda7bb546a0e0813a001660ca76e4cb239e827a1c68d`). The remote repository could not be fetched in the development environment. The archive has the three existing SMD, SD and AD workspaces. No changes were made to parsing, diagram conversion, automatic layout algorithms, the application tab list, or the IBD task. Other groups' later changes are not included in this archive.

## Comparison and selection

| Editor | Existing interaction representation | Strength to retain |
| --- | --- | --- |
| SMD | `TransitionEdge`: `label`, `triggers`, `guard`, `effect`, `sourceText`, `sourceInteractionId` | Structured transition semantics and imported wording precedence |
| SD | `SequenceMessage`: `interaction`, `label`, `sender`, `receiver`, `type`, `guard` | Explicit interaction identity, caller/callee endpoints and UML message types |
| AD | Action node `label`, optional `interaction`, action kind, pins; guards on control-flow edges | Action semantics, separate control-flow guards, lane membership and pins |

The SD model supplies the starting concept for a shared named interaction with participant information. SMD contributes structured guard and behavior concepts; AD contributes the distinction between action semantics and control-flow guards. The common implementation is a single definition catalog and a single editor, not three separate catalogs hidden behind a common interface. Legacy occurrence fields remain native because endpoint semantics and display conventions are not interchangeable.

## Implemented

- `src/shared/interactions.js`: one common catalog, validated named definitions, explicit IDs, lookup, creation, update, conflict detection, persistence and catalog JSON import/export. Definitions carry `name`, `caller`, `callee`, `operation`, `arguments`, `returnValues`, `guard`, and `behaviorRef`. Arguments and returns are verbatim strings; no syntax parser is introduced.
- `src/shared/interactionEditor.js`: one reusable editing panel for all three workspaces. Existing native interaction inspectors/modal mount it; no new top-level menus or standalone application.
- SMD transition inspector, SD message dialog and AD action inspector link to the same definition via `sharedInteractionId`. A shared edit updates the catalog record; linked occurrences resolve that record when reselected/reloaded. Native fields remain separately editable. An explicit copy-name action can set the native label using existing editing mechanisms; it does not overwrite triggers, guards, participants, legacy IDs or raw wording automatically.
- Links persist in the native diagram JSON. Catalog data is stored once per browser origin and can be exported/imported independently. Import rejects conflicting IDs instead of silently replacing definitions. Missing catalog entries are reported by the panel; they are not auto-created from labels.
- Legacy diagrams open without migration or implicit equivalence by label. SMD and SD link-only edits leave all native fields and geometry intact. AD link-only edits use the existing history mechanism without calling node resize or edge routing. Ordinary explicit label edits may still resize/reroute according to original editor behavior.

## Coordination contract (for Tasks 1, 6, 7 and L group)

`sharedInteractionId` is a reference to the Task 4 definition catalog, NOT a replacement for a native `interaction` or `sourceInteractionId`. Consumers may look up an ID using `getInteractionCatalog().get(id)`. Keep unknown/unresolved links and report them, not infer a definition by name. Do not automatically treat SMD states as callers/callees or AD flow guards as action guards. Task 6 can include the exported catalog with a project document; Task 1/7 can consume definition fields through the shared API after agreeing on semantics. No parser/converter integration is claimed. No groupctl approval or joint sign-off has been fabricated.

## Verification

Executed in the development environment (Node.js 22.16.0; global TypeScript):

- `node --test scripts/task4-smoke.mjs`: **7 passed, 0 failed**. Covers common identity, persistence, legacy suggestions, import conflicts, stale edits, invalid/corrupt storage, SD message reference round-trip, actual AD model reference round-trip, and static checks of the three UI integration points.
- Strict TypeScript compile of the SMD model/editor dependency tree and new common declaration files: **passed**. This is not the full React/Vite project typecheck.
- Separate executed SMD link / serialize / reopen / unlink assertions against compiled code: **passed**.
- Eight additional Vitest tests in `tests/shared/interactions.test.ts`: authored, **not executed here**. Full original suite, full project typecheck, production build and interactive browser acceptance: **not executed for this version**. The environment has no installed npm dependencies and `npm ci --offline --ignore-scripts` failed due to missing cached packages. Q's earlier baseline screenshots reported 221 tests passing on the unmodified project, not this candidate.

## Known limitations / review gates

- Latest upstream main and L-group changes could not be checked. Apply the patch to a clean review branch, resolve conflicts with the relevant groups, and rerun all tests.
- The catalog is scoped to one browser origin; diagram files alone contain references, not the shared definitions. Transfer the separate catalog JSON with the diagrams. Unified project bundling belongs to Task 6. Cross-tab simultaneous editing is not supported. If browser storage is unavailable, definitions are session-only.
- Shared definition edits are independent of diagram undo/redo, and SD Cancel cancels the pending occurrence link, not catalog changes made with explicit Create/Update buttons. Native diagram labels and guards are not live-synchronized with a definition: that would require an agreed semantics/conversion policy. Reload or reopen a panel to see the latest shared record. This is a common data-and-editing foundation, not the full future Interaction Library/IUT.
- Only top-level SMD transitions, SD messages, and AD action-like nodes are covered. Nested internal SMD transitions and SD fragment/reference editing continue to use their native controls.
- The existing SD Auto Layout reset-from-preset behavior remains unchanged; it can discard occurrence edits, including new links, when reverting to the original raw preset. Save JSON before resetting. No claim that every existing path or browser flow has been tested.

## Run and acceptance

```powershell
npm.cmd ci
npm.cmd run typecheck
npm.cmd test
npm.cmd run build
node --test scripts/task4-smoke.mjs
npm.cmd run dev
```

Open the URL shown by Vite. Select an SMD transition and expand **Shared interaction / 共用互動**. Enter a name and other fields and choose **Create & link**. Switch to SD, double-click a message, expand the same panel, select the saved definition, choose **Link selected**, then **Update Message**. Switch to AD, select an action, expand the same panel and link the same definition. Edit the shared operation field and press **Update shared definition**. Return to each editor and use **Reload definition** (or reselect the occurrence) to verify the same operation and ID. Save each diagram and the catalog, reopen them, confirm links, native fields and coordinates are preserved. Test drag, zoom, save/open and the original three workspaces. Record actual outcomes before submission.
