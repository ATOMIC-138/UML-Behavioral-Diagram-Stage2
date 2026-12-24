# GHIP 候選版本進度稽核

2026-12-24 · [候選交接](HANDOFF-data-partition-integration.md) · [共享矩陣及索引](GHIP-requirement-matrix.md)

依 TaskActivityDiagram--GHIP.docx 第 4–9 節逐列計數，分母 9 + 14 + 14 + 13 + 6 + 12 = 68。五個示範不重複加分。此表只評估 ghip/data-partition-integration-candidate 的明示驗收範圍。整合分支沒有收到本候選的變更。

|分類|列數|規則|
|---|---:|---|
|V · VERIFIED AND INTEGRATED IN CANDIDATE|51|有合入的實作、逐項測試或既有驗收及本輪回歸證據|
|L · READY WITH LIMITATIONS|2|7.3、7.5 本機路徑通過，巢狀範圍或正式資料交換未驗|
|P · PARTIALLY IMPLEMENTED|13|功能子集可用，仍缺必要對應或驗收|
|M · NOT IMPLEMENTED|2|5.6、9.8 沒有專用語意實作|
|VERIFIED ON INDEPENDENT BRANCH、BLOCKED、NOT YET VERIFIED|各 0|外部分支未合入者不提升候選評級，局部依賴列在末欄|

候選範圍已驗證 51/68（75%）。其餘 17 列不給部分分數。共享矩陣 872c4c8 的 50 個 V 加上已整合的 7.2 得到 51。依據程式、測試與交接更正原矩陣幾處說明錯位，沒有回寫共享檔案。每列「分類」是整列結論，其後六欄 V、P、M 指該面向有範圍內證據、只有部分證據、無專用路徑。即使各欄有測過的範例，也可能缺少其他必要案例。輸入指 accepted PA 及其模型或本機 AD 對照，沒有替 Parser 或 Library 宣告新契約。

逐列連結為專項或相鄰測試。P、M 列的相關測試不證明缺口已完成。其餘縮寫依共享矩陣證據索引，L 加數字為內建範例，B 為 [共用 Chrome](../../tests/browser/activity-semantic-integration.cjs) 和[跨工作階段測試](../../tests/browser/activity-semantic-persistence.cjs)，A6、NB、C6、D6、E6 為情境證據。GUI 沿用原驗收紀錄及本次執行的 Chrome 套件，並非 68 列均分別重新手測。

|來源|分支（ghip/ 下）|提交|
|---|---|---|
|R|integration-round2|872c4c8a51e95806567ce5016e6ca5ee9c0b7af6|
|S|structured-activity-nodes|9390cafe0b601ab276293c73fbbe28ecefdb7269|
|L2|structured-loop-node|0053e65fd8fbff07ddffa91552f648ee6c20c317|
|L3|conditional-node|5a175b36a9945631a0c37d9f46b260339b0574df|
|A|expansion-region-nodes|5e81c73f2f1900b16db5faec4c78b7f879519825|
|B|scenario-d-data-expansion|3f0c653984fa2120506da1b210a2984fd303c0e2|
|C|activity-partitions|398c0c9f43717b79b35071a7d721512d66786cb9|
|D|scenario-e-partitioned-activity|75d7a1c47ff95ed65991c56b6e56c7d099de76fc|
|I|data-partition-integration-candidate|7c2c5bea4bd5b69860e0fcb0b4421c73c8ca77dc|

所有列均在 I 評估，來源欄指可追溯的版本或缺口基準。4.9（ghip/c-action-parameters 6cd37b7）、6.13（ghip/c-edge-constraint 06fac6c）另有獨立交付，候選未納入。

## 第 10 節示範

|情境|本次 Chrome 驗收|尚待確認|
|---|---|---|
|[A 兩出口單一中斷](../../tests/browser/activity-scenario-a.cjs)|通過，重複使用、指定出口、改綁與重建|正式 IUT 及觸發條件|
|[B 巢狀區域](../../tests/browser/activity-scenario-b.cjs)|通過，範圍、例外、折疊與重開|外組事件、例外型別|
|[C 分支與匯合](../../tests/browser/activity-scenario-c.cjs)|通過，Guard、JoinSpec、兩種終止及重建|任意混合控制圖|
|[D 資料與擴展](HANDOFF-scenario-d-data-expansion.md)|通過，兩路共用緩衝、改名、模式、限制及離散速率|正式集合 ID|
|[E 分區與配置](HANDOFF-scenario-e-partitioned-activity.md)|通過，兩維、排除、父層及 R1 配置重建|任意外部配置對照|

