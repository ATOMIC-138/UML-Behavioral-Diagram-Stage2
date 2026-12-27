# Group C · Member 1 final integration and acceptance review

## Executive summary

**Both Member 1 identity defects have been corrected.** The PA editor retains the identity of a picked definition through editing, selective rename and reopening. Migrated conflicts require an explicit decision. These corrections build on the tested Phase 1 and 2 workflows. Context-only conversion remains a separate converter issue.

This review covers the integrated Phase 1 and 2 work and subsequent identity corrections on `review/group-c-process-library`. Evidence sources are TaskLibraries--C.docx §§2–4 and the integration, migration and acceptance sections, UML-Software-Review-Dec26.html, Member-1-audit.md, Member-1-phase1.md and Member-1-phase2.md. The assignment specifies group responsibilities. Individual boundaries here follow the supplied Member 1 role and the original implementation.

## Upstream and integration

| Revision | Full commit |
|---|---|
| Original Member 1, member1/feature/process-library | `ec50ac2398d7b9afa48614fe4377df3633765f04` |
| Common ancestor with original work | `c4dd535f3022973e0b1056a28a6bf4e908298204` |
| Pre-PR baseline | `2ac9c6d1d7dd888ba91a813e2bac41e21ab42944` |
| First parent, review/group-c-process-library and safety/member1-d8eccfa | `d8eccfa3a235e4092e923ea6a557b278d77d4e4c` |
| Second parent, upstream main at PR #48 | `1a634e3b02b42ac002055732013c1705fd2b07f5` |
| Local merge on integration/member1-pr48 | `461a5b425dbfab58e7b703f7d51cf6f833d484ee` |

## Integrated acceptance on December 26

Both histories are retained. The local merge passed acceptance. No push or pull request was made.

- App.tsx uses one librarySession for the inspector and manager. The deferred restore installs the validated PA draft and migration results only after successful project restoration. Invalid and cancelled opens preserve both editors. A confirmed replacement resets manager drafts even when IDs repeat.
- LibraryManager.tsx retains the per-record drafts and stale-edit guards from 42b7d4f and routes process saves through saveSharedProcess. Unsaved manager JSON stays local to the editing session. The project persists the PA draft separately.
- ProcessInspector.tsx keeps native Activity generation and uses sharedSync.ts for both checking and generation. Saved owners resolve within their scope. Standalone drafts use the global scope. Incompatible selected or nested IDs are rejected before a homonym can replace them. PA and IOD retain explicit cross-scope bindings. Save a compatible scoped owner before projecting its scoped calls.
- Activity refresh tests first require rejection of silent reassignment and ambiguous deletion, then explicitly authorize fixture changes and run the original refresh assertions. Each rejected edit compares the entire shared payload with only the exact typed draft fields changed. Restoring the inputs also passes the original full equality check.

| Integrated check | Result |
|---|---|
| Vitest with the command below | 2,312 passed in 183 files, 179.88 s |
| Supplementary Node tests | 8 of 8 files passed |
| TypeScript and production build | Passed, 593 modules. Vite warned about chunks above 500 kB. |
| Chrome, Member 1 and project | process-identity.mjs, process-workspace.mjs, iod-process-library.mjs, iod.mjs and task6-project.mjs passed |
| Chrome, upstream | activity-library-drafts.cjs, activity-phase6.cjs (default, --startup, --references and --edit) and member2_interactions.py passed |
| Chrome, combined regression | member1-pr48.mjs passed with simultaneous drafts, rejected scoped generation, invalid and cancelled opens, same-ID replacement and return |
| Git | Cached whitespace check passed. No unmerged paths. Both parent hashes verified. |

To repeat the combined case, open Activity with global and sales definitions named Pay and a separate Ship record. Leave incomplete JSON in Ship. Insert sales Pay into an unsaved PA draft and save the project. Generate AD and verify the scope diagnostic, unchanged drawing and preserved pick. Open a project with duplicate process IDs, then cancel a valid replacement. Both drafts must survive. Accept a replacement with the same IDs and different Ship and PA content. Verify the new content, then reopen the first save and check its PA pick.

### Earlier integration context

The original branch diverged before integration. Its ID binding, guarded edits, migration, draft and graph traversal ideas were adapted to the integrated exchange. Applying its old App, IOD or independent store wholesale would conflict with later work.

