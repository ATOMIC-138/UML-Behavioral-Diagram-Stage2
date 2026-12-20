# 基準 09f9088a4bbf97078607e71944ff4233f2a8615b

[老師快照](ASSIGNMENT.md)中的 Yes / Part / None 僅適用舊 ZIP。下表針對目前程式。路徑表示有程式可走，局部表示語意受限，未知表示沒有逐項證據。保存欄的 JSON 只代表已有欄位可序列化。未操作 UI 或完整再生，不將路徑列為通過。

共通來源在 src/sequence 下的 pretty/{parser,adapter}.js、layout/layoutEngine.js、renderer/{sequenceSvgRenderer,umlPrimitives}.js、editor/{editorState,svgEditor,interactionModal}.js、persistence/storage.js。以下代碼連結實作與可重跑的最近測例，測例未涵蓋的要求均待驗。

- M 參見 [訊息範例](../../src/sequence/pretty/messages.json)、adapter types、resolveMessageType、addMessage、updateLifeline 及 [端點測試](../../tests/afo/integration/baseline.test.js)。
- F 參見 [片段](../../src/sequence/pretty/fragments.json)、[工作流](../../src/sequence/pretty/workflow.json)、visit、createCombinedFragment、moveFragmentDivider 和 [匯入測試](../../tests/sequence/sequenceIntegration.test.ts)。
- D 參見 src/ui/InteractionEditor.tsx、SequenceWorkspace.tsx、src/shared/interaction/{signature,library,types}.ts 與 [共用編輯測試](../../tests/shared/interactionEditors.test.ts)。
- R 參見 src/conversion/sequenceDocument.ts、addReference、editor/hierarchyState.js 與 [導覽測試](../../tests/sequence/hierarchyNavigation.test.js)。
- E 參見 adapter activations、renderer resolvedActivations 與 [三範例測試](../../tests/afo/integration/foundation.test.js)。
- N 參見 getGatePosition、moveNote、adapter constraints 與 [案例 6](ACCEPTANCE_MATRIX.md)。沒有專用基準測試。

