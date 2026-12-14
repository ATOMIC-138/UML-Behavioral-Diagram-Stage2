# Task 4 — Consolidation of Interaction Representations (Groups L & Q)

**Status: complete.** One interaction model, one interaction library per document, one shared
interaction editor, and all three editors (SMD, SD, AD) use them. The hooks in other groups' files
are a few lines each (see *Footprint*); existing saved files load unchanged.

## The problem

The same idea — *an interaction* (a named call / event / action between participants) — was stored
five different ways, and every diagram element kept its **own copy**:

| Where | Shape |
| :--- | :--- |
| SMD transition (`TransitionEdge`) | `triggers` / `guard` / `effect` + Group L `interaction { condition, wrapper, behavior }` |
| Process-algebra parser (`AugmentedInteractionMetadata`) | `condition{guard}`, `wrapper{pre, post}`, `behavior{name, smdName, specification, reference}` |
| SD message (`SequenceMessage`) | `interaction`, `label`, `sender`, `receiver`, `type`, `guard` (Pretty SD: `context.interactions.i1 = { from, to, type, label }`) |
| AD node (PrettyAD) | `interaction`, `label`, `objectType`, `state`, `keyword` (`context.interactions.i1 = "Receive Order"` or `{ label, type, … }`) |
| Conversion (`src/conversion/source.ts`) | untyped reads of `context.interactions` |

## The common model — `src/shared/interaction/types.ts`

```ts
interface InteractionDefinition {
  id: string;                     // what elements and process algebra refer to
  name?: string;                  // 'Receive Order', 'onExportClick()'
  caller?: string | null;         // SD sender  (null = found message)
  callee?: string | null;         // SD receiver (null = lost message)
  operation?: string; arguments?: string[]; returnValue?: string;   // from signature / call-text name
  signature?: string;             // 'Order.process(id: int) : bool'
  guard?: string;
  pre?: string; post?: string;    // augmented-interaction wrapper
  behavior?: { specification?: string; reference?: string; expression?: string };
  smd?: { triggers?, inheritedGuards?, inheritedSources?, smdName?, displayMode? };   // SMD only
  sd?:  { messageSort? };                                                           // SD only
  ad?:  { kind?, type?, state?, keyword?, lane?, inputs?, outputs?, note? };        // AD only
  extra?: Record<string, unknown>; // unknown source fields, written back unchanged
}
type InteractionLibrary = Record<string, InteractionDefinition>;
```

Common information is at the top level; diagram-specific fields and display conventions stay in
`smd` / `sd` / `ad`, so no editor loses a field or a semantic distinction.

## One library per document, referenced by id

Each document keeps its library in the process-algebra context it already saves, so **no file
format changes** and the three diagrams converted from the same process algebra share the same
`interactions` dictionary:

| Diagram | Library | Element → definition |
| :--- | :--- | :--- |
| SMD | `doc.meta.context.interactions` | transition `sourceInteractionId`; state `interaction` |
| SD | `model.meta.context.interactions` (Pretty SD files already store it there) | message `interaction` |
| AD | `doc.meta.source.context` (`interactions` key or PrettyAD top-level form), else `doc.meta.context.interactions` | node `interaction` |

Elements keep the fields their renderer reads (so renderers, layout, export and other groups' code
are unchanged); the definition is the shared source those fields are kept in step with.

## Sharing rules (`share.ts`, `diagrams.ts`)

Each element kind has an `ElementAdapter` naming the definition fields it **owns**:

| Element | Owned fields |
| :--- | :--- |
| SD message | name (label), caller / callee (sender / receiver), guard, `sd.messageSort` (type) |
| AD node | name (label), `ad.type` (objectType), `ad.state`, `ad.keyword` |
| SMD transition | name, guard, pre, post, signature, behavior reference / expression, `smd.triggers`, `smd.smdName`, transition-kind attribute (the edge label follows the name) |
| SMD state | name (label) |

