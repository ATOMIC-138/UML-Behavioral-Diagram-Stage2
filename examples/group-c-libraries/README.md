# Group C shared libraries

## Run and demonstrate

1. Run npm ci and npm run dev. Open File (Smart) → LibraryExample.json. Expand Shared Libraries if needed, inspect the import preview, and commit.
2. In Process Algebra, select Main from Process Library. The expression is ref Acquire. Select Acquire to inspect its expression. Rename it to ReadSensors with Save to Process Library and review Main again. Its process reference retains the target ID P2.
3. In Shared Libraries choose Interaction Usage Table and open U1. Choose occurrence S3 and the Retry allowed condition, then click Edit this use. U1 retains S1 and the split usage retains S3. Acquire's last operand is now the new usage token.
4. Inspect the Station and Sensor definitions in Block Definition Diagram. Create or select an Internal Block Diagram context for Station and inspect the separate left and right parts.
5. Open a transition, message or action in Edit Interaction. Set local fields and choose Save to Shared Library. In another behavioral editor select the same shared interaction and choose or enter a different condition. Inspect the IUT to see the separate uses.
6. Export the selected condition with dependencies or export all. Reimport a bundle for its preview. Save Project and reopen the saved project to restore the shared records and existing diagram snapshots.

## Record dictionary and API

| Collection | Fields |
| --- | --- |
| Process | Stable id, name, optional scope, expression, references and optional editor context. Each reference has an ID, token, start/end offsets and targetProcessId. |
| Interaction | Stable id, optional name, operation/signature, behavior, diagram-specific fields and stable operationRefId where present. |
| Condition | Stable id, optional name, triggers, nullable guard and optional linked property/occurrence IDs. |
| Structure | Stable id and canonical BDD/IBD fields. recordFamily selects packages, definitions, features or relationships. |
| Usage | Stable id, interactionId, nullable conditionId, nullable wrapper with pre/post text, and sites carrying IDs, process/diagram locations and bindings. |

The model exports readLibrary for shape checks, libraryIssues for cross-reference checks, usesOf for record dependency navigation, exportRecords for partial exchange, previewImport and mergeLibrary for staged imports, and splitUsage for occurrence-level edits. saveProcessRecord uses the shared process parser to bind and rename references. React context distributes project library state to the existing interaction dialogs.

## Persistence and migration

The project keeps exchange records under sharedLibraries.exchange and preserves its existing canonical structure snapshot under sharedLibraries.structure. Older projects seed the Process Library from saved SMD reference definitions. Invalid legacy source is retained for editing. Existing interaction definitions can be published through the shared editor. Wrapper text is stored without execution.

## Open acceptance items

The project currently uses the shared dialog to publish and load interaction records. Existing diagram occurrences still keep their local snapshots. Opening the dialog again resolves a published site against its current library records. Immediate refresh of all diagram labels after a shared edit, automatic migration of legacy interactions, and stable occurrence links from archived/named views still need integration. Dedicated manager form controls for each record kind, complete typed trigger handling, import-time name resolution and source-library identity tracking, full GeneralOrdering and interruption round-trip coverage, and a scripted walkthrough across the behavioral and structural editors still need work. The StationLab JSON is a portable example rather than a saved project with all views already configured.

## Usage reassignment follow-up (PR #64 branch)

In Shared Libraries → Interaction Usage Table, select a usage, choose its replacement interaction and condition, and preview the affected locations. Confirm only if the preview matches the intended locations. Undo/Redo reassignment changes the usage's shared foreign keys and any explicitly staged Activity data snapshots, not unrelated library edits. For a PA-only usage without a known native projection, a different interaction shape is allowed; the site ID, token, ordinal, and source remain unchanged. If two uses of the same PA token would obtain different behavior definitions, split the occurrence first. A PA address is checked against the actual parser token type and occurrence ordinal, not just a matching substring. An owner-linked drawing without a verified occurrence is rejected. Source edits invalidate a previously prepared preview.

Migrated SD and SMD sites with a complete, unambiguous diagram/element/local identity and no recorded migration conflict can use the same semantically compatible reassignment path; re-opening the interaction dialog resolves the new shared records. This is not a native-canvas redraw. Ambiguous/incomplete legacy addresses, existing migration conflicts, unsupported Activity paths and semantic changes requiring a projected graph rebuild still require owning-editor synchronization. Do not interpret the new tests as full native AD or diagram conversion acceptance.

### Native Activity data projections

