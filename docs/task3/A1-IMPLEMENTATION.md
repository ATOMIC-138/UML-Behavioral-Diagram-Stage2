# A1 — normalization and Sequence native model

AFI baseline: `3053a529b8528181f4aa581592637b3978c912d0`. This is part of a combined Group A contribution, not a claim about an individual student's assigned A1/A2/A3 role.

| Compared implementation | Strength and limitation | Adoption |
|---|---|---|
| SMD `regionHierarchy.ts`, F1 `core/index.ts` | Explicit parent, direct region membership, typed index, stable identities. Region semantics are not universal. | F1 is the shared query foundation; use its duplicate, unknown-ID and cycle checks. |
| AD `hierarchy.js`, I1 `adapters/activity/model.ts` | Inclusive `memberNodes`, explicit parent, native boundary and entry metadata; inclusive sets previously converted separately. | Shared normalization converts recursive to direct membership, preserving native AD metadata. |
| SD `layout/nesting.js`, Pretty adapter | Explicit AST parents (including null), legacy strict occurrence-set inclusion and operands; old layout and renderer separately inferred parents. | Explicit parent first, strict unique minimal superset only for nonempty recursive legacy memberships; reject ambiguity rather than guess. |

## API and native integration

- `normalizer.normalize({source,legacyParentInference})` implements the existing `NormalizationApi`. Expected failures are `Result` diagnostics, not ordinary exceptions. Recursive input is converted to direct ownership; union of descendant members is subtracted. Duplicate, missing and cyclic references are rejected by F1. No source mutation.
- `sequenceModelAdapter.read(document,revision)` projects `sequence:hierarchy:fragment:<id>`, `sequence:hierarchy:ref:<id>` and `sequence:member:message:<id>`; these namespaces distinguish native subtype collisions. `sequenceSnapshot`, `indexSequenceHierarchy` and `indexSequenceFragments` are reusable entry points. Snapshot metadata contains native records, not reconstructed interactions; treat it as readonly. Compare IDs only within the same document/revision.
- `parentId` takes precedence over the older `parentFragmentId` alias for fragments. Ref containment uses `parentFragmentId`. `targetDiagramId` is a reference relationship, not a containment edge. Recursive behavioral refs can remain legitimate and the renderer stops repeated definitions along a path.
- `parentOperandIndex` is an optional zero-based AST operand index preserved for nested Pretty fragments and refs. Legacy input without it remains valid. No participant relationships are inferred. The existing parser, JSON format/version, native geometry and operand message occurrence IDs remain authoritative.
- `activitySnapshot` now calls A1 normalization instead of the I1 temporary projection; I2 native validation also reuses it after checking legacy shape and `PARENT_BOUNDARY` diagnostics. These are narrow cross-owner seams for I1/I2 review. F1's SMD adapter already produces direct membership; no conversion duplication to remove there.
- `indexSequenceFragments` is a geometry-only projection for layout before message placement; it synthesizes only temporary member IDs from declared membership, never writes native messages. Actual SD documents use the full adapter and diagnose dangling occurrence IDs.

Tests: `tests/shared/hierarchy/a1.normalization.test.ts`. Covers direct/recursive snapshots in all three kinds, legacy/explicit roots, ambiguity, cycles, duplicate/dangling membership, native SMD/AD/SD queries, I1/I2 seam and all eight Sequence preset JSON round-trips. See `GROUP-A-MERGE.md` for verification limits.
