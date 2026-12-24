# GHIP 資料與分區整合候選

**READY WITH LIMITATIONS**。工作樹 C:\Users\ichit\Desktop\GHIP-Expansion，origin https://github.com/zty0508/UML-Behavioral-Diagram-Stage2.git。依序在同一隔離工作樹切換五個累積分支，每次從已發布、乾淨的里程碑前進。未合併至 main 或 ghip/complete-activity-diagram，未編輯共享矩陣。候選繼承第二輪的矩陣原檔。另見 [68 列稽核](GHIP-progress-audit.md)。

## 相依與合併

- 7.1 9390cafe0b601ab276293c73fbbe28ecefdb7269 → 7.2 0053e65fd8fbff07ddffa91552f648ee6c20c317 → 7.3 5a175b36a9945631a0c37d9f46b260339b0574df。
- [A](HANDOFF-expansion-region-nodes.md) 5e81c73f2f1900b16db5faec4c78b7f879519825 → [B](HANDOFF-scenario-d-data-expansion.md) 3f0c653984fa2120506da1b210a2984fd303c0e2 → [C](HANDOFF-activity-partitions.md) 398c0c9f43717b79b35071a7d721512d66786cb9 → [D](HANDOFF-scenario-e-partitioned-activity.md) 75d7a1c47ff95ed65991c56b6e56c7d099de76fc。均為候選祖先。
- 情境 A 55edc23、B 800481b、C 658ebc6、D 3cb8673、E c308e26 及擴展 d543636 已在雙方共同歷史。第二輪 ghip/integration-round2 872c4c8a51e95806567ce5016e6ca5ee9c0b7af6 含 d6ddf76308a5951162f6a377323cf70221bb6c0d 的 5.5、5.14 與 6.8、9.4–9.7 等成果。兩線共同基底為 9390caf，分歧 6 與 16 個提交。只在候選合併一次，合併提交 ea3495798d1b04d3c92d7e7805ef6f8c7e44d56a。
- editor.js 保留所有結構、平行、活動參數 Inspector 和欄位刷新。uml-bridge.js 合併 region、structuralFeature、linkAction 的 Pin 位置計算。semanticData.ts 保留兩側驗證器及欄位。activity-semantic-integration.cjs 保留所有測試分流。另檢查自動合併的資料傳遞、排版、速率標註與持久化入口。
- 7c2c5bea4bd5b69860e0fcb0b4421c73c8ca77dc 補足既有 Selection Behavior 的物件與流標註、SVG 所有者及範圍。測試同一物件流的選擇、轉換、權重、限制與速率。引用已存在的資料契約，沒有執行行為。

## 本輪執行

PowerShell 下 npm.cmd run typecheck、npm.cmd test（128 檔 1598/1598）、npm.cmd run build、git diff --check 及 --cached --check 通過。Vite 有既有大型分塊警告。重點 15 檔 213/213，含四項 scenarioDataRate。執行方式如下。

```powershell
npm.cmd test -- tests/activity/scenarioDataRate.test.js tests/activity/semanticSelection.test.js tests/activity/semanticTransformation.test.js tests/activity/edgeWeight.test.js tests/activity/expansionCollections.test.js tests/activity/expansionBindings.test.js tests/activity/semanticData.test.js tests/activity/semanticPartitions.test.js tests/activity/structuredActivity.test.js tests/activity/structuredLoop.test.js tests/activity/conditional.test.js tests/activity/loopControl.test.js tests/activity/strictSequence.test.js tests/activity/semanticInterrupt.test.js tests/activity/semanticBranches.test.js
node node_modules/vite/bin/vite.js --host 127.0.0.1 --port 5193 --strictPort
```

另一視窗設定 CHROME_PATH 為已安裝 Chrome 路徑，GHIP_ACTIVITY_URL 為 http://127.0.0.1:5193/。下表前綴均為 node tests/browser/，證據目錄前綴均為 %TEMP%\ghip-activity-browser-。每個旗標各執行一次。

|程式|參數與成果|證據後綴|
|---|---|---|
|activity-semantic-integration.cjs|無參數 33/33，含 A–E、7.5、活動參數、權重及 30 例雙排版 60/60|ciA3io|
|activity-structured-activity.cjs|無參數、--loop、--conditional 各通過，3/3|YFgB2r、EAXhhe、MRp2Tk|
|activity-semantic-integration.cjs|--collections、--lanes、--data-demo、--partition-demo 共 4/4，D 另含 7.5 改接|OqLQ1z、llYDR7、ElgKZj、mCXL0q|
|activity-decision-continuation.cjs|--loop、--strict 兩次均通過，含旁路及延續檢查|OWUSc7、Rfoz9Y|
|activity-semantic-integration.cjs|--selection、--transformation、--structural-link-actions、--actions、--accept-event、--actions --bc-parameters、--decision-input-behavior 共 7/7|NwnUv0、b3uhZx、63vRpa、O1f9EL、gCoavs、eEh9xm、l9B15K|

主套件雙排版合計 semantic 6、branches 18、data 6、partitions 14、legacy 16。legacy 僅證明既有範例可用。共用測試後將垂直 Selection 標註移至右側避開控制線，再跑 Selection Chrome、完整單元、型別及建置。另加強 --collections 的 GUI 新建區域、結構外包、關閉及雙版重建，通過。未將重複執行的結果加總。

## 可審查證據

以下是瀏覽器實際下載的圖及從 JSON 取出的語意圖，兩版 graph 深比較一致，所有邊 ID 均在 SVG 出現。graph 供比對，不是完整匯入檔。範例來源見各里程碑與 tests/activity/expansionCollections.cjs。

|案例|語意|Smart|Structured|核對|
|---|---|---|---|---|
|多集合|[圖](candidate-evidence/collections-graph.json)|[SVG](candidate-evidence/collections-smart.svg)|[SVG](candidate-evidence/collections-structured.svg)|兩入三出，新增未連線輸出，單一本體。採第一次候選專測 1wYwne|
|D|[圖](candidate-evidence/d-graph.json)|[SVG](candidate-evidence/d-smart.svg)|[SVG](candidate-evidence/d-structured.svg)|9 節點 8 邊，共用 queue 及兩個四格節點，12 Hz 與 renamed 分開|
|巢狀分區|[圖](candidate-evidence/tree-graph.json)|[SVG](candidate-evidence/tree-smart.svg)|[SVG](candidate-evidence/tree-structured.svg)|新父層、Field office 及第二軸重排|
|E|[圖](candidate-evidence/e-graph.json)|[SVG](candidate-evidence/e-smart.svg)|[SVG](candidate-evidence/e-structured.svg)|5 節點 4 邊，d1-p2 仍綁 R1，ownerId B1、typeId B2，保留排除|

## 風險與接手

正式集合／元素型別識別、跨組配置與條件子句契約尚缺。已測一般結構容器外包擴展，未驗多層 expansion PA、巢狀 Loop、巢狀 Conditional GUI 或分區與擴展混用。大圖、密集標註及手動路由仍需額外檢查。情境 D、E 在相同應用分別驗收。4.9 的 6cd37b7、6.13 的 06fac6c 仍在獨立分支，前者碰觸語意編輯與投影，後者涉及迴圈界限、bridge 和 renderer，建議下一批在新候選逐支整合後重跑回歸。
