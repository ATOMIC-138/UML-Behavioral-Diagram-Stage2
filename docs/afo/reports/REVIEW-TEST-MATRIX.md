# AFO Review • 可重現驗收矩陣

## Common Generator

[測試腳本](../../../scripts/review-afo.mjs) 在指定 checkout 的 Vite SSR 載入 source、processDocument、convertDiagram。只傳入 rs-order-conversion.smd.json 的 meta 資料及替換後 PA。#15、17 加入 definitions.Prepare = {kind: 'SD', source: 'i1 . C'}。每列先 checkProcessDocument，後 generateProcessDiagram，即使 checker 拒絕也呼叫 generator。無 saved geometry。

[H 中午近似](../../../fixtures/afo/review/history.json) • [L 官方基準](../../../fixtures/afo/review/latest.json) • [F 修正後](../../../fixtures/afo/review/after.json)。檔案陣列索引為列號減一，含精確 PA、compatible、diagnostics、error 或完整 model。H/L 的 JSON 相同，不能據此推斷其他功能也相同。B 表示 built，F 表示 checker 接受但 generator 失敗，R 表示拒絕。C 欄在三版結果一致。P 為舊 converter 的 Revised process algebra check passed / preview converter does not support this syntax yet。U 為 SEMANTIC_UNDEFINED_REFERENCE。

|#|PA|C|H|L|F|語意檢查／失敗診斷|程式位置|
|---|---|---|---|---|---|---|---|
|1|i1|Y|B|B|B|OrderService → Billing，單訊息|S100|
|2|i1 >> i2 >> i3|Y|B|B|B|strict 三個 operand，依序 i1 i2 i3|S135|
|3|i1 . i2 . C|Y|B|B|B|strict 兩個訊息，C 無額外箭頭|S135|
|4|i1 alt[g1,g2] i2|Y|B|B|B|兩支 guard 分別為 g1、g2|S152|
|5|i1 alt[g1,g2] i2 alt[g3] i3|Y|F|F|B|P → alt 三支，g1 g2 g3|C79、T17|
|6|i1 seq (i2 par i3)|Y|F|F|B|P → seq 第二支指向 par，內有 i2、i3|C79、T17|
|7|(loop(2,4)[ok]: i1 . C)|Y|F|F|B|P → loopBounds 2..4，guard ok|C79、T17|
|8|(opt[ok]: i1 . C)|Y|F|F|B|P → opt 單支 i1，guard ok|C79、T17|
|9|(ignore[i1]: i2 . C)|Y|F|F|B|P → interactions=[i1]，唯一訊息 i2|C79、T17|
|10|(["Check"]: i1 . C)|Y|B|B|B|strict headerNote Check，i1|S149|
|11|([expansion[parallel]]: i1 . C)|N|R|R|R|第 3 欄 expansion 不適用 SD|C49|
|12|([interrupt[i2:i3 . C]]: i1 . C)|N|R|R|R|第 3 欄 interrupt 不適用 SD|C49|
|13|entry(i1 >> i2 : i3 . C)|N|R|R|R|第 1 欄 state entry|C49|
|14|pseudo(deepH:i1 . C)|N|R|R|R|第 1 欄 pseudo|C49|
|15|ref Prepare|Y|F|F|B|U → root ref，子定義含 i1|C75、S19|
|16|i1 alt i2 >> i3|N|R|R|R|第 11 欄 Mixed chain operators require parentheses|C49|
|17 補測|(ref Prepare) alt (i2 . C)|Y|F|F|B|U → operand 0 的 ref 成員與子圖重開仍在|S113、T28|

S = src/conversion/sequenceDocument.ts，C = src/conversion/convertDiagram.ts，T = tests/afo/integration/commonReview.test.js。行號以修正版為準。H/L 原本拒絕 ref 的位置為 S117。T35 另用 officialLibrary.js 提供三個 site、四種時間記錄、兩個 gate、ordering 和 coregion，兩次從相同 context 獨立生成再重開，另測無效端點拒絕。T55 驗證只回寫第三個 guard，混入其他訊息修改則拒絕回寫。

## 六案例

