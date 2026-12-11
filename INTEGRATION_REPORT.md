# Stage 2 Unified Behavioral Diagram Integration Report

## 1. Executive Summary

Following the Combined Task 2 — Stage 2 specification, **UML Behavioral Diagram Studio** integrates all three UML behavioral diagram teams into **one unified, zero-iframe React + TypeScript + Vite single-page application**, using **Groups M&N's State Machine Diagram editor** as the single application base:

| Diagram Type | Source Team & Baseline Commit | Core Capabilities Preserved & Integrated |
| :--- | :--- | :--- |
| **State Machine Diagram** (Host Base) | Groups M&N (`ATOMIC-138/AI-Integration-of-Group-M-N` @ `5f88282`) | Sugiyama crossing-minimizing layout (LR / TB), 14 UML element types (10 pseudostates), orthogonal regions with dashed separators, hierarchical collapse/expand, non-blocking UML 2.5.1 diagnostics, 8 presets, JSON/SVG export, plus Stage 2 browser `Save Layout` and Process Algebra metadata round-trip |
| **Sequence Diagram** | Groups J&K (`ginoisisgood-droid/AI-Integration-of-Group-J-K` @ `ce23186`, incl. assigned Group J `29f137e` notation geometry) | Optimal lifeline ordering (`exhaustive` / local search), full UML 2.5.1 rendering (Group J `29f137e` filled/open arrowheads & `25×10` pentagon operator tabs, 8 arrow types, actor/stereotype lifelines, activation bars, 12 combined fragments, draggable `6 4` dashed operand dividers & guards, `ref` frames), `nesting.js` nested-fragment refinement, **Pretty Sequence JSON adapter** (`web/pretty/adapter.js`), 7 bundled presets, plus Stage 2 zoom & `Fit to View` |
| **Activity Diagram** | Groups Q&T (`5243549/GroupQT-Diagrams` @ `3813259`, `claude/laughing-johnson-ohsei3`) | Swimlane-aware Sugiyama layout + PrettyAD structured layout, 17 UML node shapes, pins, interruptible/structured regions, notes, 30 Process Algebra examples + 3 graph presets, undo/redo, live quality metrics, JSON/SVG/PNG export |

---

## 2. Shared Infrastructure & Consistency Design

1. **Unified Application Shell (`src/App.tsx`)**:
   - Single top navigation bar with live tab switching (**State Machine Diagram** | **Sequence Diagram** | **Activity Diagram**).
   - Workspaces stay mounted across tab switches (via `.workspace-slot[hidden]`), preserving unsaved edits, selection, and viewports.
   - Strict active-tab keyboard isolation (`isActive`) ensures `Delete`, `Escape`, `Ctrl+Z`, `Ctrl+Y`, and `Ctrl+S` only affect the visible workspace.
2. **Global Smart Open (`src/shared/diagramContract.ts`)**:
   - Top-bar **Open File (Smart)** accepts any `.json` or `.smd.json` file, detects the target diagram kind via explicit `format` header or Stage 1 schema heuristics (`detectDiagramKind`), automatically switches to the matching tab, and delegates loading through `DiagramWorkspaceHandle.importJsonText()`.
3. **Consistent Controls Across All Three Workspaces**:
   - Shared `FileButton` and `downloadFile` utilities (`src/ui/FileButton.tsx`, `src/shared/download.ts`).
   - All three diagrams expose consistent file and browser-storage actions: `Save to Browser` / `開啟瀏覽器存檔`, `Open JSON`, `Save JSON` (with unified global **`Ctrl+S` / `Cmd+S`** JSON download on the active tab via `[data-save-json]`), `Export SVG`, `Auto Layout`, and zoom (`−` / `%` / `+` / `Fit to View`).
4. **Foundation for Common Process-Algebra Model**:
   - Unified `format` / `version` export headers (`state-machine-diagram`, `sequence-diagram`, `activity-diagram-layout`) with full backward compatibility for Stage 1 files.
   - State Machine nodes preserve optional `interaction` IDs and documents preserve optional `meta.source` / `meta.context` across save/load round trips (`src/types/graph.ts`, `src/model/serialization.ts`), matching Sequence's `message.interaction` and Activity's `node.interaction` / `meta.source`.

---

## 3. Integration Fixes Applied During Stage 2

1. **Activity Editor Scoped Mounting (`public/activity-lib/editor.js`)**:
   - Converted the IIFE editor into `window.mountActivityEditor(rootEl, options)` with file-level `'use strict'` (avoiding ES non-simple parameter strict-mode `SyntaxError`), scoped DOM queries (`rootEl.querySelector`), full `destroy()` listener/timer cleanup, and scoped `.activity-workspace` CSS (`src/ui/activity.css`).
2. **Activity UI Synchronization Bugfixes (found during pre-integration QA)**:
   - **Metrics lag fix**: switching presets or loading Process Algebra now immediately calls `renderMetrics()` synchronously instead of waiting on a stale debounced timer.
   - **Cross-lane property sync fix**: dragging a node into a different swimlane now triggers `renderProps()` / updates `<select data-field="lane">` immediately on pointer release.
   - **Initial dirty-state & preset dropdown sync**: built-in preset loading starts clean (`dirty = false`) so switching presets no longer triggers false discard warnings; cancelling discard restores the previous preset selection, and loading saved/imported files resets `#sample-select`.
   - **SPA storage detection fix (`public/activity-lib/storage.js`)**: `hasServer()` now validates `Content-Type: application/json` and `{ ok: true }` on `/api/ping` so pure-SPA / Vercel deployments cleanly persist to `localStorage` with zero spurious `PUT /api/diagrams/...` 404 requests.
