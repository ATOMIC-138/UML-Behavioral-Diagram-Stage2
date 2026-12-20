# Diagram Data Model Specification

All three modules (**Part 1: Layout Engine**, **Part 2: Interactive Editor**, **Part 3: Persistence & App Shell**) share this JSON contract.

## 1. `RawDiagram` (Input to Layout Engine)

```json
{
  "diagramId": "example1",
  "lifelines": ["A", "B", "C", "D", "E", "F"],
  "messages": [
    {
      "id": "occ1",
      "interaction": "i1",
      "sender": "A",
      "receiver": "B"
    }
  ],
  "fragments": [
    {
      "id": "frag1",
      "type": "alt",
      "origin": "generated",
      "messageIds": ["occ1", "occ2"],
      "lifelineIds": [],
      "interactions": [],
      "label": "alt"
    }
  ]
}
```

### Field Notes
- `lifelines`: Array of string IDs (`"A"`) or objects `{ "id": "A", "label"?: "Actor A" }`.
- `messages`:
  - `id`: Unique **message occurrence** ID (the same `interaction` may appear multiple times).
  - `interaction`: Process-algebra interaction identifier (e.g. `"i1"`).
  - `sender`, `receiver`: Lifeline IDs.
- `fragments`:
  - `id`: Unique fragment ID.
  - `type`: `"alt" | "par" | "loop" | "opt" | "break" | "neg" | "critical" | "assert" | "ignore" | "consider"`.
  - `origin`: `"generated"` (from process algebra / initial diagram) or `"user"` (drawn interactively).
  - `messageIds`: Optional array of message occurrence IDs enclosed by this fragment.
  - `lifelineIds`: Optional explicit lifeline IDs (useful if a fragment has no messages yet).
  - `interactions`: Array of interaction names (used especially by `"ignore"` and `"consider"` fragments).
  - `label`: Optional display label.

---

## 2. `LayoutModel` (Output of Layout Engine / Input & Output of Editor & Persistence)

```json
{
  "diagramId": "example1",
  "lifelines": [
    { "id": "C", "x": 100 },
    { "id": "D", "x": 260 },
    { "id": "E", "x": 420 },
    { "id": "A", "x": 580 },
    { "id": "B", "x": 740 },
    { "id": "F", "x": 900 }
  ],
  "messages": [
    {
      "id": "occ1",
      "interaction": "i1",
      "sender": "A",
      "receiver": "B",
      "y": 120
    }
  ],
  "fragments": [
    {
      "id": "frag1",
      "type": "alt",
      "origin": "generated",
      "x": 540,
      "y": 88,
      "width": 400,
      "height": 116,
      "messageIds": ["occ1", "occ2"],
      "interactions": []
    }
  ],
  "layoutMeta": {
    "orderingMethod": "exhaustive",
    "cost": {
      "total": 12,
      "fragmentWidth": 4,
      "messageLength": 4,
      "unwantedLifelines": 0
    }
  }
}
```

---

## 3. Module Integration Contract

- **Part 1 (`web/layout/layoutEngine.js`)**:
  - `computeInitialLayout(rawDiagram, config?) -> LayoutModel`
- **Part 2 (`web/editor/...`)**:
  - Renders `LayoutModel` in SVG, mutates/produces updated `LayoutModel` on drag, resize, right-click `ignore`/`consider` creation, and interaction-list edits.
- **Part 3 (`web/persistence/...` + `index.html`)**:
  - Calls `computeInitialLayout(rawDiagram)` only when no saved `LayoutModel` exists for `diagramId` (or when the user explicitly clicks Reset Layout).
  - Restores saved `LayoutModel` directly on reopen without re-running initial layout.

---

## 4. Backward-Compatible UML 2.5.1 Extensions (Stage 1 Integration)

All existing `RawDiagram` and `LayoutModel` files remain 100% valid without modification. Optional UML 2.5.1 fields supported by the unified renderer (`web/renderer/sequenceSvgRenderer.js`) and interactive editor:

- Top-level: `title?: string`, `showFrame?: boolean` (defaults to `true`, renders `sd <title>`), `activations?: Array`, `references?: Array`, `notes?: Array`.
- `lifelines[]`: `role?: "participant" | "actor" | "boundary" | "control" | "entity" | "database"`, `headerWidth?: number`.
- `messages[]`: `type?: "synchronous" | "asynchronous" | "reply" | "self" | "create" | "destroy" | "found" | "lost"`, `label?: string`, `guard?: string`, `side?: "left" | "right"`.
- `fragments[]`: supports all 12 UML operators (`alt`, `par`, `loop`, `opt`, `break`, `critical`, `neg`, `assert`, `ignore`, `consider`, `strict`, `seq`), plus optional `guard?: string`, `operands?: Array<{ guard?: string, messageIds?: string[], dividerY?: number }>`, `dividers?: number[]`.
- `references[]`: `{ id, label, x, y, width, height, lifelineIds? }` (UML `ref` interaction use frame).
- `activations[]`: `{ id?, lifeline, startMessageId?, endMessageId?, startY?, endY?, level? }`.
- `notes[]`: `{ id, text, x, y, width, height, targetLifeline? }`.

