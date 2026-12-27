# Assignment 4 · Group C · Cross-workspace occurrence navigation

## Baseline and scope

Publication baseline for `review/group-c-occurrence-navigation` is official main `bb475c8ed624e5c9bb51b97a116d937ecb73ad61` (PR #59). This includes PRs #51, #56, #57 and #58. The navigation work originally started from PR #58's head `b85e8a3941063728e285687cde5745c33dac23d0`. After that PR merged, the branch fast-forwarded to official main. No merge commit was needed.

Three Activity paths overlapped with upstream. The tracked navigation patch had the same stable Git patch ID before and after restoration. The normal Activity save path still flushes form edits. Only the occurrence inspector requests a non-flushing snapshot. The upstream parser, transition analysis, Activity handlers and library import corrections remain in the baseline.

Existing features inspected included LibraryManager's Used by record lookup and occurrenceImpact addresses, interactionMigration.locateSite for editor-to-library resolution, IOD shared-process navigation, SD frame navigation, structure-provider diagram links and the named-view store. None provided a manager-to-occurrence route across the current project. The new lookup uses the established project, workspace and library contracts. It does not introduce a second persisted library or a new project file format.

## Using the feature

1. Open a project containing linked diagram elements. Expand Shared Libraries, choose the collection, select a record and click **Find occurrences**. Save or discard is unnecessary. Search uses committed library identities and the current native drawings, independently of the record JSON draft.
2. Choose the result by workspace, location, occurrence ID and element ID. Current includes mounted but inactive tabs. Named and parked results identify their saved locations separately. A named view and a parked location may legitimately point to the same immutable revision.
3. The diagram opens in a **read-only occurrence viewer**. The matching native SVG element is focused, outlined and centered. A process result shows the saved expression with its exact token marked. The viewer does not change the active editable tab or the editor's own selection. This avoids restoring an older revision over current work.
4. Click **Return to Library Manager**. The original manager, filter, record, drafts and workspace remain mounted. Repeat Find occurrences after editing. Each Open action checks the current index again. Invalid or stale results cannot silently redirect by label.

Quick PA demonstration: preview the Station example and commit its import. Select usage U1, then Find occurrences. S1 and S3 select different spans of the two identical i1 calls in P2. To inspect a live IOD, save a new process Verify and a caller containing `ref Verify >> ref Verify`, generate IOD, then find occurrences of Verify. Compare the two independent reference IDs with the two highlighted nodes.

## Code and safety

- `src/shared/libraries/occurrences.ts` builds an in-memory reverse index on demand. It resolves an IUT entry by site and usage, includes linked interaction, condition and available property, role, process or operation IDs, and checks explicit document/element constraints. PA references use process ID, occurrence ID and source span. Named and parked drawings are materialized through the existing named-view store. Searches do not enumerate unrelated files, browser registries or other projects.
- `src/App.tsx` supplies current snapshots and the session. `src/ui/LibraryManager.tsx` exposes the search while preserving the original manager commands and draft state. Its existing project/session key resets search state after confirmed project replacement.
- `public/activity-lib/editor.js`, `src/activity/loadActivityEngine.ts` and `src/ui/ActivityWorkspace.tsx` allow inspection without flushing the Activity property form. Normal save still flushes it. In-progress inspector text is not treated as committed identity data.
- `src/ui/OccurrenceBrowser.tsx`, `src/main.tsx` and `src/ui/OccurrenceDrawing.tsx` isolate the native rendering in a temporary same-origin frame. The selected snapshot is passed through that frame in memory. No model data is put in URLs or browser storage by the navigation code. The viewer freezes the rendered SVG before centering it so asynchronous editor fitting cannot move the focus. It does not save, replace a diagram, create a named view, reassign a dependency or execute a history command.
- Missing links, conflicting foreign bindings, ambiguous addresses, duplicate element IDs, stale PA offsets and non-unique rendered matches fail closed. A legacy SD/SMD address requires a unique recorded diagram ID and element ID. A direct site binding takes precedence over the legacy address. Read failures are reported per workspace. PA text or visual labels alone never resolve a target.

## Acceptance matrix

| Route | Evidence | Limits |
|---|---|---|
| Process definitions and PA operands | Automated tests for S1/S3 and PR1. Browser opens a repeated Verify token. | Saved definitions only. Unsaved PA text is retained independently. |
| IOD | Browser opens both Interaction Use nodes with the same label and distinct reference IDs. Duplicate IDs blocked in unit test. | Project-linked uses only. Inline SD and label-only uses are outside the index. |
| Sequence | Browser checks two messages using the same interaction, different site/element IDs, current, saved named and parked locations. The latter two open a site removed from the current revision. | Top-level messages. Official owner-bound reference-frame lookup has model coverage only. Arbitrary nested SD paths and local labels are unsupported. |
| Activity | Browser opens a linked action in an inactive workspace. Model test rejects a foreign binding. | Explicit site or native library binding required. Process call nodes with target and reference IDs are indexed. Legacy ID-less nodes and collapsed or unrendered inner projections cannot be located reliably. |
| State Machine | Browser opens a transition by a migrated model/edge address. Unit test verifies an explicit site over ambiguous legacy addresses. | Top-level serialized edges. Hidden or redirected elements without the exact SVG identity are not selected. |
| Structure | Direct operation/property/role links can lead to behavioral occurrences. Existing structural editor synchronization is preserved. | No direct BDD/IBD box, compartment, port or connector navigation. The structural projections lack the same occurrence address contract. |

Only SD named and parked navigation was browser-verified. The other version-2 drawing kinds share the materialization path. Unreferenced old revisions, closed documents lacking a saved location and files outside the open project are excluded. This is inspection, not in-place editing. Dependency reassignment and global undo/redo remain separate tasks.

## Regression results

- `npm test -- --configLoader runner --maxWorkers=2 --minWorkers=1 --reporter=dot` passed 2,572 tests in 202 files in 164.87 seconds. The six new cases in `tests/shared/libraryOccurrences.test.ts` cover occurrence and record identity, ambiguous matches, PA spans, cross-library and cross-process protection, saved revision handling and project separation.
- `node --test "tests/**/*.test.mjs"` passed all eight supplementary entries.
- `npm run build -- --configLoader runner` passed TypeScript checking and Vite production bundling with 603 modules. Vite warned about minified chunks above 500 kB.
- 18 selected production Chrome runs passed on bb475c8 with the navigation changes. This is a targeted browser suite. Under tests/browser the scripts and options were `library-occurrences.mjs`, `a2-transition-analysis.mjs`, `activity-phase6.cjs --phase7`, `library-import.mjs`, `iod-process-library.mjs`, `process-identity.mjs`, `process-workspace.mjs`, `member1-pr48.mjs`, `member2_interactions.py`, `member3_structure.py`, `activity-library-drafts.cjs`, `activity-phase6.cjs --startup`, `activity-phase6.cjs --references`, `task6-project.mjs`, `sequence-navigation.mjs`, `assignment2-de-navigation.mjs`, `project-startup.mjs`, `iod.mjs`.
- The new browser test was also rerun after adding focus, exact second PA span, manager filter, active tab and simultaneous draft assertions. It passed. The test creates a real IOD, seeds behavioral bindings in a downloaded project, opens it in Chrome and checks both native element IDs and centered keyboard focus. The named-view scenario creates a saved view, constructs a separate current revision without the selected binding, and verifies the saved and parked results without altering the active revision. It also checks duplicate and missing sites, replacement with reused IDs and saved geometry.
- To repeat the browser workflow, build and serve the production bundle locally. With Chrome and playwright-core available, run `node tests/browser/library-occurrences.mjs http://127.0.0.1:4173` against the preview URL. No account, repository write or remote project is needed.
- Git whitespace checks passed. Local evaluation material and previous reports are outside the navigation change.
