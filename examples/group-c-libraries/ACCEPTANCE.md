# Group C — Assignment 4 acceptance walkthrough

This guide is for the instructor's eight acceptance cases. It distinguishes model-level
regression evidence from browser acceptance. Run `npm ci`, `npm test`, `npm run build`,
and `npm run dev`. Use Smart Open to import `LibraryExample.json`.

| Case | Reproducible steps | Automated evidence |
| --- | --- | --- |
| Editor to library | In an SD message / AD action / SMD transition, open Edit Interaction, set behavior and guard, Save to Shared Library. In a different editor, select the saved interaction with a different condition. Check IUT has the same behavior ID but different usage IDs / conditions. | `tests/shared/groupCLibraries.test.ts`, `tests/shared/member2.test.ts` |
| Library to editor | Preview Station example, commit, open Main and follow reference P2; inspect S3, its C1 and OP1. | `tests/shared/groupCLibraries.test.ts`, `tests/shared/libraryOccurrences.test.ts` |
| Edit one use | Select U1, S3, condition C2; Edit this use. Check S3 stays stable, the equation changes only the last token and S1/S2 keep their bindings. | `tests/shared/groupCLibraries.test.ts`, `tests/shared/libraryNativeConstraints.test.ts` |
| Shared edit | In BDD rename Sensor.read, inspect linked exchange signatures and IBD roles left/right. Undo/redo and save/reopen. Check invariant OP1 and role IDs. | `tests/shared/groupCOperationLinks.test.ts`; does not certify immediate native refresh in every editor |
| Precise reference | Publish two SD messages, add a GeneralOrdering from one's receive to the other's send, scope it, then Capture SD orderings. Export the owner's usage and verify linked occurrence IDs and ends. In PA, insert a distinct operand before two repeated interaction uses with an explicit interrupt target. Verify target stable; ambiguous same-token insertion is rejected. | `tests/shared/libraryNativeConstraints.test.ts`, `tests/shared/libraryExchangeEvidence.test.ts`; native reconstruction of all constraint types is still open |
| Partial exchange | Export Main and then C1 individually; confirm required property dependencies and no unrelated behavior in the C1 bundle. | `tests/shared/groupCLibraries.test.ts`, `tests/shared/libraryImport.test.ts` |
| Conflicts and rollback | Import same file twice; then change a record, cause a name collision and omit a target. Cancel; compare library. Resolve or import as copy, check remapped links. For a migrated conflicting interaction, review and confirm its effective field values. | `tests/shared/libraryImport.test.ts`, `tests/shared/libraryNativeConstraints.test.ts` |
| Persistence | Save/reopen project including draft, unused declaration, local guard and wrapper, geometry. For compatible AD data projections, reassign from Usage manager and undo/redo across live, named and parked views. | `tests/shared/libraryDraftWorkspace.test.ts`, `tests/activity/libraryReassignmentNative.test.js`, `tests/shared/projectDocument.test.ts` |

For the live walkthrough, keep the Station library open while moving between PA/AD,
BDD and IBD, confirming one Sensor definition, two role IDs and stable linked operation.
Use the existing browser acceptance scripts (including `tests/browser/library-import.mjs`,
`library-occurrences.mjs`, `library-draft-persistence.mjs`, and
`activity-library-reassignment.mjs`) on a machine with a working Chromium/Chrome binary.
The current v3 sandbox does not have a working browser binary. This guide is a
reproducible procedure, not evidence that the live walkthrough has already been performed.

## Scope and limitations

C owns shared records, links and editing contracts. Diagram groups own projection,
drawing and layout. Central changes that require rebuilding arbitrary AD semantics
or synchronizing every SD/SMD native snapshot still require owning-editor integration.
GeneralOrdering capture supports current SD message ends only. Conditions referencing
arbitrary native interrupt regions and non-message endpoints are not fully translated.
Legacy conflicts require explicit confirmation in the editor; the native drawing remains
unchanged until commit succeeds. The portable Station example is not a fully configured
saved project. Option ii must be evaluated against the instructor's actual review,
the merged GitHub state, and actual integrated acceptance, not just this guide.

## v4 follow-up

The earlier limitations about compatible SD/SMD shared updates and lack of a
combined demo are narrowed by the v4 implementation. Use
`StationDemo.project.json` rather than constructing the Station workflow from
scratch. The native snapshot tests include `libraryNativeBehavior.test.ts`
and `groupCDemoProject.test.js`, in addition to the v3 and AD tests.
For case 4, the manager now stages a shared name/guard change across all
verified compatible native views. The exact operation-rename history still
belongs to the existing BDD/IBD structure provider. Native redraw of arbitrary
signature/semantic changes and all diagram-specific conversion details is not
certified. The new browser script remains unverified locally.

## v5 follow-up

Case 5 now has native reconstruction in addition to exchange metadata. The SD
Pretty adapter recreates orderings on imported process sites and the manager can
restore a scoped ordering to a matching existing drawing. AD data projection
restores an interruptible region and its existing exit by stable site IDs; use
`InterruptLibrary.json` and the Capture AD interrupts command. The new regression
cases cover equal labels, partial export/import, copy ID remap, native ID rebasing,
missing scope, conflicts, ambiguous exits and a distinct edge-traversal trigger. The owning editors still need to
provide durable identity for arbitrary non-message event ends, generated scopes,
unbound-edge/handler-only interrupt variants and archived constraints. No
browser result or upstream merge is asserted by these model-level tests.
