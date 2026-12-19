# M 組工作說明｜資料模型、Classifier、生成及持久化

> 建議分工，非教師指定組別細項。來源：TaskBlockDefintionDiagram--MNS.docx，頁碼見各列。2026-12-15 初始化；尚未核對最新程式碼。

## 目標

M 組負責共用 Schema 的 BDD 端契約、Classifier 編輯、Scope Generator、繼承解析、V1 遷移及儲存。共用 Library 的權威資料與外組介面須依既有實作對接，不另建競爭性資料來源。

## 功能清單（15 項）

原始 baseline 欄位依序為 Data / Library / Draw / Edit；Yes、Part、None 是教師文件當時的盤點，不代表目前進度。每列均須檢查 model mapping、generation、drawing、editing、persistence 及 fresh regeneration。

| ID | 功能 | 原始頁碼 | Baseline | 驗收要求 |
|---|---|---|---|---|
| M01 | Diagram frame | 4 | None/None/None/None | 選擇 scope、context kind、subject，生成 bdd 標頭並可重新命名 view。 |
| M02 | Block | 4 | Yes/None/Yes/Yes | 重用 block symbol，heading 及 compartments 綁定 definition ID。 |
| M03 | Namespace and qualified name | 4 | None/None/None/None | 支援 package scope、owned types、qualified names，區分同名 Sensor。 |
| M04 | Abstract definition | 4 | None/None/None/None | 保存 abstract flag、名稱樣式及重新命名後狀態。 |
| M05 | Stereotypes and tags | 4 | Part/None/Part/None | kind-specific heading、applied stereotypes 與可編輯 tagged values。 |
| M06 | Value type | 4 | None/None/None/None | valueType、base type、unit、quantity kind 及 property type 參照。 |
| M07 | Unit and quantity kind | 4 | None/None/None/None | 保存 unit symbol、quantity reference，避免複製定義。 |
| M08 | Enumeration | 4 | None/None/None/None | literal 個別編輯、順序、型別及 default 參照保留。 |
| M09 | Signal | 4 | None/None/None/None | signal、typed payload，供 reception 及 behavior use 選擇。 |
| M10 | Data type | 4 | None/None/None/None | structured data、primitive type references。 |
| M11 | Constraint block | 4 | None/None/None/None | constraintBlock、parameters、expressions 及 constraint property 連結。 |
| M12 | Association block | 4 | None/None/None/None | 保存 association block 本身 features 與 participants，S 組提供 attached notation。 |
| M13 | Instance specification | 4 | None/None/None/None | 具名 instance 與 slots、classifier link，區分 type 和 role；依文件 where present。 |
| M14 | Interface block | 7 | None/None/None/None | interfaceBlock 定義及可選為 proxy port type，N 組編輯 exposed features。 |
| M15 | UML interface | 7 | None/None/None/None | interface 定義及 operations/receptions，與 interface block ID 區分。 |

## 實作及協作工作

- [x] 核對 src/bdd/model.ts、shared/projectDocument.ts、shared/diagramContract.ts 的現況及測試；避免重做。
- [ ] 設計並維護共用 record 契約，N/S 提供領域欄位需求；與 Library/IBD 契約相容。
- [x] Scope generator 支援 package、block 或選定 definitions；僅 Structure Library 即可生成，無 equation 或座標也可。
- [x] 以 ID 解參照、解析繼承及局部重新定義；同一 definition 在不同 view 不可複製。
- [ ] 編輯/儲存/重新生成；保留 view geometry；版本化 reader/writer、V1 原始未解析文字及位置、Smart Open、standalone BDD。
- [ ] 與 N/S 合作驗證跨 view 更新；支援交易一致性、引用檢查及 undo 資料操作。

## 最終交付

- [x] 資料模型與 Generator 原始碼
- [ ] Classifier 編輯及 persistence/migration
- [ ] 共用規格與資料範例（Station、inheritance、legacy-v1）
- [x] M_REPORT.md、共用 inventory 的 M01–M15 部分證據
- [ ] T01、T03、T06（migration 部分）測試及截圖/紀錄

## Git 與交接

建議實作分支：`bdd/m-model`（已建立並推送）。先確認共同基準 SHA、既有功能及 CI。不得直接修改其他組負責模組或競爭性改寫共用 schema；介面調整須記錄。每次交接提供 repo、branch、commit、PR、測試指令/結果、inventory row 與已知限制。

參閱 [共用契約](SHARED_RECORD_SPEC.md)、[整合驗收](ACCEPTANCE_AND_DELIVERABLES.md)、[進度清單](FEATURE_INVENTORY.md)。

## 最新 Checkpoint

- 實作分支 `bdd/m-model`；上游基準 `fb863a23c889b526361fe18676b678b5d6852847`，目標基準 `7596a6877daa967b3809ac01c0d4a2d8b58fb2d7`。
- M01–M15 模型層與初版 16 項 JS 測試通過；classifier inspector、fixture、V1 migration、V2 persistence、CI workflow 已提交。完整編輯器接線、Smart Open、IBD、SVG、browser acceptance 未完成；共同 app baseline 尚待匯入。
- CI 定義已提交（2ba0039b82991e24d2e3701132a775c84440d8b1），查詢時尚無 workflow run。不可標記 CI pass。詳細見 [M_REPORT.md](M_REPORT.md)。
