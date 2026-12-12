# KN — Task 2 layout consolidation

**Current verification branch** [kn/verify-layout](https://github.com/Yeargao/UML-Behavioral-Diagram-Stage2/tree/kn/verify-layout) · [PR #1](https://github.com/Yeargao/UML-Behavioral-Diagram-Stage2/pull/1) · [Verification log](#kn-verification-log--2026-12-12)

Base: `fb863a23c889b526361fe18676b678b5d6852847` (teacher's Stage 2 ZIP comment matches the fork main). First-round branch: `kn/layout-consolidation`. No cross-team contact requested. Only layout algorithms, loader compatibility, tests and KN documentation are changed. Do not merge main or deploy until integration owner approves.

## Best-of-Both-Worlds comparison

| Aspect | SMD | AD | SD | Shared decision |
|---|---|---|---|---|
| Layering | Iterative DFS feedback reversal, longest-path DAG | DFS prioritizes initial/source nodes, DAG plus lane congestion balancing; PrettyAD separate tree/backup rank | Time-ordered messages, not a DAG layout | Reuse DFS and DAG rank; retain source priority, AD balancing, SMD reversal and PrettyAD ignore-feedback policy; SD not forced into DAG. |
| Crossing minimization | Fenwick count groups shared sources; barycentric sweeps + adjacent swaps | Fenwick with packed integer pair encoding, lane-constrained sweeps, swaps | Lifeline cost with exhaustive / local search | SMD grouped Fenwick count and shared barycenter/swap gain; preserve different sweep constraints. Removes AD's fixed-width 100000 position encoding. |
| Ordering | Layer vertex order | Heap permutations for lane candidates, insertion/adjacent search | Heap permutations and pair swaps | Shared Heap permutation enumeration, distinct objectives and large-input search policies. |
| Placement/spacing | Center layer and space nodes | Center lane groups, weighted isotonic regression, port alignment | Width-aware lifeline gaps, time/label spacing | Shared size-aware packed span, centered starts and center distance; keep AD weighted regression and SD vertical chronology. |
| Routing | Obstacle grid, weighted A*, hierarchy-aware ports and feedback routes | Channels/ports plus bend-aware orthogonal A* | Time-axis messages and self-loops | Shared binary priority heap and interior/rectangle geometry; specialized routing and ports remain separate. |
| Containers | Composite/orthogonal state layout | Structured regions, partitions and fork/join | Nested combined fragments and guard space | Shared rectangle expansion and union; retain semantic containment policies. |

Single source of truth: `src/shared/layout/core.js`, with TypeScript contract `core.d.ts`. The Activity host loads this same ESM implementation before its existing classic scripts; Node test loader injects the same module for CommonJS-style scripts. No generated duplicate bundle, no new dependency. `src/layout/cycleRemoval.ts` is a compatibility re-export, not a second implementation.

## First-round test evidence (historical)

Node 22.16.0, global TypeScript 5.8.3; compare original and consolidated source with `node scripts/compare_kn_layout.mjs /path/to/original/checkout` from project root. It compiles the two SMD layout dependency trees separately, then compares real layout outputs. The baseline must be the commit above; use `git worktree add --detach ../kn-baseline fb863a23c889b526361fe18676b678b5d6852847` on a checkout with original history. Run after `npm ci` or with global `tsc`.

| Checks | Passed | Evidence |
|---|---:|---|
| SMD (10 repository fixtures, LR/TB, optimized/baseline) | 40 | Full result deep equality including geometry/routes, existing hierarchy. |
| AD (4 built-ins, 12 seeded random graphs, two modes) | 32 | Full result equality excluding runtime measurement; all existing geometric metrics identical. |
| SD (5 real raw/Pretty demos + empty/single lifeline, two ordering modes) | 14 | Full result equality, lifeline/message/fragment geometry and semantic fields. |
| AD individual edge routing | 2 | Route result equality. |
| Shared primitives | 11 | Crossing endpoints and position 100000, cycles, permutations, packing and priority queue. |
| PrettyAD | 32 | 30 valid examples identical + 1 DAG backup identical + 1 cyclic backup finite coordinates / original edges. |
| PrettyAD expected invalid examples | 4 | Identical parser rejection/stage. |
| Total | 135 | All passed. |

The comparison script uses a VM to test classic-script loading, not a real browser. Geometry equality proves no change on tested cases; it does not establish universal optimality or runtime improvement. PrettyAD cyclic fallback intentionally ignores DFS feedback edges for rank rather than exploring cyclic paths recursively; original edge directions are preserved. No timing claim; runtime fields are excluded. Full `npm ci`, `npm run typecheck`, `npm test`, `npm run build` and browser E2E are pending because the sandbox cannot resolve external hosts, offline cache is missing packages, and online npm installation failed. Existing tests remain intact; new Vitest tests in `tests/layout/sharedCore.test.ts` still need full Vitest execution. No agents were launched remotely, no deployment performed.

## Original handoff (superseded by verification log below)

| ID | Owner | Status | Scope / acceptance |
|---|---|---|---|
| KN-01 | ChatGPT | Verified | Source audit, algorithm selection, matching baseline. |
| KN-02 | ChatGPT | Implemented and targeted tests passed | Shared core and three editor call sites, PAD fallback. |
| KN-03 | ChatGPT | Verified | 135 checks; reproduce with comparison script. |
| KN-04 | Codex or teammate | Ready, not assigned | On a separate branch from current KN head: npm ci, typecheck/test/build; execute existing browser regression, Auto Layout in all 3 editors including nesting/swimlanes/fragments, save/reopen; capture screenshots and results. Fix only KN-related issues. |
| KN-05 | KN integration owner | Pending | Review git diff; verify remote commit and tests; PR to teacher's main only after approval. |

Codex handoff: fetch fork, inspect `kn/layout-consolidation` HEAD and this report, do not reimplement existing core. Use `kn/verify-layout` branch. Run `npm ci`, `npm run typecheck`, `npm test`, `npm run build`; use existing `tests/browser/` and real browser checks. Check original editor import, auto layout, editing, and reopening. Record actual commands, outputs, screenshots, test failures and commit SHA in this report. Do not modify other groups' parser, hierarchy semantics, persistence or conversion code. Do not alter global dependencies/CI without approval; report unrelated failures separately. Commit and push only KN verification branch, then hand off to integration owner.

## KN verification log — 2026-12-12

The following entries supersede the pending checks above. Fork Yeargao/UML-Behavioral-Diagram-Stage2, branch `kn/verify-layout` created from fetched `kn/layout-consolidation` at `29bbb257c333213c0ba7f2e104c42b962efe39ca`. No prior verification branch or newer KN head found. Only REPORT.md changed in C01–03.

- KN-C01 PASS. Node 24.22.3, npm 11.19.1, TypeScript 5.9.3, Vite 6.4.6, Vitest 3.2.7, system Chromium 156 and preinstalled Playwright. Used `export npm_config_cache=/workspace/.npm-cache` for writable cache and `npm ci` in both checkouts. No dependency edits.
- KN-C02 PASS. `npm run typecheck`, `npm test` (47 files, 534 passed including 5 sharedCore tests, zero failures/skips), `npm run build` (chunk size warning above 500 kB). No regression to repair.
- KN-C03 PASS. Ran the exact detached worktree command above and `node scripts/compare_kn_layout.mjs ../kn-baseline`. Reproduced all seven counts in the table, including four expected rejections. Next run real browser checks and measure layouts.

### KN-C04 — Chromium acceptance

PASS on the handoff build. Started `npm run dev -- --host 127.0.0.1 --port 5173 --strictPort` in candidate, 5174 in baseline. Run `python scripts/kn_browser.py` with Python Playwright and /usr/bin/chromium. Nine cases per checkout, 1600×1000. See [screenshots](evidence/) with before/after suffixes.

- smd = LR nested orthogonal preset, smd-0 = TB cycles/feedback. Exported node, region and transition identities and membership survived Auto Layout.
- ad = order fulfilment (swimlanes and fork/join), loan-application (branch/loop), subactivity-nested (three hierarchy records), pa7 (Auto Layout and PrettyAD structured layout). Checked window.UMLLayoutCore at runtime.
- sd = login/retry, sd-1 = showcase including self-message, sd-0 = default with nested fragments. Checked chronological message IDs, distinct lifeline positions, proper-subset fragment bounds in default and membership. AD and SD drag changed exported x coordinates, then re-layout, Ctrl+S and Smart Open restored semantic fields.
- Existing `node -r /tmp/chrome.cjs tests/browser/stage2-regression.mjs` passed all four groups on production preview including SMD drag, re-layout, storage and SVG. Local preload only redirected playwright-core chromium.launch from msedge to /usr/bin/chromium (set channel undefined and executablePath). `CHROME_PATH=/usr/bin/chromium python scripts/e2e_activity_hierarchy.py http://127.0.0.1:5173/ /tmp/hier` passed 23/23. No page or console errors apart from missing favicon on both versions. Next audit shared algorithms and quantify geometry.

### KN-C05 — audit and correction

PASS. The core has 12 exported functions and one MinHeap class. Counting only unambiguous paired implementations yields at least eight redundant copies consolidated (two implementations replaced by one per family): SMD/AD DFS, DAG longest path, grouped Fenwick inversion count, barycenter, adjacent exchange score and router heap, plus AD/SD Heap permutations and SMD/AD point-in-obstacle checks. Geometry and spacing helpers are additional shared operations, excluded from that conservative count. SMD sugiyama/edgeRouting, AD layout-engine and PAD layout, SD ordering/nesting/layoutEngine call primitives directly. Keep the domain-specific searches and routing policies in the comparison table. No safe reason found to unify their objectives.

In src/sequence/layout/ordering.js the initial ordering was evaluated twice because the shared enumerator visits its input first. Added a tied self-message case in tests/layout/sharedCore.test.ts. `npm test -- tests/layout/sharedCore.test.ts` initially observed 7 reads for 6 permutations. Initialize from the first visit and keep strict improvement for later candidates. Also tested empty ranks and a 20,000-node cycle, cycle rejection and iterative chain ranking. After correction, typecheck and build passed, 47 files / 536 Vitest tests passed (7 sharedCore), 0 failed or skipped. All 135 comparisons and the four production browser groups passed again. Next measure repeated timings and cross-version browser geometry.

### KN-C06 — measured baseline → candidate

PASS. Repeated `node scripts/compare_kn_layout.mjs ../kn-baseline --benchmark` three times on the same machine and versions. scripts/compare_kn_layout.mjs times only engine calls via performance.now(), with matching input/options, alternating order, 5 warm-ups then 31 samples per engine per process. Table reports median of three run medians in ms. Each run also passed the original 135 checks. Use the same candidate metric evaluator for both SMD outputs and likewise for AD.

| Fixture | Crossings | Node overlaps | SVG text pairs intersecting | Edge–node hits | Area (units²) | ms |
|---|---:|---:|---:|---:|---:|---:|
| [SMD nested LR before](evidence/smd-before.png) / [after](evidence/smd-after.png) | 0→0 | 0→0 | 0→0 | 0→0 | 462384→462384 | 0.4475→0.4643 |
| [AD order before](evidence/ad-before.png) / [after](evidence/ad-after.png) | 0→0 | 0→0 | 0→0 | 0→0 | 999940→999940 | 0.4935→0.6697 |
| [SD sample-raw before](evidence/sd-0-before.png) / [after](evidence/sd-0-after.png) | N/A | N/A | 0→0 | N/A | 750440→750440 | 0.7510→0.7364 |

- SMD and AD use native metric bounds. SMD's ten horizontal routes all have level centers and no waypoints. Checked each open span between endpoint borders against leaf node interiors in both exports. AD has 19 nodes, 21 edges, four lanes, zero outside-lane nodes. SD uses rendered SVG getBBox() at 1028 × 730. Messages intentionally intersect lifelines, and fragment containment is intentional. SD ordering cost 24→24 (width 8, message length 8, unwanted lifelines 0). [Login before](evidence/sd-before.png) / [after](evidence/sd-after.png) shows separate loop and alt, while the default tests actual nesting.
- SMD and AD measured slower, particularly AD (+0.1762 ms). SD measured slightly faster. These small samples do not establish general speed changes. No performance threshold or universal optimality assumed. Profile AD mapping allocations on larger inputs before changing the core.
- Re-ran scripts/kn_browser.py after C05, 9/9 scenarios on each build. Compared full Ctrl+S payloads except meta/metadata, visible SVG text counts and positive-area bounding-box intersections after fit. All matched. The [loan](evidence/ad-loan-application-after.png) example has two pre-existing intersections in both versions, [低] with 風險等級? and [是] with 核准? (about 9.08 × 2.65 CSS px each). All other samples measured zero. Text bounds are a proxy for glyph collisions. Canvas geometry equality does not imply perfect legibility. AD UI timing text can differ in screenshots.
- Production o3-modification.mjs and rs-conversion.mjs also passed with the same Chromium preload. Verification covers Chromium on Linux, selected fixtures and semantic fields, not every browser, interaction or arbitrary graph. No changes to serialization, parser, hierarchy rules, CI or dependency files. Next verify delivery to fork.

### KN-C07 — delivery

Verification and evidence complete on `kn/verify-layout`. The SD fix is `23f3d485e9a3c6d22ab844e0066bbd8e3acc99a5`. Tested implementation and evidence tip `c09ed1686dbc55533874767e3bbcfb4866c4dab8` was pushed and matched `git ls-remote origin refs/heads/kn/verify-layout`. This final REPORT.md update is documentation only. Retrieve its exact SHA via that command or [PR #1 commits](https://github.com/Yeargao/UML-Behavioral-Diagram-Stage2/pull/1/commits). Reviewed diff, file list and working tree for unrelated files and credentials. PR #1 targets Yeargao's `kn/layout-consolidation`. Review the timing tradeoff and screenshots before manual integration. No automatic merge, main push, upstream PR or deployment.
