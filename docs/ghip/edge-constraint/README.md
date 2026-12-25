# 6.13 Edge constraint

Developer C · ghip/c-edge-constraint · 基準 a18eff7 · 獨立分支驗收通過，尚未整合。共同需求矩陣未更動。

選取迴圈的進入邊，用 Loop bounds 一次套用或清除上下限。loopBounds 是綁在控制流 ID 的物件。空物件表示沒有指定界限，max 可單獨使用，min 和 max 必須是非負安全整數，min 不大於 max。保留 Activity 原有語法限制，不接受星號。舊檔只在來源、邊 ID、端點及標籤均對應時還原上下限。

[Smart](smart.svg) 和 [Structured](structured.svg) 展示名稱 dispatch、Guard [ready]、一般約束 {batch} 和 {min = 5, max = 8}。迴圈沿用 legacy 路徑，編輯只更新圖模型和存檔，不回寫 PA 原文。Fresh Projection 用來源重算位置並保留編輯的邊。若圖結構已改變，會要求改用 Smart Layout。

## 驗收與交接

- public/activity-lib 下的 pad/builder.js、model.js、uml-bridge.js、editor.js、pad/renderer.js 負責建立、還原、編輯及標籤避讓。
- tests/activity/edgeConstraint.test.js 新增 5 項，連同 processAlgebra.test.js 共 43/43。完整單元測試 107 檔 1381/1381。TypeScript 與 Production Build 通過，Vite 提示部分分塊超過 500 kB。
- tests/browser/activity-semantic-integration.cjs 新增 --edge-constraint 入口，執行 activity-edge-constraint.cjs。驗證無效值、套用、清除、Undo/Redo、JSON 及 Save Project 在隔離工作階段重開、兩種 Fresh Projection、SVG 和畫面標籤無重疊。
- Chrome 主套件 24 組 PASS，排版 60/60。Actions、Accept Event、Call parameters 通過。Discrete 首次重跑出現 Pin 焦點競爭，activity-flow-rates.cjs 改為等待延遲聚焦並核對輸入，最終兩種速率均通過。完整日誌位於本機 TEMP 下 c613-*.log。
- 後續整合時比對 9.6 的 editor、builder、renderer、uml-bridge 和 flow-rates 測試，合併後再驗收。此次未執行跨分支測試。
