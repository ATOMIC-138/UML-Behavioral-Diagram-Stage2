# 情境 D 驗證紀錄｜資料與擴展

2026-12-24 · 基準 `658ebc6` · 語意 `53e01a6` · 編輯器 `adbb6cf` · 測試 `a23f16b`

**老師第 10 節的本機操作已通過。** 兩個 Order 輸出共用同一個中央緩衝節點。修改第二個 pin、流限制及模式後，兩種排版都能僅從編輯過的模型重建。正式跨組集合與型別 ID 仍待確認。

## 可重現的操作

1. 在 Activity Diagram 的 PA 視窗選「D · 資料與擴展（本機 AD 綁定）」。保留 [PA 與 context](scenario-d/example.json)。除了範例，也可 Smart Open [編輯前 JSON](scenario-d/d-before.json)。
2. 點 Desk order，將輸出 pin 名稱改為 renamed，型別暫改為 SpecialOrder 後復原。選 deskFlow，限制填 `{batch}`。改接到區內動作應遭拒。改接到 store 應成功，再復原。
3. 拖動擴展區域的虛線邊框，額外邊距輸入 12，將 parallel 改成 stream。復原應回到 parallel，重做應得到 [編輯結果](scenario-d/d-after.json)。
4. Save Project 後關閉原 Chrome context。在新隔離 context 開啟專案，依次執行 Smart 和 Structured Fresh Projection。對照下表。再點輸入四格節點，把 orders 改為 pendingOrders，二次存檔並在另一個新 context 重開。
5. 手動新增時，使用 D 或 Data store and central buffer 的資料圖。工具列新增節點，在 Inspector 將類型改為 centralBuffer。以 Object Flow 先點輸出所屬動作再點緩衝節點。有多個輸出時選取 pin。建立區域時選尚未分區的動作，按「建立 Expansion Region」，選邊框修改名稱及模式，選四格節點修改集合與元素型別。刪除區域會移除邊界及其流，保留本體。

| 實測 | 結果 | 證據 |
| --- | --- | --- |
| Smart | 一個 queue、兩個不同入流、兩個邊界節點、一個 Process Order | [SVG](scenario-d/d-smart.svg) · [截圖](scenario-d/d-smart.png) |
| Structured | 同一組 ID、流屬性與集合，重新計算邊界和路徑 | [SVG](scenario-d/d-structured.svg) · [截圖](scenario-d/d-structured.png) |
| 模型比對 | 原始和編輯後僅三個語意欄位不同，兩次投影與重開均相等 | [比對紀錄](scenario-d/comparison.json) · [純模型](scenario-d/model-only.json) |

圖中 webFlow 由 webOrder、deskFlow 由 deskOrder 出發，共用 queue（Pending、Order、ready）。collect 經 items 進入 consume，produce 經 results 接 archive 和 store。items 的集合及元素為 orders／Order，results 為 results／Receipt。輸出集合名稱由 AD 暫定，可編輯。沒有複製執行期元素或模擬 token。

## 驗證邊界與修正

- [語意測試](../../tests/activity/semanticData.test.js)共 27 項。測試將畫面、路徑與快取全部排除，另以空 source、空 context、空 engine 呼叫 freshActivity。三種模式各驗兩種排版。分別核對 name、guard（圖面 label）、constraint、直接 pin、Buffer 到 pin、一般物件、無效改接、錯誤所有權及原模型不變。純模型檔供此 API 使用，Smart Open 請用 v2 JSON。
- [Chrome 模組](../../tests/browser/activity-scenario-d.cjs)由既有跨工作階段測試呼叫，驗證新增與刪除區域、建立第二個緩衝節點並實接兩條流、刪一保一、復原、重做、一般 JSON、Smart Open、瀏覽器儲存、專案、Named Views 存檔與工作草稿隔離及 SVG。測試核對每個端點的 port、箭頭分流和四格中心位置。截圖人工檢視未見本範例重疊、缺字或邊界脫落。
- 修正正規化後空泳道名稱差異、舊 Pin Inspector 攔截資料圖編輯、SVG 驗證器拒絕新區域、兩條入流共用箭頭、控制節點壓住邊界與模式括號編碼。Chrome 下載同名專案可能覆寫，改檢查修改時間並保存獨立副本。這輪完整測試未再遇到舊 Pin Inspector 選擇器間歇失敗。
- [共用語法](../../src/conversion/processLanguage.ts)提供 region、mode、binding 和 body span。[舊解析器](../../src/conversion/core/language/standalone-parser.ts)的 parseAttribute 沒有 expansion 分支。由 [AD 入口](../../src/activity/semanticIntegration.ts)消費共用結果，只將已接受的本體交給 PrettyAD。未更改 parser。測試已含 `([expansion[parallel,"orders"]]: ref ProcessOrder)`，需提供 [程序與 pin 定義](scenario-d/reference.json)。空 context 的 iWork 缺具型別的 pin，仍明確拒絕。
- 範圍為頂層單一擴展區域、簡單動作鏈或單一 ref、每方向一個明確的 typed pin。多個候選會拒絕。正式 IUT occurrence、Process Library 永久 ID、集合物件 ID、每個方向的 parameter/pin 對應、Structure Library 元素型別 ID 尚無完整串接。型別目前為字串，不推斷子型別。外部生產者與儲存節點來自本機 options.dataBindings。混合巢狀區域、複合分支與多集合未驗證。階層沿用 v2 的 hierarchies 及 copyMembership，既有階層回歸已通過，沒有另行驗證 D 與所有階層組合。

