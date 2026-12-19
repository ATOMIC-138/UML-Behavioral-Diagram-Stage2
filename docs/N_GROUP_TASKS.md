# N 組工作說明｜Properties、Operations、Ports 與 Inspector

> 建議分工，非教師指定組別細項。來源：TaskBlockDefintionDiagram--MNS.docx，頁碼見各列。2026-12-15 初始化；尚未核對最新程式碼。

## 目標

N 組負責結構化宣告編輯與 compartment 呈現；透過共用 record API 更新，不把文字或 diagram geometry 當作資料來源。

## 功能清單（20 項）

原始 baseline 欄位依序為 Data / Library / Draw / Edit；Yes、Part、None 是教師文件當時的盤點，不代表目前進度。每列均須檢查 model mapping、generation、drawing、editing、persistence 及 fresh regeneration。

| ID | 功能 | 原始頁碼 | Baseline | 驗收要求 |
|---|---|---|---|---|
| N01 | Values compartment | 5 | Yes/None/Yes/Yes | 重用 divider、heading、尺寸計算；依穩定順序生成 value properties。 |
| N02 | Typed attributes | 5 | Part/None/Part/Part | 個別修改 name、visibility、type ID、bounds、default；type selector 與導覽。 |
| N03 | Parts | 5 | Part/None/None/None | composite property 的 role、type、multiplicity，與 S 的 composition end 及 IBD role 共用 ID。 |
| N04 | References | 5 | Part/None/None/None | 區分 noncomposite reference；不能因出現在 block 中而推定 ownership。 |
| N05 | Bound references | 5 | None/None/None/None | 保存 bound property path、path multiplicity，顯示 binding。 |
| N06 | Property-specific type | 5 | None/None/None/None | 顯示 local specialization、base classifier；局部 override 不影響其他使用者。 |
| N07 | Feature modifiers | 5 | None/None/None/None | derived、read-only、ordered、unique、union、subset、redefinition。 |
| N08 | Operations | 5 | None/None/None/None | 個別 signature 編輯，名稱、typed parameters、result 及 distinct overload IDs。 |
| N09 | Parameters | 5 | None/None/None/None | order、direction、type、bounds、default；重排後 formal parameter IDs 不變。 |
| N10 | Receptions | 5 | None/None/None/None | 列出 received signals，連結 declaration，區分 callable operation。 |
| N11 | Constraints | 5 | None/None/None/None | named constraints、expressions、typed constraint property、attached note。 |
| N12 | Behaviors | 5 | None/None/None/None | 區分 classifier behavior 與 owned behaviors；按 definition ID 導覽。 |
| N13 | Namespace and structure | 5 | None/None/None/None | nested classifiers 或 embedded structural view；重用 IBD machinery。 |
| N14 | Ordinary port | 7 | None/None/None/None | named typed port、owner、multiplicity，boundary 或 compartment。 |
| N15 | Proxy port | 7 | None/None/None/None | proxy、interface block type，exposed features 可檢視。 |
| N16 | Full port | 7 | None/None/None/None | full、type reference，保存 port 本身 features。 |
| N17 | Conjugated type | 7 | None/None/None/None | base contract 連結，適用方向反轉而不改原始 contract。 |
| N18 | Nested ports | 7 | None/None/None/None | subports、expanded compartments，保存 declaration paths。 |
| N19 | Flow properties | 7 | None/None/None/None | in/out/inout、name、type；各 feature 各自方向。 |
| N20 | Directed features | 7 | None/None/None/None | operations、receptions、properties 的 provided/required/combined。 |

## 實作及協作工作

- [ ] 核對 src/ui/BlockDefinitionWorkspace.tsx、src/shared/interaction/types.ts 及 IBD 對接現況。
- [ ] 新增/編輯/刪除 Property、Operation、Parameter、Port 及相關宣告；直接建立 declaration，不只是改字串。
- [ ] Compartment 可顯示、隱藏、排序、過濾 inherited；不刪除底層 record；通知 S 尺寸重算。
- [ ] Structure-first：Interaction 以 operation ID 選擇 signature，實際 arguments 與 formal parameters 分離。Behavior-first：保存 proposed requirement 及來源、owner 建議；有多個候選須由設計者決定，不能自動確認。
- [ ] IUT 依 call site 的 role、receiver type 選擇 operation；保留 condition、process、signal 明確連結；guard 提及變數不可自動生成 attribute。
- [ ] 改名 R1 只改一個角色；改名 P1 同步兩個 IBD occurrences；保留原連線；移動 IBD 單一 port 不改 BDD declaration。
- [ ] 與 M/S 共同處理繼承、刪除影響、undo 與 round-trip。

## 最終交付

- [ ] Property/Operation/Parameter/Port/Compartment Inspector 原始碼
- [ ] Type selector、declared/inherited/proposed 管理及 cross-view 連結
- [ ] Property、overload、port、Station 角色範例
- [ ] N_REPORT.md、N_INVENTORY.md 或共用 inventory 的 N01–N20 證據
- [ ] T02、T04 測試與編輯/同步截圖；協助 T03、T05、T06

## Git 與交接

建議實作分支：`bdd/n-features`（尚未建立）。先確認共同基準 SHA、既有功能及 CI。不得直接修改其他組負責模組或競爭性改寫共用 schema；介面調整須記錄。每次交接提供 repo、branch、commit、PR、測試指令/結果、inventory row 與已知限制。

參閱 [共用契約](SHARED_RECORD_SPEC.md)、[整合驗收](ACCEPTANCE_AND_DELIVERABLES.md)、[進度清單](FEATURE_INVENTORY.md)。
