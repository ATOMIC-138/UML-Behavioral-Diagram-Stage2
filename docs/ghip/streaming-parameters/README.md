# 9.9 活動參數 Streaming 驗收

## 使用方式

在 Activity Diagram 的 Process Algebra 範例選 6.8 活動參數節點，載入後點活動框上的參數節點，勾選 **Streaming**。節點型別下方會出現 `{stream}`。新增活動參數節點時也可直接勾選。

`streaming` 是活動參數宣告中的選填布林值。未設定或為 `false` 時不顯示標註。屬性跟隨宣告 ID，同一宣告的所有顯示節點共用設定。同名但不同 ID 的宣告可分別設定。方向、權重、流速與動作 Pin 不會因此改變。沿用專案本機 v1 宣告，跨組格式尚待確認。

## 重現測試

1. 載入[原始範例](parameters-before.json)，把左側輸入改綁 revision，開啟 Streaming。改綁 draft 時應未勾選，切回 revision 時應恢復勾選。關閉後依序復原、重做、復原。
2. 改名為 Revised，勾選右側輸出的 Streaming 並改名為 Accepted。比對[編輯後 JSON](parameters-edited.json)，三筆宣告只有 revision 和 approved 啟用，原始 PA、物件流與動作 Pin 均未改動。
3. 新增 Audit 參數時勾選 Streaming，修改型別為 AuditTrail、方向為 return。比對[宣告結果](declared-final.json)。用 Save Project 儲存，在另一個瀏覽器工作階段重開整份專案。
4. 執行 [Smart](declared-smart.svg) 與 [Structured](declared-structured.svg) Fresh Projection。三個邊界節點各有一個 `{stream}`，方向和參數 ID 保持不變。

[單元測試](../../../tests/activity/parameterDeclaration.test.js) 覆蓋 in、out、inout、return 的開關、同名參數、舊檔和錯誤資料。[Chrome 主測試](../../../tests/browser/activity-semantic-integration.cjs) 覆蓋上述步驟。另以 `--actions --bc-parameters` 及 [流速測試](../../../tests/browser/activity-flow-rates.cjs) 驗證既有 Call 參數和 Pin。
