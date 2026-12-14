# Group L — State Machine Transition Labels (Stage 2 integration)

Source: `shibawei0115/dynamic-sequence-diagrams`, branch `feat/merged-transition-label` @ `d92c82c`
(React subsystem in `GroupL-State-Machine-Transition-Labels/`, plus the interaction features of the
standalone page `transition_label_subsystem.js`).

## What it adds to the State Machine tab

- **Edit Interaction**: triggers, local / inherited guards, precode / postcode, behavior name,
  operation signature, Process Algebra reference / expression.
- **Show Behavior As**: switch the displayed behavior between name, signature, PA reference, and PA expression.
- **Format**: font, size, weight, alignment, box width; **manual line breaks** after the condition,
  precode, or behavior.
- **Drag a label** along its transition (it keeps its arc-length position when the route changes);
  **Reset Position**.
- **Double-click** a label to edit it; **right-click** a label for its menu.
- Everything is saved in the normal JSON / browser save and restored without re-layout.

## Where the code lives (kept out of shared files on purpose)

| File | Role |
| :--- | :--- |
| `src/types/transitionLabel.ts` | Label types; `TransitionLabelFields` is mixed into the shared edge types |
| `src/model/interactionLabel.ts` | Label text formatting (Group L), derives interactions from Stage 2 `triggers/guard/effect` |
| `src/model/transitionLabelFields.ts` | Load-time validation of the optional label fields |
| `src/editor/transitionLabelGeometry.ts` | Label placement, drag projection onto the routed polyline |
| `src/editor/TransitionLabelShape.tsx` | SVG rendering of styled labels and label pointer events |
| `src/ui/useTransitionLabels.tsx` | Toolbar, label right-click menu, drag, dialogs (uses only the public editor API) |
| `src/ui/InteractionEditor.tsx` (shared with SD / AD, Task 4), `src/ui/LabelFormatPopover.tsx` | Group L dialogs |
| `src/ui/transitionLabels.css` | Styles, scoped to the label UI |
| `tests/transitionLabel*.test.ts` | 19 tests |

Hooks in shared files are a few lines each: `types/graph.ts` (`extends TransitionLabelFields`),
`model/umlFields.ts` (one call), `editor/geometry.ts` (one branch in `drawEdges`),
`editor/UmlShapes.tsx` (one branch in `EdgeLabels`), `editor/DiagramCanvas.tsx` (three optional
handlers), `ui/StateMachineWorkspace.tsx` (one hook call, three render slots).
`useDiagramInteraction.ts`, `StateMachineRegionMenu.tsx` and `index.css` are unchanged.

## Compatibility

- All label fields are optional: Stage 1 / Stage 2 files load unchanged, and edges without them keep
  the Stage 2 label renderer and obstacle-avoiding placement.
- Edges with no structured interaction get one derived from `triggers` / `guard` / `effect`; saving
  the dialog writes those fields back, so the Inspector and UML diagnostics stay consistent.
- Label edits go through `reconcileHierarchyEdit` (FO); label editing is locked while a hierarchy is
  being modified. Print / PDF output (Group B) draws the styled labels.
- Fixed a Group L formatting bug where a plain label was printed twice (`foo / foo`).

## Known limitations

- Labels with Group L styling are not moved by Auto Layout's obstacle avoidance; their anchor is kept.
- *Open Process Algebra* only reports the reference / expression; there is no PA editor yet.