- **Editing an element** (any of the editors' normal edit paths) writes the fields that changed to
  the library entry and copies them to the other elements with the same id.
- Only the **edited** fields move, and only to elements that **agreed** with the edited one before
  the edit. Copies that already differ (legacy data, or SD messages whose default id is their label
  and so share it by accident) are never overwritten. Nothing is rewritten on load.
- Fields a diagram does not own (e.g. caller / callee for an SMD transition) stay in the definition.
- **Inherited / enclosing PA guards and their sources stay per transition**: they come from where each
  transition sits in the process algebra, so they are never shared, never stored in the library, and
  "Load the existing definition" keeps the current transition's own.
- **Saving from the shared interaction editor** is the explicit "this is the definition" action: the
  whole definition is applied to every element that uses it. Changing the id there links the element
  to another (existing or new) interaction; an empty id (SMD, AD) edits that element alone.
- Changing a name / signature re-derives operation / arguments / return value that were only implied.

## Shared editing interface — `src/ui/InteractionEditor.tsx`

One dialog for all three editors (it replaces Group L's `TransitionLabelModal` and the Sequence
editor's built-in message dialog for editing; AD gains an **Edit Interaction…** button in the node
panel). It shows:

- the interaction id (with the document's library ids to link to) and how many elements share it;
- the fields this diagram displays (SMD: triggers, guard, inherited guards read-only, name, SMD name,
  pre / post, signature, behavior; SD: message sort, caller / callee chosen from lifelines, name, guard;
  AD: name, object type / state, keyword);
- the other common fields under *其他圖使用的共用欄位*, kept in the definition;
- SD validation identical to the old dialog (found / lost / self rules); signature ↔ operation parts.
- Keys pressed in the dialog never reach the editors' shortcuts (Delete / Backspace cannot delete the
  element behind it); the SD / AD dialog closes when its workspace is hidden, and a dialog opened on a
  diagram that was replaced meanwhile does not write into the new one.

Form logic is in `src/ui/interactionDraft.ts` (testable without React); the SD / AD wiring is in
`src/ui/useInteractionEditors.tsx`; SMD wiring is in Group L's `src/ui/useTransitionLabels.tsx`.

## Footprint in shared files

| File | Change |
| :--- | :--- |
| `src/editor/editorActions.ts` | `updateEdge` / `updateNode` share the edit (state resize reuses the existing code) |
| `src/sequence/editor/editorState.js` | `updateMessage` shares the edit (1 import + 1 line) |
| `src/sequence/editor/svgEditor.js`, `.d.ts` | optional `editMessage` option; without it the built-in dialog is used |
| `src/ui/SequenceWorkspace.tsx` | passes `editMessage`, renders the dialog (4 lines) |
| `public/activity-lib/model.js` | `updateNode` shares the edit when the app installed `globalThis.UMLInteraction`; adds `updateNodeOnly` |
| `public/activity-lib/editor.js` | optional `editInteraction` option → node-panel button (one undo step) |
| `src/activity/loadActivityEngine.ts` | installs `globalThis.UMLInteraction`; option type |
| `src/ui/ActivityWorkspace.tsx` | passes `editInteraction`, renders the dialog (4 lines) |

Without the Stage 2 app (Node tests, standalone AD / SD pages) the activity and sequence engines
behave exactly as before.

## API

| Function | Purpose |
| :--- | :--- |
| `readInteractionLibrary(context)` / `writeInteractionLibrary(lib, dialect)` | context ↔ library (`'sd' \| 'ad' \| 'smd' \| 'generic'`) |
| `readDefinition` / `writeDefinition` | one entry; AD short string form is kept |
| `fromSmdTransition` / `toSmdTransition` | SMD transition ↔ definition |
| `fromConversionMetadata` / `toConversionMetadata` | parser metadata ↔ definition (exact round trip) |
| `shareSequenceMessageEdit`, `shareActivityNodeEdit`, `shareStateMachineEdit`, `shareStateNameEdit` | edit hooks |
| `applySequenceDefinition`, `applyActivityDefinition`, `applyStateMachineDefinition`, `save…Definition` | save from the shared editor |
| `sequenceMessageDefinition`, `activityNodeDefinition`, `transitionDefinition` | what the editor opens with |
| `mergeInteractionLibraries`, `collectInteractionUsages`, `interactionDisplayText`, `parseSignature` | cross-diagram helpers |

## Tests

- `tests/shared/interaction.test.ts` (20) — every Pretty SD / PrettyAD sample and the parser metadata
  round-trip; SMD labels identical through the model; SMD fields in a context entry.
- `tests/shared/interactionSharing.test.ts` (15) — propagation rules for SD, AD, SMD (edited fields
  only, diverged copies kept, relinking, library stored in each document's context).
- `tests/shared/interactionEditors.test.ts` (10) — through the editors' own functions:
  `updateMessage`, `ActivityModel.updateNode` (with and without the app), `editorActions.updateEdge /
  updateNode`, and the editor form (round trip keeps hidden fields, SD validation).

## Not in scope (per the assignment)

The project-wide Interaction Library and IUT (Tasks 6 / later): the library here is per document.
`mergeInteractionLibraries` / `collectInteractionUsages` are ready for a project-level library.
Task 7 conversion can read definitions with `readInteractionLibrary` instead of untyped context access.
