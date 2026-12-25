# Phase 3 最終回歸

2026-12-24，Windows，Chrome 159.0.8154.113，Vite 6.4.6，Vitest 3.2.7。測試程式碼與應用版本 bb5de5f3648daede46dc506ee7d935b0d542cadb。證據與報告另以文件提交發行。未移除或略過測試。

|檢查|結果|
|---|---|
|基準 npm.cmd test|128 檔 1598/1598|
|scripts/run_checks.py|typecheck、132 檔 1631/1631、production build 通過。增加 33 項、4 檔。Vite 有大型 chunk 警告。|
|共用 Chrome|退出碼 0，33 行 PASS，包含 30 例 × 2 排版。依路徑為 semantic 6、branches 18、data 6、partitions 14、legacy 16。legacy 只證明相容顯示與匯出。|
|命名視圖|check-activity-views.cjs、check-named-views.cjs 通過。含群組父層、隱藏頁、歷史版本、相機、視窗尺寸、專案開啟。|
|階段專測|3A 的 4.9、6.13、5.14，3B 的 51 項中斷與巢狀測試，3C 的 58 項，3D 的 9 項、3E 的兩個分區組合皆通過，與全套重疊。|
|[匯出核對](../../tests/browser/verify-phase3-evidence.cjs)|21 組。兩種排版的語意物件深比較相同，節點與邊 ID 唯一，每條邊在 SVG 出現一次，無 NaN 或 Infinity。|
|Git|各階段檢查 staged 變更、diff --check 及遠端 SHA。Windows 行尾轉換提示不影響結果。|

## 重現

在工作樹根目錄。先跑檢查，再以兩個視窗啟動 Vite 與測試。每個旗標各執行一次。機器尚未安裝依賴時先執行 npm.cmd ci。

```powershell
$deps = "$HOME\.cache\codex-runtimes\codex-primary-runtime\dependencies"
& "$deps\python\python.exe" scripts/run_checks.py
$env:CHROME_PATH = 'C:\Program Files\Google\Chrome\Application\chrome.exe'
$env:PLAYWRIGHT_PATH = "$deps\node\node_modules\playwright"
node scripts/check-activity-views.cjs
node scripts/check-named-views.cjs
node tests/browser/verify-phase3-evidence.cjs
node node_modules/vite/bin/vite.js --host 127.0.0.1 --port 5193 --strictPort
```

```powershell
$env:CHROME_PATH = 'C:\Program Files\Google\Chrome\Application\chrome.exe'
$env:GHIP_ACTIVITY_URL = 'http://127.0.0.1:5193/'
$env:GHIP_CAPTURE = '1'
node tests/browser/activity-semantic-integration.cjs
foreach ($flag in 'phase3','phase3-extra','action-parameters','edge-constraint','actions','accept-event','structural-link-actions','decision-input-behavior','selection','transformation','collections','lanes','data-demo','partition-demo') {
  node tests/browser/activity-semantic-integration.cjs "--$flag"
  if ($LASTEXITCODE) { throw $flag }
}
node tests/browser/activity-structured-activity.cjs
node tests/browser/activity-structured-activity.cjs --loop
node tests/browser/activity-structured-activity.cjs --conditional
node tests/browser/activity-combined-join-fork.cjs
node tests/browser/activity-parallel-branches.cjs
node tests/browser/activity-decision-continuation.cjs --strict
node tests/browser/activity-decision-continuation.cjs --loop
node tests/browser/activity-flow-rates.cjs
```

## 情境與逐列索引

[證據目錄](phase3-evidence/README.md) 的 JSON 是實際 Chrome 下載，可用 Smart Open。從空白重現時在 Activity Diagram 的程序代數視窗輸入 JSON 內 meta.source.processAlgebra 和 context。A 另按 [A 腳本](../../tests/browser/activity-scenario-a.cjs) 從重複的 iWork 建立第二出口和保護區域。改完後匯出，關閉工作階段，以新 Chrome context 開啟檔案，再依序執行 Smart 和 Structured 的 Fresh Projection。控制圖和 handler 由 PA 與已驗證的語意編輯重建。data 及 partitions 從不含位置和走線的 graph 重建。手動路由屬於版面，在一般重開比對，重新排版不要求路徑座標一致。

|共用套件 dzTO7H|驗收動作|節點／邊|結果|
|---|---|---|---|
|A · scenario-a|重複使用、第二次觸發、改邊距與移動、兩路手動改線、改綁與解除、復原及重做、檢查單一閃電交點|6/6|通過|
|B · nested|改普通事件與廣域條件、例外型別、權重、摺疊與重開，保留輸入 Pin 和範圍|10/10|通過|
|C · branch|三路 guard、改接、joinSpec、兩種 final，檢查終止分支不續接|15/16|通過|
|D · d|同一 buffer 兩個來源、Pin 改名、模式與流屬性、邊界改接另由 --data-demo 驗證|9/8|通過|
|E · e|兩軸、重排、配置目標改名及改派、排除與結構身分|5/4|通過|

A–E 各有 GUI 操作、歷史、重新載入、雙版及 SVG 檢查。改接按情境適用範圍驗證。沒有聲稱每一情境皆做所有可能的拖曳。專項 Chrome 的 Structured 指 7.1–3 三次，Control 指 parallel-branches、combined-join-fork、decision-continuation 和共用 C/Fork，Rates 指 flow-rates。其餘旗標見命令。

* P3 為 --phase3，證據 NNx94g。驗證 entry、special、decision-input、calls、process、collection-ids 和六種父子組合。Loop 包 Loop、Conditional 包 Conditional、Loop 包 Conditional、Conditional 包 Expansion、Expansion 包 Expansion、中斷區包 Conditional，實際選父層改名或改模式，比對子節點和其他區域。最後一例測保護成員，不包含例外或中斷出口。
* X 為 --phase3-extra，證據 LHQvC1。驗證 Expansion 與普通分區、中斷出口與普通分區、兩個 handler 交換和型別修改、共享緩衝兩個輸出、手動路由和密集標籤。整合圖用本機宣告搭配 PA。兩軸配置在 E 獨立驗證。
* P3/X 直接在 Chrome 由語意重建並匯出兩版，另由單元測試序列化、解析 JSON、restoreActivity、freshActivity。未對每個混合組合都另開乾淨 Chrome context。獨立工作階段檢查在 A–E、7.1–3、4.9、6.13 及歷史套件執行。

## 失敗調查

首次修改巢狀標籤誤觸共享改名，改用單節點更新。條件容器排版原先假定成員都是節點，已改成移動子樹。Chrome 證實邊距在 fresh 遺失，改存按區域 ID 索引的數值。密集標籤曾遮住 buffer，改為加引線的獨立文字列，Pin 依側分布。選取測試用瀏覽器命中檢查探索整條路徑，拖曳後沿用已選取的邊。首次並行測試曾有 JSON 下載及命名視圖導覽逾時，分開重跑成功。沒有降低資料比較要求。仍未證明任意大型圖均無交疊。
