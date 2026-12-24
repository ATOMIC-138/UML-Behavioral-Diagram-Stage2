# GHIP 9.6 Transformation Behavior

在 Activity Diagram 選取 Object Flow 即可設定轉換行為參照、來源型別及結果型別。三個欄位一併套用或移除，標註顯示在選取的連線旁。PA 的 `context.objectFlows` 可在直接 Pin-to-Pin 連線上提供 `transformationBehavior`，包含 `reference`、`sourceType` 和 `resultType`。

- 語意與資料圖投影皆保留連線 ID、兩端 Pin ID 和轉換型別。測試同一條物件流上的 Selection 參照、Weight、Probability 及 Rate，確認這些資料在編輯、儲存及重新投影後一致。適用於支援 Object Flow 的同步語意圖和資料圖。[語意與資料圖測試](../../tests/activity/semanticTransformation.test.js)
- Chrome 驗證未填完整欄位會維持原資料，完整填寫後可建立、修改及移除，並以 Undo／Redo 復原。另驗證 Save Project 重開、Smart／Structured Fresh Projection 和 SVG 標註皆保留原連線。Vite 啟動後執行 `node tests/browser/activity-semantic-integration.cjs --transformation`。[Chrome 測試](../../tests/browser/activity-transformation.cjs)
- TypeScript 與 Production Build 通過，Vitest 108 檔、1,390 項通過。9.1、9.2 的 Chrome 專項回歸通過。完整 Chrome 回歸 24 組通過，包含 Smart／Structured 共 60 組排版。本機以暫存測試副本啟用 Chrome 分頁前景執行。

第二輪整合新增 C 舊版 `transformation.behaviorId` 的讀取相容性，以上數字為 Developer A 獨立分支的紀錄。[第二輪整合驗收](integration-round2.md)
