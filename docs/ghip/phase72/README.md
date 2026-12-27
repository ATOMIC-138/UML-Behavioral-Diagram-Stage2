# Assignment 4 · Activity Diagram · G / H / I / P

以 1b842f8 的 Phase 7.1 為起點，本機合併 77a5152 後的檢查點為 74c2ef4。產品提交為 d2d1bf391806de52387ba029850c116311c1d3e4，最終測試提交為 2b2e30f37a004cf4f22056899aea4b0b0686d981。兩者正式建置輸出完全相同。這是本機候選。未納入未合併的 #56、#57。

## 從模型重建

在 Activity Diagram 的 PA 對話框或 Process Inspector 選 AD。直接輸入 `i1 seq (i2 par i3)`。有完整且相符的 weakSequence 時直接生成。缺資料時選「設定 seq 弱序」，依序輸入 `p,q`、`p`、`r` 並確認。只允許第一項先於第二項，第三項獨立。編輯器以整個動作為單位，保留 operand、用法、站點與本地呼叫路徑。舊相依、遞迴、共享跨呼叫、含動態條件或迭代的弱序需要重新確認或更完整的發生模型。未改共用相容表或其他圖種。

以 `tests/activity/phase7Cases.cjs` 的 8.3B 為例，將 n2 納入 group，選 e2 的「中斷區域與觸發位置」。可選該區內個別用法，亦可選通過 e1 或 e2。資料為 `{regionId:"group",exitEdgeId:"e2",triggerEdgeId:"e1"}`。兩種觸發欄位互斥，僅出口有中斷標記。普通 accept 與 exception 分別保留不同流種。

`tests/activity/sharedHandlers.cjs` 示範三個 IUT 站點。處理器結構編輯只遷移 AD 私有模型的來源位置。原始專案共用庫需另外協調同步。若動作序列改變、有未處理的覆寫、同名無法消歧或含跨程序呼叫，保留原圖。刪除受註記指向的節點前須先處理附著。有效的 `fork(i1,i2) >> join` 及 `fork(i1 . 0, i2 . 0)` 保留不同結構。裸 fork 仍由 Builder.finish 阻擋，沒有擅加同步點。

## 重現方式

- 執行 `npm ci`、`npm run typecheck`、`npm test -- --minWorkers=1 --maxWorkers=4`、`npm run build`。此版通過 195 個測試檔、2,491 項測試，涵蓋全專案，不能全數歸為 GHIP 的貢獻。
- 啟動 Vite preview。為現有 Chrome 測試提供 GHIP_ACTIVITY_URL、CHROME_PATH 與 PLAYWRIGHT_PATH。分別執行 `node tests/browser/activity-phase6.cjs --phase72` 後接 conditional、traversal、scopes 或 bound。conditional 另設 PHASE72 指向新的紀錄目錄，REPEATS=15，在 dev 與 preview 各一次。Undo 後先取得新 DOM，核對命中點，再驗兩個子句、結果、歷史及 Fresh。
- 依 [前一輪模式清單](../phase71/PHASE71-REGRESSION.md) 重跑舊模式。每個 Phase 7.1 或 7.2 組別的 PHASE71 設為獨立空目錄。將產生的 finding5 目錄路徑逐一傳給 `node tests/browser/activity-phase71-replay.mjs`。它只讀 source 和語意 payload 生成，再與 GUI 結果比較。
- 預覽共用流程時沿用 #51 的 draftRef、picks、scope、目標 ID、saveSharedProcess 及 IOD 選擇。確認弱序只寫回 weakSequence，避免把查詢時的共用庫寫成永久草稿。例子可見 scopes。
- 本輪保留局部語意重建，沒有提供任意圖形的 PA 反編譯、條件求值或 token 模擬。審查報告、原始日誌和個人資料均留在 repo 外。

## 本機驗證結果

- 兩次乾淨安裝、型別檢查、完整測試及正式建置皆通過。Chrome 159 通過 A–E、60 組版面、264 筆守衛量測（未見碰撞）、開發及正式建置各 15 次 Conditional Undo 觀察，以及 29 + 12 組去除 drawing 後的雙版面重建。這些數字分屬不同檢核，不合計。本輪曾遇下載暫停，下載恢復後使用實際檔案重新核對。晚一版只調整測試的 SVG 量測與重載時機，全部受影響模式已重跑。
- 一般使用者可先修改三臂 alt 的活動目標，保存重開後拖動標籤，再重建。目標修改應保留，純位置由 Fresh 重新配置。對應的 01、11 及 02 操作案例均載於 activity-phase71.cjs。
- 本次以教師第 5.6 和 5.10 列保守列部分完成。完整條目對照、原始測試紀錄與共同繳件草稿分開保存在本機，不隨程式碼發布。
