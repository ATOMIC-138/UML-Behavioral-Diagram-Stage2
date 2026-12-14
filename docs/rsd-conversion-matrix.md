# D 組｜六方向轉換驗證（#3）

基準為 team/d-sequence 的 d85d793。與 integration 及 team/s-flow 比對時尚無功能差異，四個非 SD 目標由 D 直接跑原生流程驗證。S 後續提交仍需再跑。

## 已驗證結果

使用 [訂單案例](../fixtures/rs-order-conversion.smd.json)，AD 輸入使用等價 fork/join。每列都實際呼叫 convertDiagram，以目標編輯器的儲存與載入程式重開。成功欄列出重開後驗證的預期結構，每列另以 System = ref Missing 驗證拒絕、無回傳圖且輸入深度相等。

|來源 → 目標|成功與重開的預期|實際重開|未定義引用|測試|
|---|---|---|---|---|
|SMD → AD|fork 分別到 i1、i2，同一 join 只接一次 i3|通過|拒絕，原圖未變|A|
|SD → AD|兩條分支都連到同一 join，之後才接 i3|通過|拒絕，原圖未變|A|
|AD → SMD|i1、i2 分屬兩個正交區域，i3 一次，UML 驗證無錯|通過|拒絕，原圖未變|A|
|SD → SMD|兩個正交區域分別保存 i1、i2，i3 一次，UML 驗證無錯|通過|拒絕，原圖未變|A|
|SMD → SD|par 兩個 operand 各含一個訊息，i3 在框外；引用及 guard 保留|通過|拒絕，原圖未變|A、B|
|AD → SD|par 中 i1、i2 分屬兩支，i3 在框外；引用及 guard 保留|通過|拒絕，原圖未變|A、B|

- A：[processAlgebraConversion.test.ts](../tests/integration/processAlgebraConversion.test.ts) 的 reopens native parallel elements、rejects an unresolved reference。原有六方向 guard、階層、終止、引用與往返測試保留。
- B：[dSequence.test.ts](../tests/integration/dSequence.test.ts) 的兩個來源各七案。檢查實際訊息、參與者、定義、運算元、順序及失敗前後輸入，包含缺少端點。

## 交給 R 的最小案例

原生 pretty/adapter.js 可保存 parentFragmentId，layout/layoutEngine.js 以 messageIds 劃分 operand。父框、座標或相鄰訊息不足以決定 ref 的分支和順序。保留框外的合法多層引用，框內不可等價時中止，不把引用移到框外。

以下使用訂單案例的 context，SMD 或 AD 轉 SD 都可重現。

```text
Prepare = i1 . C
Wrap = ((ref Prepare) alt (i2 . C))
System = ref Wrap >> (i3 . C)
```

舊版吞掉 Wrap 建構錯誤並回傳缺少子圖的主圖。新版整筆拒絕，訊息包含 Wrap、Prepare、alt、框 ID 與 operand 1。平行分支案例見 B 的 operand 2。來源圖種由 R 的共用入口提供，SD builder 僅知道目標。若未來要支援此類引用，需要原生編輯、布局與儲存共同保存分支內有序的訊息與引用。

## Task 8 重跑方式

安裝依賴後執行以下命令。

```sh
npm ci
npm test -- tests/integration/dSequence.test.ts tests/integration/processAlgebraConversion.test.ts
python scripts/run_checks.py
```

新增 26 案，本機 571 項通過，型別檢查與建置成功。尚未人工驗證瀏覽器點擊、拖曳、視覺排列及跨瀏覽器顯示。這份結果未涵蓋未合併的 R、S 後續修改。
