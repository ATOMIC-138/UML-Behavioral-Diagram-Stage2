# Phase 6F　回歸報告

## Phase 6.1 獨立審查（2026-12-26）

`4fc7f41` 為起點，`4998902` 為受測程式與測試版本。[根因、九組矩陣和重跑方式](PHASE6-final-review-fixes.md) · [Chrome 與 Vitest 失敗及通過摘錄](phase6-evidence/final-review/verification.txt)

|檢查|本輪實測|
|---|---|
|修正前|第二專案下載的 P3 名稱被覆寫為 PreviousProject，切換返回的 LocalShip 變回 Ship。僅加測試的 `a871f1c` 在兩個版面皆拒絕 QA-MIX-02|
|新增自動化|32/32，包括重現原組合 2、矩陣 18、負例 11、存檔與語意同時竄改 1。新增的瀏覽器腳本不重複列入 Vitest|
|完整|`npm test` **170 檔，2,191/2,191**，含原 2,159 項。`npm run typecheck`、`npm run build`、`git diff --check` 通過。保留 Vite 大型 chunk 提示|
|既有專項|獨立評審 107/107，含 Phase 6 52、Nested Reference 25、Decision Input Flow 4、Transaction 4、Semantic Decision Input 4、Phase 3 Control 11、Previously Legacy 7。守衛 130/130|
|Chrome 159.0.8154.113|兩版面 9 × 2 種混合及對照模型全部通過，另 2 組缺 Pin 拒絕且原圖不變。開發時曾因新增物件沒有泳道而被拒，補上隱含泳道後以原檢查重跑通過。草稿七組通過，含下載 JSON、同 ID、過期匯入、跨集合及結構 Undo/Redo|
|Activity Diagram|評審正例 10/10、不支援 6/6、官方 A–E 5/5、內建語意投影 30 × 2 版面 60/60、Phase 3、3-extra、4、5 通過。`--guards` 編輯器與 SVG 264/264，無碰撞。大型圖 32 次只有一種配置|
|共享與相容性|groupCLibraries 16、groupCOperationLinks 8、groupCIntegration 4、projectDocument 9 全過。GHIP 鍵盤 9/9、Task 5 三輪各 13/13，沿用下方 16 支跨組腳本 16/16，含六圖專案、SD、SMD。草稿測試另實際切換 BDD、IBD 和共享結構歷史|
|視圖與整合|Named Views、Portable Views 依序執行均通過。feature-edits、feature-matrix、integration、remaining 四份腳本均通過|
|獨立演練|在官方 `f748279` 的 detached 工作樹模擬合入 `4998902`，無衝突，索引與候選版本相同。重新 `npm ci`、typecheck、2,191/2,191、build、草稿及混合兩組 Chrome 驗收均通過。未產生合併提交|

以下各節為先前版本結果。

## 多分支守衛與 SVG 驗收（2026-12-26）

基準 `c1c54ba`，上游 `f748279`。`574abd4` 先重現，`0351829` 和 `2525b47` 修正，`dd4424d` 加入量測。[重現步驟、畫面對照及限制](PHASE6-guard-placement-fix.md) · [逐案 CSV](phase6-evidence/guard-placement/collisions.csv)

|檢查|本輪結果|
|---|---|
|守衛專測|130/130。兩版面 2–12 分支，短英文、長英文、中文、中英混合及同名或近似守衛，另測複合圖、手動折線、固定位置和引線。原始重現測試 22 項中 18 項失敗|
|Chrome 159 正式建置|原本 220 筆中 180 筆重疊。修正後同一矩陣 220/220 及操作和複合圖 44/44。編輯器與獨立 SVG 各 132 筆，1,858 個文字框無重疊、裁切、節點或其他註記碰撞|
|完整測試|`npm test` 169 檔 **2,159/2,159**，保留原 2,029 項。`npm run typecheck`、`npm run build`、`git diff --check` 通過。Vite 仍有大型 chunk 提示|
|獨立評審七套|107/107。phase6 52、referenceRefresh 25、decisionInputFlow 4、decisionInputTransactions 4、semanticDecisionInput 4、phase3Control 11、previouslyLegacy 7|
|Activity Diagram|Software Review 正例 10/10，拒絕並保留原圖 6/6。Decision Input、巢狀參照、原五組 legacy、啟動、進階、特殊動作、集合與 Phase 3、3-extra、4、5 通過。官方 A–E 5/5，30 個內建範例兩版面 60/60，涵蓋語意投影、JSON、SVG|
|鍵盤及跨組|GHIP 9/9。16/16 支原始跨組腳本通過，Task 5 三輪各 13/13，僅計一支|
|視圖及整合|Named Views 和 Portable Views 在並行負載下各遇到一次首頁載入超過 4,600 ms。其他瀏覽器工作結束後依序執行兩支原腳本均通過，未調整時限或斷言。feature-edits、feature-matrix、integration、remaining 均通過|