## 4 Actions

|ID|需求|分類|語意|輸入|繪製|GUI|儲存|Fresh|測試與既有證據|來源|實作範圍與限制|依賴或後續|
|---|---|---|---|---|---|---|---|---|---|---|---|---|
|4.1|Ordinary action|V|V|V|V|V|V|V|[semanticFoundation](../../tests/activity/semanticFoundation.test.js) · P,B|R|限普通互動，未涵蓋事件。|加入正式 IUT 對照回歸。|
|4.2|Call Behavior Action|P|P|V|V|P|P|P|[semanticFlowRates](../../tests/activity/semanticFlowRates.test.js) · B,E,L23|R|Call 可保留參照及部分參數、Streaming，完整實參對應待測。|共用 behavior 形式與實際參數契約|
|4.3|Process reference|P|P|P|V|P|P|P|[semanticFoundation](../../tests/activity/semanticFoundation.test.js) · E,L22|R|可保留 processId，未整合 GUI 導航與重綁。|接上 Process Library 選擇器。|
|4.4|Send Signal Action|V|V|V|V|V|V|V|[semanticActions](../../tests/activity/semanticActions.test.js) · B2,L23,BC|R|Signal Reference、Payload、Target 及 Pin ID；改名保留 Object Flow 與速率。|交叉驗證外部訊號庫。|
|4.5|Accept Event Action|V|V|V|V|V|V|V|[acceptEvent](../../tests/activity/acceptEvent.test.js) · NB,B2,L23,BC|R|按使用位置保存事件與輸出 Pin，區分區域 Handler。|舊圖缺少 Handler 資訊時需來源對照。|
|4.6|Accept Time Event Action|V|V|V|V|V|V|V|[semanticActions](../../tests/activity/semanticActions.test.js) · B2,L23,BC|R|沙漏保留獨立時間運算式與相對、絕對模式。|維持舊 after／at 標籤相容。|
|4.7|Raise Exception Action|V|V|V|V|V|V|V|[semanticActions](../../tests/activity/semanticActions.test.js) · B2,L26,BC|R|型別與 Value Pin 同次改綁，保留 Handler。|持續回歸巢狀處理範圍。|
|4.8|Operation call|P|M|P|P|P|P|M|[semanticIntegration](../../tests/activity/semanticIntegration.test.js) · L23（一般呼叫）|R|共用操作資訊尚未成為 AD operation reference。|operation ID、signature、target|
|4.9|Action labels and parameters|P|P|P|P|V|P|P|[semanticGuiEditing](../../tests/activity/semanticGuiEditing.test.js) · B,P|R|保留共用標籤、局部覆寫。獨立 6cd37b7 未納入。|連接參數至共用 Inspector。|

## 5 Control flow

