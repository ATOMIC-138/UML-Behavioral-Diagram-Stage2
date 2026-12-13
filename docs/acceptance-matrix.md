# Task 5 acceptance matrix

The assignment defines the graphical editing consolidation scope in Task 5 of `NewAssignmentDueMondayNight.docx`. The source is parsed from the complete `word/document.xml` body.

| # | Requirement | Implementation | Verification / evidence | Status |
| --- | --- | --- | --- | --- |
| 1 | Compare SMD, AD, and SD graphical editing implementations. | [implementation-comparison.md](implementation-comparison.md) | Source review of `useDiagramInteraction.ts`, `SequenceWorkspace.tsx`, `sequence/editor/svgEditor.js`, `ActivityWorkspace.tsx`, and `public/activity-lib/editor.js`. | Complete |
| 2 | Consolidate selection, dragging, zooming, panning, keyboard shortcuts, and property editing where genuinely shared. | `src/editor/graphicalEditingServices.ts`; SMD and AD use normalized shared selection identity; all three use zoom, keyboard, pointer delta, and edit classification; SMD/SD use shared pan/scale helpers. | `tests/editor/graphicalEditingServices.test.ts`; regression suite. | Complete for common selection mechanics; element-specific state, drag policies, and property widgets remain diagram-specific. |
| 3 | Build truly shared Editor Services rather than interfaces hiding three implementations. | Shared executable selection identity, zoom, scale, translation, keyboard registration, pointer delta, and edit classification functions. | Shared service unit tests; imports/adapters in all three editors. | Complete for shared mechanics |
| 4 | Select the strongest capability implementations and incorporate useful alternatives. | SMD anchor zoom/window drag; AD keyboard/Inspector; SD scroll-host behavior and UML handles remain per their strengths. | Comparative rationale in `docs/implementation-comparison.md`. | Complete |
| 5 | Modify all three editors to use common services. | SMD hook/geometry and workspace edit classification; SD SVG editor; AD classic editor via `window.umlGraphicalEditing`. | `npm test`: 47 files / 534 tests passed; `npm run build` succeeded. | Complete |
| 6 | Maintain consistent user interaction behavior. | Active-editor keyboard scoping, common anchor zoom operation, and common scale handling. | Shared unit tests plus full automated suite; browser E2E toolchain is unavailable in this environment. | Implemented; browser E2E verification blocked |
| 7 | Preserve diagram-specific renderers and editing rules. | SMD `DiagramCanvas`/UML shapes, SD `sequenceSvgRenderer.js`, AD Activity UML renderer and hierarchy UI unchanged. | `npm test`: 47 files / 534 tests passed; `npm run build` succeeded. | Complete |
| 8 | Distinguish graphical layout changes from behavioral model changes. | Diagram-owned semantic and layout projections passed to shared `classifyEdit` in SMD, SD, and AD; SD/AD process-algebra stale checks only react to semantic edits. | Unit test covers layout, behavior, mixed, unchanged; existing conversion regression tests. | Complete |
| 9 | Preserve integration interface with Task 3 hierarchy management. | Existing SMD hierarchy hook/creation and AD `ActivityHierarchyUI` APIs are not altered. | Existing hierarchy regression tests. | Implemented |

## Baseline and final verification

Baseline: the initial `npm test` could not start because `vitest` was unavailable. After the locked dependency install, all 47 files / 534 tests pass. `npm run build` and TypeScript checking succeed; Vite reports its large-chunk advisory. A browser E2E run could not be performed because this environment has no Edge executable or Playwright package. Existing editor-level regression and integration tests are included in the passing suite.
