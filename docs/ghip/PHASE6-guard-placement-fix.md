# GHIP Phase 6　多分支決策守衛的定位修正

2026-12-26，分支 `ghip/phase6-review-fixes`。修正前為 `c1c54ba909e54eba33e8a69b63426ede9f3bd97f`。本次處理 GHIP Activity Diagram 的畫面與 SVG。沒有改動共用 PA 解析器、各組圖形的語意契約或 68 項稽核。

## 重現與原因

```text
(i1 . C) alt [yes,else] (i2 . C)
alt [third] (i3 . C)
alt [fourth] (i4 . C)
alt [fifth] (i5 . C)
```

修改產品程式前先提交 `574abd4` 的重現測試。用 `uml.fromProcessAlgebra(source, {}, mode)`、`model.prepare`、`model.toDrawing`、`uml.exportSVG` 實跑兩種版面。2、3 分支共 4 項通過，4 至 12 分支共 18 項失敗。Structured 五分支的 SVG 文字原點依序為 `(346,120.2)`、`(346,120.2)`、`(373,157.2)`、`(386,120.2)`、`(386,120.2)`。第一、二個和第四、五個各自重疊。

Smart 透過 `layout-engine.js` 安排節點，Structured 使用 `pad/layout.js`。`model.js` 準備文件和圖形，`uml-bridge.js` 轉為 PrettyAD 圖形。`editor.js` 的畫面片段與獨立 SVG 匯出共用 `pad/renderer.js`。原本 `complete()` 在 `routeAll` 後只找垂直共線起點，且需要夠長的垂直末段。水平起段被略過，`edgeLabels()` 沿起點和方向給出相同位置。路線後段即使走往不同動作，文字仍會疊在決策旁。

## 定位與語意

- 在繪圖副本完成路由後，按來源整理折線，偵測水平、垂直及部分共線。原位置沒有共線或碰撞時優先保留。其餘比較各段兩側、中點、四分點和依文字高度內縮的位置，優先選獨立的目標進入段，盡量避開線條。
- 以 `pad/text.js` 的字寬表和 CJK 全形寬度計算，額外保留 5% 寬度、錨點、12 單位字級、17 單位行距和描邊空間。先登記節點與 Pin 外框、決策輸入、同步桿、附註、泳道及區域標頭、邊註記、指定位置，再依固定順序排自動守衛。固定位置優先。
- 長守衛依鄰線間距換行，保留完整字串。視檢曾發現六分支的引線穿過動作，於是改為優先向決策外側展開，並增加貼近線段兩端的候選位置。一般長英文矩陣另斷言無引線、無獨立成行的右括號。若區域被完全占用，搜尋附近空列並以虛線指回進入段。
- `pad/geometry.js` 納入文字框。`uml-bridge.js` 用同一份已完成的繪圖計算裁切與輸出，避免再路由一次。SVG 的 `data-guard-edge` 對應路徑 ID，`aria-label` 保留原文。排列結果不回寫語意或覆蓋手動折點，不新增套件。

## Chrome 的幾何量測

Windows、Chrome 159.0.8154.113、正式建置。從原生 PA 視窗生成，用編輯器實際下載的 JSON 比對 ID、來源、目標及內容。以另一頁載入匯出的 SVG，等待字型就緒。兩個畫面分開計算。舊版無守衛標記，依繪圖順序配對路徑 ID。新版直接比對 `data-guard-edge`，可區分同名守衛。

將 `getBBox()` 的文字框四邊各加 2 個使用者單位納入白色描邊，再以 `getScreenCTM()` 轉換四角至同一畫面的 CSS 像素。逐對求交，另查可視邊界、節點、Pin、標頭文字、附註文字和其他註記。表中為 Structured 五分支的 [左, 上, 右, 下]，取整僅供閱讀。這與原始 SVG 文字錨點的座標系不同。

|邊與守衛|編輯器修正前|編輯器修正後|匯出修正前|匯出修正後|
|---|---|---|---|---|
|e1 [yes]|552,429,594,455|166,491,207,516|305,69,334,87|29,112,58,130|
|e2 [else]|546,429,594,455|363,491,409,516|301,69,334,87|169,112,202,130|
|e3 [third]|626,481,680,507|626,483,674,507|357,106,391,124|357,106,391,124|
|e4 [fourth]|644,429,710,455|829,491,887,516|370,69,411,87|502,112,543,130|
|e5 [fifth]|644,429,693,455|1031,491,1073,516|370,69,400,87|646,112,676,130|

短英文每張圖的重疊對數如下。每組編輯器和 SVG 的計數一致，兩者分開列在 [CSV](phase6-evidence/guard-placement/collisions.csv)。

|分支數|2|3|4|5|6|7|8|9|10|11|12|
|---|---|---|---|---|---|---|---|---|---|---|---|
|Smart 修正前|0|0|1|2|4|6|9|12|16|20|25|
|Structured 修正前|0|0|2|2|6|6|12|12|20|20|30|
|Smart 修正後|0|0|0|0|0|0|0|0|0|0|0|
|Structured 修正後|0|0|0|0|0|0|0|0|0|0|0|

