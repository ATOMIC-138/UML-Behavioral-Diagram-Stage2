# I3 共用可見性與 Activity 橋接

F3 的展開狀態和 A3 的目前階層由 `visibility.project` 合成。整張圖模式保留孤立成員。聚焦模式自選定階層起走訪。收合的階層保留邊框，隱藏其後代與僅由該分支持有的成員。若其他可見分支也持有某成員，該成員仍可見。索引走訪不改變 snapshot，已刪除的焦點回到整張圖，隱藏或失效的選取會清除。

Activity 由 Vite 先發布 `window.AFIActivityHierarchy`。同一版本物件提供結構操作、原生規則驗證和視圖投影。Classic scripts 以版本及狀態判斷可用性，Node 測試載入相同服務。

活動圖可從子活動右鍵選單或屬性面板收合、展開、聚焦。工具列可返回父層或顯示全部。草稿編輯期間顯示原畫布和候選顏色。聚焦及收合限於工作區視圖，JSON、SVG、PNG 仍匯出完整模型。視圖狀態不進入 Undo/Redo 或 PA 資料。

驗證入口為 `tests/shared/hierarchy/i3.visibility.test.ts`、`tests/shared/hierarchy/activity-bridge.test.js` 和 `tests/browser/task3-base.mjs`。測試包含三圖 fixture、Classic bridge、AD 焦點及收合、隱藏節點／連線、JSON 不變及完整 SVG／PNG 匯出。
