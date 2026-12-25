# GHIP 活動圖交接｜情境 A～D

2026 年 12 月 24 日 · 交接對象為接手開發與驗收的組員

目標是完成 TaskActivityDiagram--GHIP.docx 第 4 至 9 節的 68 項需求，並以第 10 節五個情境展示從生成、圖形編輯、儲存，到新工作階段重新投影的一致性。最近完成 D 的本機示範，下一個功能包是 E。

## 1　版本與整合範圍

[組內儲存庫](https://github.com/zty0508/UML-Behavioral-Diagram-Stage2/tree/ghip/complete-activity-diagram) 的整合分支為 `ghip/complete-activity-diagram`。從這條分支的最新遠端版本接手。保留 main 及組員分支。不要用已關閉的上游 PR #30。

Phase 2C `eaecaa3` 建立跨工作階段儲存與重新投影。A `55edc23`、B `800481b`、C `8f2e4c7` 是依序相依的提交。A～C 交接 `658ebc6` 是本次 `ghip/scenario-d-expansion` 起點，已包含前三項。一次合併 D 即可帶入 A～D。用 git log 查看後續合併，不需重複合併 A、B 或 C。

D 的語意與儲存為 `53e01a6`，編輯器與 SVG 為 `adbb6cf`，模型和 Chrome 測試為 `a23f16b`。報告、矩陣與證據另有文件提交。

## 2　五組示範與作業進度

- **A　本機通過，跨組部分完成。** 重複互動依使用位置區分，兩條出口僅一條顯示邊界閃電。可重新綁定、復原、重做及兩種重建。正式 IUT 與 handler 對照待確認。
- **B　本機通過，跨組部分完成。** 巢狀區域、區域級中斷、普通 Accept、具型別的例外、摺疊及重開均保留範圍。條件和例外型別使用本機資料。
- **C　本機通過。** 三個條件分支、局部終止、條件 Join、guard 與 joinSpec 編輯、Flow Final 和 Activity Final 都已回歸。正式 Condition Library 未驗證。
- **D　本機通過，正式集合綁定部分完成。** 共用緩衝節點、兩個輸出、單次本體、輸入輸出邊界、模式及流限制通過跨工作階段驗證。
- **E　部分完成。** 能調整扁平泳道順序。排除規則仍在 PA 字串，缺配置目標及結構更名後的語意重建。

[68 項矩陣](GHIP-requirement-matrix.md)由 VERIFIED 12、PARTIAL 40、MISSING 16 更新為 **15、39、14**。IMPLEMENTED BUT UNVERIFIED 和 BLOCKED 均為 0。6.6、6.10、7.4 已驗證。7.5 因輸出集合與元素型別未完成正式外部綁定，維持部分完成。請依[五情境操作](GHIP-five-scenario-acceptance.md)重現。

## 3　如何展示情境 D

在 Activity Diagram 的 PA 選單選「D · 資料與擴展（本機 AD 綁定）」。保留範例 context。兩個 Order 輸出連到 Pending。點選 Desk order，把輸出名稱改成 renamed，選它到 Pending 的流，將限制改為 `{batch}`。點虛線框，將 parallel 改為 stream，拖動框再調整邊距。

執行 Save Project，關閉原工作階段，在新的瀏覽器環境開啟專案。依序執行 Smart 和 Structured Fresh Projection。確認一個 Pending、兩條箭頭、兩端的四格節點及一個 Process Order。輸入集合改成 pendingOrders 後再儲存、重開。詳見[驗證報告與 60 次執行清單](scenario-d-verification.md)。

## 4　資料流與程式定位

- `src/activity/semanticIntegration.ts` 讀取共用 checker 的 region AST。針對頂層 expansion，使用已接受的子樹 span 送入 PrettyAD 生成本體。模式和集合從 attribute.mode、binding 取得。ref 保留程序名稱與宣告的 pin。未更改共用文法。
- `src/activity/semanticData.ts` 負責 data 路徑。既有 activitySemantic v1 主要以 pin 對 pin 表示物件流，branches 則只處理控制分支。D 用專屬圖保存共用物件、區域及異質端點。handlers、branches、semantic 與 legacy 延用原路徑。
- 節點與流各自持有 ID。流以 from／to 指向節點，sourcePin／targetPin 指向該節點的 pin。webOrder、deskOrder 分別經 webFlow、deskFlow 指向同一個 queue。物件端不造假 pin。第 21 例仍支援原生無 pin 的簡寫。已有 pin 的流不可因刪 pin 靜默退回外框。
- 區域 batch 保存 members、label、mode。items 和 results 是具有 boundary 的節點，保存 regionId、dir、collection、elementType。輸入由外到內，輸出由內到外。每側一個，依實際成員外框重算位置。沒有逐元素複製或執行期模擬。
- `public/activity-lib/editor.js` 在提交前驗證候選圖，無效改接回復快照，成功才進歷史。model.js 處理排版、附著與路由。uml-bridge.js、pad/model.js 和 pad/symbols.js 共用畫布及匯出符號。React 接線位於 src/ui/ActivityWorkspace.tsx 和 src/activity/loadActivityEngine.ts。
- `src/activity/semanticPersistence.ts` 在 activity-diagram-layout v2 內保存 activityData v1。graph 保存行為，v2 外層保存幾何和階層。重新開啟核對兩者，Fresh Projection 從 graph 重新生成，本體不重跑 PA。編輯後只差 pin 名稱、流限制及模式。瀏覽器、JSON、Smart Open、專案、Named Views 以及二次儲存均已測試。

## 5　安裝、重跑與實測

使用 Windows PowerShell，既有 node_modules 可直接使用。全新環境先執行 npm.cmd ci。若沒有 py launcher，使用同等的 Python 3 執行檔。本次使用 Codex 隨附的 Python。開兩個終端機，第一個保留開發伺服器，第二個執行其餘指令。

~~~powershell
npm.cmd run dev -- --host 127.0.0.1 --port 5187 --strictPort
~~~

~~~powershell
py -3 scripts/run_checks.py
npm.cmd test -- tests/activity/ghipScenarios.test.js -t "D:"
npm.cmd test -- tests/activity/semanticData.test.js
$env:CHROME_PATH = 'C:\Program Files\Google\Chrome\Application\chrome.exe'
node tests/browser/activity-semantic-integration.cjs
~~~

基準 99 檔、1,274 項。D 為 100 檔、1,301 項，0 失敗。型別檢查和正式建置通過。Chrome 從 21 組增加至 22 組，沒有未捕捉例外。兩種排版各 30／30，每種 3 semantic、8 branches、1 data、18 legacy。第 21 例從 legacy 改為 data。其餘 legacy 僅證明相容。A～D 專項另驗。

## 6　待接契約與下一步

共用 checker 已支援 expansion。PrettyAD 舊 parser 本身不接受該屬性。空 context 的 iWork 缺少 typed pin。老師的 ref ProcessOrder 需提供 definitions 與 interactions，參考 [ref 範例](scenario-d/reference.json)。目前只支援頂層簡單動作鏈或單一 ref，每方向一個明確 pin。重疊候選拒絕生成。

先與 Process、Interaction、IUT 和 Structure 組確認正式 process／usage ID、每個集合參數到邊界和 pin 的映射、元素型別及集合物件 ID。現有輸出集合預設 results，型別是字串。外部生產者與資料儲存端取自 src/activity/dataExample.ts 的本機 options.dataBindings。沒有以名稱推斷跨組身分。正式資料到位後替換 adapter 並重跑 D，才重新判定 7.5。多集合、巢狀 expansion、跨階層混合圖仍需擴充。

**可直接交給下一位開發者的提示**

> 從 zty0508/UML-Behavioral-Diagram-Stage2 最新 ghip/complete-activity-diagram 建立情境 E 工作分支。讀老師的作業、A～D 交接、矩陣與驗收紀錄，重跑完整基準。先檢查 D 的正式集合與型別綁定是否已可取得。若仍缺契約，保留本機適配與限制，繼續 E Partitioned Activity。在 uml-bridge.js 扁平化之前保存多個分區維度、明示泳道成員、notinlane 排除、巢狀父子、allocated 分區及結構目標 ID。用真實 GUI 重排泳道並更名結構元素，驗證 Undo／Redo、隔離專案重開、無座標 Smart 與 Structured Fresh Projection、SVG 和 A～D 回歸。更新 68 項矩陣與交接，不改 main。