| Shared area already in main | Local touchpoints and integration risk |
|---|---|
| J/K IOD integration a14d7a0 | The generator accepts an optional binding callback. The workspace keeps its local SD target, inline editing, geometry and history. Coordinate changes to the node schema, regeneration and undo snapshots. |
| Group C shared records 76ef6fe, manager b7e75cb and App integration ac6378e | Save confirmation and project staging share entry points with interaction migration and operation links. AD also calls saveProcessRecord at src/activity/libraryBindings.ts:180. Verify its handling of ambiguous edits before changing the guard. |
| SMD workspace c356d7a and named views | Project registries now use isolated storage. Standalone imports inspect the model registry. The project browser test now decodes v2 revisions and checks that reopen leaves cleared browser storage empty. The test expectation changed intentionally. |
| Conversion and SD work including f748279 | No edits in src/conversion. Share the reproducer with the converter owner. |

Diff and new-file inspection found no separate library, replacement parser, duplicate IOD generator, layout engine, or implementation of another member's interaction, condition, IUT or structure service. No dependency changes. The cross-editor effects above merit joint review. The new graph-copy command operates inside one project. Existing import conflict copying remains the exchange workflow.

## Assignment and December 26 findings

| Requirement or criticism | Acceptance and evidence |
|---|---|
| Independent definitions, manager creation, PA save and import | Supported through Shared Libraries, ProcessInspector and the existing exchange importer. Group C tests cover atomic import, reuse and copy remapping. A complete preview of proposed links before every PA save was not established. |
| Stable IDs, exact expression, scoped lookup, Insert reference | Passed for the tested scoped and global homonyms. Each inserted token has a draft anchor, occurrence ID and target ID. Renaming one target leaves its homonym unchanged. |
| Each use has a token, span, target, occurrence and local bindings | Saved PA references carry these identity fields. IOD nodes add targetProcessId and referenceId alongside node id, target and arguments. Manual and draft uses get their own IDs. Full typed parameter and lifeline mapping support remains unverified. |
| Generation disabled and Interaction Use only a label | Outdated on fetched main. J/K already enabled generation and local SD targets. The specific lack of project process IDs was justified on main and is corrected locally for tested uses. |
| Open a shared definition, edit once and return | Passed in Chrome from IOD. The dialog resolves the canonical record by ID. Local SD editing remains distinct. Direct PA-token navigation and complete navigation through unopened diagrams remain partial. |
| Rename without identity changes | Passed for saved linked calls, repeated uses and overview labels. Parsed replacements protect similar identifiers and quoted text. Custom labels and layout survive. Conflicting local keys and independently edited drafts need reconciliation. Shared expression edits mark previews outdated. |
| One-use edits and repeated-reference safety | Ambiguous deletion can be cancelled or confirmed with fresh IDs. Unique calls retain IDs. Increasing one call to multiple creates fresh IDs. Regenerate after structural changes. Automatic IUT reassignment and full impact review are unverified. |
| Independent copies, forward calls and cycles | Passed. The copy command allocates the reachable graph once and rewrites calls including back edges. The importer collects definitions before binding. Unresolved copies fail without mutating the library. Interactions and IUT records remain shared. |
| Legacy registry and saved definitions | Passed for original text, provenance, repeat migration, unresolved references and conflict confirmation. Ordinary save and cancelled resolution retain the blocked occurrence and its ID. |
| Drafts, persistence, cancellation and isolation | Passed for one active PA draft including malformed context text, structural tab changes, save/reload, invalid snapshots, cancellation and projects sharing a model ID. No crash recovery, per-record draft archive or general rollback after arbitrary restore callback exceptions. |
| Interaction operands, conditions, source metadata, delete and impact | Group C integration remains partial. Existing sites and offset updates are present. Full PA operand pickers, stable region and operand mapping through regeneration, all-use impact, reassignment before deletion and global undo across unopened views were not demonstrated. Coordinate PA anchors with the IUT, condition and manager owners. |
| IOD layout, history and control flow | Existing Chrome checks passed editing, layout, routing and drawing undo/redo. Drawing undo does not undo a shared library edit. Complete control-flow semantics belong to the IOD team and were not certified. |
| Separately defined references fail conversion | Still justified in all six directions on fetched main and locally. Same-type preview succeeds. |

## Acceptance findings and next actions

### 1. Corrected · same-named processes in different scopes

Previously, picking a scoped Pay wrote only its short name. Re-parsing that text in an unscoped caller could silently select the global Pay. ProcessInspector now labels duplicate entries by scope and ID. Insert reference records the chosen target with a unique occurrence ID and token offsets. processWorkspace persists pending picks separately from the current dropdown choice. process.ts checks the anchor and carries saved IDs forward. The IOD projection uses separate drawing keys when two calls share a name but have different targets. Opening a shared process still resolves the project ID.

**Repeat the check.** In a downloaded project with an exchange, add both records below to the processes array if those names and IDs are unused. Open the file and select Interaction Overview.

    {"id":"global","name":"Pay","expression":"i1 . C","references":[]}
    {"id":"scoped","name":"Pay","scope":"B","expression":"i2 . C","references":[]}

