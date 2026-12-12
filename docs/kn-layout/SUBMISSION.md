# Consolidation of Automatic Layout Algorithms
**KN Group · Task 2 · UML Behavioral Diagram Studio, Stage 2**  
12 December 2026

## 1. Objective and outcome

The assignment applies the Best-of-Both-Worlds strategy to three independently developed editors: State Machine Diagram (SMD), Activity Diagram (AD), and Sequence Diagram (SD). We compared their existing algorithms, extracted reusable computations into one layout library, and retained diagram-specific constraints. The result uses a single implementation of shared algorithms rather than merely dispatching to three separate legacy engines.

The integrated implementation contains 12 exported functions and a MinHeap class in `src/shared/layout/core.js`, with a TypeScript declaration file. A conservative audit identified at least eight redundant implementations eliminated across the editors. All 536 automated tests, 135 differential checks, 18 browser comparison scenarios (nine per version), and 23 activity hierarchy checks passed in the verification environment. The selected layouts retain their geometry and semantic structure; the work does not claim universal optimality or a general speedup.

## 2. Comparison and selection of algorithms

| Capability | Original SMD | Original AD | Original SD | Consolidation decision |
|---|---|---|---|---|
| Graph layering | Iterative DFS feedback reversal; longest-path DAG ranking | Source-prioritized DFS; DAG ranking; lane balancing | Chronological message axis | Reuse iterative DFS and longest-path DAG ranking for SMD and AD; keep diagram-specific policies and SD chronology. |
| Crossing minimization | Grouped Fenwick inversion count, barycentric sweeps and adjacent swaps | Fenwick counting with fixed-width position encoding; lane-constrained sweeps | Lifeline ordering cost | Adopt grouped Fenwick counting, barycenter and exchange gain; preserve lane restrictions and the SD cost objective. |
| Ordering | Layer vertex order | Heap permutations for candidate lane orders | Exhaustive Heap permutations and local search | Share permutation enumeration between AD and SD while preserving their distinct cost functions. |
| Placement and spacing | Centered layers and node gaps | Lane-centered placement and weighted isotonic regression | Width-aware lifeline gaps and time/label spacing | Share packed spans, centered starts and center distances; retain specialized placement constraints. |
| Edge routing | Obstacle grid and weighted A*; hierarchy-aware ports | Channels, ports and bend-aware orthogonal A* | Ordered messages and self-loops | Share the binary min-heap and geometry checks; retain distinct routing and endpoint policies. |
| Nested containers | Composite states and orthogonal regions | Structured regions and partitions | Nested combined fragments | Reuse rectangle expansion and union without changing containment semantics. |

