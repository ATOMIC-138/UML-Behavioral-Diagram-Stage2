# Phase 6　限制、跨組重現與 68 項稽核

## Phase 6.1 複核（2026-12-26）

依[原始需求矩陣](GHIP-requirement-matrix.md)第 4–9 節逐列比對下方 68 項，維持 **57 V、10 L、1 B**。以下以原始要求逐項說明尚未升級的原因。列出的測試是本輪重跑的證據，整套通過不代表外部契約已完成。L 表示已有部分可驗行為，B 表示缺少相容性前提。

|項目與原始要求|現有實作及本輪直接證據|缺口|GHIP 可獨立處理的部分與外部依賴|判定|
|---|---|---|---|---|
|4.2 呼叫行為需保留 rake、被呼叫行為及參數綁定|同一程序兩次呼叫各有 argument、result、typed Pin，phase3Contracts、referenceRefresh 及 --references|外部宣告未必有正式參數 ID 與方向|GHIP 可維護本機使用位置，仍需 C 提供正式參數對照|L → L|
|4.8 共享操作與簽章須區別於行為呼叫|以 operationRefId、owner 和角色連接接收者，phase4、phase5、groupCOperationLinks|跨模型多載解析與引數規則|GHIP 可驗 owner，C 和結構組需定義簽章與多載規則|L → L|
|7.3 條件節點須保留子句、測試、主體和結果，區別於普通決策|conditional 26 項涵蓋子句順序、結果與重建|共享 test、body、decider 與結果對照|本地排序與驗證屬 GHIP，完整 ID 契約需 C|L → L|
|7.5 集合進出節點跨區域邊界，保留元素與集合|expansionBindings、--expansion 驗證邊界對、方向和 typed Pin|未明示的元素型別和基數不能靠名稱推斷|GHIP 可拒絕歧義，C 和結構組需供集合、元素及 multiplicity|L → L|
|8.2 觸發事件、接收節點、中斷出口和保護範圍須相連|--advanced、mixedOptions 的 interrupt 保留區域與中斷邊|跨來源 event/site 到保護範圍的身分|本地綁定可維護，共享事件契約需 C 與事件來源組|L → L|
|8.3 既有邊改為中斷，保留觸發使用位置且不複製邊|semanticInterrupt、情境 A 和 --advanced 驗改派與還原|任意巢狀來源到出口的共用規則|GHIP 可驗單一合法出口，事件來源組需提供跨範圍對應|L → L|
|8.4 區域觸發時依要求在邊界顯示閃電並保留範圍|情境 B、mixedOptions 的 orderExpired、兩版面 SVG|跨作用域條件及視圖顯示規則|本地圖形屬 GHIP，C 需提供條件作用域|L → L|
|8.5 非中斷接收使用普通處理流程，保留正常工作與出口|semanticNestedRegions、情境 B、--mixed 驗 accept 與中斷並存|外部事件未必含明確非中斷旗標|GHIP 可維護普通控制流，需事件提供端定義旗標|L → L|
|8.6 保留 catch、保護範圍、例外型別、處理器輸入 Pin 和主體|--phase3-extra 驗多 catch，--mixed 驗 ReviewError、參數及物件流|跨模型例外繼承及分派規則|本地 Pin 驗證屬 GHIP，需結構及事件組確認分類器規則|L → L|
|9.3 專用動作保留種類、目標與具型別 Pin|phase3Control、--special 驗物件、值、變數等動作與編輯|正式變數目錄及共享型別約束|GHIP 可驗已知動作，C 需定義完整種類和目標|L → L|
|5.6 AD 接受弱序時應保留 seq、運算元與指定相依，不增加全域屏障|phase3Control、--edit 確認拒絕且原圖不變|現行相容性只開放給 SD|GHIP 無法獨立新增語意。需 R 與共用解析器確認 occurrence 相依對及方向|B → B|

本輪支援[限定的混合模型](PHASE6-final-review-fixes.md)，可將參數、物件流與明示處理器放在同一張圖。仍未支援任意 partitions、structured 容器或重複指定 interruptBindings 的組合。草稿隔離不提供跨裝置協同鎖定。

## GHIP 本地範圍

評審的十個 AD 正例沒有已知未通過項目。下列邊界仍需獨立驗收。