以下保留先前各輪結果。68 項稽核維持 57 V、10 L、1 B。

## 獨立評審修正與最終回歸（2026-12-26）

起點 `b99be82`。實作版本 `f4a9cbb`。以下為本輪結果，歷史數量與失敗紀錄留在下文。[重現、操作與五案明細](PHASE6-independent-review-fixes.md) · [稽核](PHASE6-remaining-limitations.md)

|檢查|結果|
|---|---|
|隔離基準，只加入評審測試|Decision Input 2 過 2 敗，來源節點和來源 Pin 的角色遺失均未擋下。Nested Reference 25/25|
|指定五套|decisionInputFlow 4、semanticDecisionInput 4、phase3Control 11、referenceRefresh 25、phase6 52，合計 96/96|
|另加交易與範例|decisionInputTransactions 4、previouslyLegacy 7，七套合計 107/107|
|全量|`npm test` 168 檔 **2029/2029**，含 2014 項舊測試和新增 15 項。`npm run typecheck`、`npm run build`、`git diff --check` 通過。仍有 Vite 大型 chunk 提示|
|額外 integration|feature-edits、feature-matrix、integration、remaining 四份 .test.mjs 均通過|
|原生、共用、Inspector|評審 10/10 正例，含三路 alt、bounded loop、parallel expansion、interrupt、ref Prepare。6/6 拒絕案例保留原圖。相容性矩陣與語意重開測試皆通過|
|Chrome 159|`--decision`、`--references`、`--upgraded`、`--edit`、`--startup`、`--advanced`、`--special`、`--expansion` 與無旗標矩陣通過。Phase 3、3-extra、4、5 均通過|
|官方情境與內建範例|A–E 5/5。開發與正式建置均通過 30 × 2 版面、Fresh、JSON、SVG。每種版面 semantic 3、branches 9、partitions 7、data 6、handlers 5、legacy 0。另以帶守衛附註驗證 legacy 拒絕與歷史復原|
|鍵盤與跨組|activity-keyboard 9/9，原 Task 5 連續三輪各 13/13。下方 16 個原始跨組腳本全數通過，Task 5 只計一支|
|視圖|Named Views 通過。Portable Views 兩次在首頁載入超過 4600 ms，尚未進到功能斷言。其他工作結束後原腳本單獨重跑通過，未調整逾時、fixture 或驗收斷言|

重跑方式沿用文末環境設定。新增指令為 `node tests/browser/activity-phase6.cjs --decision`、`--upgraded`，共用程序為 `--references`。可選的 `GHIP_CAPTURE=1` 搭配 `GHIP_CAPTURE_DIR` 可保存決策輸出。舊檔相容性另用基準的應用程式存檔、修正版開啟。

## 共用程序巢狀參照刷新（2026-12-25）

受測基準為 GHIP `62e3d32` 與上游 `f748279`。本節更新下方前次的 1989 項紀錄，鍵盤及各組腳本的說明仍可供重跑。

### 重現與修正

1. 在同一個共用庫建立 P（Prepare，`i1 . C`），用 `ref Prepare >> ref Prepare` 生成並保存圖。
2. 加入 Q（Check，`i2 . C`），把 P 改為 `ref Check`。在舊版從頭生成成功，刷新原投影卻在 `sharedSync.ts:94` 回報 `No process named Check was found.`。修改實作之前，單獨執行新增重現測試確認失敗。
3. 先前只更新已存的名稱。現在從目前圖上的呼叫出發，按呼叫端作用域與穩定 ID 核對目標。透過既有檢查器發現未解析名稱，每個名稱只加入待處理清單一次。保留本機定義與呼叫位置，驗證正式綁定和圖上的參照後才回傳新投影。不會把全部程序轉成圖的定義。
4. 若巢狀改名已由正式程序庫同步改寫，會沿用 ID。已開啟的直接呼叫名稱過期、同名換 ID、錯誤作用域或呼叫端已改寫時，拒絕套用並要求重新載入。檢查器目前不支援遞迴，會回報循環。失敗時既有圖與語意保持不變。

