# 9.4 邊權重驗收

在 Activity Diagram 選取連線，於「權重」輸入數字或表達式。只需輸入 `batchSize + 1`，畫面與 SVG 會顯示 `{weight = batchSize + 1}`。留空會移除標註。編輯器將表達式存成文字，不會執行或計算它。

## 重現步驟

1. 在 Process Algebra 輸入 `iCollect . iDispatch . C`，選 Smart。選取 [iCollect 到 iDispatch 的連線](weight-before.json)。
2. 依序輸入條件 `[ready]`、限制 `{limit}`、權重 `batchSize + 1`。檢查[編輯後 JSON](weight-edited.json) 的連線與 activitySemantic.document.edges，同一條邊的 weight 與 constraint 分開保存。
3. 清空權重，確認[清除後 JSON](weight-cleared.json) 沒有 weight 欄位，條件與限制仍在。復原、重做、再復原，確認只改變權重。
4. 用 Save Project 儲存，在新瀏覽器工作階段載入整份專案，核對[重開後的活動圖](weight-project.json)。執行 [Smart](weight-smart.svg) 與 [Structured](weight-structured.svg) Fresh Projection。兩次重建保留邊 ID、方向、端點、條件 ID 及三種標註。垂直連線的權重位於左側，條件和限制位於右側。

## 回歸測試

- [權重單元測試](../../../tests/activity/edgeWeight.test.js) 涵蓋物件流 Pin、文字跳脫、錯誤型別、空白值以及圖面與語意記錄不一致。
- [分支測試](../../../tests/activity/semanticBranches.test.js) 驗證交換分支目標後，權重跟隨原本的邊 ID。
- [巢狀區域測試](../../../tests/activity/semanticNestedRegions.test.js) 及 [Chrome 情境 B](../../../tests/browser/activity-scenario-b.cjs) 驗證修改例外型別、摺疊與展開區域後仍保留權重。
- [Chrome 整合測試](../../../tests/browser/activity-semantic-integration.cjs) 涵蓋上述重現步驟與控制流端點重接。