- 2026-12-26 已從可執行樣本逐一驗證原有五組 legacy，30 組各兩種版面均可 Fresh。詳見[五項範圍](PHASE6-independent-review-fixes.md)。外部符號只保留宣告，沒有子程序內容。仍有清單外的組合使用 legacy 或被拒絕，例如附註加守衛、未宣告事件的中斷迴圈、受保護主體內的複合分支。`handlers`、`partitions` 與 `data` 尚未支援任意混搭。舊版面檔並未自動補上語意。
- 無綁定 expansion 的範圍為簡單 action 或 ref 主體。明示 collection 仍需足夠且無歧義的具型別 Pin。沒有宣稱可從名稱推導集合基數。動作面板用既有 typed Pin，八種都驗證匯入與重建，GUI 逐步驗了 createObject → readVariable，未遍歷所有種類與所有操作的笛卡兒積。
- 同名跨作用域不自行推測。改名後資料庫內的呼叫依 ID 重新載入，已開的舊呼叫端若與權威來源衝突會停止並要求重新載入。無跨未開啟編輯器的全域 Undo。Fresh 無法補救原先只有版面的舊檔。未做全語法的 trace 等價證明、全像素或所有混合場景比較。

## 已解決的跨組問題

D/E 的 `System = ref Shared >> ref Shared >> C` 在合併上游 #39、#40 及後續修正後通過。原始 `tests/browser/task-de-records.mjs` 五組均完成，包含子視窗的 `state:inner` 與更新後的定義導覽。上游 #41、#42 整合後，先前三個跨組腳本也已通過。本輪 16 個原始腳本的結果見[回歸報告](PHASE6-regression-report.md)。

A/F/O 的 `Prepare = i1 . C` 換行 `System = ((ref Prepare) alt (i2 . C))` 已通過 [dSequence](../../tests/integration/dSequence.test.ts)。轉入 SD 後保留第一個 operand 的 Prepare 參照。未逐一以 GUI 複驗其他 GeneralOrdering、gate 與時間註記組合。

## 需共同處理的案例

|負責組及重現|入口|預期、目前結果及需協助事項|
|---|---|---|
|R，`i1 seq (i2 par i3)`|src/conversion/processCompatibility.ts、checkProcessDocument|依題目僅在 AD 接受時才套用弱序。現行僅 SD 接受。若規則變更，需提供 occurrence 相依對及方向，AD 才可新增呈現|
|C 與結構資料團隊，examples/group-c-libraries/LibraryExample.json 中的操作和行為，見 tests/activity/phase4.test.js、phase5.test.js|src/activity/libraryBindings.ts 的 libraryContext、checkLibraryGraph，src/shared/libraries/interaction.ts 的 linkedDefinition|目前已有 ID、owner、角色、typed Pin 與使用位置。4.2、4.8 仍需正式引數 ID、方向、多載規則。9.3 需變數目錄、種類與型別約束。請提供實際產出及錯誤對照，不能靠同名匹配|
|C 與結構資料團隊，tests/activity/conditionalSample.cjs、expansionBindings.test.js、phase4.test.js|semanticConditional.ts、semanticData.ts 的 expandBody、libraryBindings.ts|7.3 可保存 clause 與 conditionId，缺跨組 test、body、decider、結果對照。7.5 可驗 feature.typeId，缺正式集合、元素及 multiplicity 契約|
|C 與事件資料提供端，`([interrupt[i2:i3 . C]]: i1 . C)`、tests/browser/activity-phase3.cjs 的 Error / Timeout 雙 catch|src/activity/semanticIntegration.ts 的 handlerGraph、libraryBindings.ts 的 bindLibrary|8.2–8.6 本地可驗事件、條件、保護範圍、出口及分類器 ID。仍需生產端提供 event/site → scope → exit、非中斷旗標、條件作用域與 exception 繼承規則|
|J/K，兩份 SD 定義 A、B 與 `ref A >> ref B`，目標 IOD|src/ui/ProcessInspector.tsx 的 generate 及按鈕條件|目前停用 preview。須由 IOD 組提供自動建圖、目標與引數、進入及返回。僅查入口，未實測不存在的產生器|

