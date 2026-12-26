# GHIP Assignment 4　Phase 6.1 獨立審查修正

2026-12-26，分支 `ghip/phase6-review-fixes`。本輪起點 `4fc7f41b4b8bc250053611c7fc2b3ae988b2dbcb`。評審結論為 **READY WITH LIMITATIONS**。三個指定案例均已在限定範圍內通過。官方主線仍待 PR 審查。

[修正前後原始輸出摘錄](phase6-evidence/final-review/verification.txt) · [回歸報告](PHASE6-regression-report.md) · [68 項稽核](PHASE6-remaining-limitations.md)

## 版本與來源

- `a871f1c` 只增加重現測試與資料。`42b7d4f` 修正草稿。`96e7815` 整合處理器和資料，`4998902` 補上混合模型及 GUI 驗收。
- Julie 的[原始提交](https://github.com/zty0508/UML-Behavioral-Diagram-Stage2/commit/d50d6a9683798825d5b8edd9c957cb007e9ed167)為 `d50d6a9683798825d5b8edd9c957cb007e9ed167`，基於 `0a236f5`。以 `git show` 比對 App、LibraryManager、測試與說明後移植。舊版切頁時會卸載管理器，Phase 6 已在所有分頁掛載同一個 ProjectLibraryManager，因此沒有搬入舊版的 visible 分支。保留 Group C 的結構來源、BDD/IBD history 和 operationLinks 同步。
- 在工作區、下載目錄和附件中未找到 `GHIP-independent-20261226.md` 或 `GHIP-evidence-20261226.zip`。使用 Julie [原 QA-MIX-02 步驟](https://github.com/zty0508/UML-Behavioral-Diagram-Stage2/blob/1ee164d206498084a0cad48af339c7ba84649329/docs/ghip/qa/phase5-1772ce7/QA-Bug-Report.md)及同目錄 `combined.snippet.js`、`mixed/before.json` 的 `meta.source.context`。可確認此早期案例的輸入，無法確認 12 月 26 日附件是否另含不同綁定。

## QA2-43-01　跨專案草稿覆寫

原本更換正式庫時沒有清除仍掛載的 selected 和 localDraft。只檢查目前是否存在該 ID，另一個專案也有 P3 即可覆寫。

Chrome 實際使用 Station 範例，新增 P3 並儲存專案。改名 PreviousProject 後不按 Save record，改開 projectId 為 second-project、libraryId 為 second-library 的快照。舊版編輯器仍顯示 PreviousProject。按 Save record 再下載專案，在 `sharedLibraries.exchange.processes` 取得下列結果。

|版本|P3.name|P3.expression|P3.references|
|---|---|---|---|
|修正前|PreviousProject|iShip . C|[]|
|修正後，重新選取 P3 並儲存|Ship|iShip . C|[]|

採用 Julie 的專案 ID、庫 ID 及成功還原序號作為管理器生命週期。通過專案準備、確認及工作區還原後才提交新庫並更新序號。一般開檔與從外部視圖定位專案都會告知草稿將被取代。同 ID 重新開啟仍清空，取消或重複 ID 導致載入失敗時保留原稿。Save Project 排除暫存文字。

## QA2-43-02　切換紀錄

舊版只有一個文字狀態，切換選取或集合就清空。原測試預期 LocalShip，實得 Ship。新版只為有修改的紀錄保存原文與來源快照，依集合、紀錄 ID 分開。多份新增草稿各有獨立暫存鍵。未編輯的欄位直接讀取正式記錄。草稿按鈕可找回被篩選或刪除的紀錄，Discard draft 只捨棄當前一筆。

來源被匯入、改寫或刪除時保留文字供複製、禁止過期儲存與刪除。即使 Undo 後又 Redo 恢復同 ID，也保留衝突標記。先捨棄再依現況編輯。沿用既有 ID 不可變、庫驗證、參照檢查與結構歷史，沒有另建跨圖 Undo 或遠端鎖。

[Chrome 測試](../../tests/browser/activity-library-drafts.cjs)涵蓋 Julie 四組原場景及本輪新增的雙向切換、多筆新增、五種集合、篩選、無效 JSON、AD／SD／SMD／BDD／IBD、取消與失敗開檔、同 ID 快照、匯入衝突、結構 Undo/Redo、刪除後恢復、改名、刪除與下載內容。

## QA-MIX-02　活動參數、資料綁定與處理器

```text
([interrupt[iCancel: iRecover . C]]: ([accept[iEvent: iHandle . C]]: iReview . C))
```

原案例宣告 Draft、Revision、Approved 三個 Report 參數，明示投影 Draft 和 Approved，分別接 Review 的 item 輸入與 result 輸出。`regionConditions.iCancel` 為 `orderExpired`。修正前兩個單獨對照成功，合併後兩種版面皆拋出 `Activity generation cannot apply the supplied layout/behavior options.`。

`semanticIntegration.ts` 先將 handler 和 data 選項互斥分類，handler 路徑也在資料處理前返回。現在先以受檢 PA 建立處理器與作用域，再透過 declaredBindings、bindData、dataGraph 解析參數、動作出現位置、方向、型別、Pin 及 ID。保留 activityHandlers 作為單一重建來源，加入宣告與物件型別等欄位。重開及 Fresh 依 PA 和 context 再生成並核對語意。未改共用 Parser，未將舊座標當作生成結果。

第一輪 GUI 在參數加事件時發現新增節點缺少泳道，編輯器會拒絕載入。現已明確接到唯一隱含泳道，測試也要求無警告。視檢發現參數框接近保護區域，activityFrame 計入區域邊界並加入不相交檢查。

|模型|Smart|Structured|
|---|---|---|
|僅活動參數|通過|通過|
|僅物件資料綁定|通過|通過|
|僅事件處理器|通過|通過|
|參數與資料|通過|通過|
|參數與事件|通過|通過|
|資料與事件|通過|通過|
|三者並存，Julie 原案例|通過|通過|
|參數、資料與 ReviewError catch|通過|通過|
|參數、資料與事件觸發中斷|通過|通過|

[測試資料](../../tests/activity/mixedOptions.cjs) · [32 項自動化測試](../../tests/activity/mixedOptions.test.js) · [Chrome 操作](../../tests/browser/activity-mixed.cjs) · [Smart](phase6-evidence/final-review/mixed-smart.png) · [Structured](phase6-evidence/final-review/mixed-structured.png)

每格均由 PA 生成，修改邊權重、Undo/Redo、下載專案、重載應用程式、Smart Open、指定版面 Fresh、JSON 與 SVG 匯出。三者並存另將一般接收事件改為 iUpdated。比對語意記錄、宣告、物件流及 Pin。兩版面另故意指定不存在的 targetPin，確認出錯後原有節點、邊與處理器不變。另測同時竄改儲存圖與語意的參數 ID，重開遭拒。

### 支援邊界

- 目前組合使用單一隱含泳道、明示的 `regionConditions`（無區域條件時可給空物件），以及物件節點和物件流。混合模型中的參數宣告與綁定從來源重建。此次實測的直接編輯為邊權重與處理器事件，未宣稱所有純資料工具皆能在混合圖內使用。
- 在上述原案例的 options 加 `partitionBindings: {}`，會指出不支援的 partitionBindings。在 dataBindings 加 `structured: []` 或 `interruptBindings: []` 會指出相應欄位。這些組合需要定義物件、容器及中斷出口的歸屬。缺 Pin、重複 ID、參數型別或方向不合也會停止。
- 本輪仍維持 57 V、10 L、1 B。共享事件作用域、結構型別及弱序依賴見[逐項評估](PHASE6-remaining-limitations.md)。

## 整合演練及重跑

官方 main 與 merge base 均為 `f7482794675e74b4a7e66f0075aa26c14a69910b`。程式及測試版 `4998902` 領先 29 筆、落後 0 筆。上游 `0c9d4b1` 已同步結構歷史，但沒有等價的專案工作階段及跨紀錄草稿保護。獨立 detached 工作樹執行 `git merge --no-commit --no-ff 4998902`，無衝突，索引與候選樹一致。沒有提交演練結果或改動 main。

依[回歸報告](PHASE6-regression-report.md)設定 Chrome、Playwright 與 GHIP_ACTIVITY_URL。在專案根目錄執行下列命令。

```powershell
npm test -- tests/activity/mixedOptions.test.js
node tests/browser/activity-library-drafts.cjs
node tests/browser/activity-phase6.cjs --mixed
node tests/browser/activity-phase6.cjs --guards
```

## 最終補修 · 例外 Pin 及處理器名稱

沿用具型別例外輸入。原來將水平處理器名稱固定上移 16 單位，仍可能與 Pin 型別相撞。改以是否共用水平軌道決定額外行距，並將處理器名稱納入匯出邊界。沒有隱藏文字、刪除型別或移動手動折點。

補測長中英處理器時，縮放後的編輯器字框高約 16.43 單位，超過 16 單位行距。僅具型別例外 Pin 的多行節點啟用 SVG geometricPrecision，避免全圖改字型或改節點尺寸。[最終驗收與環境限制](PHASE6-regression-report.md) · [回歸測試](../../tests/activity/typedPayment.test.js)。