Create Caller with empty source and the two-message context from the manual demonstration below. Insert Pay (B, scoped), add leading whitespace, then change the picker to Pay (global, global) without inserting it. Save Project and reopen. Save Caller to the library. Its first target must be scoped. Insert the global Pay, save again, choose IOD and generate. Open the first shared process, verify i2, rename it PrivatePay and return. The second use must still open i1. Reopen the downloaded project and verify the two original occurrence IDs, target IDs scoped and global, and expression `ref PrivatePay >> ref Pay` after trimming.

### 2. Corrected · explicit resolution of migration conflicts

The original reproduction used saved Foo = ref Bar and Bar = i1 . C, with browser Bar = other . C. An ordinary save used to replace the null target and occurrence ID. processMigration now marks a conflict as blocked. The save path also protects older null bindings. It retains occurrence data through a no-op save, refuses removal of unresolved calls and blocks generation from the unresolved caller. Resolution changes only the confirmed occurrence. The historical report keeps both the conflict evidence and the original source.

**Repeat the check.** Use the fixture in tests/browser/process-identity.mjs. Open the legacy project, choose Foo and save it unchanged. Compare Foo in both project files. Its reference must still have the same ID, a null target and blocked set to true. Reopen, choose Bar under Reference target, click Resolve ref Bar and cancel. Save and compare again. Repeat and confirm the displayed ID. On reopening the target is the chosen Bar ID and the occurrence ID is unchanged. The test also checks that the migration report survives.

**Remaining boundaries.** Explicit selections retain IDs. Plain typed references without anchors still use the caller's scope. Replacing a selected token can require reinsertion. For incompatible same-name references the name-based non-IOD preview rejects mixed targets instead of choosing one silently. The separate AD editor retains its own scope rules. When a repeated edit would make different targets indistinguishable, restore the previous calls or insert them explicitly. Resolve requires a matching named library record. Import or create that record first if missing. Resolution binds an occurrence and does not merge conflicting bodies.

### 3. Converter handoff · Context-only references (pre-PR matrix)

Using fixtures/rs-order-conversion.smd.json and readProcessAlgebra, set the source to `ref Prepare` and add `"definitions":{"Prepare":{"kind":"SD","source":"i1 . C"}}` to its existing context. Use the source editor's kind for each run. Generate in that editor, save and reopen, then use Convert To and Open Converted Diagram for both other targets. The final review repeated the API matrix directly.

| Source | Preview | Failed conversions |
|---|---|---|
| SD | Pass | AD, SMD |
| AD | Pass | SD, SMD |
| SMD | Pass | SD, AD |

All six returned SEMANTIC_UNDEFINED_REFERENCE. All six equation controls with Prepare and System defined together succeeded. Pre-expanding `Process = ref Prepare` via diagramCheckOptions and expandRecordedReferences produced six outputs containing Prepare. Name presence alone cannot prove stable use identity.

