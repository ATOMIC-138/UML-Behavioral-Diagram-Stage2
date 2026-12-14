# A2 — diagnostics and Sequence edit validation

| Compared implementation | Strength/limitation and adoption |
|---|---|
| SMD/F2 `validation/transactions.ts`, `regionValidation.ts` | Atomic draft validation/stage, stale protection, semantic regions. Keep F2's transaction API and SMD-specific rules. |
| AD/I2 `validation/structure.ts`, `adapters/activity/rules.ts` | Shared structural policies, native entry/flow checks and rollback. Use the shared structural service, not AD flow rules. |
| SD `editorState.js`, `svgEditor.js` | Detached native clone/update/emit and operand semantics. Validate the proposed clone before installation; reuse I1 ungroup for native fragment deletion. |

`diagnostics.error/warning` implement the A2 contract. I2's existing `defaultDiagnostics` export now aliases the shared constructor, preserving its API.

`validateSequenceDocument` checks model/index validity, structural overlap policy, operators, guards, operands, lifeline IDs and reference bindings. `validateSequenceEdit(original,proposed)` additionally checks retained occurrence ordering, nested operand placement and preservation of retained operand memberships. The SVG editor invokes it on behavioral edits before installing data, emitting `onChange`, or marking PA stale. Invalid edits leave the existing model intact and keep the form open with an error. Geometry/viewport changes continue through the existing editor path. The existing raw/Pretty import path is preserved; invalid hierarchy renders without inferred containment with an explicit diagnostic, rather than silently repairing the native data.

`sequenceRules` implements the AFI `SemanticRules` interface. Native SD has no general SMD/AD reparent transaction UI and the generic draft does not specify operand assignment for a new occurrence. Unsupported generic structural edits return `sequence:UNSUPPORTED_EDIT` rather than fabricate an operand or commit a half-document. The existing native SD create/edit/delete actions are retained. This is a capability distinction, not an unimplemented native reparent command.

Native ungroup uses I1 `mutations.propose` with the normalized snapshot, then writes native parent fields without deleting occurrences. Message/lifeline deletion clears affected operand IDs and reference participant bindings. PA is only marked stale by accepted native behavioral changes; navigation does not modify PA.

Tests: `tests/shared/hierarchy/a2.rules.test.ts`, existing Sequence navigation tests, and browser rejection check. See `GROUP-A-MERGE.md` for verification limits and owner coordination.
