# Phase 4 回歸紀錄

2026-12-24，Chrome 159.0.8154.113，Vite 6.4.6。基準 132 檔 1631/1631。候選 scripts/run_checks.py 退出 0，tsc --noEmit、133 檔 1646/1646、production build 皆通過。Vite 保留大型 chunk 提示。無移除、跳過或放寬既有測試。

共用 Chrome 套件退出 0，通過 Inspector、GUI 編輯、Undo/Redo、Smart Open、Fresh、JSON 及 SVG、30 張圖兩種版面。兩套視圖腳本均退出 0。A–E 於同一應用通過。A 雙出口單中斷、B 巢狀區域與例外、C 分支與 join、D 共享 buffer 與 expansion、E 分區維度及排除。legacy 版面案例只驗相容顯示及下載。

[Chrome 證據](phase4-evidence/README.md) 共 24 組。保留原 21 組，新增 StationLab 三組。verify-phase4-evidence.cjs 比對雙版語意、ID 唯一性、SVG 邊集合及非有限值，並確認截圖存在。混合覆蓋按 6 種父子巢狀、2 種分區、密集 buffer、雙 catch、操作與行為、集合邊界、decision input 共 13 組計。全數通過。P3/X 專測並未每個另開獨立 session。新專測驗證 OP1 實參修改、歷史、換圖再以 Smart Open 重載比對，以及流程 P3 預覽與同名事件改派，三圖皆有兩版重建。獨立 JSON restore 另由 phase4.test.js 覆蓋。

首次 catch 查錯 label 已改讀 name。第一次上傳檢查誤以共用 n3 判定完成，改等節點數吻合再深比對。首輪型別檢查發現 unknown 及重複 receiverTypeId，修正後重跑新 Chrome 專測及完整驗證。共用及 P3/X 匯出在最後等效型別整理前取得。

## 重現

在工作樹根目錄。先跑檢查，再以兩個視窗啟動 Vite 與測試。每個旗標各執行一次。機器尚未安裝依賴時先執行 npm.cmd ci。

```powershell
$deps = "$HOME\.cache\codex-runtimes\codex-primary-runtime\dependencies"
& "$deps\python\python.exe" scripts/run_checks.py
$env:CHROME_PATH = 'C:\Program Files\Google\Chrome\Application\chrome.exe'
$env:PLAYWRIGHT_PATH = "$deps\node\node_modules\playwright"
node scripts/check-activity-views.cjs
node scripts/check-named-views.cjs
node tests/browser/verify-phase4-evidence.cjs
node node_modules/vite/bin/vite.js --host 127.0.0.1 --port 5193 --strictPort
```

```powershell
$env:CHROME_PATH = 'C:\Program Files\Google\Chrome\Application\chrome.exe'
$env:GHIP_ACTIVITY_URL = 'http://127.0.0.1:5193/'
$env:GHIP_CAPTURE = '1'
node tests/browser/activity-semantic-integration.cjs
foreach ($flag in 'phase3','phase3-extra','phase4') {
  node tests/browser/activity-semantic-integration.cjs "--$flag"
  if ($LASTEXITCODE) { throw $flag }
}
```
