# Julie 七項需求接手驗收

2026-12-24 · `ghip/c-complete-julie-work` · 基底 `a71a156d2d4647a0a672f189618fb2fc705ffab1`。以下狀態限此分支的 Required result。未合併 5.9、9.5 或共同分支，未改共同矩陣。

| ID | 分支驗收 | 實測結果 |
|---|---|---|
| 6.4 Object Node | VERIFIED | 共用具型別物件與動作分開，四條物件流端點及 Pin ID 往返一致。 |
| 6.5 Object State | VERIFIED | 分別改名稱、型別及狀態，SVG 狀態獨立顯示。 |
| 6.7 Data Store Node | VERIFIED | 改名後保留 datastore 標記及關聯流。見[物件測試](../../tests/browser/activity-object-store.cjs)。 |
| 6.8 Activity Parameter Node | VERIFIED | v1 宣告、重綁、建立、改名、改方向及型別、拒絕不相容連線、歷史、JSON 與跨工作階段專案、雙版邊界位置均通過。外部團隊尚未確認此格式。 |
| 6.14 Notes and Comments | VERIFIED | 共用轉換註解、附著註解和獨立註解可保存、重開和重建。[案例](notes/README.md) |
| 9.4 Edge Weight | VERIFIED | 表達式與 guard、限制、機率獨立，控制流與物件流投影通過。[案例](edge-weight/README.md) |
| 9.12 Probability | VERIFIED | 選定 Edge ID 的機率在換分支目標後保持不變。測過 0、1、無效值、清除、Undo／Redo、重開與雙版重建。 |

## 6.8 宣告契約

[JSON Schema](parameters/activity-declaration-v1.schema.json) 與 [TypeScript 讀取器](../../src/activity/activityDeclaration.ts) 定義本專案的 v1 輸入。識別值由來源提供，同一活動內 Parameter ID 必須唯一，可同名。方向接受 in、out、inout、return。未提供參數節點清單時，以下為可貼入 PA Context 的最小範例，程序使用 `iWork . C`。

```json
{"interactions":{"iWork":"Review"},"options":{"activityDeclaration":{"version":1,"id":"review","name":"Review","parameters":[{"id":"input","name":"Report","direction":"in","typeId":"Document"}]}}}
```

顯式指定 `options.dataBindings` 時，以其 nodes[].parameterId 綁定宣告，edges 仍用節點和 Pin ID。未指定時為各參數產生節點。舊版 dataBindings.activity 和原 Layout v2 繼續可讀，不允許同時提供兩個宣告來源。編輯後的宣告保存於 activityData.graph.meta.activity，來源 Context 保留原值。正式跨組互通仍需對方實際樣本。

在 PA 選「6.8 · 活動參數節點（宣告 v1）」後選參數節點，或點資料圖空白處，展開「新增活動參數節點」。新增時自動分配獨立 ID，Inspector 可改綁宣告、編輯名稱、方向及型別。驗收案例新建 Audit，改為 return 與 AuditTrail，在新瀏覽器工作階段重開。[Smart SVG](julie-handoff/declared-smart.svg) · [Structured SVG](julie-handoff/declared-structured.svg) · [Layout JSON](julie-handoff/declared-structured.json)

## 9.12 機率與證據

沿用 Julie 的數值欄位與標註。加強舊版 Layout 匯入時的機率檢查，非數值或超出 [0,1] 拒絕。新增語意控制流 Undo／Redo 比對。分支案例為 0.75 與權重 3，另一案例同時保留 [ready]、{limit}、權重運算式及 0.625。[分支 JSON](julie-handoff/branch-structured.json) · [分支 SVG](julie-handoff/branch-structured.svg) · [標註 SVG](julie-handoff/outcome-smart.svg)

## 重跑與交接

- 目標測試 8 檔 71/71。完整 npm test 107 檔 1,379/1,379。npm run build 包含 tsc --noEmit 與 Vite，皆通過，有既有分塊大小提示。
- 啟動 Vite，設定 CHROME_PATH 及 GHIP_ACTIVITY_URL 後執行 `node tests/browser/activity-semantic-integration.cjs`。30 組 PASS，含 60/60 版面。原始日誌留在工作樹 julie-*.log。
- 主要變更為 activityDeclaration.ts、semanticData.ts、semanticIntegration.ts、semanticPersistence.ts、dataExample.ts、editor.js、專項單元測試和 Chrome 驗證。後續合併 9.5 時核對 Inspector、資料欄位及匯入驗證。合併 5.9 時核對 semanticBranches.ts、semanticIntegration.ts、uml-bridge.js、editor.js 及 Scenario C 的分支 ID 和機率。尚未做這兩項整合。