|列|功能|生成 Native / Shared|結構|繪製|直接編輯|保存|再生|來源|目前證據及缺口|
|---|---|---|---|---|---|---|---|---|---|
|1|Participant lifeline|路徑 / 待驗|局部|路徑|路徑待驗|JSON|待驗|M|參與者 id 與 label 投影|
|2|Actor, boundary, control, entity, database|無 / 路徑|局部|路徑|路徑待驗|JSON|待驗|M|Native 遺漏 role，Shared 讀取 role|
|3|object : Type|路徑 / 待驗|局部|路徑|路徑待驗|JSON|待驗|M|未分開保留 instance 和 type|
|4|Synchronous call|路徑 / 待驗|局部|路徑|路徑待驗|JSON|待驗|M|sync 映射 synchronous|
|5|Asynchronous call|路徑 / 待驗|局部|路徑|路徑待驗|JSON|待驗|M|async 映射 asynchronous，操作身分待驗|
|6|Asynchronous signal|路徑 / 待驗|局部|路徑|路徑待驗|JSON|待驗|M|signal 與 async 共用 type|
|7|Reply / return|路徑 / 待驗|局部|路徑|路徑待驗|JSON|待驗|M|reply 無明確 call 關聯|
|8|Self-message|路徑 / 待驗|局部|路徑|路徑待驗|JSON|待驗|M|同端點在繪製時推斷 self|
|9|Create / destroy|路徑 / 待驗|局部|路徑|路徑待驗|JSON|待驗|M|create/delete 映射存在，重排後生命週期待驗|
|10|Found / lost|路徑 / 待驗|局部|路徑|路徑待驗|JSON|待驗|M|空端以空字串表示|
|11|alt|路徑 / 待驗|局部|路徑|路徑待驗|JSON|待驗|F|guards 來自 AST，案例 2 被拒|
|12|opt|路徑 / 待驗|局部|路徑|路徑待驗|JSON|待驗|F|opt 路徑存在，scope 編輯待驗|
|13|par|路徑 / 待驗|局部|路徑|路徑待驗|JSON|待驗|F|分支 messageIds 分開，重複名稱待驗|
|14|loop|路徑 / 待驗|局部|路徑|路徑待驗|JSON|待驗|F|有 guard，迴圈條件重建待驗|
|15|Loop bounds|路徑 / 待驗|局部|路徑|路徑待驗|JSON|待驗|F|bounds 轉成 headerNote|
|16|break|路徑 / 待驗|局部|路徑|路徑待驗|JSON|待驗|F|frame 有 parentId，搬移後待驗|
|17|critical|路徑 / 待驗|局部|路徑|路徑待驗|JSON|待驗|F|覆蓋範圍依訊息推斷|
|18|strict|路徑 / 待驗|局部|路徑|路徑待驗|JSON|待驗|F|strict 或 strictDots 產生框，案例 4 被拒|
|19|seq|路徑 / 待驗|局部|路徑|路徑待驗|JSON|待驗|F|WeakSequence 僅映射 interactions，案例 1 被拒|
|20|neg / assert|路徑 / 待驗|局部|路徑|路徑待驗|JSON|待驗|F|保留 op，assert 條件待驗|
|21|ignore / consider|路徑 / 待驗|局部|路徑|路徑待驗|JSON|待驗|F|filter 驗證 model.interactions|
|22|Guards, dividers and nesting|路徑 / 待驗|局部|路徑|路徑待驗|JSON|待驗|F|messageIds 無完整順序|
|23|Coregion|未見 / 未證|未見|未見|未見|待建|待驗|F|未見單線無序區段資料|
|24|sd Name frame|路徑 / 待驗|局部|路徑|路徑待驗|JSON|待驗|D|來自 title，名稱編輯身分待驗|
|25|Formal parameters|未見 / 未證|未見|未見|未見|待建|待驗|D|未見 SD 形式參數投影|
|26|Message labels and guards|路徑 / 路徑|局部|路徑|路徑待驗|JSON|待驗|D|Pretty 遺漏獨立訊息 guard|
|27|Signatures, arguments and results|路徑 / 待驗|局部|路徑|路徑待驗|JSON|待驗|D|共用 signature 可解析，Pretty 僅帶 label|
|28|Interaction use (ref)|路徑 / 路徑|局部|路徑|路徑待驗|JSON|待驗|R|ref 有 targetDiagramId，id 依位置|
|29|ref inside an operand|局部 / 拒絕|局部|路徑|路徑待驗|JSON|待驗|R|Pretty 有 parentOperandIndex，Shared 拒絕|
|30|Lifeline mappings, arguments and returns|路徑 / 待驗|局部|路徑|路徑待驗|JSON|待驗|R|來源按名稱查詢 bindings，缺個別實參|
|31|Expand, collapse and navigate|路徑 / 待驗|局部|路徑|路徑待驗|JSON|待驗|R|階層導航存在，獨立綁定待驗|
|32|Send and receive occurrences|路徑 / 待驗|局部|路徑|局部待驗|JSON|待驗|E|occ 前綴使用位置，缺獨立端點|
|33|Activation bars|路徑 / 待驗|局部|路徑|局部待驗|JSON|待驗|E|依數字 start/end 對應訊息|
|34|Nested or overlapping activations|路徑 / 待驗|局部|路徑|局部待驗|JSON|待驗|E|有 depth 轉 level，無獨立執行識別|
|35|Execution start and finish|路徑 / 待驗|局部|路徑|局部待驗|JSON|待驗|E|只有訊息 ID，未區分收發|
|36|GeneralOrdering|未見 / 未證|未見|未見|未見|待建|待驗|N|缺可重接 before/after|
|37|StateInvariant|未見 / 未證|未見|未見|未見|待建|待驗|N|缺生命線位置與獨立語意|
|38|Continuation|未見 / 未證|未見|未見|未見|待建|待驗|N|缺 matching point，不能以 C 代替|
|39|Formal and actual gates|未見 / 未證|未見|幾何|未見|待建|待驗|N|只有 getGatePosition|
|40|Time observation|未見 / 未證|未見|未見|未見|待建|待驗|N|未見命名觀察與事件關係|
|41|Time constraint|未見 / 未證|未見|未見|未見|待建|待驗|N|未見事件界限與單位|
|42|Duration observation|未見 / 未證|未見|未見|未見|待建|待驗|N|未見有序事件對|
|43|Duration constraint|未見 / 未證|未見|未見|未見|待建|待驗|N|未見區間界限與重接|
|44|General constraints|路徑 / 待驗|局部|路徑|未見|JSON|待驗|N|轉為大括號文字|
|45|Explanatory notes|路徑 / 待驗|局部|路徑|局部待驗|JSON|待驗|N|可移動，完整 CRUD 與附著待驗|