In src/conversion/convertDiagram.ts (see the allowSame guard at line 57 after PR #48), cross-conversion passes false for allowSame, which also disables reference expansion. The converter owner should separate context resolution from preview-only fallback, expand only reachable definitions for analysis, retain the original recording and use IDs, protect equation names and keep target diagnostics. Test six directions, nested references, cycles, shadowing, missing targets and round trips. Member 1 supplies scoped records and ID assertions. The merge retains PR #48's Activity preview changes without further converter edits. The six-direction matrix was not rerun after integration.

## Manual demonstration

1. Run `npm run dev -- --configLoader runner` in the repository and open the displayed local URL in a disposable browser profile. Choose **Interaction Overview** and expand **Process Algebra**, then **Model records, definitions and IOD boundaries**. Choose IOD. Start with an empty overview.
2. Enter Verify as Process name, replace the expression with `i1 . C`, paste the context below and click **Save to Process Library**. Choose **New / Save as copy** and explicitly replace the name and expression with Pay and `i2 . C`. Use the same context and save.

    ```json
    {"participants":[{"id":"A","label":"A"},{"id":"B","label":"B"}],"interactions":{"i1":{"from":"A","to":"B","type":"sync","label":"verify()"},"i2":{"from":"B","to":"A","type":"reply","label":"paid"}}}
    ```

3. Choose **New / Save as copy**, name it Main, clear the expression and keep the context. Select Verify, Pay, Verify in turn under **Reference target**, clicking **Insert reference** each time. Confirm `ref Verify >> ref Pay >> ref Verify`. Save Main before clicking **Generate preview**.
4. Collapse the inspector. Select the first Verify, click **Open shared process**, rename it Verified and choose **Save shared process and return**. Open the last use and verify the same ID and name. Click **Return to overview**. Confirm the positions stayed fixed.
5. Click **Save Project**. Check the downloaded JSON. There should be three processes in sharedLibraries.exchange.processes. Main's three references must match the Interaction Use nodes in diagrams["interaction-overview"].nodes by both referenceId versus reference id and targetProcessId. The two Verified uses have distinct occurrence IDs and one target. Reload, use **Open File (Smart)**, confirm replacement and repeat the ID check.
6. Select Main in PA. Remove the first Verified call and save. Cancel the ambiguity prompt. Confirm the edited text remains and the saved calls did not change. Reselect Main to reload the saved expression. Click **Copy independent process graph** and inspect the copied names and references under **Shared Libraries**. Rename a copied child and verify the original Main stays unchanged.
7. Enter an unfinished expression ending in `>> (` and context text `{"unfinished":`. Switch to **Internal Block Diagram**, save the project, reload, reopen and switch back to **State Machine**. Expand PA and verify both unfinished fields. Cancel a different project open and compare another save.
8. For repeatable legacy and isolation demonstrations run `node tests/browser/process-workspace.mjs <local-URL>` with Chrome and playwright-core available. It seeds a model-specific registry and saved definitions, repeats migration, checks conflict and missing-target messages, copies a cycle, tests malformed inputs and opens another project with the same model ID. Inspect **Process migration report** on a conflicting import. Run `node tests/browser/process-identity.mjs <local-URL>` for the two corrected acceptance cases.

## Historical verification before PR #48

| Run | Result |
|---|---|
| Full rerun, `npm test -- --configLoader runner --maxWorkers=2 --minWorkers=1 --reporter=dot` | 2,052 tests passed across 174 files in 177.74 s. Includes four new process identity tests. |
| Supplementary `node --test "tests/**/*.test.mjs"` | 8 of 8 test files passed. |
| `npm run typecheck` and `npm run build -- --configLoader runner` | Passed. Vite transformed 592 modules and warned about minified chunks above 500 kB. |
| New Chrome test on production build, process-identity.mjs | Passed both former blockers. Verified the conflict record before and after save, cancel, explicit resolution and reopen. Verified the exact selected target through a draft edit, picker change, reload, mixed-scope IOD, shared edit and another reload. |
| Existing Chrome regressions on production build | process-workspace.mjs, iod-process-library.mjs, iod.mjs and task6-project.mjs all passed, covering migration, drafts, isolation, layout, undo/redo, export and six-diagram project restore. |
| Prior integration review | Three uses of Verify, Pay, Verify retained matching occurrence and target IDs after rename. Six context-only conversion failures remain assigned separately. No conversion code changed in this correction. |
| Git checks | No staged paths or whitespace errors in tracked changes. Verified the manifest against working-tree paths. |

Both former negative probes now have permanent coverage in tests/shared/processIdentity.test.ts and tests/browser/process-identity.mjs. This report supersedes earlier readiness assessments.

## Integrated file manifest relative to 1a634e3

The 21 paths below came from d8eccfa. The merge reconciled App.tsx, ProcessInspector.tsx and LibraryManager.tsx and added five further differences relative to upstream, for 26 paths total. Verify with `git diff --name-only 1a634e3 HEAD`.

    src/activity/sharedSync.ts
    tests/activity/member1Integration.test.ts
    tests/activity/referenceRefresh.test.js
    tests/browser/activity-phase6.cjs
    tests/browser/member1-pr48.mjs

**Shared code and application**

    src/App.tsx
    src/shared/interactionOverview.ts
    src/shared/iodAlgebra.ts
    src/shared/libraries/iod.ts
    src/shared/libraries/process.ts
    src/shared/libraries/processMigration.ts
    src/shared/libraries/processWorkspace.ts
    src/ui/InteractionOverviewWorkspace.tsx
    src/ui/LibraryManager.tsx
    src/ui/ProcessInspector.tsx
    src/ui/StateMachineWorkspace.tsx
    src/ui/iod.css
    src/ui/saveSharedProcess.ts

**Tests**

    tests/browser/iod-process-library.mjs
    tests/browser/process-identity.mjs
    tests/browser/process-workspace.mjs
    tests/browser/task6-project.mjs
    tests/shared/iodProcessBindings.test.ts
    tests/shared/processIdentity.test.ts
    tests/shared/processMigration.test.ts

**Documentation**

    Member-1-final-report.md

Keep Member-1-audit.md, Member-1-phase1.md and Member-1-phase2.md as local evidence unless milestone reports are requested.

**Exclude** TaskLibraries--C.docx, UML-Software-Review.html, UML-Software-Review-Dec26.html, generated dist, node_modules, temporary probes, browser downloads, caches and credentials. Do not include conversion edits, an old parallel processLibrary directory, or unrelated dependency files. No blanket staging.
