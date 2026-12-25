# 7.3 Conditional Node 交接

**READY WITH LIMITATIONS**。僅驗收獨立分支。作業 TaskActivityDiagram--GHIP.docx 第 5 頁要求「Keep clauses, tests, bodies and result bindings. Distinguish this node from an ordinary decision and merge.」

- [Repository](https://github.com/zty0508/UML-Behavioral-Diagram-Stage2) 的 origin 為 https://github.com/zty0508/UML-Behavioral-Diagram-Stage2.git。分支 ghip/conditional-node，工作樹 GHIP-Conditional-Node。
- 基底為 ghip/structured-loop-node 的 `0053e65fd8fbff07ddffa91552f648ee6c20c317`，繼承 7.1 結構成員、父層、邊界 Pin 與 7.2 Loop。已核對 GitHub，舊交接所載未發布狀態已過時。未合併其他分支，未更動共享矩陣。

## 原有路徑與缺口

processAlgebra.ts 轉接 accepted AST，pad/builder.js 將 alt 交給 branch 建立 Decision、Merge。共享 behavior 與 flowDocuments 也未提供 Conditional 的子句表。舊資料路徑只保留 structured 的 members、pins、loop，缺子句、Decider、結果對應、交易驗證、Inspector 和 SVG。hierarchy 與 storage 既有圖形資料無法推導這些語意。未新增 PA 運算子或宣稱共享 Library 已接受新欄位。

## 使用與映射

[範例](../../tests/activity/conditionalSample.cjs) 提供完整 source 和 context。於 Activity Diagram 的 PA 視窗輸入 `i1 . i1 . i2 . C` 及其 context 的 JSON。第二次 i1 以 n2 接入 quote.amount，quote.price 接至 i2。另一個測試使用 `i1 . i2 . i1 . i2 . C`，直接指定原生 n1、n3 為兩個 Test，n2、n4 為 Body，分別引用各次輸出 Pin，保留原控制邊。ID 對應該次匯入，不以顯示文字重找或猜測重複名稱。

沿用 generateActivityProjection → bindData → dataGraph 的 data 路徑。AD 本機 options.dataBindings.structured[] 的 kind 為 structured，conditional.clauses 陣列保存順序。每筆含 id、test、body、condition、decider、bindings，可附 predecessors ID 陣列。bindings 每筆以 bodyOutput 與 result 連結具型別的輸出 Pin。members 保存直接所有權，structuredIndex 重建父層及內外邊。一般 alt 維持原意。

在 data 投影可先由動作建立一般結構化節點，設定邊界 Pins，再展開 Conditional Node。新增子句，指定 Test、Body、條件、Boolean Decider、每個結果的 Body 輸出及必要的前置 ID。上下移動或移除後按「套用條件節點」。未分配的動作留在容器外。個別 Pin 欄位可保留 ID 改名。使用既有父節點、外包及連線端點控制項。可還原一般容器，或刪除區域並保留成員動作。變更結果數量須先還原一般容器、編輯 Pins 再配置子句，請先保存原綁定。

草稿一次送交 commit、editData 和 verifyPreview。拒絕遺漏或重複 ID、空角色、共用成員、錯誤父層、循環依賴、錯向或不相容的 Pin、缺少結果、與 Loop 共用同一容器等。失敗維持舊圖及歷史。saveActivity 保存 activityData.graph v1，restoreActivity 驗證，freshActivity 只從語意圖與來源重建。Smart 及 Structured 都在既有排版後依成員求容器範圍。無控制邊且無明示泳道時每子句一列，已有控制邊時保留原排序。SVG 使用原有結構框與 Pin 幾何，顯示 «conditional»、條件、Test、Body 及輸出對應。

## 變更檔案

- src/activity/semanticConditional.ts 實作子句驗證，semanticData.ts 接入語意欄位、ID 及交易。
- public/activity-lib/editor.js 提供 Inspector 和草稿提交，model.js 排列子句動作，uml-bridge.js 計算標題空間與 Pin 位置，pad/renderer.js 畫出子句與可查詢的 SVG 群組。
- tests/activity/conditionalSample.cjs 為輸入，conditional.test.js 驗證語意、投影、巢狀及拒絕案例。tests/browser/activity-structured-activity.cjs 新增 --conditional 分支。
- docs/ghip/HANDOFF-conditional-node.md 為本交接。

## 可重現驗證

Windows 工作樹以 npm.cmd ci --offline --no-audit --no-fund 安裝既有 lockfile。依 scripts/run_checks.py 的三步直接執行 npm，未使用 py launcher。

```powershell
npm.cmd test -- tests/activity/conditional.test.js --reporter=dot
npm.cmd test -- tests/activity/conditional.test.js tests/activity/structuredActivity.test.js tests/activity/structuredLoop.test.js tests/activity/semanticData.test.js tests/activity/expansionBindings.test.js
npm.cmd run typecheck
npm.cmd test
npm.cmd run build
git diff --check
node node_modules/vite/bin/vite.js --host 127.0.0.1 --port 5193 --strictPort
```

另一個 PowerShell 視窗執行下列命令。

```powershell
$env:CHROME_PATH='C:\Program Files\Google\Chrome\Application\chrome.exe'
$env:GHIP_ACTIVITY_URL='http://127.0.0.1:5193/'
node tests/browser/activity-structured-activity.cjs
node tests/browser/activity-structured-activity.cjs --loop
node tests/browser/activity-structured-activity.cjs --conditional
node tests/browser/activity-semantic-integration.cjs
```

- 7.3 專用 26/26，另有相關回歸 54/54，合計 80/80。完整 109 檔 1,423/1,423。TypeScript、Build、diff check 通過，Vite 警告部分分塊大於 500 kB。
- 專用 Chrome 7.1、7.2、7.3 各 1/1。7.3 本機暫存證據在 `%TEMP%\ghip-activity-browser-QWtcnu`，不含於 Git。generated.json 是帶子句的自動投影。另從無子句容器以 GUI 建立、拒絕錯誤 Decider、改名、移除、復原、重排、交換兩個結果、刪除及復原。edited.json 的 graph 和 JSON 載入、Smart Open、隔離 Chrome context 專案重開及兩種 Fresh 後的 graph 深比較相等。單元測試另查 fresh 輸入無座標及路徑。
- 人工核對 smart.png、structured.png 及兩份 *-svg.svg。XML 中 quote 有兩個依序對應編輯後 ID 的子句、三個邊界 Pin，price 和 fee 相隔 24 個 SVG 單位。兩版均有六條邊，before 從 n2 接 quote，after 從 quote 接 n3。標題顯示 x < 5、highFee → price 和 highPrice → fee。標題引用穩定 ID，改名在 Pin 屬性中核對。
- 共用 Chrome 最終通過 24/24，含 30 個內建範例兩種排版 60/60，檔案在 `%TEMP%\ghip-activity-browser-hVXXHs`。首次與建置並行時曾在 activity-semantic-integration.cjs 第 576 行找不到 Pin details summary，原因未定。未改動該套件，單獨及最終循序執行均通過。

## 限制與下一步

直接成員限可配置 Test、Body 的動作。單元已驗證同一結構父層下的 Conditional 與 Loop、內外邊和雙版重建。未獨立驗證巢狀 GUI 全流程、Loop 包 Loop、Conditional 直接擔任另一子句成員或任意混合泳道。未做條件求值。共用 Parser／Library 尚無 clause ID、成員 occurrence、前置依賴、Decider、Body Output 與 Result Pin 對照的正式交換契約。未提供本機資料時不從 alt 推定上述語意。

origin/ghip/integration-round2 的 872c4c8 已含 7.1 和 5.14，尚未納入此分支。整合時優先核對 editor.js、semanticData.ts 的參數與結構驗證，以及 uml-bridge.js、renderer.js 的 Pin 和標註。應另測 5.14 與 7.2、7.3 共存。7.4 與情境 D 已有頂層案例證據，建議下一輪先確認 7.5 的 Collection ID、Element Type ID 映射，再補 7.4 巢狀、多集合和情境 D 跨組重建。本次未進行該開發。