## 回歸結果

| 項目 | A～C 重跑 | D |
| --- | --- | --- |
| 型別檢查、正式建置 | 通過 | 通過 |
| Vitest | 99 檔，1,274 通過 | 100 檔，1,301 通過，0 失敗 |
| Chrome | 21 組，60 次排版 | 22 組，60 次排版，0 未捕捉例外 |
| 每種排版 | 3 semantic、8 branches、19 legacy | 3 semantic、8 branches、1 data、18 legacy |

第 21 例改走 data。第 19、20 例保留 legacy，僅驗相容性。handlers 及 D 完整範例另測。[重跑指令及交接](HANDOFF-Scenarios-A-D.md)。

### Chrome 全部 60 次執行均通過

| 編號 | 內建例 | Smart | Structured |
| --- | --- | --- | --- |
| 1 | T1 Basic sequential flow | semantic ✓ | semantic ✓ |
| 2 | Sequence continuing into the enclosing process (C) | semantic ✓ | semantic ✓ |
| 3 | T2 Alternative branches | branches ✓ | branches ✓ |
| 4 | T3 Guarded alternative | branches ✓ | branches ✓ |
| 5 | Loop with bounds and guard | legacy ✓ | legacy ✓ |
| 6 | Decision with an empty branch | branches ✓ | branches ✓ |
| 7 | T4 Parallel execution | branches ✓ | branches ✓ |
| 8 | T5 Fork and join (3 branches) | branches ✓ | branches ✓ |
| 9 | T6 Conditional join | branches ✓ | branches ✓ |
| 10 | T13 Nested expressions | branches ✓ | branches ✓ |
| 11 | Flow final vs activity final | branches ✓ | branches ✓ |
| 12 | T7 Swimlanes | legacy ✓ | legacy ✓ |
| 13 | Lanes with decision and parallel work | legacy ✓ | legacy ✓ |
| 14 | Nested partitions (named group) | legacy ✓ | legacy ✓ |
| 15 | Object partitions: swimlanes[object] | legacy ✓ | legacy ✓ |
| 16 | notinlane restriction | legacy ✓ | legacy ✓ |
| 17 | Partition dimensions (Role × Phase) | legacy ✓ | legacy ✓ |
| 18 | Partition dimensions with notinlane | legacy ✓ | legacy ✓ |
| 19 | Object node between pins | legacy ✓ | legacy ✓ |
| 20 | Several pins and object flows | legacy ✓ | legacy ✓ |
| 21 | Data store and central buffer | data ✓ | data ✓ |
| 22 | T11 Process reference | legacy ✓ | legacy ✓ |
| 23 | Accept, send, call, time event | legacy ✓ | legacy ✓ |
| 24 | T9 Accept event | legacy ✓ | legacy ✓ |
| 25 | T8 Interruptible region | legacy ✓ | legacy ✓ |
| 26 | T10 Exception handling | legacy ✓ | legacy ✓ |
| 27 | Exception handlers (two exceptions) | legacy ✓ | legacy ✓ |
| 28 | T12 Activity final attribute | semantic ✓ | semantic ✓ |
| 29 | Interrupt around a loop | legacy ✓ | legacy ✓ |
| 30 | Notes attached to actions | legacy ✓ | legacy ✓ |
