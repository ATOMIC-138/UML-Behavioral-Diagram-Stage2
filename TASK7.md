# Task 7｜RSD 剩餘工作與開發 Prompt

課程基準 dd045d4 已有六方向轉換、預覽及 545 項通過的測試，其中 44 項屬於 processAlgebraConversion，2 項屬於 conversionPreview。這些數字是修改前的基準。六方向可用不代表所有構造皆能轉換。

|組別與工作單|本輪交付|可直接貼給 Codex|
|---|---|---|
|[R 組 #1](https://github.com/roy2007960825-lab/RSD-Task7/issues/1)|共用語意流程、遞迴與轉換診斷|[Prompt R](#prompt-r)|
|[S 組 #2](https://github.com/roy2007960825-lab/RSD-Task7/issues/2)|SMD／AD 建圖共用化與 Object Flow 邊界|[Prompt S](#prompt-s)|
|[D 組 #3](https://github.com/roy2007960825-lab/RSD-Task7/issues/3)|SD 巢狀引用及六方向回歸驗證|[Prompt D](#prompt-d)|

## 共用約定

- 保留 convertDiagram(project, from, to) 和成功結果 kind、name、file。沿用 fixtures/rs-order-conversion.smd.json 做新舊對照。不得靜默捨棄資料、改變行為或用空圖代替錯誤。
- 遞迴、物件流與巢狀引用皆須先判斷目標模型能否表達。若不能，保留拒絕並補足原因和測試即可。可以等價時才擴充能力。解析器、排版與文件格式變更請分別協調 Task 1、2、6。
- [groupctl 操作](GROUPCTL.md) 使用 integration。個人分支先向組別分支提 PR，組別再向 integration 提 PR。同一修改只合併一次。不要再次 init 或共用 Roy 身分。
- R 先交付介面與一個成功、一個拒絕範例。S、D 可先平行建立測試，介面確認後依 R → S → D 合入 integration。每次合併前同步 integration 並重跑檢查。D 最後更新六方向矩陣，R 核對後向 main 提 PR。
- 每方向至少一個成功與一個拒絕案例。成功時比對實際圖元、順序、分支、引用及儲存重開後的行為；拒絕時檢查原因與原圖不變。人工未驗證的項目請單列。CI 通過不等於人工驗收完成。

## 工作清單

### R 組｜共用語意流程、遞迴與轉換診斷

主責檔案（相對於專案根目錄）

`src/conversion/{convertDiagram,behavior}.ts、core/application、core/converters、tests/integration/rCore.test.ts`

- [ ] 追蹤 convert.ts 驗證輸出後，behavior.ts 再次 parseProgram 的路徑。重用已驗證的 AST 或等價模型，保留輸出驗證與 convertDiagram 對外介面。
- [ ] 集中處理共用限制。直接／間接遞迴不得無限展開，非遞迴具名引用須正常。接收 S 的 Object Flow、D 的巢狀 ref 案例，將失敗整理為來源、目標、構造、原因。
- [ ] 新增測試證明同一輸出不重複解析、拒絕時原資料不變且無部分結果。先提交共用介面與範例，最後核對三個入口與六方向報告。
- [ ] 執行 python scripts/run_checks.py，PR 附新舊比較、測試結果、限制與未測項。不能等價時明確拒絕，禁止靜默遺失語意。

### S 組｜SMD／AD 建圖共用化與 Object Flow 邊界

主責檔案（相對於專案根目錄）

`src/conversion/flowDocuments.ts、tests/integration/sFlow.test.ts、fixtures/rsd/s/`

- [ ] 比較原生 SMD、AD 建圖與既有 flowDocument，找出實際重複的節點、邊、引用映射並抽共用邏輯。保留 choice／junction 與 decision／merge 的差異。
- [ ] 建立含物件流與純控制流的成對案例。逐項檢查來源、目標、資料與順序能否保留，將不能等價的例子交給 R。不可直接移除入口的 Object Flow 檢查。
- [ ] 驗證 AD、SD → SMD 及 SMD、SD → AD。檢查階層、guard、fork/join 後續動作只執行一次，另測不支援時不改原圖。交付四方向重開證據給 D。
- [ ] 執行 python scripts/run_checks.py，PR 附新舊比較、測試結果、限制與未測項。不能等價時明確拒絕，禁止靜默遺失語意。

### D 組｜SD 巢狀引用及六方向回歸驗證

主責檔案（相對於專案根目錄）

`src/conversion/sequenceDocument.ts、tests/integration/{dSequence,processAlgebraConversion}.test.ts、fixtures/rsd/d/、docs/rsd-conversion-matrix.md`

- [ ] 比較 sequenceDocument 與原生 SD 模型，確認 alt／par 內的 ref 能否保存父層、分支、參與者與順序。能等價才支援，否則精確拒絕，禁止移到框外。
- [ ] 測試 SMD → SD、AD → SD 的普通引用、巢狀引用、缺少端點、guard 和訊息順序；序列化再重開，確認不丟失參與者與分支。
- [ ] 整合 S 的四方向證據，逐方向記錄成功、拒絕、重開、預期與實際結果、測試位置及尚未覆蓋項。將六方向矩陣交給 R 與 Task 8。
- [ ] 執行 python scripts/run_checks.py，PR 附新舊比較、測試結果、限制與未測項。不能等價時明確拒絕，禁止靜默遺失語意。

## Prompt R

```text
你是 RSD Task 7 的 R 組開發者。請實作並驗證 Issue #1「共用語意流程、遞迴與轉換診斷」。
https://github.com/roy2007960825-lab/RSD-Task7/issues/1

先讀 TASK7.md、GROUPCTL.md 及 Issue，核對 origin 和工作區。使用 team/r-core 或已加入的 groupctl 個人分支（topic r-core）。保留他人未提交修改，不直接推 main 或 integration。
主責範圍：src/conversion/{convertDiagram,behavior}.ts、core/application、core/converters、tests/integration/rCore.test.ts。跨組介面改動先協調，不重寫 parser 或排版。
保留 convertDiagram(project, from, to) 與 kind、name、file。用 fixtures/rs-order-conversion.smd.json 比較現有路徑，先補能重現缺口的測試，再實作最小改動。

1. 追蹤 convert.ts 驗證輸出後，behavior.ts 再次 parseProgram 的路徑。重用已驗證的 AST 或等價模型，保留輸出驗證與 convertDiagram 對外介面。
2. 集中處理共用限制。直接／間接遞迴不得無限展開，非遞迴具名引用須正常。接收 S 的 Object Flow、D 的巢狀 ref 案例，將失敗整理為來源、目標、構造、原因。
3. 新增測試證明同一輸出不重複解析、拒絕時原資料不變且無部分結果。先提交共用介面與範例，最後核對三個入口與六方向報告。
4. 用相同輸入對照重構前後的行為與診斷。保留原有文字輸入的必要解析，不要只刪掉驗證。將共用型別和測試範例先交付 S、D，勿直接改兩個 builder。

不能等價時應說明來源、目標、構造與失敗原因，不得產生誤導圖形。確認拒絕時原圖未變。
缺少依賴時先 npm ci。執行 python scripts/run_checks.py，檢查型別、完整測試及建置。人工不能驗證的操作請標為未測。
交付變更檔案、實作比較、成功與拒絕範例、測試實際結果、剩餘限制及交接對象。附可用的 PR 標題與說明，引用 #1，不要自行合併或關閉工作單。
```

## Prompt S

```text
你是 RSD Task 7 的 S 組開發者。請實作並驗證 Issue #2「SMD／AD 建圖共用化與 Object Flow 邊界」。
https://github.com/roy2007960825-lab/RSD-Task7/issues/2

先讀 TASK7.md、GROUPCTL.md 及 Issue，核對 origin 和工作區。使用 team/s-flow 或已加入的 groupctl 個人分支（topic s-flow）。保留他人未提交修改，不直接推 main 或 integration。
主責範圍：src/conversion/flowDocuments.ts、tests/integration/sFlow.test.ts、fixtures/rsd/s/。跨組介面改動先協調，不重寫 parser 或排版。
保留 convertDiagram(project, from, to) 與 kind、name、file。用 fixtures/rs-order-conversion.smd.json 比較現有路徑，先補能重現缺口的測試，再實作最小改動。

1. 比較原生 SMD、AD 建圖與既有 flowDocument，找出實際重複的節點、邊、引用映射並抽共用邏輯。保留 choice／junction 與 decision／merge 的差異。
2. 建立含物件流與純控制流的成對案例。逐項檢查來源、目標、資料與順序能否保留，將不能等價的例子交給 R。不可直接移除入口的 Object Flow 檢查。
3. 驗證 AD、SD → SMD 及 SMD、SD → AD。檢查階層、guard、fork/join 後續動作只執行一次，另測不支援時不改原圖。交付四方向重開證據給 D。
4. 從 flowDocument 的分支及平行路徑開始，檢查實際節點與邊的可達性，不能只比對 metadata。保留圖種原生語意，若現有程式已共用，列出證據並補上缺少的回歸測試。

不能等價時應說明來源、目標、構造與失敗原因，不得產生誤導圖形。確認拒絕時原圖未變。
缺少依賴時先 npm ci。執行 python scripts/run_checks.py，檢查型別、完整測試及建置。人工不能驗證的操作請標為未測。
交付變更檔案、實作比較、成功與拒絕範例、測試實際結果、剩餘限制及交接對象。附可用的 PR 標題與說明，引用 #2，不要自行合併或關閉工作單。
```

## Prompt D

```text
你是 RSD Task 7 的 D 組開發者。請實作並驗證 Issue #3「SD 巢狀引用及六方向回歸驗證」。
https://github.com/roy2007960825-lab/RSD-Task7/issues/3

先讀 TASK7.md、GROUPCTL.md 及 Issue，核對 origin 和工作區。使用 team/d-sequence 或已加入的 groupctl 個人分支（topic d-sequence）。保留他人未提交修改，不直接推 main 或 integration。
主責範圍：src/conversion/sequenceDocument.ts、tests/integration/{dSequence,processAlgebraConversion}.test.ts、fixtures/rsd/d/、docs/rsd-conversion-matrix.md。跨組介面改動先協調，不重寫 parser 或排版。
保留 convertDiagram(project, from, to) 與 kind、name、file。用 fixtures/rs-order-conversion.smd.json 比較現有路徑，先補能重現缺口的測試，再實作最小改動。

1. 比較 sequenceDocument 與原生 SD 模型，確認 alt／par 內的 ref 能否保存父層、分支、參與者與順序。能等價才支援，否則精確拒絕，禁止移到框外。
2. 測試 SMD → SD、AD → SD 的普通引用、巢狀引用、缺少端點、guard 和訊息順序；序列化再重開，確認不丟失參與者與分支。
3. 整合 S 的四方向證據，逐方向記錄成功、拒絕、重開、預期與實際結果、測試位置及尚未覆蓋項。將六方向矩陣交給 R 與 Task 8。
4. 先確認 SD 的儲存與重開模型能否保留巢狀 ref。驗證實際 fragment、operand 和 message 關係；若模型無法承載，提供最小失敗案例給 R。保留既有測試，不要為了通過而弱化斷言。

不能等價時應說明來源、目標、構造與失敗原因，不得產生誤導圖形。確認拒絕時原圖未變。
缺少依賴時先 npm ci。執行 python scripts/run_checks.py，檢查型別、完整測試及建置。人工不能驗證的操作請標為未測。
交付變更檔案、實作比較、成功與拒絕範例、測試實際結果、剩餘限制及交接對象。附可用的 PR 標題與說明，引用 #3，不要自行合併或關閉工作單。
```