|ID|需求|分類|語意|輸入|繪製|GUI|儲存|Fresh|測試與既有證據|來源|實作範圍與限制|依賴或後續|
|---|---|---|---|---|---|---|---|---|---|---|---|---|
|5.1|Initial node|P|V|V|V|V|V|V|[semanticIntegration](../../tests/activity/semanticIntegration.test.js) · E,B,H|R|基本入口及子活動成員可保留，未驗證嵌套入口完整生成。|加入多層入口 fresh 驗收。|
|5.2|Flow final|V|V|V|V|V|V|V|[semanticBranches](../../tests/activity/semanticBranches.test.js) · C6,E,P,C|R|三路選擇與平行分支的局部終止皆無出邊。|補迴圈混合情境。|
|5.3|Activity final|V|V|V|V|V|V|V|[semanticBranches](../../tests/activity/semanticBranches.test.js) · E,P,C,L28|R|已驗證兩種 final 的差異和既有 activityFinal 屬性。|補上嵌套控制流生成。|
|5.4|Continuation|V|V|V|V|V|V|V|[continuationBinding](../../tests/activity/continuationBinding.test.js) · [驗收](HANDOFF-continuation-binding.md)|R|保留 C、© 的延續目標及可見接點。|見整合驗收。|
|5.5|Strict sequence|V|V|V|V|V|V|V|[strictSequence](../../tests/activity/strictSequence.test.js) · [驗收](HANDOFF-strict-sequence.md)|R|支援點、strict、>>、裸動作及複合操作數。|見整合驗收。|
|5.6|Weak sequence|M|M|M|P|M|M|M|無專用測試 · —|R|共用符號不足以表示弱序依賴。|Parser 提供 seq 操作數相依|
|5.7|Decision|V|V|V|V|V|V|V|[decisionBypass](../../tests/activity/decisionBypass.test.js) · [驗收](HANDOFF-decision-bypass.md)|R|保留多路 Guard、旁路與目標編輯。|見整合驗收。|
|5.8|Merge|V|V|V|V|V|V|V|[semanticBranches](../../tests/activity/semanticBranches.test.js) · C6,L6|R|Decision 目標互換後，只有延續路徑進入 Merge，與 Join 分離。|補迴圈混合範例。|
|5.9|Parallel branches|V|V|V|V|V|V|V|[parallelBranches](../../tests/activity/parallelBranches.test.js) · [驗收](HANDOFF-parallel-branches.md)|R|平行分支重排保持成員與同步。|見整合驗收。|
|5.10|Explicit fork|V|V|V|V|V|V|V|[explicitFork](../../tests/activity/explicitFork.test.js) · [驗收](HANDOFF-explicit-fork.md)|R|明示 fork 的目標與分支 ID 可追蹤。|見整合驗收。|
|5.11|Explicit join|V|V|V|V|V|V|V|[semanticBranches](../../tests/activity/semanticBranches.test.js) · C6,L8,L9|R|兩條具名入邊及 Join ID 在重開、重排後一致。|補跨 PA 修訂對照。|
|5.12|Join specification|V|V|V|V|V|V|V|[semanticBranches](../../tests/activity/semanticBranches.test.js) · C6,C,L9|R|joinSpec 修改、復原、重做、具名入邊、SVG 及雙投影通過。|補更長條件的排版測試。|
|5.13|Combined join / fork|V|V|V|V|V|V|V|[combinedJoinFork](../../tests/activity/combinedJoinFork.test.js) · [驗收](HANDOFF-combined-join-fork.md)|R|同一橫條保存 Join、Fork 與入出邊身分。|見整合驗收。|
|5.14|Loop control flow|V|V|V|V|V|V|V|[loopControl](../../tests/activity/loopControl.test.js) · [驗收](HANDOFF-loop-control.md)|R|回邊、出口、條件與上下限作為一組編輯。|見整合驗收。|

## 6 Data

