# 整合驗收及最終交付

來源：教師文件 p.8–10。以下六項為教師要求；分工及文件名稱為建議。模型層、851 項 Vitest、52/52 編輯與 52/52 GUI 瀏覽器矩陣均已通過 CI（詳見下方最新驗收狀態與 checkpoint）。

| ID | 驗收情境 | 預期結果 | 主責／協助 |
|---|---|---|---|
| T01 Library only | Station 無 equations/圖形座標；清除座標再生成 | 1 Sensor definition、2 Sensor roles、3 Station compositions | M／S、N |
| T02 Shared structure | 三項 rename、開 IBD 再回 BDD、save/reopen | IDs、role、port、connector links 保留，局部位置互不影響 | N／M、S |
| T03 Inheritance | Specialized Sensor、inherited value、local redefinition | 原始及其他 specialized types 不變 | M／N |
| T04 Operation uses | 兩 overload、一 unused operation；Interaction bind 其中一個，編輯另一個 | 明確 binding、unused declaration 和 signature 保存 | N／M |
| T05 Relationship ends | 自我關聯、不同角色與 multiplicities；移動 labels、改一端再 reopen | 另一端、navigability、relationship ID 不變 | S／M、N |
| T06 Migration and export | 開 V1、保留文字和位置、選定 features 綁 type、save/reopen、SVG | records、畫面 notation、SVG 一致；未解析文字保留 | M、S／N |

## Station 共同模型規格（示例 ID）

- Blocks B1 Station、B2 Sensor、B3 Controller；三個 definition。
- R1 left:Sensor[1]、R2 right:Sensor[1]、R3 control:Controller[1]；三條 composition 各有 ID，filled diamond 在 Station；R1/R2 指 B2。
- Sensor value sampleRate:Frequency；Frequency 為 value type。O1 read(channel:Integer):Sample；參數及結果有 type reference。
- I1 SampleLink：out reading:Sample(T1)、in reset:Reset(T2)；保留 conjugated contract。
- P1 Sensor.data:SampleLink、P2 Controller.leftIn、P3 Controller.rightIn（後兩者用 conjugated contract）；三者皆 proxy port。
- IBD connectors：left.data → control.leftIn、right.data → control.rightIn；不推導新的 type associations。
- Rename B2 Sensor → Probe：兩個 role type labels 更新，仍指 B2。Rename R1 left → primary：只改 R1 對應 row/end/occurrence、既有連接保留。Rename P1 data → samples：兩個 IBD port labels 更新；移動一個不影響另一個。
- Hide parts compartment：三條 composition 仍存在；reveal 後不產生重複 role。

可執行 fixture：[Station](../fixtures/integration/station.json) 與 [All Features](../fixtures/integration/all-features.json)。`tests/integration/cases.mjs`、`tests/integration/workspace.browser.mjs` 與 `tests/integration/feature-matrix.browser.mjs` 已於 CI 通過 T01–T06 與 52/52 逐項 GUI 驗收；跨外部獨立 Library 契約因 pinned upstream 尚未提供外部 API，目前採作業允許之 canonical in-memory structure 與實際 upstream Interaction Library adapter。

## 最終交付（教師指定）

1. Integrated BDD Generator and Editor：整合程式碼。
2. Shared Record Specification：已確認的共用 record/ID/介面規格。
3. Reproducible Models：Station、inheritance、overloads、reflexive、legacy-v1 等可載入 fixtures。
4. Automated Tests：測試程式、命令、實際結果。
5. Completed Inventory with Evidence：52 列逐項證據及精確限制。

展示 library generation、direct editing、fresh regeneration。證據建議包含 branch、commit SHA、環境、命令、fixture、expected/actual、測試 ID、截圖/SVG 路徑及限制。未執行的測試不得標 pass。建議最後提供 README、REPORT.md、各組 contributions、SVG 和必要截圖；PDF/ZIP/PR 提交與截止日期未在此教師文件指定。

## 範圍外

Parser/equations、constraint solver、完整 parametric 或 behavioral diagram 不由 BDD 組實作；完整 IBD editor 不在 BDD 範圍，但必須對接共用 role/port/type declarations、navigation 與 acceptance。

## Follow-up acceptance status

Latest verified (`dd5393362942d20b67772453661f7448be49d779`, merged into `main` via [PR #4](https://github.com/Yeargao/MNS-BDD-Workspace/pull/4) at `12cbc7f6d266973b4a41376b64df0a3fed8b7c94`): all **5 workflows / 7 CI jobs** passed:
- [Application CI (`49798396166`)](https://github.com/Yeargao/MNS-BDD-Workspace/actions/runs/49798396166): `npm run typecheck`, `851/851` Vitest (`79` test files, including `tests/shared/mnsP0P1P2.test.ts`), `npm run build`, all 9 M/N/S/integration Node suites (`52/52` model/notation + `52/52` edit/save/reload/regenerate), `workspace.browser.mjs` (T01–T06), and `feature-matrix.browser.mjs` (`52/52` GUI edit/download/verify scenarios) all passed. [CI evidence artifact (`mns-app-evidence`)](https://github.com/Yeargao/MNS-BDD-Workspace/actions/runs/49798396166/artifacts/16997869503).
- [MNS integration checks push (`49798396192`)](https://github.com/Yeargao/MNS-BDD-Workspace/actions/runs/49798396192) & [PR (`49798411140`)](https://github.com/Yeargao/MNS-BDD-Workspace/actions/runs/49798411140): `model` passed.
- [M model checks (`49798411166`)](https://github.com/Yeargao/MNS-BDD-Workspace/actions/runs/49798411166) (`model` + `browser` `tests/m/inspector.browser.mjs`) and [S relationship checks (`49798411121`)](https://github.com/Yeargao/MNS-BDD-Workspace/actions/runs/49798411121) (`model` + `browser` `tests/s-group/relationship.browser.mjs`): all passed.
- Post-integration P0–P2 & CI fixes (`6fc03c0`, `dd53933`) verified in real Chromium (`1440×900`): 6 diagram tabs aligned on one row; Station BDD `11` blocks / `0` overlaps; `all-features.json` BDD `19` blocks / `0` overlaps; Shared IBD `3` parts / `0` overlaps; canvas ↔ Structure Library selection sync; BDD wheel zoom preserved across `Save declaration`; direct label/bend/part drag & connector selection; Task 4 `InteractionEditor` BDD Operation/Signal binding (`O1`/`O2`/`O3`/`IOp`/`T2`); explicit `label[for]` select associations and visible checkbox labels; `0` console errors, `0` page errors, `0` failed network requests.
- Known scope boundary: standalone external Structure/Condition/Process contracts are absent in pinned upstream; the assignment-permitted canonical in-memory structure and actual upstream Interaction Library adapter are used.
