# Task 6 — Consolidation of Saving, Loading, and Document Management (Groups B & C)

---

## Architecture & Best-of-Both-Worlds Consolidation / 整合架構摘要

Prior to consolidation, the State Machine, Sequence, and Activity editors each implemented independent `localStorage` repositories, name sanitizers, and file save/load flows. Task 6 consolidates the genuinely shared persistence and document-management infrastructure while preserving each editor's specialized internal document model:

1. **Shared Browser Document Storage Engine (`src/shared/documentStorage.ts`)**
   - Unifies storage resolution (`resolveBrowserStorage`), Unicode/CJK-safe name normalization (`sanitizeDocumentName`), timestamp extraction (`extractSavedTimestamp` supporting both `meta.savedAt` and top-level `savedAt`), and typed prefix-scoped CRUD (`createBrowserDocumentStore`).
   - All editors delegate to this single implementation while preserving their legacy storage prefixes for backward compatibility:
     - State Machine (`src/editor/browserStorage.ts`): `smd:layout:`
     - Sequence (`src/sequence/persistence/storage.js`): `dsd:layout:`
     - Activity (`public/activity-lib/storage.js` via `installSharedStorageBridge()`): `adle:doc:` (keeps standalone fallback when opened outside the unified app)
     - Unified Projects (`src/shared/projectDocument.ts`): `uml:project:`
2. **Unified Project Document Manager (`src/shared/projectDocument.ts`)**
   - Implements `uml-behavioral-project` v1 with two-phase atomic loading (`prepareProject` validates every workspace snapshot before any diagram is replaced).
   - Supports saving/reopening all five workspaces (`state-machine`, `sequence`, `activity`, plus optional `block-definition` and `interaction-overview`) via downloaded `.project.json` files (`Save Project` / `Ctrl+Shift+S` + `Open File (Smart)`) and via browser storage (`Projects` dialog).
   - Preserves graphical layouts, process-algebra metadata (`meta.source`, `meta.context`), State Machine `referenceDefinitions` (`ReferenceRegistry.replaceAll()`), and dirty-state synchronization (`markProjectSaved()`).
3. **Common Application Interface (`src/shared/diagramContract.ts`, `src/App.tsx`)**
   - Every workspace implements `DiagramWorkspaceHandle` (`importJsonText`, `exportProjectSnapshot`, `prepareProjectSnapshot`, `markProjectSaved`, `fitToView`).
   - Legacy single-diagram JSON imports remain fully supported through **Open File (Smart)** (`detectDiagramKind`) and each editor's existing import controls.

---

## Shared Format & Identifiers Specification (For Cross-Group Coordination)

```json
{
  "format": "uml-behavioral-project",
  "version": 1,
  "activeDiagram": "state-machine | sequence | activity | block-definition | interaction-overview",
  "meta": {
    "name": "behavioral-diagrams",
    "savedAt": "2026-12-14T12:00:00.000Z"
  },
  "diagrams": {
    "state-machine": {
      "format": "state-machine-diagram",
      "version": 2,
      "meta": { "name": "...", "source": "...", "context": {} },
      "metadata": {
        "modelId": "<preserved State Machine model ID>",
        "referenceDefinitions": [{ "name": "RefName", "processAlgebra": "STOP" }]
      },
      "nodes": [],
      "edges": [],
      "regions": []
    },
    "sequence": {
      "format": "sequence-diagram",
      "version": 1,
      "diagramId": "<preserved Sequence diagram ID>",
      "meta": { "source": "...", "context": {} },
      "lifelines": [],
      "messages": [],
      "fragments": []
    },
    "activity": {
      "format": "activity-diagram-layout",
      "version": 2,
      "meta": { "name": "...", "source": "...", "context": {}, "savedAt": "..." },
      "lanes": [],
      "nodes": [],
      "edges": [],
      "hierarchies": {}
    },
    "block-definition": {
      "format": "block-definition-diagram",
      "version": 1,
      "blocks": [],
      "relationships": []
    },
    "interaction-overview": {
      "format": "interaction-overview-diagram",
      "version": 1,
      "nodes": [],
      "edges": []
    }
  }
}
```

- **Required slots**: `diagrams['state-machine']`, `diagrams.sequence`, `diagrams.activity`.
- **Optional fields** (backward compatible with minimal v1 project files): `meta`, `diagrams['block-definition']`, `diagrams['interaction-overview']`.
- **Identifiers preserved**: State Machine `metadata.modelId`, Sequence `diagramId`, and all diagram-local element IDs.
- **Restore order**: State Machine restores first so `ReferenceRegistry(modelId).replaceAll(...)` is synchronized before downstream editors apply their state.

---

## Tests / 測試

- `npm test` runs the full Vitest suite, including `tests/shared/documentStorage.test.ts`, `tests/shared/projectDocument.test.ts`, and `tests/integration/unifiedWorkspaces.test.tsx`.
- `npm run build` runs TypeScript type checking (`tsc --noEmit`) and produces the production Vite build.
- `node tests/browser/task6-project.mjs` runs the Playwright browser round-trip check against the production build (`playwright-core` + Edge/Chrome).