五類文字均可直接由 PA 產生。短英文、長英文、中文、中英混合及重複或近似文字各 44 筆，修正前每類 36 筆碰撞，修正後每類 44 筆全過。原 220 筆合計 180 筆失敗，計入兩個畫面共 2,050 對重疊。修正後同一矩陣 220 筆與另 44 筆操作及混合情境共 264 筆，量得 1,858 個守衛框，互疊、裁切、碰到節點或標頭、遮住邊註記皆為 0。CSV 中 `branches` 是受檢守衛邊數，複合圖按全圖加總。

## 截圖和 SVG

兩種版面共視檢 24 張編輯器前後截圖，選存下列六組。原圖多個值蓋住彼此，修正後可順著各自的線段讀取。六分支長英文保留完整文字和字級，第四個守衛在通往 i4 的箭頭旁。

|情境|修正前|修正後|
|---|---|---|
|Smart 四分支|[PNG](phase6-evidence/guard-placement/before-smart-4-short.png)|[PNG](phase6-evidence/guard-placement/after-smart-4-short.png)|
|Structured 五分支|[PNG](phase6-evidence/guard-placement/before-structured-5-short.png) · [SVG](phase6-evidence/guard-placement/before-structured-5-short.svg)|[PNG](phase6-evidence/guard-placement/after-structured-5-short.png) · [SVG](phase6-evidence/guard-placement/after-structured-5-short.svg)|
|Smart 六分支|[PNG](phase6-evidence/guard-placement/before-smart-6-short.png)|[PNG](phase6-evidence/guard-placement/after-smart-6-short.png)|
|Structured 八分支|[PNG](phase6-evidence/guard-placement/before-structured-8-short.png)|[PNG](phase6-evidence/guard-placement/after-structured-8-short.png)|
|Structured 長英文|[PNG](phase6-evidence/guard-placement/before-structured-6-long.png) · [SVG](phase6-evidence/guard-placement/before-structured-6-long.svg)|[PNG](phase6-evidence/guard-placement/after-structured-6-long.png) · [SVG](phase6-evidence/guard-placement/after-structured-6-long.svg)|
|Smart 中英混合|[PNG](phase6-evidence/guard-placement/before-smart-6-mixed.png)|[PNG](phase6-evidence/guard-placement/after-smart-6-mixed.png)|

## 測試與重跑

- [130 項永久測試](../../tests/activity/decisionGuardPlacement.test.js) 包含 110 項 PA 矩陣、每種版面各 9 項混合情境，以及四向手動路線與固定位置、完全受阻時引線和 viewBox 的兩項測試。比對完整文字、ID、端點、順序、可重現性及輸出文字各行外框。手動路線、明確換行、固定位置和受阻布局用圖形模型建立，未擴充 PA。
- [瀏覽器驗收](../../tests/browser/activity-guards.cjs) 包含巢狀與相鄰決策、迴圈、中斷區域、長動作、多決策、Decision Input Flow 和 Behavior、Pin、物件流及泳道。實際縮放、平移、拖動節點及路徑、改成長守衛、Undo/Redo、交換出口、存檔重開、Smart → Structured → Smart Fresh、調整泳道寬度。驗證分支記錄、手動路線存檔、目標與守衛的對應、版面變動時的 `sourceStale`。Fresh 沿用既有重新佈線語意。
- 10 個八分支決策串接，102 個節點、171 條邊。Chrome 對同一張圖執行 `renderer.complete` 32 次只有一種配置。前兩次暖機，後 30 次中位數約 0.5 ms，P95 約 0.8 ms。此數值只涵蓋本機繪圖準備，未計入 DOM 繪製或整個拖曳事件。
- `npm test` 169 檔 2,159/2,159，含原有 2,029 項及新增 130 項。獨立評審專測 107/107，`npm run typecheck` 和 `npm run build` 通過。跨組腳本及完整操作結果見[回歸報告](PHASE6-regression-report.md)。

依回歸報告設定 `PLAYWRIGHT_PATH` 與 `CHROME_PATH`。在已安裝相依套件的工作樹執行下列命令。

```powershell
npm test -- tests/activity/decisionGuardPlacement.test.js
npm run build
node node_modules/vite/bin/vite.js preview --host 127.0.0.1 --port 5283 --strictPort
```

另開終端，在同一工作樹執行下列命令。

```powershell
$env:GHIP_ACTIVITY_URL = 'http://127.0.0.1:5283/'
$env:GHIP_CAPTURE_DIR = Join-Path $env:TEMP 'ghip-guards'
node tests/browser/activity-phase6.cjs --guards
```

要重現舊版，另啟 `c1c54ba` 的正式建置，讓上述網址指向舊站，再從新版工作樹執行 `node tests/browser/activity-phase6.cjs --guards --baseline`。基準模式記錄失敗並略過新版互動檢查。兩次 CSV 共用一列標頭即可合併。

## 限制

本輪沒有可重現的自動守衛碰撞。使用者固定兩個重疊位置時保留指定值。非常密集的手繪路線可能需要擴大圖框，引線或其他連線仍可能交叉。未涵蓋其他瀏覽器、所有替代字型或任意大的圖。中斷區域用現有語法可接受的二分支測試，未將共用解析器拒絕的區域內扁平五分支當成通過。既有 [68 項稽核](PHASE6-remaining-limitations.md) 仍為 57 V、10 L、1 B。
