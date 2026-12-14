# Task 3 — Group A merged contribution

Baseline: `3053a529b8528181f4aa581592637b3978c912d0` (`AFI-Hierarchy-Consolidation-main.zip`). Source contribution: previously delivered Group A hierarchical Sequence integration for Stage 2. Only the supplied snapshot was inspected; remote personal branches were not available. The nine-person work allocation is in `WORK-ASSIGNMENTS.md`. Since the user's personal A1/A2/A3 designation is unknown, this delivery includes all three Group A roles in a single reviewable patch. Confirm scope with A/F/I teammates before merging to `task3/integration`. No remote pushes were made.

## Consolidation design

Select SMD/F1's typed indexed forest as the foundation rather than adding a fourth hierarchy engine. Absorb AD inclusive membership normalization and SD explicit AST parent/occurrence handling. General normalization, queries, mutations, structure checks, diagnostics, navigation and expansion now use existing shared APIs. Preserve SMD state/region/transition semantics, AD entry/control/object-flow/fork-join semantics, SD operator/operand/message/reference semantics and each renderer. I1 native AD write-back and I2 semantic checks remain; the only cross-owner changes replace temporary membership projections and the duplicate diagnostics constructor with the common A1/A2 services. F2 and F3 implementations are retained. No changes to package dependencies, unified App shell, SMD renderer or Activity classic scripts; no iframe. The project keeps the existing React/Vite build workflow, not the standalone `file://` variant.

| Professor Task 3 requirement | Evidence / status |
|---|---|
| Compare all three implementations and select strongest | A1/A2/A3 implementation reports; F1 query architecture foundation |
| Hierarchical membership and containment | A1 normalization; F1 indexing; I1 mutation; AD seams and SD renderer/layout consumers |
| Nested structures | Explicit parent/null, strict legacy inference, shared cycle/ambiguity rejection, native operand membership |
| Expansion/collapse | F3 SMD expansion retained; SD mode resolution calls F3, preserves five modes; AD has no native collapse stack, I3 visibility still pending |
| Navigation | A3 shared NavigationApi and SD view consumer; SMD existing proxy/focus retained; AD I3 view not yet implemented |
| Preserve editing capabilities and diagram-specific rules | Native SD clone/validate/emit, I1 ungroup, operand and lifeline validation; F2 SMD and I2 AD rules kept |
| Remove redundant general algorithms | SD renderer ancestry and layout nesting use one index; AD temporary inclusive membership projections removed; common diagnostics |
| Integrate all three editors | SMD and AD use common indexing/membership/validation infrastructure; SD joins these. Final common visibility/bridge is not complete in supplied AFI baseline. |
| Test existing functionality | 33 focused cases pass under Node compatibility runner; all 7 original preset geometries unchanged; in-memory Chromium tests pass. Full Vite/Vitest/React acceptance pending. |

## Testing and limitations

- Full npm installation was unavailable: offline cache lacked `yallist-3.1.1.tgz`, online attempt timed out. Therefore full project `npm run typecheck`, Vitest, Vite build and full React browser verification are **not claimed**.
- 17 new A1/A2/A3 cases and 16 ported SD navigation tests were executed with Node 22's native runner using a small loader (transpiles TypeScript with the installed compiler; maps `vitest` test registration to `node:test`). These tests use ordinary assertions and no Vitest mocks. Focused TypeScript checks of new modules/tests passed with a test registration shim, not full typecheck.
- In-memory Chromium rendered actual editor modules and exercised frame menu/display modes, wheel, key depth/zoom, drag panning, child launch callback, shared locate/back and invalid edit rejection. It did not run the full React shell, real popup or reload persistence. `tests/browser/sequence-navigation.mjs` includes full application acceptance and is pending on a machine with installed dependencies.
- All seven old SD preset geometry projections (lifeline/message positions, fragment/reference boxes and dividers) matched the baseline. Legacy malformed imported hierarchies can still be opened as flat views with diagnostics; invalid semantic edits are rejected until repaired. SD recursive behavioral refs are not containment cycles. Generic SD transactions without operand allocation are rejected explicitly; existing native editing is supported.
- I3 `view/visibility.ts`, `adapters/activity/view.ts`, `adapters/activity/bridge.ts` are still incomplete in the snapshot. Shared visibility and final three-editor navigation adoption must be coordinated with I3, not declared done. A/F/I personal branches may contain later work not included in this ZIP. Check their current commits before applying.

## Apply and verify

1. Clone `https://github.com/yyyunx/AFI-Hierarchy-Consolidation.git`, fetch and inspect current branch. Obtain group approval for combined A contribution. Use a separate branch from `origin/main` or `origin/task3/integration` as agreed (do not overwrite `task3/a1`, `task3/a2`, `task3/a3`).
2. With clean working tree run `git apply --check <path-to-afi_group_a_merge.patch>` then `git apply <path-to-patch>`. If check fails, stop, fetch and reconcile newer owner changes. File overlay is an alternative only against the exact baseline; do not apply both.
3. `npm ci`, `npm run typecheck`, `npm test -- tests/shared/hierarchy tests/sequence`, `npm test`, `npm run build`, `npm run dev`. Review actual test counts before submitting.
4. Open Sequence tab, choose preset 8 Hierarchical Order Navigation, Fit to View. Right-click frame border and use collapse/expand/fade/hide/compact; locate nested `order-par`, Backspace twice; check invalid loop conversion of `order-alt` retains model; Ctrl+Plus/Minus, wheel, drag empty canvas; 1–3 depth; open Payment child, toggle context, save/reload and Smart Open JSON. Verify existing seven presets/Pretty imports and native edit behavior.
5. Open SMD: create/modify/ungroup nested composite/orthogonal regions, collapse/expand, Undo/Redo and PA; open AD: create/modify/remove nested subactivity, verify entry, fork/join, boundary control/object flows, rollback, JSON and SVG/PNG; smoke-test BDD and conversion. Coordinate with I3 for visibility/bridge tests.
6. Optional full browser test: after build, `npm install --no-save --package-lock=false playwright-core`, then `node tests/browser/sequence-navigation.mjs` (uses installed Edge by default). Existing AFI scripts remain available.
7. Review `git status`, `git diff`, `git diff --stat`; stage only intended files, commit and push agreed contribution branch. Open PR to team-approved integration branch or ask maintainer to merge. Do not force-push or push directly to main. If 403, ask team for write access or use authorized fork workflow.

See `A1-IMPLEMENTATION.md`, `A2-IMPLEMENTATION.md`, `A3-IMPLEMENTATION.md`, `GROUP-A-VERIFICATION.txt` and `GROUP-A-FILE-MANIFEST.md`.