### [25 組回歸測試](../../tests/activity/referenceRefresh.test.js)

執行 `npm test -- tests/activity/referenceRefresh.test.js`。共用驗證會核對原投影和程序庫未被修改、節點和綁定保持一致，以及共用定義未重複。負例另查還原及重試。

|範圍|通過的案例|
|---|---|
|相依解析|直接更新、新增 Check、三層 Validate、兩個獨立使用位置、兩路共用 Check、替換後移除舊依賴|
|錯誤與身分|缺少定義、正式改名與過期直接呼叫、刪除與同名換 ID、跨作用域同名、直接與間接循環|
|保存與再生|無關更新和不同程序庫、本機標籤與附註、刷新前後保存重開、兩種版面 Fresh、連續刷新且結果穩定|
|額外檢查|本機覆寫及額外欄位、同作用域重名與呼叫端變更、錯誤目標 ID、改綁後的實際呼叫、同作用域無關更新、本機 origin、語法及相容性錯誤、失效的位置 ID、僅經由本機 Wrapper 可達的參照|

### 實際 Chrome 驗收

建置後指定 GHIP_ACTIVITY_URL、CHROME_PATH 及 PLAYWRIGHT_PATH，執行 `node tests/browser/activity-phase6.cjs --references`。要另存證據可設定 GHIP_CAPTURE=1 與 GHIP_CAPTURE_DIR。介面產生的 UUID 分別對應測試中的 P、Q。

- 從空白圖建立 Prepare 並產生兩次呼叫。修改第一個標籤為 `Prepare express order`，再從 Process Library 加入 Check、更新 Prepare 並執行 Fresh。另存專案，關閉頁面並以全新瀏覽器工作階段透過 Smart Open 重開，再做 Fresh。
- [匯出 JSON](phase6-evidence/nested-calls.json) 的 n1、n2 都指向相同 Prepare，兩個標籤與編輯後的語意圖保留。Prepare 只有一筆呼叫 Check 的正式綁定。見[編輯器畫面](phase6-evidence/nested-calls.png)與[匯出 SVG](phase6-evidence/nested-calls.svg)。分別從兩個位置進入 Prepare，再開啟 [Check 子圖](phase6-evidence/nested-check.png) 確認 i2。
- 使用從該專案衍生的兩份負例，僅改動共用庫的 Check 記錄，分別引入 `ref Missing` 與 `ref Check` 自我參照。兩次 Fresh 均顯示原因，節點、邊、區域、附註、泳道、來源與語意記錄未改變。重新開啟有效專案後可正常刷新。
- 延伸重現原本從共用呼叫改綁至本機 Wrapper 時殘留舊 ID，以及開啟 Wrapper 後無法導覽至 Prepare 的問題。修正後兩個 Wrapper 都沒有錯誤的共享 ID，實際點選 Wrapper → Prepare → Check 成功。整段測試無未捕捉的頁面錯誤。

### 本輪完整回歸

- `npm run typecheck`、`npm run build`、`git diff --check` 通過。Vite 仍有大型 chunk 提示。`npm test` 通過 165 檔 **2014/2014**，增加一檔 25 項。四個額外的 `tests/integration/*.test.mjs` 亦通過。
- Phase 6 的矩陣、編輯與拒絕、啟動、進階中斷及參照、特殊動作、展開區域與本次新增的參照測試通過。Named Views、Portable Views、9 組鍵盤專測及原始 Task 5 連續三輪各 13/13 通過。
- 評審 10 組正例、6 組拒絕保護、官方情境 A–E、60 組 Smart／Structured 版面及 JSON、SVG 匯出通過。Phase 3、3-extra、4、5 和下列 16 個跨組原始腳本也全部通過。

## 前次整合與 Activity 鍵盤驗收（2026-12-25）

此節記錄前次整合。下方 `ab7fe7b` 與更早版本的失敗紀錄保留作歷史對照。