|ID|需求|分類|語意|輸入|繪製|GUI|儲存|Fresh|測試與既有證據|來源|實作範圍與限制|依賴或後續|
|---|---|---|---|---|---|---|---|---|---|---|---|---|
|6.1|Input pins|V|V|V|V|V|V|V|[semanticGuiEditing](../../tests/activity/semanticGuiEditing.test.js) · B,P|R|已驗證輸入 pin 改名及端點。批次改名視為替換。|補同名 pin 的 ID 選單。|
|6.2|Output pins|V|V|V|V|V|V|V|[semanticGuiEditing](../../tests/activity/semanticGuiEditing.test.js) · B,P|R|已驗證指定輸出及未使用輸出。|補大量輸出時的標籤碰撞測試。|
|6.3|Typed pins and labels|V|V|V|V|V|V|V|[semanticGuiEditing](../../tests/activity/semanticGuiEditing.test.js) · B,P,G|R|直接連線、型別、方向、side 與 ID 已測。|擴充多側 pin 的幾何測試。|
|6.4|Object node|V|V|V|V|V|V|V|[objectStore](../../tests/activity/objectStore.test.js) · O6,L19,L20|R|具型別物件 n2 同時連接 e4、e3，編輯重建後 ID 與 Pin 不變。|補混合控制流案例。|
|6.5|Object state|V|V|V|V|V|V|V|[objectStore](../../tests/activity/objectStore.test.js) · O6,L19,L20|R|逐欄編輯名稱、型別、狀態，兩種 SVG 均保留獨立狀態行。|外部型別相容性另驗。|
|6.6|Central Buffer Node|V|V|V|V|V|V|V|[scenarioDataRate](../../tests/activity/scenarioDataRate.test.js) · D6,L21|B、R|兩個具名輸出 ID 共用 queue，Chrome 也另建 Buffer 並實接兩條流。|擴充更多來源的佈線測試。|
|6.7|Data Store Node|V|V|V|V|V|V|V|[objectStore](../../tests/activity/objectStore.test.js) · O6,D6,L21|R|n4 改名、改型別及狀態後保留 «datastore»、e2、e1 及端點。|補混合區域案例。|
|6.8|Activity Parameter Node|V|V|V|V|V|V|V|[activityParameters](../../tests/activity/activityParameters.test.js) · [驗收](julie-handoff.md)|R|本機 v1 參數宣告，ID、方向、型別、重綁與 Streaming。|正式宣告交換|
|6.9|Control flow|V|V|V|V|V|V|V|[semanticEditing](../../tests/activity/semanticEditing.test.js) · B,P,E|R|已驗證控制流重接、方向與物件流分離。|延伸至區域端點。|
|6.10|Object flow|V|V|V|V|V|V|V|[scenarioDataRate](../../tests/activity/scenarioDataRate.test.js) · D6,B,P|B、R|支援直接 pin、物件中繼與邊界 ID，改接與刪除不改控制流。|擴充其他 legacy 複合圖。|
|6.11|Edge guard|V|V|V|V|V|V|V|[semanticBranches](../../tests/activity/semanticBranches.test.js) · C6,B,P,C|R|三路含 else 與名稱分開保存，拒絕重複 else。|補跨圖條件 ID 對照。|
|6.12|Edge name|V|V|V|V|V|V|V|[semanticPersistence](../../tests/activity/semanticPersistence.test.js) · B,P|R|普通命名邊可編輯並重建，未擴充 parser。|接入上游命名邊資料。|
|6.13|Edge constraint|P|V|V|V|V|V|V|[semanticData](../../tests/activity/semanticData.test.js) · D6,B,P,L5|R|限制、名稱及 Guard 分離。獨立 06fac6c 的界限修改未納入。|補同一迴圈邊的混合標註驗收。|
|6.14|Notes and comments|V|V|V|V|V|V|V|[wrapperNotes](../../tests/activity/wrapperNotes.test.js) · [註解驗收](notes/README.md),L30|R|共用轉換的 pre、post 與手動附著、獨立註解可一起重開專案及重建。|延伸至含區域或 pseudostate 的轉換。|

## 7 Regions and partitions