1. Import StationLab, create an interaction with the same semantic fields as I1 but a new ID and name (for example I2), and generate Acquire with the Activity editor's **Load shared process** command. Save a named view if desired.
2. In the Usage manager select U1, I2 and C2. Preview lists the PA sites and matching live, named and parked Activity nodes. Confirm updates the usage foreign keys, the native node bindings, compatible shared node labels and unambiguous guard flows in both layout and semantic graph. The cached library record is updated with the same stable site ID. Unrelated sites and coordinates are preserved.
3. Undo/redo from the Usage manager restores exact native snapshots if the affected drawings and target records have not changed. The current Activity editor's local undo/redo history is reset intentionally to avoid reintroducing stale library bindings. Save Project and reopen to see the synchronized records and views; manager history itself is not persisted.

The transaction stages all native patches and saved revisions prior to commit, validates each data projection against its graph, and rejects a stale preview, incompatible semantic shape, changed event/trigger definitions, missing/ambiguous entry control flow or conflicting local guard. The implementation does not rebuild a graph when its interaction type, pins or handler semantics change. Legacy or non-data AD paths remain blocked by design. A local guard not represented by an independent condition on the same edge is never silently replaced. Native recovery for other editors, general cross-editor immediate redraw, and full GeneralOrdering/interrupt and browser end-to-end acceptance remain separate work.

Automated checks: npm run typecheck; npm test; npm run build. Native snapshot and session tests: tests/activity/libraryReassignmentNative.test.js. Browser acceptance script: tests/browser/activity-library-reassignment.mjs (requires a working Chrome/Chromium and playwright-core; pass --static after build to use a local dist fixture).

## Precision and migration follow-up (v3)

- In a legacy SD with a GeneralOrdering between two message ends, first publish both messages to Shared Libraries (or open a legacy combined project, which migrates its messages). In the Usage table choose **Capture SD orderings**. The before site's `sequenceOrderings` records the constraint without creating another interaction or executable message. Exporting that site follows the after-site reference. Save Project and Library Export also capture from the current SD snapshot. The original native geometry is not modified.
- A constraint stores `nativeOrderingId`, `diagramId`, `beforeOccurrenceId`, `afterOccurrenceId`, each end (`send` or `receive`), each native message element ID, and the native frame/operand scope (or null for the interaction). Only the exchange occurrence IDs are remapped during import-as-copy; native addresses are kept as original provenance. Opening an exchange alone does not reconstruct the SD drawing or restore the owning editor's ordering geometry.
- Unpublished, ambiguous, missing or non-message endpoints (execution start/finish or explicit occurrence records) are not guessed. A failed capture leaves prior metadata unchanged and reports the native ordering ID. Saved/native diagrams remain the authoritative view of their local ordering constraints. Only the current SD is captured by this command, not every archived revision.
- A condition with an explicit `interrupt.occurrenceId` must refer to a stable occurrence, not a usage header or definition. If the PA author inserts a distinguishable operand, the parser-based `rebaseInteractionSites` updates the affected token spans and ordinals while preserving the site IDs and condition links. Ambiguous insertions, changes and removals of existing operands must be rebound before saving; the service refuses to silently bind them to a sibling with the same text. This is an anchor update, not a new AD interrupt projection engine.
- For a migrated site showing a legacy conflict, open its interaction editor and expand **Legacy conflict** to compare original and effective definitions. Adjust the fields or choose the intended shared behavior/condition, then Save to Shared Library and explicitly confirm resolution. Cancel leaves the library untouched. The accepted save clears that site's conflict flag without deleting another occurrence's conflict; the existing editor must successfully commit before the library is changed.

### Added API / test references

| Function | Responsibility |
| --- | --- |
| `captureSequenceConstraints(library, drawing)` | Return a new exchange and a warning list; capture verified message-end ordering relationships without altering the source drawing. |
| `rebaseInteractionSites(library, ownerId, before, after)` | Rebase parser-verified interaction sites across an unambiguous insertion-only source edit. Throws before mutation on ambiguous identity. |
| `publishInteraction(..., {resolveLegacyConflict:true})` | Resolve a specifically reviewed legacy site during a successful publication. Without the explicit option, unresolved conflicts block replacement. |

Run `npx vitest run tests/shared/libraryNativeConstraints.test.ts` for the reproducible native message-ordering, copy remap, interruption reference / PA edit and legacy-resolution cases. Continue using `LibraryExample.json` for the four-library walkthrough; the existing BDD/IBD and native AD regression suites remain part of the full test run.

Remaining acceptance limitations: native SD/SMD canvas-wide refresh on central shared edits, arbitrary AD semantic graph rebuilding, complete non-message/archived GeneralOrdering capture, native reconstruction from a portable constraint-only library, and full cross-editor browser walkthrough. These are not claimed as completed by the new tests.

## Integrated native update and saved demonstration (v4)

