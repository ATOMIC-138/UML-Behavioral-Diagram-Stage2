# Assignment 1 · Activity Diagram（P/Q/T）回歸驗證

本次針對初排後的手動編輯、路線品質與完整專案還原。比較基準為官方 `f748279` 以及修正前的 `a557eb2`。PQT 編號是本次技術驗收編號。

## 需要維持的行為

| 驗收項目 | 操作與預期 |
|---|---|
| PQT-01、06 | 移動遮擋節點後僅重算受影響的自動連線。檢查整條折線、端點方向及開放矩形內部。邊界相切不算穿入。 |
| PQT-02 | small 的 login 寬度先套用 114，再輸入 140，保持焦點按 Ctrl+S。JSON 應為 140，重複儲存後一次 Undo 回到 114。 |
| PQT-03 | 調整線段後移動節點，保留手動路線及有效折點。Quality 顯示穿回來源、穿回目標及斜線。 |
| PQT-04、05、11 | 泳道最小寬須容納同高節點。一般跨道碰撞會提示並調整至鄰近空位。Shift 保留自由放置，無可用路徑時還原。 |
| PQT-07 | 同名遠端寫入依序送出。較舊的瀏覽器儲存完成時，不應覆蓋較新瀏覽器或整合專案的已存版本。 |
| PQT-08、09 | 改道時衡量共線、交叉及彎折。Fit 允許在長圖上縮至 20% 以下。 |
| PQT-10、12 | 匯入時提示無效泳道、埠與重複邊 ID。共用入口提供內嵌圖示。 |

## 重跑程式庫與瀏覽器測試

在 repo 根目錄使用 Node 22 或 24、npm 和已安裝的 Google Chrome。瀏覽器測試需要能解析 playwright-core。以下安裝不改動專案鎖檔，請在獨立工作副本執行。

```sh
npm ci
npm run typecheck
npm run build
npm test
npm test -- tests/activity
node --test "tests/integration/*.test.mjs"
npm install --no-save --package-lock=false --ignore-scripts playwright-core@1.66.1
node tests/browser/pqt-editor.mjs
node tests/browser/activity-obstructed-route.mjs
node tests/browser/project-startup.mjs
node tests/browser/task5-keyboard.mjs
node tests/browser/task6-project.mjs
node tests/browser/stage2-regression.mjs
```

幾何測試見 [pqtGeometry.test.js](../../tests/activity/pqtGeometry.test.js)。[pqt-editor.mjs](../../tests/browser/pqt-editor.mjs) 在 1366×768 及 1920×1080 實際輸入欄位並讀取下載檔。儲存時序使用控制 Promise 完成順序的測試，包含先儲存 y=142、再把 y=148 存入整合專案、最後放行舊回應的案例。

## 結果與範圍

本機 Windows 的 Node 24 測試為 1,954 項通過，其中 Activity 728 項。官方 main 套入分支及本次差異後，在 Node 22 另行安裝依賴、測試與建置也通過。實際 GitHub Actions 及正式遠端寫入仍待外部環境驗證。

獨立量測保留原始 33 張圖。停用交叉最佳化的對照為 143 次，官方、修前及修後皆為 98。dense 的另一種排列能降至 72，但非共端共線長度由 240 增至 576 px，因此未採用。受限搜尋不證明全域最優。部分移動仍可能增加交叉或共線，密集圖放開滑鼠時亦有額外計算成本。
