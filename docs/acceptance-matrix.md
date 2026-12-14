# Task 5 acceptance matrix

The assignment defines the graphical editing consolidation scope in Task 5 of `NewAssignmentDueMondayNight.docx`. The source is parsed from the complete `word/document.xml` body.

| # | Requirement | Implementation | Verification / evidence | Status |
| --- | --- | --- | --- | --- |
| 1 | Compare SMD, AD, and SD graphical editing implementations. | [implementation-comparison.md](implementation-comparison.md) | Source review of `useDiagramInteraction.ts`, `SequenceWorkspace.tsx`, `sequence/editor/svgEditor.js`, `ActivityWorkspace.tsx`, and `public/activity-lib/editor.js`. | Complete |
| 2 | Consolidate selection, dragging, zooming, panning, keyboard shortcuts, and property editing where genuinely shared. | `src/editor/graphicalEditingServices.ts`; SMD and AD use normalized shared selection identity; all three use zoom, keyboard, pointer delta, and edit classification; SD adapts its persisted viewport to shared anchor zoom and translation while keeping 0.05–64 limits. | `tests/editor/graphicalEditingServices.test.ts`; `tests/sequence/hierarchyNavigation.test.js`; `tests/sequence/backgroundPan.test.js`. | Complete for common viewport mechanics; element-specific state, drag policies, and property widgets remain diagram-specific. |
| 3 | Build truly shared Editor Services rather than interfaces hiding three implementations. | Shared executable selection identity, zoom, scale, translation, keyboard registration, pointer delta, and edit classification functions. SD's viewport adapter invokes `zoomViewportAt`, `pointerDelta`, and `translateViewport`. | Shared service tests and SD adapter regression tests. | Complete for shared mechanics |
| 4 | Select the strongest capability implementations and incorporate useful alternatives. | SMD anchor zoom/window drag; AD keyboard/Inspector; SD scroll-host behavior and UML handles remain per their strengths. | Comparative rationale in `docs/implementation-comparison.md`. | Complete |
| 5 | Modify all three editors to use common services. | SMD hook/geometry and workspace edit classification; SD SVG editor and shared viewport adapter; AD classic editor via `window.umlGraphicalEditing`. | `npm test`: 55 files / 640 tests passed; `npm run build` succeeded. | Complete |
| 6 | Maintain consistent user interaction behavior. | Active-editor keyboard scoping, common anchor zoom operation, and common scale handling. SD retains 0.05–64 zoom limits. Tab-switch cancellation is tested separately from Escape cancellation while SD is active. | 640 unit/integration tests and 13/13 Chrome keyboard scenarios pass; Sequence Navigation browser acceptance passes. | Implemented and browser verified |

| 7 | Preserve diagram-specific renderers and editing rules. | SMD `DiagramCanvas`/UML shapes, SD `sequenceSvgRenderer.js`, AD Activity UML renderer and hierarchy UI unchanged. | `npm test`: 55 files / 640 tests passed; `npm run build` succeeded. | Complete |
| 8 | Distinguish graphical layout changes from behavioral model changes. | Diagram-owned semantic and layout projections passed to shared `classifyEdit` in SMD, SD, and AD; SD/AD process-algebra stale checks only react to semantic edits. | Unit test covers layout, behavior, mixed, unchanged; existing conversion regression tests. | Complete |
| 9 | Preserve integration interface with Task 3 hierarchy management. | Existing SMD hierarchy hook/creation and AD `ActivityHierarchyUI` APIs are not altered. | Existing hierarchy regression tests. | Implemented |

## PR #19 professor review follow-up

- Shared viewport services: SD's `{ zoom, panX, panY }` viewport is adapted to the common `{ scale, x, y }` shape. Cursor-anchored zoom uses `zoomViewportAt` with explicit SD bounds (0.05–64); background drag uses `pointerDelta` and `translateViewport`. Existing persistence, keyboard zoom, fit-to-container, and SD model/rendering behavior remain in their existing paths.
- Keyboard cancellation: active-tab Escape cancellation, tab-switch cancellation (without Escape), and editable-focus protection are independent Chrome keyboard scenarios. Switching tabs continues to cancel drawing mode.
- Regression evidence: `tests/sequence/hierarchyNavigation.test.js` covers the adapter's cursor anchor, both zoom limits, signed translation and non-finite legacy input. `tests/sequence/backgroundPan.test.js` retains positive and negative background drag cases.
- Verification: `npm run typecheck` passed; `npm test` passed (55 files, 640 tests); `npm run build` passed; Chrome keyboard suite passed (13/13); `tests/browser/sequence-navigation.mjs` passed. Chrome was launched with `O3_BROWSER_CHANNEL=chrome` and `playwright-core`.

## Baseline and final verification

Final verification: `npm run typecheck` passed; `npm test` passed (55 files / 640 tests); `npm run build` succeeded with Vite's existing large-chunk advisory. Chrome browser coverage passed 13/13 keyboard scenarios and the Sequence Navigation browser acceptance.