## Hierarchical navigation extension (backward compatible)

The original `RawDiagram` and `LayoutModel` remain valid. Optional fields:

- `interactionDefinitions`: a registry keyed by stable diagram ID; each value is a RawDiagram or LayoutModel whose `diagramId` equals that key. Definitions may refer to other registry entries; they do not recursively embed duplicate definitions.
- `references[].targetDiagramId`: lookup key, not a display label. A missing target stays a graphical reference placeholder. `participantBindings` maps local participant ID to parent participant ID and is never inferred.
- `fragments[].parentId`: existing J&K canonical explicit parent; `parentFragmentId` is accepted as a legacy input alias for fragments. Explicit `null` means root. Without an explicit parent, strict message membership containment is used.
- `references[]`, `notes[]`, `activations[]` may supply `parentFragmentId` to associate content with a specific fragment. Reference membership is not guessed from coordinates. An activation spanning multiple fragments is not assigned to a fragment unless the supplied membership or endpoints establish one.
- `navigation`: display-only state: `frames` maps JSON occurrence paths to `expanded`, `collapsed`, `faded`, `hidden`, `compact`; `depth` is null or 1–3; `viewport` contains `zoom`, `panX`, `panY`; `externalContext` is a boolean; `localLayouts` caches resolved local layouts. The expanded frame coordinates remain in the original `fragments` and `references` records. Navigation does not change PA metadata, ordering or membership.
- `navigationContext` and `navigationViewKey` are optional child-window fields. Child views save separately under `dsd:view:` rather than overwriting the parent's `dsd:layout:`. Portable view launch files use `kind: "dsd-child-view-v1"` and carry an existing definition ID and a snapshot of the source registry. Smart Open recognizes them.

The R&S converter supplies reachable named definitions using its existing sequence conversion; unsupported child definitions remain unresolved. Pretty import preserves explicit hierarchy metadata if supplied. Existing converted reference rows retain their original height; larger frames must be supplied by the model or resized explicitly by the user, never by navigation.

See `src/sequence/shared/hierarchy-order.json` and `docs/sequence-navigation/examples/` for working data examples.

### AFI Task 3 hierarchy contract

The native Sequence layout stays authoritative. `src/shared/hierarchy/adapters/sequence/model.ts` projects the existing AFI `HierarchySnapshot` with fragment/reference/message subtype-scoped stable IDs. `parentId` (including null) overrides the fragment legacy `parentFragmentId` alias; missing legacy parents can only be inferred from a unique strict recursive occurrence-set superset. Optional `parentOperandIndex` preserves the zero-based enclosing operand in Pretty AST imports for nested fragments and references. Reference targets remain separate from containment. F1 queries, A1 normalization, A2 validation, I1 ungroup and A3 navigation are shared infrastructure; operator/operand semantics and geometry remain native. See `docs/task3/GROUP-A-MERGE.md`.

## AFO initial compatibility additions

These optional fields extend the existing native Pretty contract; older files
do not need migration before opening.

- `fragments[].loopBounds?: { min?: string, max?: string }` stores independent
  loop bounds. A blank/omitted value is not an explicit zero; `max: "*"` means
  unlimited. `headerNote` remains the derived compatibility display. An old
  recognizable `(min,max)` header note may be migrated on edit; an old
  displayed zero does not prove whether it was specified in PA.
- `fragments[].operands[].members?: Array<{ kind: "message" | "fragment" | "ref", id: string }>`
  preserves direct ordered children from the existing native parser projection.
  The existing `messageIds` remains the recursive message-only compatibility
  view used by the prior layout and hierarchy infrastructure. Property updates,
  divider movement and deletion of direct messages/refs preserve the list or
  remove the deleted entry. Older imports without members retain their
  original meaning; geometry does not infer mixed ordering.
- The existing `targetDiagramId` and `participantBindings` map (child lifeline
  ID to parent lifeline ID) are editable per reference use. Selecting a
  different definition clears old bindings before applying the newly
  selected mappings. Editing a use does not mutate other uses or definitions.
- Native projection carries participant `role` and individual message
  `guard` through layout and persistence, not as inferred operand guards.
- Reference-only root alternatives can allocate their frame/divider geometry
  from explicit ref members even when no message rows exist.

Limitations of this initial slice: existing parser and shared conversion
behavior are unchanged. The native importer still generates positional IDs,
has no revised IUT use-site identity, and cannot project distinct initial
bindings for two uses of the same definition without that contract.
Annotations are not yet part of ordered membership, and mixed/nested
reference layout with messages is not complete. Editing semantic properties
is saved in the layout model; fresh regeneration from the shared PA/model
after structural edits is not yet implemented.
