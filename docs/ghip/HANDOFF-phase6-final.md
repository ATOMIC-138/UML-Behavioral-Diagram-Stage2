# GHIP Phase 6 交接

分支 `ghip/phase6-review-fixes`，已合併 `ATOMIC-138/main@f7482794675e74b4a7e66f0075aa26c14a69910b`。原 Phase 6 分支頂端 `1ce78a36cf27f64b905e3354c69236a22bab8cbd` 與上游歷史均保留。前兩次合併為 `22ea95d`、`c698081`。另由 `554ffbf` 合併 #41、#42（`8891fe8`），再修正鍵盤與焦點處理（`5a69db5`）。本次測試與文件提交的識別碼可用 `git rev-parse HEAD` 查詢。[比較分支](https://github.com/ATOMIC-138/UML-Behavioral-Diagram-Stage2/compare/main...zty0508:ghip/phase6-review-fixes?expand=1)。保留原 PR #35 與原工作樹。

## Phase 6.1　獨立審查交接

**READY WITH LIMITATIONS**。從 `4fc7f41` 開始，`a871f1c` 重現，`42b7d4f` 移植 Julie 草稿隔離並處理過期寫入，`96e7815` 支援受檢的事件與資料組合，`4998902` 驗證 9 × 2 種生成與重開。先讀[本輪修正與限制](PHASE6-final-review-fixes.md)、[下載結果](phase6-evidence/final-review/verification.txt)及[英文回覆](PHASE6-technical-response.en.md)。

草稿僅保存於目前工作階段。Save Project 只寫入按過 Save record 的正式資料。來源變動時先複製需要的內容，再按 Discard draft 讀取最新版。需要重開另一個專案時，確認開啟會取代全部暫存草稿。

本輪 170 檔 2,191 項通過。獨立合併演練也通過 npm ci、型別檢查、全套測試、正式建置及兩組新增 Chrome 驗收。稽核維持 57 V、10 L、1 B。Phase 5 已於 #35 合併，Phase 6 和 6.1 仍需提交新 PR。

## 先前 Phase 6 紀錄

2026-12-26 從 `c1c54ba` 繼續修正多分支守衛。`574abd4` 重現原始缺陷，`0351829` 處理水平及垂直共線，`2525b47` 改善長守衛在短折線旁的換行，`dd4424d` 加入兩版面及瀏覽器量測。請先看[五分支前後對照和限制](PHASE6-guard-placement-fix.md)及[逐案碰撞表](phase6-evidence/guard-placement/collisions.csv)。原矩陣 180/220 筆失敗，修正後同矩陣及操作擴充共 264/264 筆通過。

前一輪候選從 `b99be82` 開始。`44ded89` 套用 9.8 補丁，`5c552dd` 驗證交易與 GUI，`9eecd08` 分開守衛標籤，`f4a9cbb` 讓五組內建樣本可由語意重建。該輪證據見[獨立審查](PHASE6-independent-review-fixes.md)、[英文三頁稿](PHASE6-technical-response.en.md)及[英文狀態](PHASE6-status.en.txt)。

前輪以 `62e3d32` 為基準，修正既有圖無法刷新新增的巢狀相依程序、改綁本機定義後殘留目標 ID，以及本機子圖導覽失效。請比對[匯出 JSON](phase6-evidence/nested-calls.json) 的兩處 Prepare 呼叫與 [Check 子圖](phase6-evidence/nested-check.png)。瀏覽器重跑方式見[回歸報告](PHASE6-regression-report.md)。

## 審查順序

1. [重現](PHASE6-review-reproduction.md) 分開看舊 ZIP、目前 main 及候選。上游已解決評審五項共用生成拋錯。`1f736e9` 保留修正前 14/20 失敗的再生門檻與開機測試。
2. [生成](PHASE6-generation-fixes.md) 對應 `6f6f35b` 的共用引擎、`dd90074` 的掛載及開檔、`c43ad6c` 的分支與共用程序、`1e4690a` 的物件流及既有出口改綁、`7d10082` 的瀏覽器宿主測試、`0f1b90b` 的特殊動作與集合。
3. [重開與 Fresh](PHASE6-fresh-projection.md) 按步驟確認 [三路修改](phase6-evidence/guarded.png) 和 [中斷改派](phase6-evidence/interrupt.png)。建議由評審自行輸入 fixture，在兩個入口測試，並先拖動路線再送出不支援的 seq。
4. [回歸](PHASE6-regression-report.md) 記錄守衛修正時的 2,159 項（含 25 個共用程序刷新測試及本輪新增 130 項守衛專測）、A–E、9 組鍵盤專測、3 輪原始 Task 5、視圖及 16 個跨組腳本的結果。[68 項及協作清單](PHASE6-remaining-limitations.md) 保留 57 V、10 L、1 B。

SMD 共用定義導覽已通過純上游與合併版驗收。先前失敗的三個跨組原始腳本現已通過。仍需追蹤清單外的混合模型、正式事件與參數契約。請使用上方比較連結另開 PR，保留 #35。
