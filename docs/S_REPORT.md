# S group integration handoff

## Baselines and ownership

- MNS workspace docs-only base: `7596a6877daa967b3809ac01c0d4a2d8b58fb2d7`.
- Actual upstream application: [ATOMIC-138/UML-Behavioral-Diagram-Stage2@991f52933eea724e36b02014e9746b593503e033](https://github.com/ATOMIC-138/UML-Behavioral-Diagram-Stage2/commit/991f52933eea724e36b02014e9746b593503e033), containing IBD, shared interaction records and project save/open. Yeargao's fork main `fb863a23c889b526361fe18676b678b5d6852847` is older; both retain V1 BDD model restrictions. Recommend importing the upstream baseline once into the integration branch by a single integration owner after M/N agree.
- Scope: `src/bdd/s/**`, `tests/s-group/**`, `examples/s-group/**`, S-specific docs. No changes to shared schema, M/N branches, original application or main.
- S projection is not the shared library authority. `RelationshipRecord.ends` must be mapped to M/N's final records; never persist a second independent copy.

## Deliverables

- relationship-engine.mjs: validates relation/end identities, edits, bounds, directions, shared trunk geometry, routing, independent view state and escaped SVG; V1 projection migration.
- relationship-commands.mjs: atomic immutable commands, history, relationship removal, hide/reveal, geometry, deletion-impact preview.
- relationship-editor.mjs: standalone direct creation and endpoint inspector, reconnect, metadata and JSON editors for sets/flows/branches, move/resize via controls and block dragging, pan/zoom/Fit, hide/reveal, undo/redo, JSON and SVG.
- SRelationshipLayer.tsx: additive React relationship renderer, preserving the upstream BddDrawing block layer. It is not wired into the existing workspace yet.
- examples/s-group: two loadable Station fixtures and exported SVGs, browser demo.

## Reproduce

From repository root, Node 22+:

```sh
node tests/s-group/relationship-engine.test.mjs
node tests/s-group/relationship-commands.test.mjs
python -m http.server 8000
```

Open http://localhost:8000/examples/s-group/ . Try creating a reflexive association, independently changing each end, dragging blocks, setting label offsets, grouping compositions, undo, save JSON, reopen JSON, export SVG. Do not treat the demo as the integrated application.

## Integration sequence (M/N/S)

1. Import upstream application baseline without overwriting the MNS documents or independent group files. Verify upstream lockfile and baseline tests. Do not import the older fork main as if it contains Task 5/6/7.
2. M maps definition IDs and authoritative relationships/end IDs into `Snapshot`; N maps property IDs, role names, linked port/type IDs and feature labels. Maintain a single authority. Direction convention: composition/aggregation source = whole, generalization source = specific, dependency source = client. If shared API uses different conventions, adapt at boundary.
3. Existing `BddDrawing.tsx` retains its block/compartment drawing and viewport. Supply its existing box geometry to `SRelationshipLayer` inside the viewport group in place of legacy relationship iteration. Map its selection callback to current workspace selection. Integrate selection styling. Do not use `readSnapshot` to alter the upstream authority or overwrite manually chosen positions.
4. Wire S inspector actions to M's transactional library commands, N's property update/removal service and M's undo manager. The standalone command store is a development fallback only. Reconnect linked property requires N's transaction to update type/role consistently. Removing a relationship that represents a linked role requires a policy from M/N; never assume deleting the relation is equivalent to deleting the definition.
5. Use M's project reader/writer and migration, retaining S view-only geometry. Validate all property, participant, connector and flow references against actual N/IBD records. Use relationship engine's V1 projection reader only to test legacy geometry/text, not to replace M's project migration.
6. Validate T01–T06 against actual unified app, plus baseline regression, actual browser interaction, screenshot and SVG. Merge only after M/N/S tests and review. No integration merge in this PR.

## Limits

- The demo and isolated JS tests do not prove React/browser build, actual library mutation, actual IBD navigation or complete project migration.
- S13 stores participant/connector IDs and renders an association-block attachment, but actual cross-module referential validation, participant/connector property editing semantics are not yet wired.
- Compact ball/socket currently use relationship endpoints with visible classifier boxes; expanded/compact parity and SysML notation accuracy need visual review in the unified application.
- Manual bends/label offsets are edited in forms; direct bend/label drag handles, arbitrary graph obstacle routing and automatic label collision avoidance are not yet implemented. Box resizing is via inspector.
- Generalization sets and item flow editors use validated JSON; integration with M/N's inspector UX remains.
- Removing a linked role or a definition is delegated to an authoritative service callback; the standalone editor deliberately does not mutate a separate property/definition library.
- No new shared dependency, CI settings, deployment or production merge.

## M-model adapter checkpoint

Added `m-model-adapter.mjs`, using M's actual exported model API (`generateBDD`, `transact`, `validate`, `readLibrary`, `writeLibrary`) with no copied authority. Verified 7/7 tests in isolated V8 against M branch commit `61d636fd239cf78ece231aaaaf00e8bbbefc57fd`, using its actual Station fixture and model source. Existing single-target-end records retain E1/E2/E3; deterministic missing source IDs become explicit on edit. A role end rename/reconnect changes the authoritative M feature and the relationship in one transaction; other role stays unchanged. Composition creation inserts a named part and relation atomically. View hide/reveal and geometry persist without modifying semantic records. Direct linked-role deletion, role reassignment, changes of owner and generalization-set mutations remain blocked pending N/M authority policy. Multiple relationships referencing one property require a cross-relationship transaction. N's feature model is not yet the same schema (operation parameters, nested ports and bounds differ), so no N integration is claimed. The optional featureLines adapter is the seam for N's compartment projection once the schema is reconciled.

## Browser and CI checkpoint

S-specific CI only (`.github/workflows/s-drawing-tests.yml`), with a pinned M checkout for independent cross-group model and browser tests. M/N workflows were not altered. `examples/s-group/m-integration.html` mounts the S editor with M's actual library, transactions, undo/redo and V2 read/write as authority; the standalone S demo remains isolated. The harness uses M source and fixture available in the integration checkout, or the pinned `.m-baseline` used by CI. Browser execution and CI outcome remain pending until the run is inspected.

## GitHub Actions verification

[Run 49579655385](https://github.com/Yeargao/MNS-BDD-Workspace/actions/runs/49579655385), commit `2afbd20f8ada687eec380bff5f69a5cd667ae2d1`: model job SUCCESS, Node 22 syntax checks and all 31 tests (19 + 5 + 7) confirmed in job logs. Browser job failed before running any browser test: `Playwright does not support chromium on ubuntu26.04-x64`. Pin S workflow runner to ubuntu-24.04 to resolve runner incompatibility; browser acceptance remains pending rerun.