這些限制反映已檢查的介面與覆蓋範圍，不表示其他組完全沒有相關實作。共用庫已有寫入途徑。Named Views 本次無需更改。

## 第 4–9 節逐項表

2026-12-26 與 TaskActivityDiagram--GHIP 第 4–9 節的 68 個項目名稱及順序逐列核對，並檢查證據連結及本輪測試。4.3 和 9.8 均原列 V，本次補強依據，其他項目未變更分類。

依[原稽核](PHASE5-requirement-audit.md)的題目編號、範圍及原始測試索引重查。V 為已整合且有範圍內證據，L 為可用但有上表限制，B 為條件未啟用。前後均為 **57 V、10 L、1 B**。本輪新增的本機能力未讓跨組限制自動升級。表中測試連結為原驗收入口，本輪追加項目另見 [Phase 6 測試](../../tests/activity/phase6.test.js)、[瀏覽器測試](../../tests/browser/activity-phase6.cjs)與[回歸報告](PHASE6-regression-report.md)。V 不代表此輪對每個細項另開獨立瀏覽器逐一執行。

|ID|項目|Phase 5|Phase 6|重查範圍|既有依據|
|---|---|---|---|---|---|
|4.1|Ordinary action|V|V|局部改名與手動路徑分離，--edit|[semanticFoundation](../../tests/activity/semanticFoundation.test.js)|
|4.2|Call Behavior Action|L|L|同程序兩次呼叫的獨立 argument、result 與 typed Pin|[phase3Contracts](../../tests/activity/phase3Contracts.test.js)|
|4.3|Process reference|V|V|25 項巢狀相依、穩定 ID、作用域與錯誤復原。--references 兩處導覽、保存重開及 Fresh|[referenceRefresh](../../tests/activity/referenceRefresh.test.js) · [Chrome](PHASE6-independent-review-fixes.md) · [JSON](phase6-evidence/nested-calls.json)|
|4.4|Send Signal Action|V|V|沿用原範圍，回歸測試通過|[semanticActions](../../tests/activity/semanticActions.test.js)|
|4.5|Accept Event Action|V|V|沿用原範圍，回歸測試通過|[acceptEvent](../../tests/activity/acceptEvent.test.js)|
|4.6|Accept Time Event Action|V|V|沿用原範圍，回歸測試通過|[semanticActions](../../tests/activity/semanticActions.test.js)|
|4.7|Raise Exception Action|V|V|沿用原範圍，回歸測試通過|[semanticActions](../../tests/activity/semanticActions.test.js)|
|4.8|Operation call|L|L|Phase 3、4、5 的 receiver、owner、角色與 Pin 綁定|[phase3Contracts](../../tests/activity/phase3Contracts.test.js)|
|4.9|Action labels and parameters|V|V|沿用原範圍，回歸測試通過|[actionParameters](../../tests/activity/actionParameters.test.js)|
|5.1|Initial node|V|V|沿用原範圍，回歸測試通過|[phase3Control](../../tests/activity/phase3Control.test.js)|
|5.2|Flow final|V|V|沿用原範圍，回歸測試通過|[semanticBranches](../../tests/activity/semanticBranches.test.js)|
|5.3|Activity final|V|V|沿用原範圍，回歸測試通過|[semanticBranches](../../tests/activity/semanticBranches.test.js)|
|5.4|Continuation|V|V|沿用原範圍，回歸測試通過|[continuationBinding](../../tests/activity/continuationBinding.test.js)|
|5.5|Strict sequence|V|V|沿用原範圍，回歸測試通過|[strictSequence](../../tests/activity/strictSequence.test.js)|
|5.6|Weak sequence|B|B|seq 在現行表只相容 SD，AD 拒絕並保留原圖|[phase3Control](../../tests/activity/phase3Control.test.js)|
|5.7|Decision|V|V|二至四路及巢狀 alt，三路無旁通，--edit|[decisionBypass](../../tests/activity/decisionBypass.test.js)|
|5.8|Merge|V|V|三個動作各有邊連回相同 merge|[semanticBranches](../../tests/activity/semanticBranches.test.js)|
|5.9|Parallel branches|V|V|沿用原範圍，回歸測試通過|[parallelBranches](../../tests/activity/parallelBranches.test.js)|
|5.10|Explicit fork|V|V|沿用原範圍，回歸測試通過|[explicitFork](../../tests/activity/explicitFork.test.js)|
|5.11|Explicit join|V|V|沿用原範圍，回歸測試通過|[semanticBranches](../../tests/activity/semanticBranches.test.js)|
|5.12|Join specification|V|V|沿用原範圍，回歸測試通過|[semanticBranches](../../tests/activity/semanticBranches.test.js)|
|5.13|Combined join / fork|V|V|沿用原範圍，回歸測試通過|[combinedJoinFork](../../tests/activity/combinedJoinFork.test.js)|
|5.14|Loop control flow|V|V|2..4、0..1、1..1、2..8 與後繼，--edge-constraint|[loopControl](../../tests/activity/loopControl.test.js)|
|6.1|Input pins|V|V|呼叫與重接，錯誤方向拒絕|[semanticGuiEditing](../../tests/activity/semanticGuiEditing.test.js)|
|6.2|Output pins|V|V|--special 改綁後物件流仍使用原 Pin|[semanticGuiEditing](../../tests/activity/semanticGuiEditing.test.js)|
|6.3|Typed pins and labels|V|V|八種專用動作依規則驗證 typed Pin 或無 Pin|[semanticGuiEditing](../../tests/activity/semanticGuiEditing.test.js)|
|6.4|Object node|V|V|沿用原範圍，回歸測試通過|[objectStore](../../tests/activity/objectStore.test.js)|
|6.5|Object state|V|V|沿用原範圍，回歸測試通過|[objectStore](../../tests/activity/objectStore.test.js)|
|6.6|Central Buffer Node|V|V|沿用原範圍，回歸測試通過|[scenarioDataRate](../../tests/activity/scenarioDataRate.test.js)|
|6.7|Data Store Node|V|V|沿用原範圍，回歸測試通過|[objectStore](../../tests/activity/objectStore.test.js)|
|6.8|Activity Parameter Node|V|V|沿用原範圍，回歸測試通過|[activityParameters](../../tests/activity/activityParameters.test.js)|
|6.9|Control flow|V|V|沿用原範圍，回歸測試通過|[semanticEditing](../../tests/activity/semanticEditing.test.js)|
|6.10|Object flow|V|V|具名稱的直接物件流與六種獨立屬性|[scenarioDataRate](../../tests/activity/scenarioDataRate.test.js)|
|6.11|Edge guard|V|V|[ready] 隨該次入邊重建，--edit|[semanticBranches](../../tests/activity/semanticBranches.test.js)|
|6.12|Edge name|V|V|delivery 匯入與再生|[semanticPersistence](../../tests/activity/semanticPersistence.test.js)|
|6.13|Edge constraint|V|V|{batch} 與 guard 並存，--edge-constraint|[edgeConstraint](../../tests/activity/edgeConstraint.test.js)|
|6.14|Notes and comments|V|V|沿用原範圍，回歸測試通過|[wrapperNotes](../../tests/activity/wrapperNotes.test.js)|
|7.1|Structured Activity Node|V|V|Check 區域可從原生和 Inspector 再生|[structuredActivity](../../tests/activity/structuredActivity.test.js)|
|7.2|Structured Loop Node|V|V|沿用原範圍，回歸測試通過|[structuredLoop](../../tests/activity/structuredLoop.test.js)|
|7.3|Conditional Node|L|L|--conditional 兩子句、排序、結果、重開、SVG|[conditional](../../tests/activity/conditional.test.js)|
|7.4|Expansion Region|V|V|--expansion 三模式與無綁定區域|[expansionCollections](../../tests/activity/expansionCollections.test.js)|
|7.5|Expansion Nodes|L|L|--expansion 新增成對邊界，--collections 驗現有集合|[phase3Contracts](../../tests/activity/phase3Contracts.test.js)|
|7.6|Ordinary lanes|V|V|沿用原範圍，回歸測試通過|[semanticPartitions](../../tests/activity/semanticPartitions.test.js)|
|7.7|Named groups|V|V|沿用原範圍，回歸測試通過|[semanticPartitions](../../tests/activity/semanticPartitions.test.js)|
|7.8|inlane|V|V|沿用原範圍，回歸測試通過|[semanticPartitions](../../tests/activity/semanticPartitions.test.js)|
|7.9|notinlane|V|V|沿用原範圍，回歸測試通過|[semanticPartitions](../../tests/activity/semanticPartitions.test.js)|
|7.10|Object-derived lanes|V|V|沿用原範圍，回歸測試通過|[semanticPartitions](../../tests/activity/semanticPartitions.test.js)|
|7.11|Multiple dimensions|V|V|情境 E、--lanes、--partition-demo|[semanticPartitions](../../tests/activity/semanticPartitions.test.js)|
|7.12|Nested partitions|V|V|保留巢狀成員與跨版面分組|[semanticPartitions](../../tests/activity/semanticPartitions.test.js)|
|7.13|«allocate» partition|V|V|沿用原範圍，回歸測試通過|[semanticPartitions](../../tests/activity/semanticPartitions.test.js)|
|8.1|Interruptible region|V|V|原生簡單 interrupt 產出 handlers 記錄|[semanticInterrupt](../../tests/activity/semanticInterrupt.test.js)|
|8.2|Event-triggered interrupt|L|L|--advanced 換出口後保留來源 triggerNodeId|[semanticNestedRegions](../../tests/activity/semanticNestedRegions.test.js)|
|8.3|Existing edge as interrupt|L|L|情境 A 兩個普通出口及 --advanced 既有 handler，均驗閃電|[semanticInterrupt](../../tests/activity/semanticInterrupt.test.js)|
|8.4|Region-level indicator|L|L|情境 B 與 phase4.test.js 的 condition ID|[semanticNestedRegions](../../tests/activity/semanticNestedRegions.test.js)|
|8.5|Noninterrupting accept|L|L|情境 B、--accept-event，普通接收維持原控制流|[semanticNestedRegions](../../tests/activity/semanticNestedRegions.test.js)|
|8.6|Exception handler|L|L|--phase3-extra 多 catch 交換 Pin、改分類與 Fresh|[semanticNestedRegions](../../tests/activity/semanticNestedRegions.test.js)|
|9.1|Structural feature actions|V|V|沿用原範圍，回歸測試通過|[structuralLinkActions](../../tests/activity/structuralLinkActions.test.js)|
|9.2|Link actions|V|V|沿用原範圍，回歸測試通過|[structuralLinkActions](../../tests/activity/structuralLinkActions.test.js)|
|9.3|Other specialized actions|L|L|八種 context 變體與 --special 建立、改綁、歷史、刪除|[phase3Control](../../tests/activity/phase3Control.test.js)|
|9.4|Edge weight|V|V|同一流保留 weight = 3|[edgeWeight](../../tests/activity/edgeWeight.test.js)|
|9.5|Selection behavior|V|V|First 與 Convert 共存，另跑 --selection|[semanticSelection](../../tests/activity/semanticSelection.test.js)|
|9.6|Transformation behavior|V|V|Order → Item，另跑 --transformation|[semanticTransformation](../../tests/activity/semanticTransformation.test.js)|
|9.7|Decision input behavior|V|V|沿用原範圍，回歸測試通過|[semanticDecisionInput](../../tests/activity/semanticDecisionInput.test.js)|
|9.8|Decision input flow|V|V|來源、同動作換 Pin 與目的重接防止角色遺失。--decision 顯式清除再指定、復原、兩版面 Fresh|[decisionInputFlow](../../tests/activity/decisionInputFlow.test.js) · [交易](../../tests/activity/decisionInputTransactions.test.js) · [GUI](phase6-evidence/decision-structured.png)|
|9.9|Streaming parameters and pins|V|V|沿用原範圍，回歸測試通過|[semanticFlowRates](../../tests/activity/semanticFlowRates.test.js)|
|9.10|Continuous rate|V|V|continuous 12 Hz，驗產圖、再生及 SVG|[scenarioDataRate](../../tests/activity/scenarioDataRate.test.js)|
|9.11|Discrete rate|V|V|discrete 12 Hz，另驗 dense 3 Hz|[scenarioDataRate](../../tests/activity/scenarioDataRate.test.js)|
|9.12|Probability|V|V|沿用原範圍，回歸測試通過|[edgeProbability](../../tests/activity/edgeProbability.test.js)|
