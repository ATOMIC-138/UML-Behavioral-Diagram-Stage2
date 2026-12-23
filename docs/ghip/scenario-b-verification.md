# 情境 B 驗證報告

2026-12-23 · 本機分支 `ghip/scenario-b-nested` · 起點 `55edc23`

**本機情境通過，正式跨組輸入待驗證。** 依老師第 8、10 節檢查不同處理器的範圍與符號。[手動操作](GHIP-five-scenario-acceptance.md)可從 PA 選單開始，或以 Smart Open 開啟下表 JSON。

## 範例和結果

| 階段 | 活動圖 | 匯出圖 |
| --- | --- | --- |
| 原始範例 | [JSON](scenario-b/nested-initial.json) | [SVG](scenario-b/nested-initial.svg) |
| 編輯後摺疊內層 | [JSON](scenario-b/nested-collapsed.json) | [SVG](scenario-b/nested-collapsed.svg) |
| 隔離工作階段重開 | [JSON](scenario-b/nested-reopened.json) | [SVG](scenario-b/nested-reopened.svg) |
| 展開內層 | [JSON](scenario-b/nested-expanded.json) | [SVG](scenario-b/nested-expanded.svg) |
| Smart 重新生成 | [JSON](scenario-b/nested-smart.json) | [SVG](scenario-b/nested-smart.svg) |
| Structured 重新生成 | [JSON](scenario-b/nested-structured.json) | [SVG](scenario-b/nested-structured.svg) |

- 外層 r2 的 e6 從邊界指向 iRecover。iCancel 指定區域條件，圖中不建立對應的內部 Action。條件由 orderExpired 改為 paymentTimeout。
- iEvent 經 e3 指向 iHandle，保留一般控制流及接收範圍，不帶閃電。
- 內層 r1 的 e2 指向 iRefund。例外名稱及輸入 Pin 型別一起從 PaymentError 改為 CardError。來源事件與 Pin ID 保持原值。
- 摺疊只改顯示副本。重開仍摺疊，展開後恢復 iCheck、iPay。五份編輯後 JSON 的 graph 相同。各階段 SVG 均保留三種邊的 ID 和種類。

## 資料來源與限制

PA 對話框的範例使用下列本機 context。

```json
{"interactions": {}, "options": {"regionConditions": {"iCancel": "orderExpired"}}}
```

此選項以事件符號對應條件 ID，遇到重複或不存在的指定事件會拒絕生成。空 context 沿用事件觸發流程。例外型別覆寫以例外邊 ID 為鍵。編輯器可修改條件及型別，改動保護範圍、處理端點或事件結構仍要修改 PA 再生成。沒有執行條件求值。

B 使用 layout v2 的選填 activityHandlers v1 保存處理圖與摺疊清單。重開和 Fresh Projection 依原始 PA 加條件及型別設定重建，再與無座標的圖比對。需要保留 PA 與 context。節點及邊 ID 依同一份 PA 的產生順序建立，尚未驗證跨 PA 修訂、正式 IUT、Condition Library 和共用例外型別 ID。請使用包含 B 功能的版本重開。

## 測試

[語意與摺疊測試](../../tests/activity/semanticNestedRegions.test.js) 14 項，含內外層摺疊、多重 catch、非法綁定及範圍驗證。[Chrome 測試](../../tests/browser/activity-scenario-b.cjs)從選單生成，測試編輯、Undo／Redo、摺疊、重開、展開與兩種投影。整體 98 個測試檔共 1,261 項通過，型別檢查及建置通過，Vite 仍提示大型 bundle。Chrome 20 組通過，包含既有 60 次排版。B 範例另外驗收。

在專案根目錄執行 `py -3 scripts/run_checks.py`。第一個終端機以 `npm.cmd run dev -- --host 127.0.0.1 --port 5187 --strictPort` 啟動網站，另一個終端機將 CHROME_PATH 設為 Chrome 執行檔後執行 `node tests/browser/activity-semantic-integration.cjs`。