|ID|需求|分類|語意|輸入|繪製|GUI|儲存|Fresh|測試與既有證據|來源|實作範圍與限制|依賴或後續|
|---|---|---|---|---|---|---|---|---|---|---|---|---|
|7.1|Structured Activity Node|V|V|V|V|V|V|V|[structuredActivity](../../tests/activity/structuredActivity.test.js) · [7.1 驗收](HANDOFF-structured-activity.md)|S|本機資料綁定可保存巢狀成員、邊界 Pin 與內外連線，兩種排版重建通過。|跨組交換格式尚待確認。|
|7.2|Structured Loop Node|V|V|V|V|V|V|V|[structuredLoop](../../tests/activity/structuredLoop.test.js) · Chrome --loop|L2|Setup、Test、Body、測試位置、變數及 Pin 保存。未驗 Loop 包 Loop。|本機 AD 綁定|
|7.3|Conditional Node|L|V|V|V|V|V|V|[conditional](../../tests/activity/conditional.test.js) · Chrome --conditional|L3|已驗 AD 子句、布林 Decider、結果及結構父層，未驗巢狀 GUI。|共享 clause、usage 及結果對應|
|7.4|Expansion Region|V|V|V|V|V|V|V|[expansionCollections](../../tests/activity/expansionCollections.test.js) · D6|A|頂層三模式、ref、單一本體、結構外包，未驗 expansion 包 expansion。|巢狀 PA 映射待驗|
|7.5|Expansion Nodes|L|V|V|V|V|V|V|[expansionBindings](../../tests/activity/expansionBindings.test.js) · --collections、--data-demo|A|同方向多集合、顯式物件流與 Pin ID，集合名稱在同區同方向需唯一。|集合與元素型別 ID 映射|
|7.6|Ordinary lanes|V|V|V|V|V|V|V|[semanticPartitions](../../tests/activity/semanticPartitions.test.js) · E6|C、D|依 ID 重排及調寬，成員與流程不變。|補區域混合圖|
|7.7|Named groups|V|V|V|V|V|V|V|[semanticPartitions](../../tests/activity/semanticPartitions.test.js) · E6|C、D|保留群組身分與輸入清單順序，按父層跨欄顯示。|補大量群組壓力測試|
|7.8|inlane|V|V|V|V|V|V|V|[semanticPartitions](../../tests/activity/semanticPartitions.test.js) · E6|C、D|支援多重指定，主格顯示節點，其他同軸成員見 Inspector。|增加同軸多重標記|
|7.9|notinlane|V|V|V|V|V|V|V|[semanticPartitions](../../tests/activity/semanticPartitions.test.js) · E6|C、D|不可見排除仍保存，矛盾指派會回退。|串接正式限制來源|
|7.10|Object-derived lanes|V|V|V|V|V|V|V|[semanticPartitions](../../tests/activity/semanticPartitions.test.js) · E6|C、D|Station 的 receiverRoleId 與零件 ID 對應，純文字來源無結構保證。|驗證外部物件資料|
|7.11|Multiple dimensions|V|V|V|V|V|V|V|[semanticPartitions](../../tests/activity/semanticPartitions.test.js) · E6|C、D|一或兩軸獨立調整，橫列與直欄交叉定位。|評估三軸投影|
|7.12|Nested partitions|V|V|V|V|V|V|V|[semanticPartitions](../../tests/activity/semanticPartitions.test.js) · E6|C、D|新增父子導覽、成員與順序驗證，拒絕循環。|補深層混合圖|
|7.13|«allocate» partition|V|V|V|V|V|V|V|[semanticPartitions](../../tests/activity/semanticPartitions.test.js) · E6|C、D|Station 真實零件可更名、改派及移除，初始配置來自本機對照。|接正式配置關聯|

## 8 Interrupts and exceptions

|ID|需求|分類|語意|輸入|繪製|GUI|儲存|Fresh|測試與既有證據|來源|實作範圍與限制|依賴或後續|
|---|---|---|---|---|---|---|---|---|---|---|---|---|
|8.1|Interruptible region|P|P|P|V|P|V|V|[semanticInterrupt](../../tests/activity/semanticInterrupt.test.js) · A6,L25|R|已保存區域 ID、節點集合與區外處理節點，測試涵蓋兩次使用。|核對正式輸入與複雜排版的區域範圍。|
|8.2|Event-triggered interrupt|P|P|P|V|P|P|P|[semanticInterrupt](../../tests/activity/semanticInterrupt.test.js) · A6,A,L25|R|已綁定本機使用位置、區域、出口及處理節點。PA 的 accept 仍由舊流程建立。|串接正式事件紀錄及重用 accept。|
|8.3|Existing edge as interrupt|P|P|V|V|V|V|V|[semanticInterrupt](../../tests/activity/semanticInterrupt.test.js) · A6,A|R|GUI 重用既有控制流，兩條出口切換後 ID、端點與數量不變。觸發來源使用本機 usageId。|以正式 IUT 對照第二次使用及來源版本。|
|8.4|Region-level indicator|P|P|V|V|V|V|V|[semanticNestedRegions](../../tests/activity/semanticNestedRegions.test.js) · NB|R|指定本機條件後，閃電位於區域端點，無內部來源節點。|核對正式 Condition ID 及重複事件。|
|8.5|Noninterrupting accept|P|P|V|V|P|V|V|[semanticNestedRegions](../../tests/activity/semanticNestedRegions.test.js) · NB,B2,L24|R|普通接收保留 scope、控制流及處理端點。|補 GUI 重綁及正式事件對照。|
|8.6|Exception handler|P|P|V|V|P|V|V|[semanticNestedRegions](../../tests/activity/semanticNestedRegions.test.js) · NB,B2,L26,L27|R|已保存受保護區域、例外邊與具型別的輸入 Pin。|確認共用型別 ID 與作用範圍編輯。|

