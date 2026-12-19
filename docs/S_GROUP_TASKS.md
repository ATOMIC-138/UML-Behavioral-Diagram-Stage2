# S 組工作說明｜Relationships、Renderer、Layout 與整合

> 建議分工，非教師指定組別細項。來源：TaskBlockDefintionDiagram--MNS.docx，頁碼見各列。2026-12-15 初始化；尚未核對最新程式碼。

## 目標

S 組負責圖形、關係端點、Layout、匯出及整合；不得因畫面移動或隱藏而改變語意模型。

## 功能清單（17 項）

原始 baseline 欄位依序為 Data / Library / Draw / Edit；Yes、Part、None 是教師文件當時的盤點，不代表目前進度。每列均須檢查 model mapping、generation、drawing、editing、persistence 及 fresh regeneration。

| ID | 功能 | 原始頁碼 | Baseline | 驗收要求 |
|---|---|---|---|---|
| S01 | Association | 6 | Yes/None/Yes/Part | 保留 association ID、兩端、name，允許 reconnect。 |
| S02 | Composition | 6 | Yes/None/Yes/Part | whole 端實心菱形；part role 綁定 N 的 property ID，允許相同 type 的不同 roles。 |
| S03 | Shared aggregation | 6 | None/None/None/None | aggregate 端空心菱形，與 composition 分開記錄。 |
| S04 | Generalization | 6 | Yes/None/Yes/Part | 空心三角形指向 general；specific 為 source，與 M 解析繼承。 |
| S05 | Dependency | 6 | Yes/None/Yes/Part | client 到 supplier 的虛線箭頭，保留方向及 stereotype。 |
| S06 | Role and ownership | 6 | None/None/None/None | end 名稱在正確 classifier 旁；ownership 不由畫面左右決定。 |
| S07 | Multiplicity | 6 | None/None/None/None | 兩端獨立編輯和正確顯示 bounds。 |
| S08 | Navigability | 6 | None/None/None/None | navigable、non-navigable、unspecified 分開，不從 click order 推論。 |
| S09 | Repeated and reflexive links | 6 | Part/None/None/None | 同一對 blocks 可有多條合法關係；self association 分端與獨立 routing。 |
| S10 | Multibranch notation | 6 | None/None/None/None | composition、shared association、generalization 共用主幹仍保留各 relationship ID。 |
| S11 | Generalization sets | 6 | None/None/None/None | 保存 set name、disjointness、completeness constraints。 |
| S12 | Namespace containment | 6 | None/None/None/None | namespace ownership 與 part association 區分，移動不改 ownership。 |
| S13 | Participant and connector properties | 6 | None/None/None/None | association-block end refs、connector property 與 structural connector links。 |
| S14 | Interface realization | 7 | None/None/None/None | 正確 realization symbol，連結 implementing classifier 與 interface。 |
| S15 | Required interface | 7 | None/None/None/None | 保存 usage relationship，compact labeled socket。 |
| S16 | Provided interface | 7 | None/None/None/None | compact labeled ball 與 expanded notation 共用 contract。 |
| S17 | Item flows | 7 | None/None/None/None | association conveyed types、source/destination；IBD 個別 connector flow 不混合。 |

## 實作及協作工作

- [ ] 核對 src/bdd/BddDrawing.tsx、src/ui/BlockDefinitionWorkspace.tsx 既有繪圖及操作功能，重用而非重寫。
- [ ] 關係及其 endpoints 可直接建立、編輯、reconnect；穩定 ID；修正 baseline 拒絕第二條 composition 的問題（先確認仍存在）。
- [ ] 支援自動初始 placement、manual move/resize、bend points、label offsets、pan/zoom/Fit；長 signature 或新 compartment 不遮擋符號；refresh 保留手動調整。
- [ ] 不同命令：hide presentation、remove role、delete definition；刪除前列影響，與 M/N 交易及 undo 整合。
- [ ] 匯出不含 editing handles 的 SVG；與 M 檢查 migration 後圖形、model、SVG 一致。
- [ ] 整合三組模組，保留既有 workspace 功能；同 pair 多條線分開選取；IBD wiring 不自動生成 BDD type association。

## 最終交付

- [ ] Relationship/End Inspector、Renderer、Layout、SVG Export 原始碼
- [ ] Relationship、reflexive、parallel link 範例與 SVG
- [ ] S_REPORT.md、S_INVENTORY.md 或共用 inventory 的 S01–S17 證據
- [ ] T05、T06（export 部分）測試與截圖；協助 T01、T02
- [ ] 整合分支與完整 workspace 操作證據

## Git 與交接

建議實作分支：`bdd/s-drawing`（尚未建立）。先確認共同基準 SHA、既有功能及 CI。不得直接修改其他組負責模組或競爭性改寫共用 schema；介面調整須記錄。每次交接提供 repo、branch、commit、PR、測試指令/結果、inventory row 與已知限制。

參閱 [共用契約](SHARED_RECORD_SPEC.md)、[整合驗收](ACCEPTANCE_AND_DELIVERABLES.md)、[進度清單](FEATURE_INVENTORY.md)。
