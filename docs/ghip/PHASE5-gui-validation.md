# GUI 驗收及五分鐘示範

## 啟動

下載 ghip/phase5-final-integration-candidate 分支 ZIP，解壓後在 package.json 所在目錄使用 Node.js 22.12+ 與 npm。PowerShell 依序執行 npm.cmd ci 和 npm.cmd run dev -- --host 127.0.0.1。以 Chrome 開啟終端顯示的 Local 網址。首次安裝需要網路。

## 官方情境 A–E

1. 點最上方 Open File (Smart)，在 docs/ghip/phase5-evidence 選下表的 JSON。若未自動切換，點 Activity Diagram。每次換圖前按 Save JSON 保留自己的修改。
2. 在工具列按 Fit to View。選取節點或線條，於右側修改欄位，按 Tab 確認。試按復原、重做。
3. 在 Fresh Projection 左邊選 Smart，再按 Fresh Projection。改選 Structured 重做。手動折線是版面，換版不要求座標相同。
4. 按 Export SVG 和 Save JSON。重開 JSON，比對圖面和 ID。要連同共享資料保存請使用上方 Save Project。

|情境|開啟檔案|預期|
|---|---|---|
|A|scenario-a-smart.json|同互動兩次使用，兩個出口中僅一個帶中斷閃電|
|B|nested-smart.json|巢狀保護區域，開啟處理器設定查看普通接收、廣域條件與 catch|
|C|branch-smart.json|選分支線查看 Guard，檢查 joinSpec 及兩種終止節點|
|D|d-smart.json|兩個輸入共用 buffer，檢查型別、邊界與擴展模式|
|E|e-smart.json|核對泳道、維度與配置對象，改排版後身分保留|

## 共享流程

在空專案開啟 Activity Diagram → Shared Libraries → Preview Station example → Commit import，收合面板。點「程序代數...」，在 Project process 選 Acquire (P2)，按「載入共享流程」及「建立」。應出現三次 Read sensor，輸入 i1 >> i2 >> i1。換 Main (P1)，輸入為 ref Acquire，點 call 後按「開啟參照流程」及「返回」。可直接用 Open File (Smart) 載入 published.project.json 示範改派 Ship 後的狀態。此例的 P3 為測試新增。

## 操作覆蓋

|項目|測試入口與觀察|
|---|---|
|1–5 建圖、動作、連線、重新接線、Guard、限制與 Pin|activity-semantic-integration.cjs、--edge-constraint、activity-phase5.cjs。含新增、重接及 JSON 比對|
|6 泳道|--lanes、--partition-demo，核對成員移動及重排|
|7–9 結構、條件、迴圈、擴展|activity-structured-activity.cjs 的三種模式及 --collections。父子巢狀由 --phase3 編輯，部分容器先由 PA 與 context 建立|
|10–13 中斷及例外|官方 A/B、--phase3-extra、--phase4。包含既有出口改綁、普通控制流、兩個 catch 和輸入 pin 互換。handler 由 PA 建立|
|14–16 導覽、參照、歷史|activity-phase5.cjs 透過 Playwright 實際點擊、鍵盤、選單、確認對話框，測試過期拒絕、復原及重做後發布|
|17–20 保存、重開、重建、切換、匯出|共用套件與 Phase 5 專測，重新整理後待工作區載入才開專案，核對 P1 的正式記錄|

未把所有 PA 匯入算成空白畫布徒手建立。既有 CDP 套件同時使用滑鼠事件、DOM 欄位操作及下載，新增 Playwright 不直接改應用狀態。手動檢視 project、mapped、dense 截圖，修正屬性欄標籤與控制項擠在同列。dense 的長標籤延伸至白色工作區外，請用 Fit to View 並確認匯出。測試包含路由控制點、箭頭及端點、邊界、Pin、閃電、泳道及調整大小，未逐像素驗證所有組合。30 個合成呼叫動作以實際 hit box 成對檢查，無節點重疊。

[圖片及配對檔案](phase5-evidence/README.md)
