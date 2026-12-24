# GHIP 9.7 Decision Input Behavior

選取 Decision 節點後，在屬性面板的 **Decision Input Behavior** 欄位輸入一行運算式或行為參照。清空欄位即可移除。圖面在該節點旁顯示 `«decisionInput»` 標註，出邊 Guard 仍存於各自的控制流。

- 適用於同步分支圖、Activity 資料圖及本機圖。語意測試涵蓋同圖兩個 Decision、獨立修改 Guard、拒絕錯誤節點或型別，以及同圖保留 9.6 的物件流轉換。重開和重建均比對節點 ID、原有連線和 Guard。[語意測試](../../tests/activity/semanticDecisionInput.test.js)
- Chrome 驗證建立、修改、清除、Undo／Redo、Save Project 重開、Smart／Structured Fresh Projection，以及 SVG 中的標註位置。Vite 啟動後執行 `node tests/browser/activity-semantic-integration.cjs --decision-input-behavior`。[Chrome 測試](../../tests/browser/activity-decision-input-behavior.cjs)
- TypeScript 與 Production Build 通過，Vitest 109 檔、1,393 項通過。9.1、9.2 和 9.6 的 Chrome 專項回歸通過。完整 Chrome 回歸單獨重跑 24 組通過，包含 Smart／Structured 共 60 組排版。前一次執行在既有 Phase 2B-2 的 Pin 數量斷言失敗，本機以暫存測試副本啟用 Chrome 分頁前景執行。

第二輪整合另驗證 B 的平行成員重排。以上數字為 Developer A 獨立分支的紀錄。[第二輪整合驗收](integration-round2.md)
