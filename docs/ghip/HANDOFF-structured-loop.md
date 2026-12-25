# 7.2 Structured Loop Node 交接

老師要求「Retain setup, test, body, test position and loop variables. A back edge alone loses these distinctions.」

分支 ghip/structured-loop-node，基於 7.1 的 9390caf。使用 AD 資料投影中的結構化節點 ID，在區域 Inspector 展開 Loop Node，指定 Setup、Test、Body 成員、Test First / Last、條件及 Test 的 Boolean 輸出 Decider。每個變數以穩定 ID 綁定輸入、Body 更新輸出和結果 Pin，型別須一致。按「套用迴圈」一次提交整筆編輯；非法修改不進歷史。範例見 tests/activity/structuredLoopSample.cjs。

修改 public/activity-lib 下 editor.js、model.js、uml-bridge.js、pad/renderer.js，src/activity/semanticData.ts、tests/browser/activity-structured-activity.cjs。新增 src/activity/semanticStructuredLoop.ts、tests/activity/structuredLoop.test.js、上述範例與本文件。

專用單元 12/12，含相關回歸 54/54。py -3 scripts/run_checks.py 通過 1,397/1,397、型別與建置。node tests/browser/activity-structured-activity.cjs 分別無參數與加 --loop，7.1、7.2 各 1/1；實測 GUI 建立、切換位置、非法 Decider、Undo/Redo、JSON、Smart Open、隔離專案重開、無座標雙版重建與 SVG。7.2 截圖及匯出檔在 %TEMP%/ghip-activity-browser-qWknAR。Chrome 共用整合通過，30 例雙版面 60/60，git diff --check 通過。

建議獨立驗收 VERIFIED。沿用 7.1 本機資料投影，支援直接動作成員；未驗證巢狀 Loop Node。無控制邊的獨立成員按階段排列，已有控制邊者保留原流程。未改共用 PA、未整合 5.14、未做執行模擬。7.2 未暫存或發布。
