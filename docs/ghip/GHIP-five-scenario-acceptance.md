# GHIP 第 10 節五組示範初驗

五組均為 **PARTIAL**。下列可執行子測試均通過，完整示範通過 0 組。測試檔 [ghipScenarios.test.js](../../tests/activity/ghipScenarios.test.js) 中 A 至 E 各一項。用 `npm.cmd test -- tests/activity/ghipScenarios.test.js` 重跑。測試從 PA 生成後用既有 model API 操作，沒有自製替代圖。reopen 在這五項中指 layout JSON 往返。獨立的語意重建證據見[驗證報告](phase-2c-verification.md)。

手動重現時進入 Activity Diagram 的 PA 對話框選取以下範例。自訂 PA 使用空 context，另有註明者除外。選擇 Smart 或 Structured。相容路徑圖按 Fresh Projection 應提示缺少同步語意並保留原圖。

## A　兩條出口，只有一條中斷

**期望**　同一互動第二次使用觸發中斷。移動區域及重接後只有指定出口在邊界顯示閃電。更換綁定再生成也應正確。

**實測**　輸入 `([interrupt[iCancel: iRecover . C]]: iWork . iWork . C)`。兩個 iWork 都存在，interrupt 來源為另建的 accept。另以 `iCancel . iCancel . C` 驗證不同 usageId。T8 Interruptible region 的兩條出口分別為 control 與 interrupt。測試平移所有區內成員、重算兩條路徑、重開及匯出 SVG，只有一條 interrupt 路徑。交換兩邊 kind 後 layout 保留指定邊 ID。這無法證明閃電精確落在指定區域邊界。

**第一個缺口**　無法用第二次使用的 ID 指定既有中斷出口。下一步在 src/activity/semanticDocument.ts 定義 regionId、triggerUsageId、exitEdgeId 和 handler，串接 public/activity-lib/pad/builder.js 的 events 與 pad/renderer.js、pad/geometry.js。測試區域移動前後的實際交點。

## B　巢狀區域

**期望**　區域級中斷、普通接收、型別化例外處理各自保留範圍及符號，支援摺疊再展開。

```text
([interrupt[iCancel: iRecover . C]]: ([accept[iEvent: iHandle . C]]: ([catch["PaymentError": iRefund . C]]: iCheck . iPay . C)))
```

**實測**　上式為事件觸發的可執行子集。重開仍有 structured 與 interruptible 區域，只有一條 interrupt，iEvent 接普通控制流，例外名稱 PaymentError。另測 T10 Exception handling 的 targetPin 與 handler exception pin，以及 Exception handlers (two exceptions) 的兩條例外路徑。既有子活動摺疊測試在 tests/shared/activityNamedViews.test.ts；子活動與這些 handler 區域使用不同記錄。

**第一個缺口**　無 region-wide trigger，不支援這組嵌套 handler 範圍的語意摺疊及重建。下一步擴充 pad/builder.js 的 events、catches 和 semanticProjection.ts，明確保存 protected scope、handler pin、例外型別及不依賴內部 action 的指示器。

## C　分支與匯合

**期望**　三個有條件的選項、一條終止支線、條件 join，修改 guard 與 joinSpec 後仍保留兩種 final 和全部延續路徑。

```text
(i1 . C) alt (i2 . 0) alt (i3 . C)
```
```json
{"interactions":{"i1":{"guard":"yes"},"i2":{"guard":"no"},"i3":{"guard":"else"}}}
```

**實測**　三條 guard、有兩條入 merge 的延續邊。修改第一條為 [amended] 後重開及 SVG 可見。T6 Conditional join 改為 allReady 並命名兩條入邊，重開後邊 ID 與名稱一致。Flow final vs activity final 同時有兩種 final 且都沒有出邊。直接使用 `alt [yes, no, else]` 會收到 requires exactly two guards，使用上方 context 可重現三路選擇。

**第一個缺口**　decision、merge、fork、join、joinSpec 未納入語意模型。上述為分開的子例，未通過合併後的重新投影。下一步擴充 semanticImport.ts、semanticDocument.ts、semanticEditing.ts 及 semanticProjection.ts 的分支身份與出口演算。

## D　資料與擴展

**期望**　兩輸出共用一個 buffer，修改 pin、模式及流屬性後保留邊界節點和綁定。

**實測**　選 Data store and central buffer。測試在前兩個活動各加一個 Order 輸出，都接到同一個 centralBuffer，改第二個名稱為 renamed，設限制 {batch}。重開仍只有一個 buffer，兩個端點 ID 保留，SVG 有名稱與限制。Phase 2C Chrome 測試另證明直接 pin 流可以語意重建。

**第一個缺口**　buffer 目前僅有圖形端點，無共享物件語意。輸入 `([expansion[parallel,"orders"]]: iWork . C)` 亦無法生成。先擴充 semanticDocument.ts 的物件端點及 semanticIntegration.ts 的資料流映射，再與 parser 組協調 expansion mode、collection 與邊界綁定。

## E　分區活動

**期望**　兩個維度、排除泳道與配置分區，重新排序並更名結構元素後仍保留排除規則及結構連結。

**實測**　選 Partition dimensions with notinlane。Role、Phase 產生組合泳道，將第一條向右移一位，重開仍保持排序與節點 lane ID。notinlane 仍在原始 PA 字串，並無獨立可編輯排除記錄。

**第一個缺口**　維度、排除和配置沒有獨立語意記錄，不能對配置目標更名後驗證。下一步在 uml-bridge.js 的 fromPadModel 扁平化之前取得分區樹，建立 dimension、membership、exclusion、allocation target ID，再接上結構庫及 Inspector。
