# 情境 A 驗證報告

2026-12-23 · `ghip/scenario-a-interrupt` · 基準 `eaecaa3` 加上本機 A-1 至 A-6 變更

**PARTIAL**。本機使用位置的 GUI 流程通過。老師的第 8、10 節仍要求正式輸入，五組示範完整通過數維持 0/5。詳見[需求矩陣第 8 節](GHIP-requirement-matrix.md)及[手動操作步驟](GHIP-five-scenario-acceptance.md)。

## 示範與證據

以空 context 和 Smart 生成 `iWork . iWork . iCheck . iRecover . C`。將 iRecover 向右移，再從第二個 iWork 建立通往 iRecover 的控制流。兩條出口都存在後，才建立區域與中斷綁定。第二個 iWork 的 usageId 為 `57f39a10-3346-4ffa-939f-b5e51c766f8a`。這是本次本機生成的識別碼，每次從 PA 建立新圖都可能不同。

下表的座標取自匯出 SVG 中閃電中央斜線的中點。此例所有出口都穿過下邊界，交點的 Y 應等於矩形的 y 加 height。用 Smart Open 開啟 JSON 可繼續編輯。

| 狀態 | 模型 | 圖形 | 中斷出口與 ID 前八碼 | 閃電中心 | 下邊界 Y |
| --- | --- | --- | --- | --- | ---: |
| 第一次移動及改線 | [JSON](scenario-a/scenario-a-before.json) | [SVG](scenario-a/scenario-a-before.svg) | iRecover · 918fe471 | (161, 270) | 270 |
| 切換、復原、重做，再移動及改線 | [JSON](scenario-a/scenario-a-after.json) | [SVG](scenario-a/scenario-a-after.svg) | iCheck · 86d9d15f | (100, 270) | 270 |
| 隔離工作階段重開 | [JSON](scenario-a/scenario-a-reopen.json) | [SVG](scenario-a/scenario-a-reopen.svg) | iCheck · 86d9d15f | (100, 270) | 270 |
| Smart 重新投影 | [JSON](scenario-a/scenario-a-smart.json) | [SVG](scenario-a/scenario-a-smart.svg) | iCheck · 86d9d15f | (99, 345) | 345 |
| Structured 重新投影 | [JSON](scenario-a/scenario-a-structured.json) | [SVG](scenario-a/scenario-a-structured.svg) | iCheck · 86d9d15f | (108, 274) | 274 |

五份模型均為 6 個節點、6 條邊，所有邊 ID、端點及區域成員一致。切換時保留 binding ID、region ID 和 triggerUsageId，更新 exitEdgeId 與 handlerNodeId。切換後、重開及兩種重新投影的 activitySemantic 完全一致。一般重開保留座標和路徑，重新投影允許幾何變動。

## 測試範圍與重跑

- [GUI 測試](../../tests/browser/activity-scenario-a.cjs)在 Inspector 將兩個成員的 X 各增加 24，讓區域隨成員平移，再拖曳兩條出口把手。切換後先驗證 Undo／Redo，再重設自動路徑並重複操作。此測試沒有直接拖曳區域邊框。
- [跨工作階段測試](../../tests/browser/activity-semantic-persistence.cjs)以隔離的 Chrome 環境載入 JSON，比對語意、路徑、兩種投影與匯出 SVG。由整合腳本呼叫。
- [語意測試](../../tests/activity/semanticInterrupt.test.js)只提供語意資料與來源，捨棄整份圖面後重建，另驗證不合法綁定的拒絕行為。[幾何測試](../../tests/activity/interruptGeometry.test.js)涵蓋巢狀邊界、轉折及短線段。
- 本輪型別檢查、97 個測試檔的 1,247 項測試及建置均通過。Vite 仍有大型 bundle 警告。Chrome 最終通過 19 組，含 60 次排版（6 次 Semantic、54 次 Legacy）。一次較早的執行在既有 Pin 面板選擇器失敗，完整重跑通過。

在專案根目錄以 PowerShell 執行下列指令，保留第一個終端機運行。

~~~powershell
py -3 scripts/run_checks.py
npm.cmd run dev -- --host 127.0.0.1 --port 5187 --strictPort
~~~

第二個終端機執行下列指令。Chrome 安裝位置依本機調整，產物位於輸出所列的暫存資料夾。

~~~powershell
$env:CHROME_PATH = 'C:\Program Files\Google\Chrome\Application\chrome.exe'
node tests/browser/activity-semantic-integration.cjs
~~~

## 正式驗收缺口

老師提供的 `([interrupt[iCancel: ref Recover]]: iWork >> iCheck)` 仍需搭配正式模型資料。此輪使用本機兩次 iWork 和手動建立的第二條出口，T8 在兩種排版仍走 Legacy。請與 Parser、Process Library 及 IUT 負責人確認穩定 usage／occurrence ID、來源版本、PA 使用位置及區域、事件、出口和 handler 紀錄的對應方式。再以正式資料重跑，檢查是否重用既有 accept 和出口，以及獨立觀察事件的保存。現行 GUI 顯示的次序取自節點順序，切換時將出口直接終點當作 handler。