Open `StationDemo.project.json` using **Open File (Smart)**. Unlike the portable
library example, this is a saved combined project with real Sequence, Activity and
State Machine drawings sharing the Station records and a canonical BDD/IBD
context. In Shared Libraries select Condition → Enabled, edit its guard in the
Record JSON field and Save record. Confirm the listed affected locations. S1/S3
in AD and SD and the local SMD transition update together; S2 keeps its retry
guard. Save Project and reopen to inspect the result. In BDD and IBD, inspect
Station's two role IDs left and right, both referring to Sensor. The demo is
constructed from the original Station portable example; it is not another
group's drawing or a claim that their original work was produced by Group C.

The Usage reassignment transaction now includes compatible SD and SMD native
layouts (including their named and parked revisions), in addition to AD data
projections. SD uses its existing per-message override API, retaining message
IDs, endpoints and geometry; managed PA Sequence messages also receive the
replacement interaction ID and definition cache. SMD uses its transition
adapter, retaining inherited conditions, waypoints, formatting and typed
events. Stale independently edited guards/events, unsupported protocol
transitions and interaction-filtered frames that require rebuilding are
rejected rather than guessed.

For a central shared definition change in the manager, the service previews
every linked location and stages all affected native snapshots first. Supported
native changes include shared behavior names and guard changes, and typed SMD
events when the linked diagrams support them. In the interaction dialog,
explicit shared updates use the same staged path if they change only one
definition and do not simultaneously edit/rebind the local occurrence. Save
local edits separately. Unsupported native semantic shape edits require the
owning editor; AD event/handler changes still require a dedicated projection
path. Undo/redo in the Usage panel restores its reassignment snapshots exactly;
the central record editor does not yet provide a separate record history.
The native workspaces can reset their local edit history when replacing snapshots.

`planSharedDefinitionEdit` returns the impact list, candidate exchange and staged
canvas updates. `stageNativeReassignment` prepares all live and archived
snapshots before publication, preserving view identity and presentation.
`tests/shared/libraryNativeBehavior.test.ts` verifies SD/SMD update and rollback;
`tests/activity/groupCDemoProject.test.js` validates the actual saved project,
canonical BDD and IBD roles, and one central condition refresh across all three
behavioral snapshots. To regenerate the example intentionally run
`GROUP_C_DEMO_WRITE=1 npx vitest run tests/activity/groupCDemoProject.test.js`.

Browser acceptance: `npm run build` then
`node tests/browser/group-c-station-demo.mjs --static` on a system with Chromium
or Chrome (set CHROME_PATH to a working binary if necessary). This script opens,
edits, exports and reopens the actual integrated demonstration. It is supplied,
but has not been executed successfully in this environment because the browser
binary is unavailable. The remaining limits on arbitrary native semantic
rebuilds, non-message ordering constraints and interrupt projection remain;
the new fixture does not waive these limitations.

### V5 — native constraint exchange

In Shared Libraries / Interaction Usage Table, **Capture SD orderings** stores
message-end constraints. **Restore SD orderings** reattaches them to the matching
current native drawing after explicit confirmation, including a verified frame or
operand ID. The Pretty adapter also reconstructs portable orderings for a linked
process on generation, using remapped IUT site IDs. The native O1 validator checks
ends, scopes and cycles; missing scopes, conflicting orderings and ambiguous source
diagrams stop the operation rather than binding by position. No interaction or
message is added. A generated scope without a durable native ID cannot be inferred.

**Capture AD interrupts** reads the current linked data projection. It stores
`activityInterrupts` on the interrupt-triggering site: process ID, trigger
`occurrenceId`, region ID, native exit ID (provenance), stable member site IDs,
and stable source/target site IDs. Partial export includes each referenced site
and its process. Import-as-copy remaps every library occurrence reference. Opening
the named process in the AD editor regenerates the interruptible region and the
existing control-flow exit, using the native data validator; source/target node
IDs may change, but matching is by occurrence ID. This does not execute guards.
Missing/ambiguous bindings, duplicate exits, conflicting regions, foreign process
references, unbound nodes and unsupported handler-only projections are rejected
or left native. For an edge-traversal trigger, the record instead adds observed source and target occurrence IDs and the native observer edge ID; a unique native control/interrupt edge is restored, not an action event. Capture is explicit so an older view cannot silently erase a
newer interrupt declaration during an export. For deliberate deletion, capture the
current authoritative linked data view again after removing the native interrupt.

Try `InterruptLibrary.json`: import the entire portable library, open `Run` as
an Activity projection, check that the middle of three equally named actions
triggers the exit from the protected region, then export the IUT and open in a
new project. Run `tests/activity/libraryInterruptExchange.test.js` and
`tests/shared/libraryNativeConstraints.test.ts` for automated checks. This is
model-level native projection/persistence evidence; browser interaction still
requires a working Chromium or Chrome installation.
