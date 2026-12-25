# 整合流程

確認 origin 為 https://github.com/YiTongLin0721/UML-Behavioral-Diagram-Stage2.git。Foundation 核准發布時，先在 chore/afo-foundation 驗證並提交，再取 git rev-parse HEAD 作為唯一 Foundation SHA。逐一查 git ls-remote --heads origin 確保分支不存在。從同一 SHA 建 integration/afo-sd、group/a-sd、group/f-sd、group/o-sd 和 [九條分支](WORK_ALLOCATION.md)。發布後再次比對各遠端 SHA。遇同名異動先保留並檢查，不覆蓋。

1. 成員按 [自主開發指令](DEVELOPMENT_PROMPT.md) 取指定分支，無寫入權限先保留本機提交。
2. 個人分支以 PR 進入對應 group，按測試與等效成果驗收。整合者讀取各報告，依 [所有權](FILE_OWNERSHIP.md) 彙整註冊及共同入口。衝突先比較雙方語意，保留既有路徑，補跨模組案例，在自己的整合分支解決，禁止重寫他人歷史。
3. 各組 PR 進 integration/afo-sd。重跑九人案例、舊範例、AD / SMD、Task 3、Task 5、Parser、IOD、SVG 及六項端到端案例。最後由獲授權人員向 main 或老師指定分支提 PR。不要並用 groupctl 重複合併。

## 一次確認的外部介面

Parser 已有 src/conversion/core/language/standalone-parser.ts 的 parseExpression(source,"sequence")。src/sequence/pretty/parser.js 將 ast 轉為舊樹。實測 i1 與案例 1、2、4 拒絕，案例 3 可解析，i1 seq i2 . 0 可解析。確認複合弱序、strict 各拼法、可省略 guard、operand ID、節點與 IUT 使用鍵、條件和結構庫鍵、結構更新 API 及診斷位置，再由 adapter 對應。不可自行實作文法。fixtures/afo/uses.js 是 SD 模型，不能當官方解析結果。真實 AST 由 baseline.test.js 呼叫現行 Parser。

IOD 的 src/shared/interactionOverview.ts 定義 Interaction Use 節點 id、kind、座標和 label。未驗證 Inline SD 主機。主機需提供穩定圖與使用識別、資料及保存回呼。共用 project(raw,context) → computeInitialLayout → mountEditor(container,layout,{onChange,editMessage})，卸載時 destroy，匯出共用 renderModelToSvgString。待確認主機命名空間、視口、選取隔離、導覽、保存交易與回呼時序。用同一輸入對照 standalone 和 inline 結果。

## 驗證

Windows PowerShell 使用 Node 22 與 npm.cmd。每次先確認工作目錄與未提交內容。乾淨安裝使用 npm.cmd ci。依序執行 npm.cmd run typecheck、npm.cmd test -- tests/afo、npm.cmd test、npm.cmd run build、git diff --check。可用 Python 3.12 時另執行 python scripts/run_checks.py。遇效能門檻另跑 npm.cmd test -- --maxWorkers=2 --minWorkers=1 並保留預設結果。不要更改門檻、跳過失敗或升級鎖檔。

提交模型、編輯器與保存整合、欄位說明、逐項驗收表、可重現輸入、生成與保存自動測試、實際畫面及 SVG、現場示範流程。截圖只能證明外觀。
