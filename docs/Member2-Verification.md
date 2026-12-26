# Group C • Member 2 implementation and verification notes

26 December 2026 · Supplied main snapshot `f7482794675e74b4a7e66f0075aa26c14a69910b`

**18 of 20 scenarios passed within their stated test scope. Two are partial.** The remaining work concerns broader legacy coverage and joint history across workspaces. The local patch depends on the December 26 baseline with PR 38. It includes no separate copy of Member 3’s corrections.

## Use the patch

The ZIP contains the runnable source under `project/`, a baseline-relative `member2.patch` and a separate `evidence/` folder. Use either the source tree or the patch. In a clean checkout of the supplied main revision, point Git at the extracted patch.

```sh
git apply --check /path/to/member2.patch
git apply /path/to/member2.patch
npm ci
npm test -- --maxWorkers=3
npm run build
npm run preview -- --host 127.0.0.1 --port 5173 --strictPort
```

With Python Playwright installed, run in a second terminal from the project root. Set CHROMIUM_PATH to the local Chromium executable. The browser tests use a fresh browser context and temporary downloads.

```sh
export CHROMIUM_PATH=/path/to/chromium
python tests/browser/member2_interactions.py
python tests/browser/member3_structure.py
python tests/afo/group-f/interaction/browser_acceptance.py --url http://127.0.0.1:5173 --chromium "$CHROMIUM_PATH" --output /tmp/sequence-check
export GHIP_ACTIVITY_URL=http://127.0.0.1:5173/ CHROME_PATH="$CHROMIUM_PATH"
node tests/browser/activity-semantic-integration.cjs --action-parameters
node tests/browser/activity-semantic-integration.cjs --phase4
```

## Editing and reviewing a use

1. Open **Edit Interaction** on a transition. Enter its behavior, triggers, guard and code. Choose **Save to Shared Library**.
2. Open an ordinary SD message or AD action. Choose the saved interaction and select a condition or supply a local guard. Save to the shared library. The behavior ID is shared and each diagram element retains its own site.
3. To change one use, leave the shared-update boxes unchecked. To change a reusable definition or condition, select the relevant checkbox and review the affected uses before confirming. Select the new interaction option to fork the behavior. PA-managed SD messages retain their existing use and definition controls.
4. In **Shared Libraries**, select **Interaction Usage Table**, choose a usage and occurrence, then set the condition and pre/post code. Choose **Edit this use**. For the Station example, change S3 of i1 and inspect Acquire. S1 still uses C1 and S2 still has its original retry wrapper.
5. Use **Save Project** to retain the exchange. On a migrated project, filter the IUT by `legacyConflict` to inspect preserved differences. Review the original and effective data before resolving conflicting records.

## Defects and implementation

The first 11 focused tests failed on the supplied baseline. The log captures the original failures. The final file contains 19 cases, including both orders of the split. The assertion for splitting S1 accounts for the necessary offset shift of S2 while checking its identity, text and bindings. Migration and deletion were also traced through the original project-open and manager code. Those two paths did not have separate pre-patch browser runs.

| Change | Implementation and evidence |
|---|---|
| M2-FIX-01 | SD message saves persist siteId separately from shared definitions. AD keeps a node-local link. SMD keeps the link in the selected edge’s behavior attributes and prevents it from propagating to siblings. The original AD pair both resolved as S2 and the SMD pair both received the new guard. |
| M2-FIX-02 | Reused splitUsage. A new unique token starts at ordinal zero. Later occurrences of the old token decrement their ordinal as their source anchors shift. Both S1 and S3 splits originally failed AD binding at S3. Both now rebind all three sites. |
| M2-FIX-03 | Reused the existing typed-event formatter and nested argument splitter. The exchange retains typed call, signal, after, at, when and completion records, including unchanged parameters and references. New recognized syntax receives typed fields and retains spelling. Unrecognized text stays editable. No guard evaluation or wrapper execution was added. |
| M2-FIX-04 | Moved receiver roles, actual arguments, result destinations and endpoints into site bindings. Explicit null endpoints survive. Binding-only edits keep the usage ID. Shared behavior and condition updates require an explicit choice in the generic editor. Native semantic AD edits use the existing action transaction. |
| M2-FIX-05 | Replaced trimming in the wrapper draft path. Multiline pre/post controls preserve code. Absent code maps to a null wrapper. Browser download and reopen checked spaces and line feeds. |
| M2-FIX-06 | Editors supply element IDs separately from labels. The exchange records uppercase diagram families and available diagram IDs. The AD bridge accepts old lowercase labels and scopes PA projection to the selected process. |
| M2-FIX-07 | Project opening without an exchange now migrates the three behavioral snapshots alongside the existing process registry. Native snapshots remain intact. Existing semantic AD values take precedence over stale import context. Conflicting labels, guards or behavior can be reviewed on the migrated site. Existing exchanges remain authoritative. |
| M2-FIX-08 | Added occurrenceImpact and removedSites, site details in the manager, update confirmation, and removal checks on manager saves, imports and deletion. These checks cover recorded IUT sites. Member 4 owns application-wide navigation, reassignment and history. |
| M2-FIX-09 | Republishing keeps site anchors, scope, unknown metadata and usage identity. Export walks headers and selected sites separately, follows explicit occurrence dependencies, and filters unrelated sites from process exports. |

