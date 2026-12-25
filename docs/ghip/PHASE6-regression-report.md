# Phase 6F　回歸報告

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
|額外跨組探測|task-de-records.mjs 失敗。原腳本 .process-inspector 命中 PA 及 Shared Libraries，限定到含 #process-target-select 的面板後前兩流程通過，共享子機器導覽仍等待 state:inner 逾時 30 秒。未修改他組檔案，詳見[重現](PHASE6-remaining-limitations.md)|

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