## 9 Specialized actions and flow properties

|ID|需求|分類|語意|輸入|繪製|GUI|儲存|Fresh|測試與既有證據|來源|實作範圍與限制|依賴或後續|
|---|---|---|---|---|---|---|---|---|---|---|---|---|
|9.1|Structural feature actions|V|V|V|V|V|V|V|[structuralLinkActions](../../tests/activity/structuralLinkActions.test.js) · A9|R|保留結構特徵參照與 Pin ID。Read 綁定輸出 Pin，Write／Add／Remove 綁定值輸入 Pin，Clear 綁定物件輸入 Pin。|—|
|9.2|Link actions|V|V|V|V|V|V|V|[structuralLinkActions](../../tests/activity/structuralLinkActions.test.js) · A9|R|適用雙端關聯。Create／Destroy 綁定兩個輸入端，Read 綁定一個輸入端與一個結果端，Clear 綁定關聯與物件輸入 Pin。|—|
|9.3|Other specialized actions|P|M|P|P|P|P|M|[semanticActions](../../tests/activity/semanticActions.test.js) · L23（部分動作）|R|現有 action 種類未涵蓋物件、變數與值。|Library 提供 kind 及 typed pins|
|9.4|Edge weight|V|V|V|V|V|V|V|[edgeWeight](../../tests/activity/edgeWeight.test.js) · [權重驗收](edge-weight/README.md)|R、I|控制流與物件流獨立保存 weight，產生標註並保留條件、限制與端點。|已驗證同一條邊的權重、機率與速率。|
|9.5|Selection behavior|V|V|V|V|V|V|V|[semanticSelection](../../tests/activity/semanticSelection.test.js) · [驗收](selection-behavior.md)|R、I|物件與物件流使用本機 ID、reference，Inspector、畫布、SVG 分開顯示。|外部行為目錄|
|9.6|Transformation behavior|V|V|V|V|V|V|V|[semanticTransformation](../../tests/activity/semanticTransformation.test.js) · [第二輪](integration-round2.md)|R、I|保留轉換參照與型別，驗證與 Selection、Weight、Probability、Rate 和 Streaming 共存。|外部行為／型別 ID|
|9.7|Decision input behavior|V|V|V|V|V|V|V|[semanticDecisionInput](../../tests/activity/semanticDecisionInput.test.js) · [第二輪](integration-round2.md)|R|運算式或參照屬於 Decision 節點，Guard 由既有出邊管理。驗證平行成員重排後的重建。|—|
|9.8|Decision input flow|M|M|M|M|M|M|M|無專用測試 · —|R|缺專用輸入流角色。|重接時保留 decision input edge ID。|
|9.9|Streaming parameters and pins|V|V|V|V|V|V|V|[semanticFlowRates](../../tests/activity/semanticFlowRates.test.js) · [驗收](streaming-parameters/README.md)|R|活動邊界參數、Call 參數與 Pin 可分別編輯、顯示與重建。|跨組格式待確認。|
|9.10|Continuous rate|V|V|V|V|V|V|V|[scenarioDataRate](../../tests/activity/scenarioDataRate.test.js) · BC|B、R|Action、Call Pin 與物件流保留 continuous、值及單位。|活動參數另驗速率。|
|9.11|Discrete rate|V|V|V|V|V|V|V|[scenarioDataRate](../../tests/activity/scenarioDataRate.test.js) · BC|B、R|Action、Call Pin 與物件流，discrete 與 Streaming 分開保存。|活動參數另驗速率。|
|9.12|Probability|V|V|V|V|V|V|V|[edgeProbability](../../tests/activity/edgeProbability.test.js) · [驗收](../../tests/activity/edgeProbability.test.js)|R|保留 0 至 1 的機率及分支，與 Guard、Weight 分開。|跨組機率來源|