## Acceptance matrix

**Completed** means the specified case passed at the evidence level listed. **Partial** identifies the tested part and outstanding coverage. No scenario is wholly untested. An adapter test does not establish every browser path.

| ID | Status | Evidence |
|---|---|---|
| 01 | Completed | Chromium published SMD behavior and reused it on AD. The saved project held one definition, two uses and a distinct AD guard. |
| 02 | Completed | SD reuse and a second guard edit survived reopening. The original SMD usage remained equal. |
| 03 | Completed | Chromium split S3, preserved S1 and S2 and verified the new final token. |
| 04 | Completed | Direct bindLibrary tests rebound S1, S2 and S3 after splitting either repeated token. The Phase 4 browser suite separately exercised Station. |
| 05 | Completed | Role rebinding tests checked left and right independently, including preservation of the other site. |
| 06 | Completed | Separate argument lists, null caller, result clearing and stable process anchors passed in the model. Native SD and AD parameter editing also passed. |
| 07 | Completed | Six typed trigger kinds survived a guard-only edit and JSON round trip. Browser publication checked nested call parameters. |
| 08 | Completed | Empty triggers and explicit completion remained distinct. |
| 09 | Completed | Nested calls, quoted commas and comparison expressions remained intact. |
| 10 | Completed | S3 received a distinct wrapper. S1 stayed null and S2 kept logRetry(). |
| 11 | Completed | Draft conversion checked both wrapper fields. Browser save and reopen checked exact multiline pre-code. |
| 12 | Completed | Two linked AD nodes retained separate site IDs in the adapter test. A Chromium test checked a linked action after reopening. |
| 13 | Completed | Two linked SMD edges retained separate guards and identities in the adapter. Chromium checked publication from a selected edge. |
| 14 | Completed | An ordinary SD message retained its site and local guard through project reopening and another edit. |
| 15 | Partial | Tested SD, AD shorthand, old augmented SMD records, typed triggers and conflict preservation. Automatic migration covers active project snapshots without an exchange. Mixed projects with a partial exchange, historical revisions, ambiguous unstructured labels and standalone-file auto-migration remain unverified. |
| 16 | Completed | Repeating migration on the same snapshots produced equal records. Browser reopening a migrated project preserved the usage array. |
| 17 | Completed | The manager displayed affected sites and blocked deletion of U1 while linked. Existing reference checks protect used definitions. Application-wide reassignment remains with Member 4. |
| 18 | Completed | Process export omitted unrelated S4 and included it when C1 explicitly referenced S4. The resulting dependency check was clean. |
| 19 | Completed | All eight operation-link tests and Member 3’s browser script passed, including rename, undo, redo, stale names and reopening. The structural service and tests were left unchanged. |
| 20 | Partial | Project save and reopen, existing native AD undo and redo, structural history and layout checks passed. A single undo transaction spanning exchange records and all open and unopened diagrams remains unverified. |

## Verification environment and evidence

Node 24.24.0, npm 11.21.3, Vitest 3.2.7, Vite 6.4.6, Chromium 158.0.8127.0. A clean lockfile installation was used. The sandbox system Chromium launcher lacked its binary, so a temporary Chromium and Playwright installation was used outside the repository. No dependency or lockfile changes were required.

- **Vitest** passed 1,956 tests in 164 files, including 19 Member 2 regression cases. All eight additional test.mjs scripts exited successfully.
- **Production** passed TypeScript checking and bundling. Vite warned that the main bundle exceeded 500 kB after minification.
- **Browser** passed 14 selected script invocations. The five Member 2 checkpoints, Member 3 structural regression, native Sequence interactions, Activity action parameters and Phase 4, SMD records, nine State Machine acceptance flows, label classification, project round trip, conversion previews and four structural browser scripts are recorded separately. The four structural scripts include the 52-case GUI feature matrix. This was a targeted browser selection.
- **Harness** used the test scripts’ executable settings where available. Temporary copies of task6-project, rs-conversion, smd-label-classification and the four structural scripts selected the sandbox Chromium binary. The CDP Activity runner used a temporary launcher with background throttling disabled. Assertions were retained. During investigation the Activity parameter check exposed stale behavior after reopening. Migration was corrected and the original assertion passed on rerun.

See the ZIP’s evidence folder for command outputs, the baseline failures, changed paths and patch validation. The sandbox paths in the logs are temporary.

## Member 4 integration boundary

Use occurrenceImpact for the usage ID, site ID, process token and available diagram address. The manager checks for disappearing linked sites through removedSites. For a replacement, resolve compatible targets before removing a link and keep the original site ID. Include the exchange and affected snapshots in one undo transaction. Verify cancellation and reopening with parked views. No navigation controller, reassignment dialog or global undo stack was added here. These are coordination notes for the group. No external handoff was sent.

The generic editor resolves shared values when opened. Immediate redraw of every cached canvas after a manager edit, automatic repair of orphaned sites in older projects and every vendor-specific trigger spelling have not been established. The separate Sequence generator limitation for references inside operands remains outside Member 2’s patch.