- 從 `554ffbf` 合併上游 `f7482794675e74b4a7e66f0075aa26c14a69910b`，合併提交為 `8891fe8`。唯一文字衝突在 `tests/browser/task5-keyboard.mjs`。檔案與上游一致，iframe 僅初始化一次，提供 UMLLayoutCore、AFIActivityHierarchy、UMLInteraction 及 PrettyAD 的 processAlgebraSyntax、importPartitions，保持獨立鍵盤處理。
- 檢查 `convertDiagram.ts` 的自動合併。SD 預覽保留原始 PA，擴充資料走 revisedSequence，AD 仍以 checked AST 產生可編輯投影。`dSequence.test.ts` 14 項、`extensionReferences.test.js` 30 項及 `revisedPaGeneration.test.ts` 8 項通過。
- 鍵盤修正 `5a69db5`。在 Windows、Chrome 159.0.8154.113 執行 `npm ci --no-audit --no-fund`、`npm run typecheck`、`npm test` 和 `npm run build`，全部成功。Vitest 為 **164 個檔案、1989/1989**，包含 52 個 Phase 6 專測。Vite 仍有大型 chunk 提示。以下瀏覽器測試另計。

### 由按鍵重現至修正

在 Order Fulfilment 點選 Browse catalogue，按 Delete，推進 48 ms，按 Ctrl+Z，再推進 48 ms 後點選還原的同一節點。再推進 48 ms 讓 30 ms 的延後焦點處理完成，最後按 Backspace 或 Delete。以 Playwright 虛擬時鐘控制時間，滑鼠與鍵盤使用瀏覽器實際輸入。

先前 `lastDown` 仍指向舊節點。還原後 ID 與座標相同，第二次點擊距第一次僅 96 ms，符合 380 ms 的雙擊判斷。延後回呼選取 label 全文，最後的刪除鍵清空標籤，節點仍在。切換選取或開啟其他圖也可能收到先前的焦點請求。

修正後在文件變更、歷史還原、視圖還原及銷毀時清除點擊紀錄與待處理的焦點計時器。新按下指標或安排下一次聚焦時取消舊請求。回呼另核對選取物件。雙擊的 380 ms、6 px 門檻、30 ms 焦點延遲與文字輸入保護均保留。

建置後以 `node tests/browser/activity-keyboard.mjs` 執行[新增的測試](../../tests/browser/activity-keyboard.mjs)。依 Task 5 設定 Playwright、Chrome，或以 GHIP_ACTIVITY_URL 指向受測版本。純上游與修正前整合版各為 2/9，修正後為 **9/9**。

|驗證|修正前|修正後|
|---|---|---|
|Delete、復原、快速再選、Backspace 或 Delete（兩組）|標籤變空，節點仍在|兩組都刪除節點|
|一般速度再選（間隔超過 380 ms）|通過|通過|
|快速重選配合復原與重做|焦點進入 label|位置復原及重做正確，焦點未跳入文字欄|
|雙擊後立即復原|舊回呼仍聚焦|同 ID 也會取消|
|真正雙擊並在文字欄按 Backspace|通過|文字少一字，節點仍在|
|改選 Place order|舊回呼聚焦新標籤|保留選取，不搶焦點|
|立即切換 Loan Application|舊回呼聚焦另一張圖|新圖正常選取|
|獨立 iframe 重掛及快速刪除|刪除失敗|三次掛載的監聽數依序為 1、0、1、0、1，刪除成功|

### 16 個原始跨組瀏覽器腳本

各以 `node tests/browser/<檔名>` 執行。16 個檔案與 `f748279` 一致，包含前一輪失敗的三個腳本。沒有替換 selector 或修改測試宿主。

|檔名|結果|
|---|---|
|task5-keyboard.mjs|連續三輪各 13/13，含 AD 刪除、Escape、文字輸入、獨立鍵盤及監聽清理|
|sequence-navigation.mjs|通過，SD 參照導覽|
|smd-label-classification.mjs|通過，SMD 標籤與 guard 的來源狀態|
|afo-modal-contract.mjs|通過，3/3|
|task-de-records.mjs|通過，5/5|
|assignment2-de-navigation.mjs|通過，11/11|
|task-de-full-acceptance.mjs|通過，9/9|
|f3-smd-expansion.mjs|通過，巢狀展開與重開|
|sd-lifeline-classification.mjs|通過，生命線編輯及來源狀態|
|task6-project.mjs|通過，六圖專案往返|
|stage2-regression.mjs|通過，Stage 2 回歸|
|process-algebra.mjs|通過，PA 編輯與診斷|
|rs-conversion.mjs|通過，R/S 轉換及預覽|
|o3-modification.mjs|通過，區域修改、接受與拒絕|
|afo-a.cjs|通過，Case 5 編輯、重開與輸出|
|task3-base.mjs|通過，開發與正式建置兩種模式|