The common foundation combines the SMD grouped inversion-counting approach (avoiding AD's fixed-width position encoding), the existing iterative graph algorithms, and the reusable permutation and geometry operations from the competing implementations. It is not a wholesale replacement by any one editor.

## 3. Implementation and integration

The common library is the single source of truth. Its entry points include `findFeedbackEdges`, `rankDag`, `countLayerCrossings`, `barycenter`, `adjacentSwapGain`, `visitPermutations`, `packedSpan`, `centeredStarts`, `centerDistance`, `containsInterior`, `expandRect`, `unionRect`, and `MinHeap`.

- SMD calls the shared module from its Sugiyama and edge-routing code. The original cycle-removal entry point re-exports the shared implementation.
- AD calls the same module from its layout engine and PrettyAD layout. The application host provides the module to the existing classic scripts; the test loader also uses this implementation. No duplicate generated bundle is required.
- SD uses the shared ordering enumeration, spacing and rectangle geometry functions. Message chronology, fragment semantics and ordering cost remain specialized.

The shared core does not replace the original semantic models. Composite states and orthogonal regions, swimlanes and forks/joins, lifeline ordering and combined fragments remain editor-specific. The cyclic PrettyAD fallback ignores feedback edges when assigning ranks while preserving the original edge directions. The verification phase also removed a duplicate evaluation of the initial SD permutation, keeping the original order on ties. No new package dependency, lockfile change, parser change, or persistence-format change was introduced.

## 4. Verification

Verification used Node.js 24.22.3, npm 11.19.1, TypeScript 5.9.3, Vite 6.4.6, Vitest 3.2.7, and Chromium 156 on Linux with Playwright. The original baseline is commit `fb863a23c889b526361fe18676b678b5d6852847`.

| Check | Result |
|---|---|
| Dependency installation, type checking, production build | Pass; build has a chunk-size warning |
| Vitest (47 files) | 536 passed, zero failed or skipped; includes seven shared-core tests |
| Differential checks | 135 passed: SMD 40, AD 32, SD 14, PrettyAD 32, expected rejections 4, shared primitives 11, individual routes 2 |
| Browser comparison | Nine scenarios per version, all 18 passed; 18 screenshots |
| Activity hierarchy checks | 23/23 passed |
| Existing browser regressions | Stage 2 four groups, O3 modification and RS conversion passed |
| Boundary cases | Empty graphs, equal-cost permutations and a 20,000-node cyclic graph tested |

The browser checks covered SMD hierarchical states, orthogonal regions, cycles and LR/TB directions; AD swimlanes, forks/joins, branching, loops, nested subactivities and PrettyAD; SD self-messages, chronology and nested fragments. Dragging, relayout, saving and reopening were also checked on selected cases. The shared AD core was confirmed to load in the browser. The candidate and baseline exported geometry and selected semantic fields matched across the browser comparison cases.

## 5. Quantitative results

The table reports representative fixtures. Each timing run used five warm-up rounds and 31 measured calls per engine, alternating order. Values are medians of three run medians, in milliseconds.

| Metric | SMD nested LR | AD order fulfilment | SD sample-raw |
|---|---:|---:|---:|
| Edge crossings | 0 → 0 | 0 → 0 | N/A |
| Node overlaps | 0 → 0 | 0 → 0 | N/A |
| Intersecting SVG text boxes | 0 → 0 | 0 → 0 | 0 → 0 |
| Edge–node intersections | 0 → 0 | 0 → 0 | N/A |
| Area (layout units²) | 462384 → 462384 | 999940 → 999940 | 750440 → 750440 |
| Runtime (ms) | 0.4475 → 0.4643 | 0.4935 → 0.6697 | 0.7510 → 0.7364 |

SD crossing and overlap metrics are not directly comparable because messages intentionally cross lifelines and fragments intentionally contain elements. Its ordering cost remained 24. SMD and AD area values use native metric bounds; SD uses the rendered SVG bounds. These measurements show retained layout quality on the chosen cases, not universal quality or efficiency gains.

Representative screenshots: [SMD before](evidence/smd-before.png) / [after](evidence/smd-after.png); [AD before](evidence/ad-before.png) / [after](evidence/ad-after.png); [SD before](evidence/sd-0-before.png) / [after](evidence/sd-0-after.png). All 18 screenshots are in [evidence/](evidence/).

## 6. Limitations and integration boundary

The AD representative case took 0.1762 ms longer (approximately 35.7%); the small benchmark does not establish performance on large arbitrary graphs. The loan-application example has two pre-existing intersecting SVG text boxes in both versions. Text-box intersection is only a proxy for glyph collisions. The build reports a chunk-size warning and both browser versions have a missing favicon. Verification is limited to the stated environment and selected fixtures.

Hierarchy interfaces and existing membership rules were preserved. The 23 hierarchy checks passed, but direct coordination with Task 3 was not performed; cross-group interface compatibility after future changes remains unverified. This is an outstanding element of the assignment requirement, not a completed coordination activity.

## 7. Reproduction and submission

Repository: https://github.com/Yeargao/UML-Behavioral-Diagram-Stage2  
Submission branch: `kn/layout-consolidation`  
Verification PR: https://github.com/Yeargao/UML-Behavioral-Diagram-Stage2/pull/1 (merged internally)  
Verified code/evidence commit: `c09ed1686dbc55533874767e3bbcfb4866c4dab8`  
Verification head: `67cf032bea3c0ec4248d58d1bf36289f88a0e9a8`  
Internal merge commit: `ce4f72ae9aca5bdfede7e2a7b503ae728b3a71d7` (identical Git tree to verification head)

From a checkout of the submission branch:

```sh
npm ci
npm run typecheck
npm test
npm run build
git worktree add --detach ../kn-baseline fb863a23c889b526361fe18676b678b5d6852847
node scripts/compare_kn_layout.mjs ../kn-baseline --benchmark
```

For browser comparisons, install baseline dependencies, run candidate Vite on port 5173 and baseline on 5174, and run `python scripts/kn_browser.py` with Python Playwright and system Chromium. See [REPORT.md](REPORT.md) for environment details, additional regression commands, and the chronological development and verification log.

## 8. Conclusion

The shared library consolidates genuinely duplicated layout computations while maintaining specialized UML behavior. The tested cases show preserved geometry, semantics and existing editing capabilities. The internal integration is complete and the submission branch is prepared for course delivery. The upstream repository and fork main have not been modified, and no external deployment or submission has been performed.
