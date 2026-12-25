# GHIP 活動圖交接 · Phase 2B-2

整合分支為 ghip/complete-activity-diagram。從 94adb4b 接手，1ebf51c 修正 pin 同步。查看 [結構編輯驗證與限制](phase-2b2-verification.md) 和 [前一階段重現紀錄](phase-2b1-verification.md)。用 git log --oneline --graph -8 核對最新歷史。

## 啟動及重測

在專案根目錄的 PowerShell 執行以下命令。Vite 啟動後保留該終端機。

```powershell
npm.cmd ci
py -3 scripts/run_checks.py
npm.cmd run dev -- --host 127.0.0.1 --port 5187 --strictPort
```

開啟 http://127.0.0.1:5187/ 。第二個 PowerShell 執行以下指令。Chrome 若安裝在其他路徑請依實際位置調整。測試使用獨立暫存目錄，最後會印出下載位置。

```powershell
$env:CHROME_PATH = 'C:\Program Files\Google\Chrome\Application\chrome.exe'
node tests/browser/activity-semantic-integration.cjs
```

## 手動驗收

1. 切到 Activity Diagram，透過 PA 對話框生成 `iStart . iWork . C`。在工具列選擇節點類型後按「+ 節點」並點泳道。新增呼叫需輸入 process ID。
2. 在第一個活動的 Pins 填 `out ticket : Ticket`，第二個填 `in ticket : Ticket`。離開欄位提交。按「+ 物件流」，依序點兩個活動。一般「+ 連線」建立控制流。
3. 改第二個活動的 pin 型別為 Receipt，直接展開批次區，確認 Receipt 仍在。另起一行加入 `in spare`。改名用個別欄位。若草稿衝突，先複製文字，重選節點後合併。
4. 選取邊，在 Inspector 調整起點、終點或 pin。多個可用 pin 時依提示選擇。刪除仍有連線的 pin 應失敗。刪除活動會一起移除相連邊，按一次 Undo 應恢復。
5. 用同一份 PA 與相同 context 切換排版重建。開發者工具中 #doc-status 的 semanticStatus 應維持 synced，sourceStale 可以為 true。若已新增註解等未支援操作，請先 Undo 回同步狀態。

## 下一位開發者

先讀 src/activity/semanticDocument.ts 和 semanticEditing.ts 的驗證與退役 ID，再讀 semanticGuiEditing.ts、semanticProjection.ts 和 semanticIntegration.ts。瀏覽器入口在 src/ui/ActivityWorkspace.tsx，主要操作在 public/activity-lib/editor.js 的 structural、commit 與 captureEditorState。階層驗證及移除相依項目分別在 hierarchy.js 和 model.js。

Phase 2C 優先設計版本化的語意儲存格式，保存模型、來源對照、退役 ID 和同步狀態，維持舊版 layout JSON 可讀。測試要關閉原分頁，在全新工作階段載入，丟棄版面座標後從模型重建，比對 ID、guard、pin、物件流與 SVG。另驗證 Named Views 的跨工作階段行為。接著再與其他組確認正式 IUT、外部 process catalog 和區域中斷、例外資料契約。尚未逐項驗收作業全部 68 項。