3. **Sequence Notation Parity, Bundled Presets & Zoom (`src/sequence/*`, `src/ui/SequenceWorkspace.tsx`)**:
   - Ported the assigned Group J static renderer (`Remixfan0912/group_project` @ `29f137e`) filled/open arrowhead geometry (`polygon[fill="#111"]` and `polyline[stroke="#111"][stroke-width="1.6"]`), `height=25, notch=10` pentagon operator tab geometry, and `stroke-dasharray="6 4"` / `stroke-width="1.2"` operand separators into `src/sequence/renderer/umlPrimitives.js`.
   - Statically bundled all 7 Sequence presets (including `six-eleven.json` and 3 `Pretty / ...` examples via `prettyToRaw`) so production builds have zero runtime fetch path issues.
   - Added toolbar zoom (`−` / `%` / `+`), `Fit to View`, direct cursor-centered mouse-wheel zoom (without requiring `Ctrl`), and 2D drag-to-pan on empty canvas space (unified `.sequence-canvas-area` scroll container) while preserving accurate pointer coordinates via `svg.getScreenCTM().inverse()`.
   - Eliminated Sequence diagram label, nested fragment pentagon/note/guard, operand divider, and wide lifeline-header overlaps (`nesting.js`, `layoutEngine.js`, `editorState.js`), verified across all 7 built-in Sequence presets.
   - Unified `Ctrl+S` / `Cmd+S` in `src/App.tsx` and `public/activity-lib/editor.js` so pressing `Ctrl+S` consistently downloads the active workspace's JSON file across all three editors.

---

## 4. Verification Summary

- **Automated Checks (`py scripts/run_checks.py`)**:
  - `npx tsc --noEmit`: **0 errors**
  - `npx vitest run`: **22 test files / 221 tests passed** (18 preserved Stage 1 State Machine suites + 4 Stage 2 integration suites covering `detectDiagramKind`, State Machine Process Algebra round-trip, Sequence 7 presets + zero-overlap geometry validation + Pretty adapter + Six-Lifeline drag/nested-frame/round-trip acceptance, Group J `29f137e` arrowhead/pentagon/divider geometry parity, `<App />` shell & `data-save-json` verification, and strict V8 parse verification of all 16 `public/activity-lib/*.js` scripts).
  - `npm run build` (`vite build`): **production bundle built cleanly**.
- **Static Script Syntax Check**: All `public/activity-lib/*.js` and `public/activity-lib/pad/*.js` verified via strict JS parsing (0 syntax errors).
- **Live Browser End-to-End Verification (Production Build)**: Verified all three tabs, interactive dragging/editing (including Six-Lifeline `A` dragged past `B` with all 11 messages attached), Group J `29f137e` arrowheads & operand dividers, Activity bugfix regressions, Sequence zoom/drag + Pretty preset rendering, browser save/restore, unified `Ctrl+S` JSON downloads across all three tabs, SVG export, and top-bar Smart Open cross-tab switching with **0 console errors and 0 failed network requests**.

---

## 5. Remaining Integration Problems & Future Work

1. **Unified Process-Algebra Multi-Diagram Generator**: Activity Diagram includes a live Process Algebra dialog (`PrettyAD.parser`) and Sequence supports importing Pretty Sequence algebra JSON, while State Machine currently preserves `interaction` and `meta.source` fields without a direct PA-to-StateMachine compiler. Connecting a single shared Process-Algebra AST importer to synthesize and cross-highlight all three diagrams simultaneously remains future work.
2. **Undo / Redo Parity**: Activity Diagram supports full Undo/Redo (`Ctrl+Z` / `Ctrl+Y`), whereas State Machine and Sequence editors do not yet implement command history stacks (preserved as documented Stage 1 limitations).
3. **Activity Engine ES-Module Migration**: Activity Diagram's 16 classic UMD/global scripts are loaded cleanly and natively into the SPA via `src/activity/loadActivityEngine.ts` (zero iframes, full DOM/keyboard cleanup). Migrating them into typed TypeScript ES modules would provide end-to-end static typing across all three engines.
4. **Unified Project-Level Multi-Diagram Storage**: Each diagram currently persists independently in browser `localStorage` (`smd:layout:*`, `dsd:layout:*`, and Q&T storage) plus individual JSON files. A future project container could bundle all three diagrams into a single workspace file or shared backend API.

## Group C – Stage 2 Integration

### Integrated Features
- Member 1: Transition Condition and Action hover inspection.
- Member 2: Behavior context menu and interaction name editing.
- Member 3: Reference Registry and process definition management.
- Member 4: Reference windows and nested references.

### Verification
- State Machine Diagram: Passed.
- Sequence Diagram: Passed.
- Activity Diagram: Passed.
- Interaction name editing and JSON persistence: Passed.
- Reference creation, editing and nested reference opening: Passed.
- Build and automated tests: Passed.

### Known Limitations
- Process algebra parsing supports simplified sequential expressions only.
- Reference definitions are stored in browser localStorage.
- Open reference windows do not automatically synchronize changes.