### AD 與視圖重測範圍

- [Phase 6 Chrome](../../tests/browser/activity-phase6.cjs) 無旗標、`--edit`、`--startup`、`--advanced`、`--special`、`--expansion` 分別通過。10 個支援案例都從空圖輸入 PA，含三路 guard、迴圈 2..4、parallel、interrupt、正式定義 `Prepare = i1 . C`。原生與 Inspector 的生成及 Fresh 一致。
- 六種負例在兩個入口均顯示原因。另驗手動路線、分支記錄、共用庫、儲存重開、後續 Fresh 與啟動失敗重試。具體輸入與斷言見下方 PR 驗收證據。
- `activity-semantic-integration.cjs` 原始流程通過 A–E、60 組雙版面、JSON 及 SVG。另跑 `--phase3`、`--phase3-extra`、`--phase4` 以及 `activity-phase5.cjs` 均通過。
- 依序執行 `node scripts/check-named-views.cjs`、`node scripts/check-portable-views.cjs`，兩個原始腳本均一次通過，包含舊版專案、歷史版本、匯入衝突與三種獨立圖檔重開。

## 前次整合紀錄（上游 `ab7fe7b`）

此節更新下方原始 Phase 6 紀錄。當時的 SHA、測試數及 SMD 失敗保留作對照。檢查日期為 2026-12-25，使用 Windows、Node 24.12.0、npm 11.6.2 與 Chrome 159.0.8154.113。

