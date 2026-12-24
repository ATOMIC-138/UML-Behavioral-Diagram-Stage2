# 9.5 Selection Behavior｜驗收與交接

組員 C · 2026-12-24 · `ghip/c-selection-behavior` · 基底 `a18eff7` · 個人分支驗收通過，建議整合時複核 9.5。共同矩陣仍為 MISSING。

## 操作與資料

選取 Object Flow、Object Node、Central Buffer 或 Data Store，在 Inspector 的 Selection Behavior 填寫 Reference，按「套用」。Behavior ID 留空時產生本機 UUID，修改參照時沿用現有 ID。選「綁定至」可將行為轉移到未佔用的節點或物件流。「解除綁定」保留原節點、物件流與端點。

綁定存於所屬元素的可選欄位 `selectionBehavior: { id, reference }`。所有者由既有節點或邊 ID 決定，不依賴名稱或座標。參照顯示於 Inspector，沒有新增 SVG 標籤。ID 為本機識別，未假定存在外部行為目錄，不執行選擇演算法。舊資料不需要補欄位。

## 證據

- [Inspector 截圖](selection-behavior/inspector.png) · [實際 GUI 匯出的綁定摘要](selection-behavior/bindings.json) · [重新開啟的 Layout v2](selection-behavior/reopened.json)。
- [單元測試](../../tests/activity/semanticSelection.test.js) 涵蓋直接 Pin 流、資料投影、泳道、錯誤綁定、速率保存、拒絕覆蓋和雙版佈局。[Chrome 測試](../../tests/browser/activity-selection.cjs) 涵蓋建立、編輯、改綁、解除、Undo／Redo、獨立工作階段重開、Smart／Structured 及 Inspector 回讀。
- 局部 34/34，完整 107 檔 1,382/1,382，含整合前舊檔。TypeScript 及 Production Build 通過，Vite 有既有分塊大小提示。
- Chrome 主套件 24 組 PASS，含 60/60 排版。另通過 9.5、兩種 Rate、Action、Accept Event 和 Call 參數六次專項測試。初次 Scenario A 及 Rate 分別出現移動、改名未生效。新增測試重現雙擊延遲焦點覆蓋 Reference，修正後全套重跑通過。
- 重跑指令為 `npm test`、`npm run build`。依 [B+C 驗收](bc-integration.md) 啟動 Vite 並設定 Chrome，額外執行 `node tests/browser/activity-semantic-integration.cjs --selection`。本機保留 selection-*.log。

## 整合提示

- 新增 src/activity/semanticSelection.ts，調整 semanticData、semanticDocument、semanticEditing、semanticProjection、semanticIntegration、semanticPersistence 與載入介面。Inspector 接在 editor.js 屬性面板尾端。uml-bridge.js 傳遞額外欄位。model.js 沿用既有序列化及歷史機制。
- 已比對 B 的 5.9（b5c622f）變更，與本次修改共用 editor.js 及 semanticIntegration.ts，修改區段不同。未合併 B 分支。
- Julie 未交付部分無法比對。合併時檢查 Inspector、節點與物件流欄位白名單，尤其同一條邊上 Weight、Probability 與 Rate 的獨立保存。尚未測試未交付的 9.4／9.12。下一步由整合負責人在共同分支候選重跑上述測試。
