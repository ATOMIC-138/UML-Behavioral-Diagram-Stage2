# Assignment 4 · Group C library import corrections

## Scope and baseline

Official main was fetched from ATOMIC-138/UML-Behavioral-Diagram-Stage2. The new local branch `review/group-c-library-import` starts at `77a5152fa197fcfd09896bb23fb9de6ac6f95be3` (merged PR #51). The previous integration branch and local audit materials were preserved. This change extends the existing shared exchange and manager. No application dependency or project format version changed.

## Reproduction and outcome

The three findings in Assignment4-GroupC-Audit.md reproduced on this baseline using examples/group-c-libraries/LibraryExample.json (StationLab). The model probes ran before editing.

| Case | Original observation | Corrected behavior |
|---|---|---|
| C1.propertyId = I1 | libraryIssues returned an empty list even though I1 is an interaction. | A condition property must resolve to a structural property feature. Invalid updates fail before publication. The earlier saved model remains intact. |
| Incoming process X called Main in the global scope | previewImport returned new. The final validation rejected the duplicate. | Preview reports a conflict with P1, identifies the scope and offers a unique name or cancellation. A sales-scoped Main and lowercase main remain distinct. |
| Same StationLab data with a different libraryId | All 14 records were identical with no way to tell their sources apart. | Content can still be identical. Preview distinguishes a new source from a linked source. Two source pairs can point to one local record and remain separately visible after reopen. |

## Implementation and compatibility

- `src/shared/libraries/model.ts` validates condition property links in libraryIssues. Accepted property kinds are part, reference, value and property. An explicit recordFamily must be features. Legacy records may omit that field. Missing IDs retain the unresolved-target error. Null or absent property links are optional.
- Preview compares exact case-sensitive (scope, name) pairs against live definitions and the incoming batch. An ID collision retains the existing keep/update/copy workflow where valid. A name collision alone cannot overwrite or bind to the existing homonym. Choosing a unique name preserves the free incoming ID. The importer reserves names, generates a _copy suffix and adjusts bound tokens, offsets and affected IUT sites by target ID. An inconsistent source span aborts the operation.
- Optional `sharedLibraries.exchange.importSources` stores libraryId, recordId and localId, with rename and occurrence mappings where needed. The source key is the pair (libraryId, recordId). The destination project's own mapping governs subsequent imports. A portable file cannot dictate the project's local ID mapping. The importer records accepted new, identical, updated or copied records on a cloned exchange. Keep leaves the previous mapping intact. Cancel and failed validation publish nothing.
- A repeated import of a copied record follows its mapped local ID and occurrence IDs. An unchanged shared caller retains its original binding. An explicit update to a shared local record affects all links to it. Choose a copy when the sources should diverge. Selected exports filter provenance to included records and occurrences.
- `src/ui/LibraryManager.tsx` displays source identity, per-record imported origins, conflicts and permissible decisions. The existing Save Project path serializes the optional exchange metadata. No separate browser registry is used.

## Manual verification

1. Open File (Smart) with the StationLab example and commit the preview. Save Project as a baseline.
2. Change C1.propertyId to I1 in a separate copy of the file. Preview, choose Update for C1 and commit. Confirm the structural property error. Cancel and compare sharedLibraries with the baseline. The property remains enabled.
3. Change only the original file's libraryId to second. Preview and cancel. Save again and check that no source was added. Repeat and commit. Save, reload and open the downloaded project. Select Enabled under Condition. Both StationLab and second should identify C1, with one local C1. A repeat import reports the linked ID and leaves the saved shared libraries unchanged.
4. In a new version-1 bundle include global X named Main, sales Y named Main and Z named Caller with expression `ref Main` targeting X (occurrence call, start 4, end 8). Leave the other collections empty. X conflicts with P1 and Y is new. Cancel once, then repeat and select Import with unique name. Verify P1 remains Main, X becomes Main_copy and Z retains call targeting X with end 13. Reopen and import again. No new conflict or duplicate is expected.

## Verification

| Final check | Result |
|---|---|
| `npm test -- --configLoader runner --maxWorkers=2 --minWorkers=1 --reporter=dot` | 2,346 passed across 189 files in 115.76 seconds |
| `node --test "tests/**/*.test.mjs"` | 8 of 8 passed |
| `npm run typecheck` | Passed |
| `npm run build -- --configLoader runner` | Passed, 593 modules. Vite warned about minified chunks over 500 kB. |
| Headless Chrome against the production build | 7 of 7 selected scripts passed |
| `git diff --check` | Passed |

The five new tests in `tests/shared/libraryImport.test.ts` cover incorrect targets and rollback, scoped and batch collisions, stale offsets, selected export, independent sources, copied records and stable occurrence IDs on reimport. Development exposed a repeat-import conflict caused by applying a dependency copy to an unchanged shared caller. The exact existing caller now retains its links. All prior assertions were retained.

The new `tests/browser/library-import.mjs` used actual file uploads, project downloads, page reloads and import controls. It compared saved sharedLibraries after rejection and cancellation, checked both visible origins after reopening, and verified stable IDs and reference spans after the name conflict. To repeat, serve the production build with Vite preview and run `node tests/browser/library-import.mjs http://127.0.0.1:4173` with Chrome and playwright-core available. Existing browser regressions under tests/browser also passed for activity-library-drafts.cjs, member2_interactions.py, member3_structure.py, process-identity.mjs, member1-pr48.mjs and task6-project.mjs.

## Boundaries

Older projects without provenance remain readable. Their historical source IDs cannot be inferred, so the next accepted import records the source. This is direct import tracking, not a complete chain of custody through third-party exports. Existing malformed records are not rewritten on project open. Correct invalid links before committing further validated edits. The changes do not implement general reassignment, unopened-view navigation or global undo. The audit, private assignment, evaluation files, generated build and local evidence are outside this change.