|案例|本輪已測|未涵蓋|
|---|---|---|
|1 定序|T17、tests/sequence/afoProcess.test.js、group-a/sequencing/orderedBands.test.js，含 strict、點、>>|逐一手動畫等價圖 PENDING|
|2 分支|T17、T55、afo-modal-contract.mjs，含省略 guard 與獨立修改|任意巢狀 PA 回寫 PENDING|
|3 重複引用|group-f/hierarchy/uses.test.js 與 Group F 正式 Edge Case 3，獨立使用與 binding；另有 #17|任意跨庫重新綁定 PENDING|
|4 穩定事件|integration/crossGroup.test.js、libraryProjection.test.js 前插 site，T35 核對端點|完整拖拉重接後更新所有來源 PENDING|
|5 同外觀 async|tests/sequence/asyncKinds.test.js、tests/browser/afo-a.cjs，屬性、重開、SVG|所有 IUT 呼叫變體 PENDING|
|6 密集圖|integration/crossGroup.test.js 與 crossGroup.cjs，F3、O2、coregion、重開與匯出|所有展開及重排組合的遮擋檢查 PENDING|

## 45 列

下列索引對應本輪通過的 suite，標記代表執行範圍。沒有將 suite 成功推算為每列所有操作通過。G/E/R 分別是從 PA 生成、直接編輯、重開再生。部分表示有相關自動化覆蓋、完整逐列 UI 對照仍 PENDING。舊證據另見 AFO-Final-Acceptance.md。

- A = tests/sequence/groupAAcceptance、objectType、asyncKinds、replyUsage、coregion。P = tests/sequence/afoProcess、afoExistingContract、tests/afo/integration/baseline、commonReview。F1/F2/F3 = tests/afo/group-f 下 interaction、hierarchy、occurrences。O1/O2/O3 = tests/afo/group-o 下 ordering、timing、annotations。X = tests/afo/integration/crossGroup、libraryProjection。
- Edge A/F/O/X 分別對應 group-a、group-f、group-o、crossGroup 的 PNG 和 SVG。IUT、Inline 見 officialLibrary.png、inline.png。圖檔位於 fixtures/afo/review。Edge 欄只標示相關場景，不表示完整 CRUD。

|列|Inventory|本輪測試|Edge 場景|G/E/R 全流程|
|---|---|---|---|---|
|1|Participant lifeline|A|PENDING|部分|
|2|Actor / boundary / control / entity / database|A|PENDING|部分|
|3|object : Type|A|PENDING|部分|
|4|Synchronous call|A|PENDING|部分|
|5|Asynchronous call|A|A|部分|
|6|Asynchronous signal|A|A|部分|
|7|Reply / return|A|PENDING|部分|
|8|Self-message|A|PENDING|部分|
|9|Create / destroy|A|PENDING|部分|
|10|Found / lost|A|PENDING|部分|
|11|alt|P|PENDING|部分|
|12|opt|P|PENDING|部分|
|13|par|P|PENDING|部分|
|14|loop|P|PENDING|部分|
|15|Loop bounds|P|PENDING|部分|
|16|break|P|PENDING|部分|
|17|critical|P|PENDING|部分|
|18|strict|P|PENDING|部分|
|19|seq|P|PENDING|部分|
|20|neg / assert|P|PENDING|部分|
|21|ignore / consider|P|PENDING|部分|
|22|Guards / dividers / nesting|P|PENDING|部分|
|23|Coregion|A X|A|部分|
|24|sd Name Frame|F1 X|F|部分|
|25|Formal Parameters|F1 X|F|部分|
|26|Message Labels / Guards|F1 X|F|部分|
|27|Signatures / Arguments / Results|F1 X|F|部分|
|28|Interaction Use|F2 P|F|部分|
|29|Reference Inside Operand|F2 P|F|部分|
|30|Mappings / Arguments / Returns|F2 P|F|部分|
|31|Expand / Collapse / Navigate|F2 P|F|部分|
|32|Send / Receive Occurrences|F3 X|X|部分|
|33|Activation Bars|F3 X|F|部分|
|34|Nested / Overlapping Activations|F3 X|F|部分|
|35|Execution Start / Finish|F3 X|F|部分|
|36|GeneralOrdering|O1 X|PENDING|部分|
|37|StateInvariant|O3 X|X|部分|
|38|Continuation|O3 X|PENDING|部分|
|39|Formal / Actual Gates|O1 X|O|部分|
|40|Time Observation|O2 X|O|部分|
|41|Time Constraint|O2 X|O|部分|
|42|Duration Observation|O2 X|O|部分|
|43|Duration Constraint|O2 X|O|部分|
|44|General Constraints|O3 X|X|部分|
|45|Explanatory Notes|O3 X|X|部分|
