# Phase 6　限制、跨組重現與 68 項稽核

## GHIP 本地範圍

評審的十個 AD 正例沒有已知未通過項目。下列邊界仍需獨立驗收。

- 30 組內建有效樣本每種佈局仍有 5 組 legacy。可保存版面，不能承諾只靠語意再生。例如沒有額外對應的多例外樣本與包住迴圈的中斷。`semanticIntegration.ts` 的 generateActivityProjection 遇到部分混合結構會拒絕或沿用相容路徑。`handlers`、`partitions` 與 `data` 尚非任意組合。沒有把全部 60 個版面算成 Fresh 通過。
- 無綁定 expansion 的範圍為簡單 action 或 ref 主體。明示 collection 仍需足夠且無歧義的具型別 Pin。沒有宣稱可從名稱推導集合基數。動作面板用既有 typed Pin，八種都驗證匯入與重建，GUI 逐步驗了 createObject → readVariable，未遍歷所有種類與所有操作的笛卡兒積。
- 同名跨作用域不自行推測。改名後資料庫內的呼叫依 ID 重新載入，已開的舊呼叫端若與權威來源衝突會停止並要求重新載入。無跨未開啟編輯器的全域 Undo。Fresh 無法補救原先只有版面的舊檔。未做全語法的 trace 等價證明、全像素或所有混合場景比較。

## 需共同處理的案例

|負責組及重現|入口|預期、目前結果及需協助事項|
|---|---|---|
|R，`i1 seq (i2 par i3)`|src/conversion/processCompatibility.ts、checkProcessDocument|依題目僅在 AD 接受時才套用弱序。現行僅 SD 接受。若規則變更，需提供 occurrence 相依對及方向，AD 才可新增呈現|
|C 與結構資料團隊，examples/group-c-libraries/LibraryExample.json 中的操作和行為，見 tests/activity/phase4.test.js、phase5.test.js|src/activity/libraryBindings.ts 的 libraryContext、checkLibraryGraph，src/shared/libraries/interaction.ts 的 linkedDefinition|目前已有 ID、owner、角色、typed Pin 與使用位置。4.2、4.8 仍需正式引數 ID、方向、多載規則。9.3 需變數目錄、種類與型別約束。請提供實際產出及錯誤對照，不能靠同名匹配|
|C 與結構資料團隊，tests/activity/conditionalSample.cjs、expansionBindings.test.js、phase4.test.js|semanticConditional.ts、semanticData.ts 的 expandBody、libraryBindings.ts|7.3 可保存 clause 與 conditionId，缺跨組 test、body、decider、結果對照。7.5 可驗 feature.typeId，缺正式集合、元素及 multiplicity 契約|
|C 與事件資料提供端，`([interrupt[i2:i3 . C]]: i1 . C)`、tests/browser/activity-phase3.cjs 的 Error / Timeout 雙 catch|src/activity/semanticIntegration.ts 的 handlerGraph、libraryBindings.ts 的 bindLibrary|8.2–8.6 本地可驗事件、條件、保護範圍、出口及分類器 ID。仍需生產端提供 event/site → scope → exit、非中斷旗標、條件作用域與 exception 繼承規則|
|A/F/O，`Prepare = i1 . C` 換行 `System = ((ref Prepare) alt (i2 . C))`|src/conversion/sequenceDocument.ts 的 visit，tests/integration/dSequence.test.ts|應保留 operand 內的 ref 與順序。目前明確拒絕，SD 需擴充只記 message IDs 的成員模型。其他 GeneralOrdering、gate 與時間註記未另驗|
|D/E，`System = ref Shared >> ref Shared >> C` 與 tests/browser/task-de-records.mjs 第 84 行的 smdRecords|src/ui/StateMachineWorkspace.tsx 的 openNamedReference，src/conversion/smdDefinitions.ts 的 openSmdDefinition|預期子視窗出現 state:inner。限定 Inspector 後前兩流程通過，兩次使用獨立，但仍等不到該節點。請查 definition context 與子視窗載入，後續斷言未執行|
|J/K，兩份 SD 定義 A、B 與 `ref A >> ref B`，目標 IOD|src/ui/ProcessInspector.tsx 的 generate 及按鈕條件|目前停用 preview。須由 IOD 組提供自動建圖、目標與引數、進入及返回。僅查入口，未實測不存在的產生器|

這些限制反映已檢查的介面與覆蓋範圍，不表示其他組完全沒有相關實作。共用庫已有寫入途徑。Named Views 本次無需更改。

## 第 4–9 節逐項表

依[原稽核](PHASE5-requirement-audit.md)的題目編號、範圍及原始測試索引重查。V 為已整合且有範圍內證據，L 為可用但有上表限制，B 為條件未啟用。前後均為 **57 V、10 L、1 B**。本輪新增的本機能力未讓跨組限制自動升級。表中測試連結為原驗收入口，本輪追加項目另見 [Phase 6 測試](../../tests/activity/phase6.test.js)、[瀏覽器測試](../../tests/browser/activity-phase6.cjs)與[回歸報告](PHASE6-regression-report.md)。V 不代表此輪對每個細項另開獨立瀏覽器逐一執行。

|ID|項目|Phase 5|Phase 6|重查範圍|既有依據|
|---|---|---|---|---|---|
|4.1|Ordinary action|V|V|局部改名與手動路徑分離，--edit|[semanticFoundation](../../tests/activity/semanticFoundation.test.js)|
|4.2|Call Behavior Action|L|L|同程序兩次呼叫的獨立 argument、result 與 typed Pin|[phase3Contracts](../../tests/activity/phase3Contracts.test.js)|
|4.3|Process reference|V|V|同組方程、context、空白專案、重複呼叫及更新後導覽，--advanced|[phase3Contracts](../../tests/activity/phase3Contracts.test.js)|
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
|9.8|Decision input flow|V|V|沿用原範圍，回歸測試通過|[phase3Control](../../tests/activity/phase3Control.test.js)|
|9.9|Streaming parameters and pins|V|V|沿用原範圍，回歸測試通過|[semanticFlowRates](../../tests/activity/semanticFlowRates.test.js)|
|9.10|Continuous rate|V|V|continuous 12 Hz，驗產圖、再生及 SVG|[scenarioDataRate](../../tests/activity/scenarioDataRate.test.js)|
|9.11|Discrete rate|V|V|discrete 12 Hz，另驗 dense 3 Hz|[scenarioDataRate](../../tests/activity/scenarioDataRate.test.js)|
|9.12|Probability|V|V|沿用原範圍，回歸測試通過|[edgeProbability](../../tests/activity/edgeProbability.test.js)|
