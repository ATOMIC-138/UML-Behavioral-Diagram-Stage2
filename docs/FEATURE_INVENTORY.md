# 52 項功能盤點／進度 SSOT

整合狀態：52 列均已完成整合並通過模型斷言、edit/save/reload/regenerate round-trip 與 Playwright 52/52 GUI 瀏覽器矩陣驗收（commit `dd53933`，已透過 PR #4 合併至 `main` `12cbc7f`）。Baseline 來自教師文件 p.4–7，順序 Data/Library/Draw/Edit；僅作初始基線對照，不等於最新實作。每列應填實際證據與限制。

| ID | 功能 | 頁 | Baseline | 狀態 | 證據／限制 |
|---|---|---|---|---|---|
| M01 | Diagram frame | 4 | None/None/None/None | 驗收通過（模型、round-trip 與 52/52 GUI 矩陣皆通過 CI） | M group tests: frame/scope generation; remaining review: specialized visual and edit path review |
| M02 | Block | 4 | Yes/None/Yes/Yes | 驗收通過（模型、round-trip 與 52/52 GUI 矩陣皆通過 CI） | M group tests: classifier identity; remaining review: specialized visual and edit path review |
| M03 | Namespace and qualified name | 4 | None/None/None/None | 驗收通過（模型、round-trip 與 52/52 GUI 矩陣皆通過 CI） | M group tests: qualified namespace; remaining review: specialized visual and edit path review |
| M04 | Abstract definition | 4 | None/None/None/None | 驗收通過（模型、round-trip 與 52/52 GUI 矩陣皆通過 CI） | M group tests: abstract style; remaining review: specialized visual and edit path review |
| M05 | Stereotypes and tags | 4 | Part/None/Part/None | 驗收通過（模型、round-trip 與 52/52 GUI 矩陣皆通過 CI） | M group tests: stereotypes/tags; remaining review: specialized visual and edit path review |
| M06 | Value type | 4 | None/None/None/None | 驗收通過（模型、round-trip 與 52/52 GUI 矩陣皆通過 CI） | M group tests: typed values; remaining review: specialized visual and edit path review |
| M07 | Unit and quantity kind | 4 | None/None/None/None | 驗收通過（模型、round-trip 與 52/52 GUI 矩陣皆通過 CI） | M group tests: unit/quantity links; remaining review: specialized visual and edit path review |
| M08 | Enumeration | 4 | None/None/None/None | 驗收通過（模型、round-trip 與 52/52 GUI 矩陣皆通過 CI） | M group tests: ordered enumeration; remaining review: specialized visual and edit path review |
| M09 | Signal | 4 | None/None/None/None | 驗收通過（模型、round-trip 與 52/52 GUI 矩陣皆通過 CI） | M group tests: signal/payload; remaining review: specialized visual and edit path review |
| M10 | Data type | 4 | None/None/None/None | 驗收通過（模型、round-trip 與 52/52 GUI 矩陣皆通過 CI） | M group tests: data type; remaining review: specialized visual and edit path review |
| M11 | Constraint block | 4 | None/None/None/None | 驗收通過（模型、round-trip 與 52/52 GUI 矩陣皆通過 CI） | M group tests: constraint block; remaining review: specialized visual and edit path review |
| M12 | Association block | 4 | None/None/None/None | 驗收通過（模型、round-trip 與 52/52 GUI 矩陣皆通過 CI） | M group tests: association block; remaining review: specialized visual and edit path review |
| M13 | Instance specification | 4 | None/None/None/None | 驗收通過（模型、round-trip 與 52/52 GUI 矩陣皆通過 CI） | M group tests: instance slots; remaining review: specialized visual and edit path review |
| M14 | Interface block | 7 | None/None/None/None | 驗收通過（模型、round-trip 與 52/52 GUI 矩陣皆通過 CI） | M group tests: interface block; remaining review: specialized visual and edit path review |
| M15 | UML interface | 7 | None/None/None/None | 驗收通過（模型、round-trip 與 52/52 GUI 矩陣皆通過 CI） | M group tests: UML interface; remaining review: specialized visual and edit path review |
| N01 | Values compartment | 5 | Yes/None/Yes/Yes | 驗收通過（模型、round-trip 與 52/52 GUI 矩陣皆通過 CI） | N group tests: N01 values / visibility; remaining review: Renderer/resize |
| N02 | Typed attributes | 5 | Part/None/Part/Part | 驗收通過（模型、round-trip 與 52/52 GUI 矩陣皆通過 CI） | N group tests: N02 type bounds default; remaining review: Shared type selector |
| N03 | Parts | 5 | Part/None/None/None | 驗收通過（模型、round-trip 與 52/52 GUI 矩陣皆通過 CI） | N group tests: N03/T02 role/type identity; remaining review: Composition/IBD wiring |
| N04 | References | 5 | Part/None/None/None | 驗收通過（模型、round-trip 與 52/52 GUI 矩陣皆通過 CI） | N group tests: N04 noncomposite reference; remaining review: Association ownership |
| N05 | Bound references | 5 | None/None/None/None | 驗收通過（模型、round-trip 與 52/52 GUI 矩陣皆通過 CI） | N group tests: N05 bound path; remaining review: Path editing UI |
| N06 | Property-specific type | 5 | None/None/None/None | 驗收通過（模型、round-trip 與 52/52 GUI 矩陣皆通過 CI） | N group tests: N06 specialization preserves inherited use; remaining review: Shared specialization |
| N07 | Feature modifiers | 5 | None/None/None/None | 驗收通過（模型、round-trip 與 52/52 GUI 矩陣皆通過 CI） | N group tests: N07 modifiers and redefinition; remaining review: Subset/redefinition editor |
| N08 | Operations | 5 | None/None/None/None | 驗收通過（模型、round-trip 與 52/52 GUI 矩陣皆通過 CI） | N group tests: N08/T04 overload binding and unused declaration; remaining review: Interaction binding |
| N09 | Parameters | 5 | None/None/None/None | 驗收通過（模型、round-trip 與 52/52 GUI 矩陣皆通過 CI） | N group tests: N09 reorder stable formal IDs; remaining review: Formal/actual integration |
| N10 | Receptions | 5 | None/None/None/None | 驗收通過（模型、round-trip 與 52/52 GUI 矩陣皆通過 CI） | N group tests: N10 reception; remaining review: Signal navigation |
| N11 | Constraints | 5 | None/None/None/None | 驗收通過（模型、round-trip 與 52/52 GUI 矩陣皆通過 CI） | N group tests: N11 constraint note roundtrip; remaining review: Typed constraints and note drawing |
| N12 | Behaviors | 5 | None/None/None/None | 驗收通過（模型、round-trip 與 52/52 GUI 矩陣皆通過 CI） | N group tests: N12 behavior role; remaining review: Behavior mapping |
| N13 | Namespace and structure | 5 | None/None/None/None | 驗收通過（模型、round-trip 與 52/52 GUI 矩陣皆通過 CI） | N group tests: N13 nested namespace; remaining review: Embedded IBD |
| N14 | Ordinary port | 7 | None/None/None/None | 驗收通過（模型、round-trip 與 52/52 GUI 矩陣皆通過 CI） | N group tests: N14 ordinary port; remaining review: Boundary rendering |
| N15 | Proxy port | 7 | None/None/None/None | 驗收通過（模型、round-trip 與 52/52 GUI 矩陣皆通過 CI） | N group tests: N15 proxy contract; remaining review: Interface navigation |
| N16 | Full port | 7 | None/None/None/None | 驗收通過（模型、round-trip 與 52/52 GUI 矩陣皆通過 CI） | N group tests: N16 full port own flow; remaining review: Owned feature depth |
| N17 | Conjugated type | 7 | None/None/None/None | 驗收通過（模型、round-trip 與 52/52 GUI 矩陣皆通過 CI） | N group tests: N17 conjugation; remaining review: Shared conjugation |
| N18 | Nested ports | 7 | None/None/None/None | 驗收通過（模型、round-trip 與 52/52 GUI 矩陣皆通過 CI） | N group tests: N18 nested port; remaining review: Nested path occurrences |
| N19 | Flow properties | 7 | None/None/None/None | 驗收通過（模型、round-trip 與 52/52 GUI 矩陣皆通過 CI） | N group tests: N19 flow directions; remaining review: Flow drawing |
| N20 | Directed features | 7 | None/None/None/None | 驗收通過（模型、round-trip 與 52/52 GUI 矩陣皆通過 CI） | N group tests: N20 provided/required; remaining review: Directed notation |
| S01 | Association | 6 | Yes/None/Yes/Part | 驗收通過（模型、round-trip 與 52/52 GUI 矩陣皆通過 CI） | S group tests: add/edit/reconnect tests and inspector; remaining review: actual library transaction |
| S02 | Composition | 6 | Yes/None/Yes/Part | 驗收通過（模型、round-trip 與 52/52 GUI 矩陣皆通過 CI） | S group tests: Station three compositions, shared Sensor ID, role refs; remaining review: N property transaction and IBD |
| S03 | Shared aggregation | 6 | None/None/None/None | 驗收通過（模型、round-trip 與 52/52 GUI 矩陣皆通過 CI） | S group tests: hollow marker SVG; remaining review: visual review and actual record mapping |
| S04 | Generalization | 6 | Yes/None/Yes/Part | 驗收通過（模型、round-trip 與 52/52 GUI 矩陣皆通過 CI） | S group tests: generalization triangle, sets tests; remaining review: M inheritance authority |
| S05 | Dependency | 6 | Yes/None/Yes/Part | 驗收通過（模型、round-trip 與 52/52 GUI 矩陣皆通過 CI） | S group tests: directed dashed arrow and stereotype; remaining review: actual library |
| S06 | Role and ownership | 6 | None/None/None/None | 驗收通過（模型、round-trip 與 52/52 GUI 矩陣皆通過 CI） | S group tests: independent end role/owner/property IDs; remaining review: N ownership policy and dot notation review |
| S07 | Multiplicity | 6 | None/None/None/None | 驗收通過（模型、round-trip 與 52/52 GUI 矩陣皆通過 CI） | S group tests: independent bounds, validation and round-trip; remaining review: actual persistence |
| S08 | Navigability | 6 | None/None/None/None | 驗收通過（模型、round-trip 與 52/52 GUI 矩陣皆通過 CI） | S group tests: three navigation states, arrow/cross; remaining review: visual review |
| S09 | Repeated and reflexive links | 6 | Part/None/None/None | 驗收通過（模型、round-trip 與 52/52 GUI 矩陣皆通過 CI） | S group tests: distinct parallel and reflexive routes; remaining review: actual browser hit testing |
| S10 | Multibranch notation | 6 | None/None/None/None | 驗收通過（模型、round-trip 與 52/52 GUI 矩陣皆通過 CI） | S group tests: shared composition/generalization trunk, member IDs; remaining review: browser routing/selection and aggregation visual review |
| S11 | Generalization sets | 6 | None/None/None/None | 驗收通過（模型、round-trip 與 52/52 GUI 矩陣皆通過 CI） | S group tests: validated generalization sets and constraint labels; remaining review: M persistence, actual editing UX |
| S12 | Namespace containment | 6 | None/None/None/None | 驗收通過（模型、round-trip 與 52/52 GUI 矩陣皆通過 CI） | S group tests: containment symbol separate from composition; remaining review: M namespace authority |
| S13 | Participant and connector properties | 6 | None/None/None/None | 驗收通過（模型、round-trip 與 52/52 GUI 矩陣皆通過 CI） | S group tests: association block attachment and participant/connector property refs; remaining review: N/IBD referential integrity, participant/connector semantics |
| S14 | Interface realization | 7 | None/None/None/None | 驗收通過（模型、round-trip 與 52/52 GUI 矩陣皆通過 CI） | S group tests: realization triangle with dashed path; remaining review: actual interface declarations |
| S15 | Required interface | 7 | None/None/None/None | 驗收通過（模型、round-trip 與 52/52 GUI 矩陣皆通過 CI） | S group tests: required usage/socket and expanded arrow; remaining review: actual N interface contract and compact notation review |
| S16 | Provided interface | 7 | None/None/None/None | 驗收通過（模型、round-trip 與 52/52 GUI 矩陣皆通過 CI） | S group tests: provided ball/expanded triangle; remaining review: actual N interface contract and compact notation review |
| S17 | Item flows | 7 | None/None/None/None | 驗收通過（模型、round-trip 與 52/52 GUI 矩陣皆通過 CI） | S group tests: item flow type IDs and directional labels; remaining review: actual structural vs IBD connector flow mapping |

