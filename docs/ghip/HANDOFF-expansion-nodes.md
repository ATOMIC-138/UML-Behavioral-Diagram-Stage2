# 7.5 Expansion Nodes 驗收與交接

分支 `ghip/expansion-node-integration`，整合基準 `7b93cb1cb0518582600f1b4ebe40487259651543`。工作樹 `C:\Users\ichit\Desktop\GHIP-Expansion-Nodes`。未提交、未推送。接手先看 `git status -sb -uall` 與 `git diff`，新增檔案另讀。

**PARTIAL**。既有 Scenario D 以四格節點跨越 Expansion Region 上、下邊界，保存方向、區域、集合名稱及元素型別。本輪在節點 Inspector 增加區內元素及區外集合的端點選擇，可建立缺少的綁定或逐條改接。選項依區域與方向篩選，以節點和 pin ID 區分同名端點。改接保留流 ID 與限制，只重算改動流的路徑。方向和所屬區域唯讀。

|邊界|區外集合|區內元素|
|---|---|---|
|Input|外部來源 → 輸入節點|輸入節點 → 區內輸入 pin 或物件|
|Output|輸出節點 → 外部目的地|區內輸出 pin 或物件 → 輸出節點|

開啟 PA 的 Data and expansion 範例，選 items 或 results。用「集合」與「元素型別」編輯文字，用「區內元素」和「區外集合」選擇實際端點。沿用 activityData.graph 的 boundary 和 object flow，透過既有 editData 驗證與交易保存，沒有新增推測的跨組 ID。

## 檔案及測試

- 修改 public/activity-lib/model.js、editor.js，以及 tests/browser/activity-scenario-d.cjs 的測試入口。
- 新增 tests/activity/expansionBindings.test.js、tests/browser/activity-expansion-bindings.cjs 與本紀錄。
- 局部測試 `npm.cmd test -- tests/activity/expansionBindings.test.js tests/activity/semanticData.test.js` 通過 33/33，含新增 6 項。涵蓋雙向改接、錯誤端點、缺少連線、清空來源與版面後重建。
- Chrome 實測同名異向 pin、集合端點、名稱、型別、Undo/Redo、Save Project、隔離工作階段重開、Smart 與 Structured Fresh Projection、SVG。已檢視兩張截圖，四格節點分別跨上、下邊界。
- 完整驗收 `py -3 scripts/run_checks.py` 通過 1,336/1,336、TypeScript 與 Production Build。Vite 有既有分塊大小警告。以 5188 啟動此工作樹，設定 GHIP_ACTIVITY_URL=http://127.0.0.1:5188/ 和 CHROME_PATH 後執行 `node tests/browser/activity-semantic-integration.cjs`，24 組 PASS，含 30 個範例各兩版面共 60 次。暫存日誌在 %TEMP% 下的 ghip75-checks.log 與 ghip75-all.log。

## 待整合

正式 Collection ID、Element Type ID 與跨組映射尚待確認。保留既有每區一進一出限制，未驗跨組 ID 還原。下一步取得雙向綁定範例及穩定 ID 契約，再驗同名集合、更名與跨工作階段還原。不要以顯示名代替正式 ID。未修改 Julie 的 6.8、9.12 或 C 的動作邏輯。整合時留意 editor.js 的 renderProps 與 Inspector 事件，並與 9.9–9.11 一同回歸。本分支未納入其他開發分支。
