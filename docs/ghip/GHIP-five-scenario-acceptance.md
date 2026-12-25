# GHIP 第 10 節五組示範初驗

A～E 均通過本機整合示範。A、B 的外部輸入、C 的正式流程交換、D 的集合型別與 E 的配置交換仍待跨組確認。各項作業判定見[68 項矩陣](GHIP-requirement-matrix.md)。測試檔 [ghipScenarios.test.js](../../tests/activity/ghipScenarios.test.js) 中 A 至 E 各一項。用 `npm.cmd test -- tests/activity/ghipScenarios.test.js` 重跑。測試從 PA 生成後用既有 model API 操作，沒有自製替代圖。reopen 在這五項中指 layout JSON 往返。獨立的語意重建證據見[驗證報告](phase-2c-verification.md)。

手動重現時進入 Activity Diagram 的 PA 對話框選取以下範例。自訂 PA 使用空 context，另有註明者除外。選擇 Smart 或 Structured。相容路徑圖按 Fresh Projection 應提示缺少同步語意並保留原圖。

## A　兩條出口，只有一條中斷

**期望**　同一互動第二次使用觸發中斷。移動區域及重接後只有指定出口在邊界顯示閃電。更換綁定再生成也應正確。

**目前狀態為 PARTIAL。** 本機語意圖已能指定第二次使用、重綁兩條既有出口、復原與重做。正式 IUT 及老師的 interrupt PA 尚待整合。下列步驟使用本機使用位置。

1. 在 Activity Diagram 以 Smart 生成 `iWork . iWork . iCheck . iRecover . C`，將 iRecover 的 X 設為 300，從第二個 iWork 連至 iRecover，保留通往 iCheck 的原線。
2. 選第一個 iWork，按「建立可中斷區域」，勾選兩個 iWork。觸發位置選第二次，出口選通往 iRecover 的控制流，按「套用中斷」。
3. 將兩個 iWork 的 X 各增加 24，拖曳兩條線的方形把手。確認只有通往 iRecover 的線在區域邊界顯示閃電。
4. 選第二個 iWork，按「中斷設定」，將出口換成 iCheck。依序 Undo、Redo，確認標記來回切換。將兩條線各自重設為自動路徑，重做移動和改線。
5. 匯出 JSON，以新瀏覽器工作階段的 Smart Open 載入，依序執行 Smart、Structured Fresh Projection。確認只有 iCheck 出口有閃電，並比對模型和 SVG。

可直接下載[切換前](scenario-a/scenario-a-before.json)及[切換後](scenario-a/scenario-a-after.json)的範例。詳見[驗證報告及重跑指令](scenario-a-verification.md)。

## B　巢狀區域

**期望**　區域級中斷、普通接收、型別化例外處理各自保留範圍及符號，支援摺疊再展開。

```text
([interrupt[iCancel: iRecover . C]]: ([accept[iEvent: iHandle . C]]: ([catch["PaymentError": iRefund . C]]: iCheck . iPay . C)))
```

**本機示範通過，跨組輸入仍為 PARTIAL。** 在 PA 對話框選「B · 巢狀區域與例外處理」，使用範例帶入的 context。空 context 會產生舊版的事件中斷。

1. 選 Structured 生成。外層 r2 以區域條件連到 iRecover。普通 iEvent 以控制流連到 iHandle。內層 r1 的例外連到 iRefund 的輸入 Pin。
2. 在「巢狀區域與處理器」把條件 ID 改成 paymentTimeout、例外型別改成 CardError，再套用。測試 Undo 和 Redo。
3. 摺疊 r1，確認 iCheck、iPay 隱藏，三個處理器仍可辨識。匯出 JSON，在新工作階段以 Smart Open 重開，展開 r1。
4. 分別執行 Smart、Structured Fresh Projection，核對區域成員、處理器端點、型別與普通控制流。詳見[驗證報告與示範檔](scenario-b-verification.md)。

## C　分支與匯合

**本機示範通過。** 在 PA 對話框選「C · 分支與匯合」，使用 Structured 生成。也可以直接輸入以下 PA 與 context。

```text
((i1 . C) alt (i2 . 0) alt (i3 . C))
>> fork(i4 . C, i5 . C, i6 . 0)
>> join[ready]
>> ([activityFinal]: i7 . 0)
```

```json
{"interactions":{"i1":{"guard":"yes"},"i2":{"guard":"no"},"i3":{"guard":"else"}}}
```

1. 選 [yes] 那條線，將 Guard 改為 amended，再把終點改成 i3。確認 [else] 自動改接 i1。Undo 和 Redo 應切換兩條線的目標。
2. 將 i4、i5 通往 Join 的邊分別命名為 input0、input1。選 Join，將 joinSpec 改成 allReady，復原再重做。
3. 確認 i2 和 i6 各自在 Flow Final 終止，Merge 及 Join 都只有兩條入邊，i7 後方是 Activity Final。
4. 匯出 JSON，用新工作階段的 Smart Open 載入。分別執行 Smart、Structured Fresh Projection，比對 Guard、joinSpec、兩條具名入邊及全部終止路徑。

[驗證報告與五組 JSON、SVG](scenario-c-verification.md)列出節點及連線 ID。

## D　資料與擴展

**期望**　兩輸出共用一個 buffer，修改 pin、模式及流屬性後保留邊界節點和綁定。

**本機示範通過，正式集合綁定為 PARTIAL。** 在 PA 對話框選「D · 資料與擴展（本機 AD 綁定）」，保留範例 context。選 Desk order，把輸出 pin 改為 renamed，再選通往 Pending 的流，將限制改成 `{batch}`。點虛線框把 parallel 改為 stream。拖動外框，調整額外邊距，確認兩個四格節點仍跨在框上。

儲存專案，在新工作階段開啟，依序執行 Smart 與 Structured Fresh Projection。核對 queue 只有一個、兩條流分別來自 webOrder 與 deskOrder，區內 Process Order 只有一次，兩端仍為 orders／Order 及 results／Receipt。參考[實測證據](scenario-d-verification.md)。空 context 缺具型別的 pin，會拒絕生成。

## E　分區活動

**期望**　兩個維度、排除泳道與配置分區，重新排序並更名結構元素後仍保留排除規則及結構連結。

**實測**　在 BDD 載入 Station，再從 Activity Diagram 產生 Object partitions，將 R1 改名並重建。產生 Partitioned activity，將 Company 下的 Finance 左移並改名 Billing。把 R1 改名 orderSensor，改派 R2 後復原。禁止付款節點進入 Logistics，改派至已排除的 Sales 應失敗。將報價移到 Kaohsiung，調寬、拖曳後儲存。

在獨立工作階段重開專案，兩種 Fresh 投影均保留 Billing → R1、兩項排除、交叉成員與流程。再將 Location 改成 Site 並儲存。詳見[實測與限制](scenario-e-verification.md)。初始 Company 與配置對照由本機範例提供，跨組驗收仍需正式關聯記錄。
