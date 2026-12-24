# Phase 3 跨組依賴與可用介面

以下是現有程式可讀取的範圍。AD 本機欄位只用於本工具儲存及測試，未寫入共享 schema，未替其他組定義 PA 運算子。

|列|已核對的介面及用法|需要上游提供的資料和驗收方法|
|---|---|---|
|4.2、4.8|[InteractionDefinition](../../src/shared/interaction/types.ts) 和 [adapters](../../src/shared/interaction/adapters.ts) 有 operation、signature、operationRefId、receiverRoleId、receiverTypeId、arguments、returnValue 和 behavior。使用明示 kind、reference 或操作識別，實際值按節點保存。|取得 Behavior 與 Operation 查詢 API、formal 參數和結果的 ID、型別及 Pin 對照。以同一行為兩次不同實參及同名多載驗證。現有編輯器提供字串欄位，沒有對外部目錄做型別檢查。|
|4.3|[diagramCheckOptions](../../src/conversion/processDocument.ts) 以 symbol 對應 kind、source、origin。ref 透過 bridge 保存，已有 AD 定義可預覽。|需要可修改目標的 Process Library 導航 API、版本識別及過期 symbol 策略。現有預覽限可由原生 AD 處理的來源。|
|5.6|[processCompatibility](../../src/conversion/processCompatibility.ts) 的 seq 僅 SD。測試拒絕 AD 弱序，保留 strict。|Parser 組提供 AD 的 accepted AST 及 operand ID、dependency edges 和缺省依賴規則後，再測無依賴的兩個操作數不能被全域同步。|
|7.3|沿用 [semanticConditional](../../src/activity/semanticConditional.ts)，逐個 clause 保存 test、body、condition、decider、predecessors、bodyOutput→result。|需正式 Clause ID、使用位置與 Pin 輸出／結果對照，跨組來回匯入實例。|
|7.5|PA 產生 items、results，AD dataBindings.collectionRefs 按邊界 ID 對應 collectionId 與 elementTypeId，已有 boundary 也可直接供值。|需要 Library 的 Collection 及 Element Type 查詢、版本、跨方向對照和失效策略。名稱不可代替 ID。|
|8.2–8.5|[collectInteractionUsages](../../src/shared/interaction/library.ts) 從現有圖取得 diagram、elementId。生成前沒有正式 AD IUT。A 用 usageId，原生 handler 的 triggerNodeId 對應實際 accept，handlerEvents 按 edge ID 改綁，regionConditions 按事件名保存 Condition ID。|需要含 source revision、process、scope、occurrence、觀察來源、traversal、指定 exit 的 IUT 和 Condition API。重複的廣域事件名目前拒絕。無條件求值或流程模擬。|
|8.6|exceptionTypes 及 catchTargets 按 edge ID 保存，保護範圍與 handler body 來自 PA。|需外部 Exception classifier、Catch 及 Pin 身分對照。現有選單限同一保護範圍內已有的處理器，不支援跨範圍搬移。|
|9.3|共享 ad.kind 為開放字串。AD 適配 createObject、destroyObject、valueSpecification、readVariable、writeVariable、addVariableValue、removeVariableValue、clearVariableValue。以 interaction 為來源，usageId 區分重複節點。以 target 或 receiver 及具型別的輸入／輸出 Pin 保存。|需 Behavior Library 完整列舉與版本、變數及值參照、物件和多 Pin 角色定義。多個候選使用明示 valuePin。未知 kind 不以普通動作冒充。|

範例見 [phase3Cases](../../tests/activity/phase3Cases.cjs)、[控制測試](../../tests/activity/phase3Control.test.js)、[原生 handler](../../tests/activity/semanticNestedRegions.test.js)。分區與結構使用本機對照時要保留 modelId、ownerId 和 typeId。已驗兩維。更高維與多層 PA expansion 仍待另驗。