|受測版本|Vitest|說明|
|---|---|---|
|原 Phase 6 `1ce78a3`|160 檔、1932 項|分支有 8 個開發提交，共同祖先 `000bda0`|
|上游 `c356d7a`|160 檔、1897 項|獨立 detached 工作樹，包含 [#39](https://github.com/ATOMIC-138/UML-Behavioral-Diagram-Stage2/pull/39)、[#40](https://github.com/ATOMIC-138/UML-Behavioral-Diagram-Stage2/pull/40) 與後續修正|
|首次合併 `22ea95d`|161 檔、1949 項|保留原有 52 個 Phase 6 測試。兩個工作樹都從 npm ci 乾淨安裝並通過 scripts/run_checks.py|
|後續上游 `ab7fe7b`|161 檔、1903 項|重新抓取時新增 BDD 專測，獨立執行 npm test -- --maxWorkers=2 與 npm run typecheck|
|第二次合併 `c698081`|162 檔、1955 項|scripts/run_checks.py 通過，包含型別檢查、npm test 及正式建置。Vite 大型 chunk 提示仍在|

### 衝突與跨組驗證

分支先整合 5 筆上游提交，再合併 1 筆新增的 BDD 測試。35 個上游變動檔案中有 34 個與 `ab7fe7b` 完全相同。只有 `src/ui/ProcessInspector.tsx` 的 options() 有文字衝突。AD 由 resolveActivityReferences 按作用域與程序 ID 解析，將相容檢查後的生成交給共用 API。其餘目標保留上游 libraryDefinitions()，用 processGenerationContext 合併完整定義，明示文件定義優先。檢查器的精簡記錄不能取代子狀態機本身的 context。未恢復舊的 AD 例外回退路徑。其餘上游異動逐檔比對，SMD、Named Views 及後續測試維持上游內容。

- 原先失敗的 `System = ref Shared >> ref Shared >> C` 已在純上游與合併版通過。task-de-records.mjs 五組確認兩個使用位置分別保留 p5 和 p2、子視窗顯示 state:inner、程序庫修改後重新生成及導覽顯示新標籤。task-de-full-acceptance.mjs 9/9、assignment2-de-navigation.mjs 11/11，另驗 F3 巢狀展開、O3 及共用編輯。
- 完整評審矩陣仍為 30 組建立、18 組按相容規則拒絕。加強 [activity-phase6.cjs](../../tests/browser/activity-phase6.cjs) 的 Chrome 檢查，在兩個入口每次產圖前清除預設樣本，確認節點和邊均為空。10 個 AD 正例以實際 PA 生成，兩個入口都執行 Fresh，比對動作、端點、標籤、限制、迴圈界限、事件與區域成員。六個負例另驗兩側原因、保留手動路徑及編輯、重開與後續 Fresh。
- 下方列出的 19 組 AD Chrome 命令與 6 組 Phase 6 命令全數通過，包含 A–E、60 組版面與 SVG。AD 階層 23/23、鍵盤 13/13、六圖專案、Stage 2、Task 3 開發與正式版、PA、R/S 轉換、SD lifeline 和 AFO Case 5 均通過。測試時最後加入的 ab7fe7b 僅新增 tests/shared/bddNotationAndScale.test.ts，未更改瀏覽器程式或相依套件。
- tests/integration 的四個 .test.mjs 均通過，包含 52 組模型與 52 組編輯重建，member3_structure.py 及歷史 Phase 3、4、5 證據分別 21、24、24 組也通過。新增 BDD 驗證涵蓋 60 與 100 個 block，兩者均無重疊且符合 2 秒門檻。
- 視圖驗收細節見下表。保留 1 px 誤差限制與完整資料深比較。

|視圖驗證|合併後結果|
|---|---|
|camera-precision、final-demo、activity-views、smd-views、sequence-views、storage-cost|六個原腳本通過，包含載入逾時後的獨立重跑。SMD、SD、AD 同一視窗大小時重開、recall 與切換分頁的偏移均為 [0,0] px|
|named-views、portable-views|原腳本在首次 page.goto 超過 4600 ms。先以另一個 Chrome 載入同一 Vite 開發伺服器並關閉，再用全新瀏覽器執行原流程。驗證舊專案、歷史修訂、錯誤輸入、視圖、共用庫、三種獨立檔案及復原，均通過|
|baseline-replay|原腳本首次載入 SMD 超過 4800 ms，SD 和 AD 通過。在上述預載條件下，SMD、SD、AD 的 legacy 與整合檔重播全部通過|

三個腳本的預載測試使用暫存副本，只在開啟測試頁之前另開並關閉一次 Chrome，未修改原始腳本、逾時、深比較或任何斷言。預載結果只代表功能驗證。

最後另用原始腳本無預載逐一重跑。純上游 `ab7fe7b` 的 named-views、portable-views 及 baseline-replay SMD 均通過。整合版 portable-views 與 baseline-replay SMD 在 Node 加上 `--max-semi-space-size=64` 後通過。named-views 在該設定下仍曾逾時，接著以預設 Node 執行 `node scripts/check-named-views.cjs` 通過。九個原始腳本均有通過紀錄，其中 baseline-replay 的三種圖分次通過。開發伺服器首次載入偶爾超時，無法保證每次都在 4.6 秒內完成。

### PR 驗收證據

1. 兩次整合的 `python scripts/run_checks.py` 皆回傳 0。最終數量與上游相差 52，與 [GHIP 專測](../../tests/activity/phase6.test.js) 一致。
2. 使用 [16 條原始 PA 與目標表](PHASE6-review-reproduction.md) 和 `rs-order-conversion.smd.json` 的 context，未輸入既有圖。正式定義為 `Prepare = i1 . C`。[五項驗收](PHASE6-generation-fixes.md) 的三條 guard 與合流、迴圈上下界與出口、展開區域成員、中斷觸發與目的動作、參照與綁定均符合預期。
3. `node tests/browser/activity-phase6.cjs --edit` 在原生和 Inspector 分別產生下表診斷。每一組都沒有新增預覽，節點、邊、手動折線、區域、泳道、分支記錄、附註與來源維持一致。
4. 在三路分支修改動作為 `Pack amended order`、guard 為 `[ready]` 並拖曳路徑。儲存專案、Smart Open 後深比對分支與邊。六次拒絕後仍可執行 Fresh，手動路線清除，修改保留於 SVG，來源標記 stale，重新存檔的 sharedLibraries 不變。

|兩個入口的負例|實際診斷摘要|
|---|---|
|`i1 seq (i2 par i3)`、`(opt[ok]: i1 . C)`、`(ignore[i1]: i2 . C)`|逐一指出不支援的運算子、行列及可採用的 SD|
|`i1 alt i2 >> i3`|列出混用運算子的括號分組選項|
|`ref Missing`|缺少 Missing 定義，提示檢查拼字或提供定義|
|`i1 . i2 . C` 搭配 fromPin、toPin 均為 `bad` 的物件流|指出 i1 需要唯一的 bad 輸出 Pin，實際為 0|

### 前次失敗的三個跨組測試腳本（最新版本已通過）

另外 16 個跨組瀏覽器腳本有 13 個通過，包含初次載入逾時後獨立重跑的 task3-base.mjs。以下三個原始腳本在純上游 `c356d7a` 與合併版皆失敗。另用暫存副本只調整測試宿主或定位方式，保留原斷言後通過，未修改這些腳本或其他組的程式。原始腳本仍列為失敗。

|腳本|原始失敗與另行診斷|
|---|---|
|sequence-navigation.mjs|子視窗的 Referenced from: ProcessOrder 同時命中兩個面板。限定至 .sd-context 驗證切換、重開與原文件不變。重複呈現仍待 SD 組確認|
|smd-label-classification.mjs|定位器使用全形左括號，實際顯示全形逗號。修正暫存定位後通過拖曳、格式及 guard 編輯的 stale 分類|
|afo-modal-contract.mjs|測試伺服器未提供 interactionModal.js 匯入的 features/hierarchy/fields.js。暫時補齊模組，依原 Bind 標題定位其 select，三組對話框檢查均通過|

## 原始 Phase 6 回歸紀錄（合併前）

Windows、Node 24.12.0、npm 11.6.2、Vite 6.4.6、Chrome 159.0.8154.113。上游 `000bda0`，最終程式與測試 `0f1b90bff81b48dddfba9f9579b7bfb8379591f3`。其後僅新增文件與四份畫面證據。

|範圍|本輪實測|
|---|---|
|乾淨安裝與基準|新工作樹執行 `npm ci --no-audit --no-fund`、`npm test -- --maxWorkers=3`，159 檔 1880/1880，build 通過。歷史 ZIP 1077 與 #35 時的 1716 都不是目前基準|
|最終 `python scripts/run_checks.py`|退出 0。tsc --noEmit、npm test 160 檔 **1932/1932**、npm run build 通過。Vite 仍提示部分 chunk 大於 500 kB|
|評審表|[48 個配對](PHASE6-review-reproduction.md) 30 建立、18 如規則拒絕。新增 phase6.test.js 52 項含共用與原生雙路、負例、綁定及 Fresh|
|原生與 Inspector|最終 production preview 六組 Chrome 全過，含十個實際 popup 與原生圖、按 Fresh 後分別比對。六種無效輸入另比對前後圖形與語意|
|既有 AD Chrome|最終 production preview 19 組命令全過。官方 A–E 5/5，30 個有效樣本 × smart / structured = 60/60，下載 JSON 與 SVG|
|專案及鍵盤|task6-project.mjs 通過六種圖、拖曳、共享記錄與取消等。task5-keyboard.mjs 初為 12/13，補 iframe 宿主依賴後 13/13。e2e_activity_hierarchy.py 23/23|
|共享及歷史|tests/integration 下 feature-edits、feature-matrix、integration、remaining 四個 .test.mjs 各自退出 0。baseline-replay、activity-views、smd-views、sequence-views、storage-cost、final-demo 全通過|
|最後重測視圖|check-named-views、check-portable-views、check-camera-precision 均通過。相同 viewport 的 SMD、SD、AD 重新開啟、recall、換頁位移皆 [0,0] px。保留原始深比較及 1 px 門檻|
|歷史證據|verify-phase4-evidence.cjs、verify-phase5-evidence.cjs 各通過原有 24 組配對。這是重查歷史檔案，不另計入此次新案例|
|額外跨組探測|task-de-records.mjs 失敗。原腳本 .process-inspector 命中 PA 及 Shared Libraries，限定到含 #process-target-select 的面板後前兩流程通過，共享子機器導覽仍等待 state:inner 逾時 30 秒。上游整合後已解決，見本頁首節|

## 官方情境與進階操作

|情境|重查重點|
|---|---|
|A|同互動第二次出現、兩條現有出口、切換中斷、閃電所在路徑、拖曳與 Undo/Redo，獨立重開及雙版面|
|B|不同類型 handler、保護範圍、摺疊與重建。Phase 3 額外檢查兩個 catch 互換 target Pin、改名與無效綁定|
|C|分支 guard、decision 目標、joinSpec、兩種 final、歷史及雙版面|
|D|共享 buffer、邊界節點拖曳與尺寸、獨立專案及輸出。另驗輸入輸出 Pin 重接、刪除連帶變化及復原|
|E|結構 ID、維度與排除。lanes 與 partition-demo 補查巢狀與分組、移動與切換版面。未做所有標籤像素級比對|

每種版面有 semantic 3、branches 9、partitions 7、data 3、handlers 3、legacy 5。T8、T9、T10 改為可驗證 handlers，原有相容路徑的 stale 測試仍以附註樣本執行。額外驗收詳見[再生](PHASE6-fresh-projection.md)。中間一次 conditional 測試點選 quote 邊框逾時，最終全套重跑原斷言通過。階層腳本初次未命中縮放後框線，已修正採樣位置。

## 專案相容性

main 首次 named 導航逾時，原樣重跑與 portable 皆通過。未重現評審所見自動寫入 exchange、畫布縮短 56.78125 px 及垂直偏移。App.tsx 只有一個 ProjectLibraryManager。舊 SMD 資料可經 migrateProcessRegistry 建立記憶體對照，已有 exchange 或確實修改且有資料才會寫回。未更改舊 fixture、視圖遷移、攝影機公式或比較條件。兩個 .process-inspector 元素分屬兩種面板。

## 重跑

先安裝相依套件並執行 `python scripts/run_checks.py`。另開終端執行 `node node_modules/vite/bin/vite.js preview --host 127.0.0.1 --port 5194 --strictPort`。設 GHIP_ACTIVITY_URL 為 http://127.0.0.1:5194/，CHROME_PATH 為 Chrome 執行檔，PLAYWRIGHT_PATH 為 Playwright 套件路徑。使用外部 Playwright 時 NODE_PATH 指至其父目錄。以下旗標每個獨立執行一次。

- `node tests/browser/activity-phase6.cjs` 無旗標，以及 --edit、--advanced、--startup、--special、--expansion。要重新擷取可設 GHIP_CAPTURE=1 並指定已存在的 GHIP_CAPTURE_DIR。
- `node tests/browser/activity-semantic-integration.cjs` 無旗標，以及 --phase3、--phase3-extra、--phase4、--lanes、--collections、--partition-demo、--edge-constraint、--action-parameters、--transformation、--actions、--structural-link-actions、--decision-input-behavior、--selection、--accept-event。
- `node tests/browser/activity-structured-activity.cjs` 無旗標，以及 --loop、--conditional。另跑 `node tests/browser/activity-phase5.cjs`。
- 以 node 執行上表的 tests/browser/*.mjs、tests/integration/*.test.mjs 及 scripts/check-名稱.cjs。階層腳本需要 Python Playwright，依序傳入預覽 URL 和暫存輸出目錄。

本輪先跑共享、階層及視圖套件，最後加入本機特殊動作與集合操作後，重跑完整 run_checks、19 組 AD Chrome、6 組 Phase 6 Chrome、task5、task6、named、portable 及 camera-precision。所有測試紀錄依獨立命令列示，沒有將重疊情境相加。

## 最終例外文字回歸（2026-12-26）

修正前的 0abb44a 在 Structured 內建範例 26（T10 Exception handling）把水平閃電線上的 PaymentError 與例外輸入 Pin 型別畫在同一列。Chrome 的編輯器與下載 SVG 各有一對文字框重疊，Smart 各為零。保留兩份文字、Pin 和事件身分，修後兩種版面均為零。另以長中英多行文字、中文與 🧭、𠀀 驗證處理器，Smart 及 Structured 各三組。Fresh 前後處理器資料及事件端點相同。

- npm test 實跑 171 檔、2,193 項通過。原有 2,191 項，加上 [兩項例外回歸](../../tests/activity/typedPayment.test.js)。型別檢查及建置通過，有既有的 chunk 大小提示。
- Chrome 159 的 A–E、60 份內建版面、共用庫草稿、18 組混合投影、巢狀參照、Decision Input、儲存重開與 16 支跨組腳本通過。Guard Placement 130 項，畫布與 SVG 的 264 筆量測未發現 Guard 碰撞或裁切。以上數量含獨立子集，不另加總。
- 分支編輯腳本曾在點選邊後等待欄位逾時，同版同腳本依原時限連續兩次通過。保留初次紀錄，未據此更改產品選取邏輯或降低標準。