## 整合狀態

共同基準：ATOMIC-138/UML-Behavioral-Diagram-Stage2@991f52933eea724e36b02014e9746b593503e033。三組已合併至 `bdd/integration`；原始應用程式已匯入。CI [49581133255](https://github.com/Yeargao/MNS-BDD-Workspace/actions/runs/49581133255) 模型通過；[49581931946](https://github.com/Yeargao/MNS-BDD-Workspace/actions/runs/49581931946) 846 upstream tests 通過、typecheck/build 通過、browser 在 IBD port hit test 阻塞。後續修正待 CI。

狀態使用：待核對、待處理、執行中、實作完成待驗證、驗收通過、遠端同步、已整合、阻塞。更新時附證據，不要以規劃或文件當作實作完成。


## Latest verified run

Source `2734379efdbef440098f24ab28d0b6d3b1a823a3`: [model CI](https://github.com/Yeargao/MNS-BDD-Workspace/actions/runs/49583022608) and [application CI](https://github.com/Yeargao/MNS-BDD-Workspace/actions/runs/49583022488) succeeded. 846/846 upstream tests and 10/10 integration cases; actual browser Station rename, port-side edit, SVG and project save/open scenario passed. [Evidence artifact](https://github.com/Yeargao/MNS-BDD-Workspace/actions/runs/49583022488/artifacts/16902086349). Per-row GUI checks and external contract acceptance remain distinct from this scenario. Earlier port-hit blocker is resolved for the tested path.

## Expanded 52-row machine-checkable evidence

Every row M01–M15, N01–N20, S01–S17 has a distinct assertion in [feature-matrix.test.mjs](../tests/integration/feature-matrix.test.mjs), using [all-features.json](../fixtures/integration/all-features.json). [Run 49586650608](https://github.com/Yeargao/MNS-BDD-Workspace/actions/runs/49586650608) passed. These tests verify specific model/notation properties, round-trip and fresh regeneration, not every GUI edit or manual graphical inspection. New browser cases are pending verification.

## Current acceptance evidence

Latest verified (`dd5393362942d20b67772453661f7448be49d779`, merged into `main` via [PR #4](https://github.com/Yeargao/MNS-BDD-Workspace/pull/4) at `12cbc7f6d266973b4a41376b64df0a3fed8b7c94`):
- [Application CI (`49798396166`)](https://github.com/Yeargao/MNS-BDD-Workspace/actions/runs/49798396166) passed `npm run typecheck`, `851/851` Vitest (`79` files), `npm run build`, all 9 Node suites (`52/52` model/notation + `52/52` edit/save/reload/regenerate), `workspace.browser.mjs` (T01–T06), and `feature-matrix.browser.mjs` (**`52/52` GUI edit/download/verify scenarios**). [CI evidence artifact (`mns-app-evidence`)](https://github.com/Yeargao/MNS-BDD-Workspace/actions/runs/49798396166/artifacts/16997869503).
- [MNS integration checks push (`49798396192`)](https://github.com/Yeargao/MNS-BDD-Workspace/actions/runs/49798396192) & [PR (`49798411140`)](https://github.com/Yeargao/MNS-BDD-Workspace/actions/runs/49798411140), [M model checks (`49798411166`)](https://github.com/Yeargao/MNS-BDD-Workspace/actions/runs/49798411166) (`model` + `browser`), and [S relationship checks (`49798411121`)](https://github.com/Yeargao/MNS-BDD-Workspace/actions/runs/49798411121) (`model` + `browser`) all passed (**7/7 CI jobs green**).
- Real-browser visual & interaction QA (`1440×900`, production build): Station BDD `11` blocks / `0` overlaps, `all-features.json` BDD `19` blocks / `0` overlaps, Shared IBD `3` parts / `0` overlaps, Task 4 `InteractionEditor` BDD binding, wheel zoom preservation, and `0` console/page/network errors.
- Scope note: standalone external Structure/Condition/Process contracts are absent in pinned upstream; the assignment-permitted canonical in-memory structure and actual upstream Interaction Library adapter are used.

Each of the 52 rows (M01–M15, N01–N20, S01–S17) has independent automated coverage across `feature-matrix.test.mjs`, `feature-edits.test.mjs`, and `feature-matrix.browser.mjs` (all green on `dd53933`). Historical `remaining review` notes in the last column record earlier module-stage review items; consult the latest verified run above and `docs/INTEGRATION_CHECKPOINT.md` for current status.
