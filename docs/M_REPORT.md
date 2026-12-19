# M group — core delivery checkpoint

Upstream inspected: Yeargao/UML-Behavioral-Diagram-Stage2 main fb863a23c889b526361fe18676b678b5d6852847; KN branch 67a7101154e130cd2faa64513638c02cb8cba089 has identical BDD model/renderer/workspace/test blobs. No shared Structure Library, IBD or projectDocument found in that tree. Target base: 7596a6877daa967b3809ac01c0d4a2d8b58fb2d7. Existing V1 model is manual drawing only. No common full application baseline has been imported. M uses permitted replaceable in-memory library, not a competing upstream store.

## Delivered
- src/bdd/structureModel.mjs: record storage, classifier kinds, ID validation, scopes, frame and node projection, explicit links, inherited features/local redefinition, atomic transactions/undo/redo, V1 raw preservation and V2 JSON round trip.
- fixtures/m/{station,inheritance,legacy-v1}.json: reproducible inputs; station fixture is M-side subset (no actual IBD connectors or operation bindings).
- tests/m/structureModel.test.mjs: 16 checks executed against the function implementations in the cloud JS isolate before writing Git objects; all passed. Exact exported module and test files generated from the same function definitions. Node command for reproduction: node tests/m/structureModel.test.mjs. GitHub Actions execution and full app regression not yet verified.

## Boundaries / blockers
- M01–M15 model-level only; classifier editor controls, actual React workspace wiring, full specialized notation, export, Smart Open V2 dispatch, external library/IBD integration and browser screenshots are NOT verified or complete. Legacy drawing projection is deliberately lossy and must never be used for saving the canonical V2 library. Existing renderer supports only four link kinds and static block heading; S owns notation.
- Contract is proposed M-side API. N/S should use stable IDs, not create their own source of truth; features/relationship semantics require their domain validation. No final approval of shared schema assumed.
- Target is documentation-only; container DNS cannot clone github.com. No full dependency installation or app build was possible. Do not merge main until common baseline and wiring are agreed. No changes to original repository or N/S branches.

## Evidence
- PASS (cloud JS isolate): M01 frame and scopes
- PASS (cloud JS isolate): M02/T01 one definition, two roles, three compositions
- PASS (cloud JS isolate): M03 qualified names and duplicate names
- PASS (cloud JS isolate): M04/M05 abstract stereotypes tags survive
- PASS (cloud JS isolate): M06/M07 typed value, unit and quantity identity
- PASS (cloud JS isolate): M08 enum order, literal rename and default
- PASS (cloud JS isolate): M09/M10 typed signal payload and structured data
- PASS (cloud JS isolate): M11 constraint block
- PASS (cloud JS isolate): M12 association block participants
- PASS (cloud JS isolate): M13 instance slots
- PASS (cloud JS isolate): M14/M15 distinct interface kinds
- PASS (cloud JS isolate): T02 rename type and role by stable identity
- PASS (cloud JS isolate): T03 inherited feature and local redefinition
- PASS (cloud JS isolate): T06 V1 text and geometry, fresh round trip
- PASS (cloud JS isolate): atomic update, ID validation, undo/redo
- PASS (cloud JS isolate): reject namespace/inheritance cycles

## Follow-up delivery

- `src/bdd/classifierInspector.mjs`: controlled DOM inspector for direct classifier creation/editing, namespace, abstract, stereotype/tag, specialized type references, enum literals, constraint parameters/expressions, association participants, instance slots, payload/data fields, ordered features, frame name/scope. Errors are surfaced without mutating the store. Host controls authoritative library and undo history.
- `demo/m-inspector.html`: dependency-free development harness; serve repository root using `python -m http.server 8000` and open `http://localhost:8000/demo/m-inspector.html`. Load fixture, edit, undo/redo, save V2 and open V1/V2. Preview is model JSON, not final notation. Browser execution is unverified here.
- Generator now includes classifier metadata and uses explicit specialized feature order. Initial cloud JS tests preceded this change; follow-up Node/browser checks are pending. No final BDD GUI or real external library validation claimed.

## CI checkpoint

`.github/workflows/m-model-tests.yml` adds Node 22 syntax checks, the 16 model tests, and 3 fixture round trips. At checkpoint, GitHub Actions API returned zero runs for `bdd/m-model`; no CI pass is claimed. A connector-created push may not trigger a workflow, depending on token/event policy. Reproduce with `node --check src/bdd/structureModel.mjs`, `node --check src/bdd/classifierInspector.mjs`, `node tests/m/structureModel.test.mjs`. A shared app baseline, real library adapter, unified React workspace and renderer remain integration prerequisites.

## Verified CI update

Run [49578421432](https://github.com/Yeargao/MNS-BDD-Workspace/actions/runs/49578421432) at 9ffd80e60da9a25270dd49ea5c341ba1ca2bf2c2 succeeded: Node 22 syntax checks, 16 model checks, 3 fixture round trips. Draft [PR #2](https://github.com/Yeargao/MNS-BDD-Workspace/pull/2) is open. Added separate Playwright harness acceptance and artifact capture; browser result not yet known. Final unified application browser acceptance remains blocked by baseline import.
