# RSD｜Task 7 圖表轉換整合

[課程版本 dd045d4](https://github.com/ATOMIC-138/UML-Behavioral-Diagram-Stage2/tree/dd045d4) · 文件標示週一 23:59 截止，未列日期。

作業要求三個編輯器共用語意轉換，保留各圖特有的行為。先比較既有實作，再選擇基礎、吸收優點並移除重複邏輯。解析器由 Task 1 負責，排版由 Task 2 負責。下列分工是本專案安排。

## 共用介面

沿用 src/conversion/convertDiagram.ts 的 convertDiagram(project, from, to)。輸入沿用 DiagramProcessAlgebra，圖種為 state-machine、activity、sequence。成功回傳 kind、name、file（JSON 字串）。失敗須指出來源、目標、無法表達的構造與原因，不得產生部分結果或覆寫原圖。

目前 convertSource 產生文字，readBehavior 再取出 name、body、definitions。R 先確認現有 conversion-model 能否直接供建圖使用，保留兩個 builder 的呼叫方式供平行開發。變更共用型別先單獨提 PR，附一個可執行範例。S、D 從共用模型建圖，禁止各自重寫 parser。

## 各組交付與驗收

### R · team/r-core
- [ ] 比較 core/converters、core/semantic 與 behavior.ts 的語意處理。記錄可共用與必須分開的規則。
- [ ] 負責 src/conversion 下的 convertDiagram.ts、behavior.ts、source.ts、preview.ts 與 core 轉換規則。整合共用模型、能力檢查及錯誤回報，與 Task 1、4 對齊輸入與互動識別碼。
- [ ] 在 tests/integration/rCore.test.ts 驗證具名引用、未知構造、object flows 拒絕轉換及原始輸入未變。負責最後整合。

### S · team/s-flow
- [ ] 比較 flowDocuments.ts 與原生 SMD、AD 建圖入口，整合兩者共用的節點、邊與引用映射。負責這兩個編輯器的接線。
- [ ] SMD 保留階層、轉移和守衛，AD 保留 fork/join 與後續動作。不能等價表示的案例交由 R 加入能力檢查。
- [ ] 在 tests/integration/sFlow.test.ts 涵蓋 AD、SD → SMD 及 SMD、SD → AD。檢查兩條平行分支都完成後才執行下一個動作，重新開啟後引用仍有效。

### D · team/d-sequence
- [ ] 比較 sequenceDocument.ts 與 src/sequence 的原生建圖入口，整合 SD 建圖與編輯器接線。保留訊息順序、發送者、接收者、guard、alt/par 和引用。
- [ ] 在 tests/integration/dSequence.test.ts 驗證 SMD、AD → SD，確認分支條件及訊息沒有被扁平化。不可表達時驗證明確失敗。
- [ ] 維護 tests/integration/processAlgebraConversion.test.ts，彙整六方向結果，交給 Task 8。向 Task 6 確認重開後的識別碼。

## 開發與合併

使用 Node 22，clone 後執行以下指令。S、D 改用自己的分支。

```sh
git switch team/r-core
npm ci
npm run dev
```

1. 各組先用同一份 fixtures/rs-order-conversion.smd.json 比較新舊路徑，PR 記下保留、替換的理由及未測項目。新增測試放各組專屬檔案。
2. 三組都向 integration 提 PR。先合 R 的介面與核心，再由 S、D 各自執行 git fetch origin 和 git merge origin/integration，處理衝突後推回自己的分支。依 S、D 順序合入，每次都重跑測試。
3. 每次執行 npm test 和 npm run build。D 核對六方向的成功及拒絕案例，三組各自在編輯器開啟、儲存、重開並比對行為。能開檔仍須確認分支、事件次序及引用一致。
4. R 確認三個入口都走共用流程、沒有遺留重複演算法，再由 integration 提 PR 至 main。CI 只驗證自動測試及建置，人工結果附在 PR。
