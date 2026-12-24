# Phase 4 整合報告

基準 19f951e2cd743ff420f06e865d815252e5b76d96。見 [契約調查](PHASE4-contract-discovery.md)、[逐項結果](PHASE4-requirement-audit.md)、[回歸](PHASE4-regression-report.md) 與 [協作需求](PHASE4-cross-team-requests.md)。

|需求|Phase 3|Phase 4 可重現結果|界線|
|---|---|---|---|
|4.2|本機 rake、參數與回傳|linkedDefinition 取得 behavior.reference、arguments、returnValue、ad.inputs/outputs，測兩個具型別 pin|缺正式 parameterId 與 pin 配對|
|4.3|本機 definitions 與唯讀導航|StationLab PR1 → P2，GUI 改派 P3 與預覽，saveProcessRecord 改寫 ref 後再匯入|限定單一名稱空間、可解析的 AD 流程。舊圖無定義時保留原參照。反向寫入為程式 API|
|4.8|本機 operationRefId 字串|OP1 → B2、S1/S2/S3、left/right 及 GUI 實參分離，檢查擁有者與角色|未定義正式 overload 和參數相容規則，單次實參修改保留於 AD|
|5.6|SD 限定|讀取真實 AST 的 operand span，SD 接受、AD 拒絕、strict 接受|題目 When accepted for AD 條件未成立，缺 Parser 核准及 dependency 端點|
|7.3|本機 clause、decider、bodyOutput|選用 AD clause.conditionId 對應共享 C1/C2，驗證兩子句及交換結果|無跨組 clause 與結果格式，文字與 guard 不自動同步|
|7.5|本機 collectionRefs|以共用 feature.typeId 和 definitions 驗證三個邊界，拒絕失效關聯|feature 暫作本機對照，無正式 collection、multiplicity、元素交換|
|8.2|明示 accept 與 handler|interaction ID 指定事件並在 Chrome 改綁同名 I1 → I2，存 targetId|無正式 Event 到 protected scope 與 handler 對應|
|8.3|本機觸發節點|Group C AD site S4 → n1，重用 e1，保留 usage、site 與端點|region 與 exit 仍由 dataBindings 指定，未有正式 traversal 關係|
|8.4|手填廣域條件字串|依共享 C1 驗證區域指示器與巢狀 handler|scope 仍由 regionConditions 提供，未從共享 triggers 推導|
|8.5|普通接收控制流|I1 解析後獨立保留 control 與保護範圍|共享 interaction 不等同正式 Event 類別|
|8.6|本機例外字串|以 B2 等結構定義驗證 catch 與 pin，保留多 handler 改派|共享 structure 未指明可拋出類別或繼承規則|
|9.3|八種 AD action|以 ad.kind 匯入 createObject、receiverTypeId、typed output 與 site|缺共用 kind 列舉和變數目錄，其餘種類沿用本機驗證|

## 使用方式

在 Activity Diagram 的 PA 視窗輸入 examples/group-c-libraries/LibraryExample.json 的 P2.expression。Context 為 JSON 物件，interactions 是空物件，library 放完整範例物件，processId 填 P2。改用 P1 和 ref Acquire 可開啟參照流程。輸入必須與記錄逐字相符。採用上游 model、interaction、process 三個 API，沒有合併其他編輯器。AD 包裝欄位 library、processId、conditionId 及既有 options 不是上游新規格。

src/activity/libraryBindings.ts 在 native builder 前解析互動，在生成後附加綁定。usageId 在 AD 節點代表唯一 site，libraryBinding.usageId 保留共享 usage。以 AST 的 token、ordinal 及區間比對，不靠顯示名稱。一般 AD site 須由呼叫者限定在當前圖。重複名稱空間、同 token 不同 interaction 明確拒絕。共享流程預覽只讀。exportProcessBindings(input, context) 將改派後的 ref 回寫至副本，不寫入外部專案。其餘編輯由 AD 保存，沒有將參數覆寫成所有使用者共用的定義。

4B–D 支援範圍以 tests/activity/phase4.test.js 為準。handler 與資料模式保留原有組合限制，未宣稱所有共享 action 都能巢狀於 handler。4E 僅做來源檢查。未變更 processCompatibility。4F 修正同名位置互換及錯誤類型的角色被接受的問題。未發現既有基準回歸。缺少即時專案同步與多 scope 導航屬本端整合限制，不列作外部阻塞。未發現需歸因於存取權的項目。
