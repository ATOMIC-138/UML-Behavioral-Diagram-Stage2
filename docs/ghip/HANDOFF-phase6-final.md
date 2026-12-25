# GHIP Phase 6 交接

分支 `ghip/phase6-review-fixes`，基準 `ATOMIC-138/main@000bda0de7dcbb8a97ea7b907eedb4038a06282d`。程式與測試止於 `0f1b90b`。文件提交的識別碼可用 `git rev-parse HEAD` 查詢。[比較分支](https://github.com/ATOMIC-138/UML-Behavioral-Diagram-Stage2/compare/main...zty0508:ghip/phase6-review-fixes?expand=1)。保留原 PR #35 與原工作樹。

## 審查順序

1. [重現](PHASE6-review-reproduction.md) 分開看舊 ZIP、目前 main 及候選。上游已解決評審五項共用生成拋錯。`1f736e9` 保留修正前 14/20 失敗的再生門檻與開機測試。
2. [生成](PHASE6-generation-fixes.md) 對應 `6f6f35b` 的共用引擎、`dd90074` 的掛載及開檔、`c43ad6c` 的分支與共用程序、`1e4690a` 的物件流及既有出口改綁、`7d10082` 的瀏覽器宿主測試、`0f1b90b` 的特殊動作與集合。
3. [重開與 Fresh](PHASE6-fresh-projection.md) 按步驟確認 [三路修改](phase6-evidence/guarded.png) 和 [中斷改派](phase6-evidence/interrupt.png)。建議由評審自行輸入 fixture，在兩個入口測試，並先拖動路線再送出不支援的 seq。
4. [回歸](PHASE6-regression-report.md) 記錄 1932 項、A–E、Chrome、視圖、SMD 額外失敗與重跑命令。[68 項及協作清單](PHASE6-remaining-limitations.md) 保留 57 V、10 L、1 B。

可進入下一輪 GHIP 獨立審查。尚未達全部跨組驗收。優先跟進 5 組 legacy 組合、正式事件與參數契約，以及 SMD 共用定義導覽。無需修改任何 main 或重開 #35。
