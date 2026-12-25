# Phase 6F　回歸報告

## 正式提交前的上游整合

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

### 三個既有跨組測試腳本需維護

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
