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

## 初次驗收結果與範圍

本機 Windows 的 Node 24 測試為 1,954 項通過，其中 Activity 728 項。官方 main 套入分支及本次差異後，在 Node 22 另行安裝依賴、測試與建置也通過。實際 GitHub Actions 及正式遠端寫入仍待外部環境驗證。

獨立量測保留原始 33 張圖。停用交叉最佳化的對照為 143 次，官方、修前及修後皆為 98。dense 的另一種排列能降至 72，但非共端共線長度由 240 增至 576 px，因此未採用。受限搜尋不證明全域最優。部分移動仍可能增加交叉或共線，密集圖放開滑鼠時亦有額外計算成本。

## 最終短線段拖曳回歸（2026-12-26）

基準 `e29219d` 有 1,954 項通過。Scenario A 的一般出口第一段從 y=252 到 268，固定預留 16 單位後，可移動長度變為零。拖曳放開時折線簡化，路徑回到原狀。現在單端短段預留一半，兩端共用短直線時各留三分之一，長段沿用 16。原自動路由間距及端點方向檢查保留。

- 執行 `npm test -- tests/activity/terminalDrag.test.js`，首段、末段及直連三例驗證移動、正交與端點。另用 Chrome 檢查水平和垂直兩方向共六例。原案例的 x=124 首段可移動至 x=147，連線仍接在原節點。
- 對已建置的預覽設定 GHIP_ACTIVITY_URL 及 CHROME_PATH，執行 `node tests/browser/activity-semantic-integration.cjs --phase3-a`。原首段操作及額外末段操作均改變折線，重新綁定中斷出口及復原、重做通過。
- Windows、Node 24、Chrome 159。完整 Vitest 166 檔、1,957 項通過，含 PQT 幾何 11 項與受阻路徑 6 項。型別檢查及建置通過。啟動 8 例、受阻路徑 6 例與兩種視窗大小的編輯、存檔及重新開啟均通過。
- 外部獨立驗收 319/319，87 次縮道沒有新增幾何錯誤。三組各 600 次模型移動皆無來源或目標反穿。刻意造成節點重疊的輸入仍會發生線穿過其他節點。測試不代表任何佈局都能消除交叉。原始量測由本機驗收套件保留。

## 12 月 26 日評審複驗

教師評估的整合快照為 f7482794675e。新的官方 main f2016e3 已納入 #44。以同一份 33 張圖輸入，兩版各由獨立的 normalize 結果執行 smartLayout。每組只切換表中的參數。記錄每對折線的線段內部相交點，以座標去重，不計端點接觸。共線長、節點重疊、穿過其他節點與首尾反穿另記。量測器另以只有共用端點、共線 6 單位與單次內部交叉的人工線段核對。

|版面條件|官方 f2016e3|PQT 9d2081b|
|---|---:|---:|
|預設|98|98|
|只停用 crossingReduction|130|130|
|只固定 laneOrder 為 keep|109|109|
|固定泳道且停用 crossingReduction|143|143|

143 是同時改兩個條件的結果。預設非共端且超過 4 單位的共線段總長為 272，兩項皆停用時為 264。各組初始節點重疊、穿越節點和首尾反穿均為零。這個比較沒有顯示本組降低了官方原有的 98 次交叉，亦未證明全域最佳。

兩次乾淨來源分別取官方與本組 Git tree。PQT 以 npm ci 還原，型別、建置、166 檔 1,957 項測試、差異檢查通過。外部 319 項驗收獨立計算。87 次縮道沒有新增幾何錯誤。Chrome 159 複驗端點、同道及跨道移動、Shift、縮放平移、手動線、受阻自動線、歷史、專案重開、連續儲存回覆與啟動。原有三組各 600 次移動的來源、目標反穿均為零，故意重疊仍可能穿過其他節點。此輪沒有調整產品演算法。
