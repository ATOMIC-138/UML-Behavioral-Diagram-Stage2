# 5.7 Decision 驗收交接

老師 Required result（TaskActivityDiagram--GHIP.docx）

> Project alt as guarded choices. Include bypass branches and preserve each operand’s guard.

原 PARTIAL。原本空操作數 entry 為 null，Inspector 排除旁路，重新投影也無法把改接的 Flow ID 還原到旁路。

在 public/activity-lib/editor.js 選 Decision 的出邊，從目標下拉選 Bypass 或同一決策的入口。以 ID 交換目標與路徑，保留 Guard、Else、名稱和 Constraint。src/activity/semanticBranches.ts 檢查目的地集合、更新旁路入口及出口 Flow ID，Fresh 依操作數 ID 配對。tests/activity/decisionBypass.test.js 包含巢狀、同名、局部終止、多空分支、非法目的地及既有權重與機率跟隨 Flow 的測試。

建議獨立 branches 投影範圍 VERIFIED。只交換同一 Decision 已有的目標，不開放任意跨區連線。混合區域或分泳道的其他投影未擴充，不能推論已支援其改接。未新增 Probability 編輯器；欄位保存由單元測試覆蓋，Julie 版本的 GUI 待整合驗收。

## 分支與分工

`ghip/decision-retargeting`，工作樹 `C:\Users\ichit\Desktop\GHIP-Decision-Retargeting`。基於已推送的 3e114bc，保留 5.9、5.10、5.13 的圖形與交易檢查。共享 a18eff7 已整合 B 的 7.5、9.9–11 與 C 的動作，但尚無上述三項控制流程修改。兩項新需求共用空分支出口，故一併驗收，未暫存、提交或推送。

5.8 在共享矩陣已 VERIFIED。Scenario C 顯示只有繼續的兩路進入 Merge，局部終止不參與，Join 另有獨立輸入。5.1 留給 C 評估，5.6 等待 seq 依賴契約。Julie 的 a71a156 與本分支在 semanticBranches.ts 的欄位擷取和重建有重疊，整合應保留她的輸入驗證並重測帶 Weight、Probability 的改接。另核對 editor.js 的 Inspector 與 C 的 9.5。未在合併版本驗收。

## 驗收指令與證據

```powershell
node_modules\.bin\vitest.cmd run tests/activity/continuationBinding.test.js tests/activity/decisionBypass.test.js tests/activity/semanticBranches.test.js tests/activity/combinedJoinFork.test.js tests/activity/parallelBranches.test.js tests/activity/explicitFork.test.js
py -3 scripts/run_checks.py
# 另開終端執行 node_modules\.bin\vite.cmd --port 5193 --host 127.0.0.1 --strictPort
$env:CHROME_PATH='C:/Program Files/Google/Chrome/Application/chrome.exe'
$env:GHIP_ACTIVITY_URL='http://127.0.0.1:5193/'
node tests/browser/activity-semantic-integration.cjs
node tests/browser/activity-parallel-branches.cjs
node tests/browser/activity-combined-join-fork.cjs
node tests/browser/activity-decision-continuation.cjs
git diff --check
```

- 專用各 9 項，相關合計 67/67。全套 106 檔、1,384/1,384，tsc --noEmit、Vite 正式建置和差異檢查通過。Vite 提示部分區塊大於 500 kB。
- 共用 Chrome 24 組通過，含 A–E、5.10、30 例 × 2 版面全部通過。Legacy 僅計相容性。獨立 5.9 通過 6/6、5.13 通過 1/1。
- 新增 tests/browser/activity-decision-continuation.cjs 共用案例 1/1。Chrome 生成 `((i1 . C) alt [yes, else] C) >> i2 . ©`，以 Inspector 交換、還原、拒絕非法目標，核對 Undo/Redo、JSON、Smart Open、專案隔離重開、瀏覽器儲存、Named Views 歷史隔離、雙版面 Fresh 與 SVG。單元測試另以純語意投影重建，不倚賴座標或路徑。
- 本機證據 `%TEMP%\ghip-activity-browser-diHtCm` 有 JSON、專案、SVG、smart.png 和 structured.png。已檢視同案例雙版面，兩個 Same 動作各自保留，旁路匯入 Merge，最末為 C。日誌在 %TEMP% 下的 57unit.log、57checks.log、57semantic-integration.log、57gui.log。暫存證據不隨 Git 發布。

下一步先在整合版本複核連線欄位，再確認 5.5 Strict sequence 的修訂解析器輸入與操作數身分。
