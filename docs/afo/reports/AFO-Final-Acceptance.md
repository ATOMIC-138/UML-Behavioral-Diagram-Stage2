# AFO 最終整合交付候選 — 2026-12-24

## 組內來源與歷史
- Foundation: `edd4b701685170bb66b36834e399d19cd9af50f9`
- A: `50b61902f966fdc08c5b0183ea0f7582017f2834`（A1–A3 接手，非三人各自提交）
- F: `b6286b9fcd6e176934994f43ff0b9f489cca8b19`
- O: `9c35729ace746a4b83fef3b80df8ee6e735ab628`
- 教師 upstream main: `6813f9f3bedee2b65034d8769270124ba0afefc4`（唯讀取得，以 merge 保留歷史）
- AFO 基礎聯驗: `b3f735343d2c276e378a048160540bf214fe4b71`
- 本次在獨立分支 `integrate/afo-final`，不改個人、組內、main 或 Revert PR #2。正式提交目標是共同 repo 的 `integration/afo-sd`，由有權限者正常 fast-forward；不使用 force push。

## 最終程式與驗收
- 整合教師 Group C Process/Interaction/Condition/Structure Library 及 Named Views，解決四個共用檔案衝突。合併後未修改依賴鎖檔、測試門檻及原有測試預期。
- 原生 Pretty SD 接受 `model.processId` 與符合官方 Group C 格式的 `model.library`；或使用工作區已匯入的 Library。Process record `context.participants` 提供明確相關模型（不得捏造生命線）；工具列可從這些 Process record 直接生成。
- 正式解析使用現有 `parseProcess` 的來源 span，要求 IUT `sites` 中 processId/start/end/token 精確匹配。每次使用以 site.id 為 SD 訊息與事件穩定鍵（usage row 可有多個 site）；全程不使用序號猜測。來源不符、漏列或同位置多列明確拒絕。正式 ref 使用 process.references 的 id 與 targetProcessId，要有定義與明確參與者資料。
- 原生 F1 use 編輯直接寫回目前專案的官方 Library（條件變更使用 `splitUsage`，實參及個別綁定存在 site，保留其他使用）。更新在合法圖模型 commit 成功後發布；來源變動需重新生成。若 embedded library 是空白專案唯一的來源，匯入時載入該 Library；有資料的專案不任意覆寫。
- 同一 process 從正式 Library 再生時，保留能以穩定鍵解析的 F3/O 與 Coregion 關係；無法解析的既有範圍拒絕，不作破壞性猜測。驗證新 IUT site 插入前方後 GeneralOrdering 仍指向原 s2.send/s3.receive。
- IOD 原生新增 Inline SD 節點，使用與 standalone 完全相同的 SequenceWorkspace、模型、renderer、控制面板、SVG 匯出。節點 ID 所屬的快照獨立；不寫入 standalone 的瀏覽器存檔。支援 raw/Pretty/layout 匯入、編輯、重配、返回 IOD、SVG 縮圖、整個 IOD JSON 與 project snapshot 保存重開。舊 IOD 圖仍可讀。
- `python scripts/run_checks.py` 完整通過：112 檔、1210/1210 tests、TypeScript、Vite build。Linux Node 24.24.0、Python 3.12.16；Vite 保留既有 chunk size warning。
- 實際 Chromium 158.0.8127.0：A Case 5 與 Coregion；F Case 3、frame、execution、nested ref、重新配置、SVG；O 四種時間 CRUD、gate、重新配置、SVG；整合 Case 6 F3/O2/A 同圖修改及保存；正式 IUT 生成、guard/actual 回寫、Save Project/Smart Open、再生成；IOD inline 匯入密集 raw、編輯 timing、Auto Layout、Save JSON/Smart Open。全部 PASS（F/O Linux 暫時副本僅替換 executable 及輸出路徑）。
- 新增 [官方 IUT/Inline 模型測試](../../../tests/afo/integration/libraryProjection.test.js) 5/5、[官方真實瀏覽器](../../../tests/afo/integration/officialLibrary.cjs)、[Inline 真實瀏覽器](../../../tests/afo/integration/inline.cjs)。附最終階段 [IUT 畫面](../../../fixtures/afo/final-verification/official-library.png)、[IOD 畫面](../../../fixtures/afo/final-verification/inline.png)、[密集 SVG](../../../fixtures/afo/final-verification/cross-group.svg) 及 [畫面](../../../fixtures/afo/final-verification/cross-group.png)。

## 45 列驗收
下表「組內」三欄引用各組報告的實際資料，並非新跑過每一列全部手動操作的宣告。生成/直接建立與編輯/保存重開再生分別以 G/E/R 表示，✓ 為有組內證據，部分為部分操作，待驗為尚缺明確證據。F/O 的三欄為組內獨立驗收，不能將其解讀成所有跨組資料回寫通過。此報告補充新一輪的跨組驗收，不修改原報告。

|列|功能|G|E|R|最終交付備註|
|---|---|---|---|---|---|
|1|Participant lifeline|✓|✓|部分|GA：新增、改名、重排、刪除；新 PA 保留原參與者 ID，完整結構回寫待驗|
|2|Actor / boundary / control / entity / database|✓|✓|✓|GA：五角色投影、SVG role、個別角色修改及重開／再生|
|3|object : Type|✓|✓|✓|OT、BW：結構 ID、型別名、CRUD、重開與新 PA；正式 Structure Library 聯驗待驗|
|4|Synchronous call|✓|部分|部分|GA、BASE：實心箭頭；兩端、操作編輯的完整新 PA 待驗|
|5|Asynchronous call|✓|✓|✓|AK、BW：operationRefId、arguments，與 signal 同外觀而異語意|
|6|Asynchronous signal|✓|✓|✓|AK、BW：signalRefId、payload，獨立類別|
|7|Reply / return|✓|✓|✓|RU、GA：虛線、特定 call 使用 ID、回傳值與綁定；真實 IUT 欄位待聯驗|
|8|Self-message|✓|✓|部分|GA：同端點 sync／async／signal／reply，開放箭頭及虛線；跨 IUT 再生待驗|
|9|Create / destroy|✓|部分|部分|GA、BASE：生命線新起點與 X 終點、移動後匯出；全部生命週期編輯待驗|
|10|Found / lost|✓|部分|部分|GA、BASE：缺省端、實心圓、不額外建立生命線；直接建立及跨再生待驗|
|11|alt|✓|✓|待驗|AP、EC：三 guard、獨立訊息條件、空 guard；正式 PA 回寫待驗|
|12|opt|✓|部分|待驗|GA：原生範例、guard 編輯與重開；延續分支及新 PA 回寫待驗|
|13|par|✓|部分|部分|GA、AP、EC：獨立分支、巢狀成員；編輯後 PA 待驗|
|14|loop|✓|部分|待驗|GA、EC：guard、框、重開；內容更新及 PA 回寫待驗|
|15|Loop bounds|✓|✓|待驗|EC：min、max、僅 max、省略及無效值；PA 回寫待驗|
|16|break|✓|部分|待驗|GA：guard、框位移、保持成員及重開|
|17|critical|✓|部分|待驗|GA：operator、成員保持及重開；涵蓋生命線重新計算待驗|
|18|strict|✓|部分|部分|AP、GA：三種拼法、複合運算元、重複使用；ref 混合內容及 IUT 待 F2 聯驗|
|19|seq|✓|部分|部分|AP、GA：複合弱序由 SD 生成入口的官方 parser fallback 支援；共用文法整合及編輯回寫待驗|
|20|neg / assert|✓|部分|待驗|GA：各自運算子、assert guard、成員保持及重開|
|21|ignore / consider|✓|部分|待驗|GA、EC：編輯清單、不在內容內的 library ID；新 PA 回寫待驗|
|22|Guards / dividers / nesting|✓|部分|待驗|AP、EC：guard／分隔／巢狀／純 ref 成員，空分支與跨組 F2 ordered contents 聯驗待驗|
|23|Coregion|✓|✓|✓|CR、GA、BW：同線兩端、新增修改刪除、重開及新 PA；自訊息 receive 幾何修正；F3 事件鍵與 par 語意來源待聯驗|
|24|sd Name Frame|✓|✓|✓|F1、組合|
|25|Formal Parameters|✓|✓|✓|F1、組合|
|26|Message Labels / Guards|✓|✓|✓|F1|
|27|Signatures / Arguments / Results|✓|✓|✓|F1、組合|
|28|Interaction Use|✓|✓|✓|F2|
|29|Reference Inside Operand|✓|✓|✓|F2、案例 3|
|30|Mappings / Arguments / Returns|✓|✓|✓|F2、組合|
|31|Expand / Collapse / Navigate|✓|✓|✓|F2、案例 3|
|32|Send / Receive Occurrences|✓|✓|✓|F3、組合|
|33|Activation Bars|✓|✓|✓|F3、舊圖|
|34|Nested / Overlapping Activations|✓|✓|✓|F3、組合|
|35|Execution Start / Finish|✓|✓|✓|F3、組合|
|36|GeneralOrdering|✓|✓|✓|send、receive、循環拒絕、插入後身分|
|37|StateInvariant|✓|✓|✓|condition、生命線及事件位置|
|38|Continuation|✓|✓|✓|跨線覆蓋、對稱配對及解除|
|39|Formal / Actual Gates|✓|✓|✓|角色、邊、名稱、ref 範圍與配對|
|40|Time Observation|✓|✓|✓|名稱、單端點及引用保護|
|41|Time Constraint|✓|✓|✓|事件、觀察、公式及單位|
|42|Duration Observation|✓|✓|✓|起訖事件和名稱|
|43|Duration Constraint|✓|✓|✓|起訖、範圍、單位及無效值拒絕|
|44|General Constraints|✓|✓|✓|expression 與顯示文字、多目標|
|45|Explanatory Notes|✓|✓|✓|拖移、文字、改接、跨模組錨點及舊註記|

## 六項正式案例
|案例|最新實際證據|剩餘限制|
|---|---|---|
|1 複合弱序|afoProcess.test.js 三種 strict 拼法；正式 IUT 使用官方 parseProcess 完整投影 seq/par|舊 standalone-parser 舊入口仍有相容性限制；SD 新官方入口已可用|
|2 三個分支 guard|afoProcess.test.js 第三 guard 編輯保存、空 guard；訊息 condition 分開|尚未完成任意片段結構與 guard 重新序列化為官方 PA|
|3 重複 ref|F 組實際 Chrome 展開收合、獨立綁定與再生；正式 ref source binding 接入|從兩個不同正式 Process reference sites 全流程寫回未驗|
|4 ordering|crossGroup.test.js 本地插入；libraryProjection.test.js 官方 IUT 插入第一 site 後端點不變|外部編輯 process 必須同步提供正確 site spans；缺失不猜測|
|5 call / signal|A、F1 實際 Chrome 兩者分開編輯、重開、再生；正式 Library 的 condition/actuals 流程獨立驗證|公開 Library 來源的不同 Operation/Signal 完整結構驗收尚未逐項聯驗|
|6 密集互動|同一工作區 F3、O2、Coregion、gate、invariant、notes、ref 多重附著；Chrome 保存重開、SVG；同一 raw 在 IOD inline 真實編輯再生|全部可能排列的視覺品質、各種作用域的跨 PA 重新序列化、教師環境最終 demo 尚待驗|

## 未完成／不能宣告 45/45 的範圍

- 官方 PA 任意結構變更的自動回寫（新增／刪除、巢狀與任意 guard 等）缺少跨組正式序列化交易規範；不得自行發明 grammar 或以位置重建 IUT 語意。對可驗的單次 interaction guard、actuals 已使用 Group C 正式 API 寫回，並驗證其專案重開和重新生成。若使用外部 Process 更新，要求明確正確的 source anchors。
- 正式 Process reference 的逐次 argument/return、frame 或 operand 的跨 PA 更新的穩定 ID、結構庫與所有訊息種類完整聯驗仍待完成。現有 F2 模型 direct 操作與保存再生保留。
- A 的部分手動圖元建立、編輯與再生尚缺逐列端到端證據；未將部分／待驗偽裝為通過。時間約束不求值及不換算單位（作業排除時間驗證）。
- GitHub 遠端發佈與教師指定 PR 需要帳號寫入權限；以實際遠端 SHA 為交付依據。不要直接改 main 或教師 repo。

## 重現
```sh
npm ci
npm run typecheck
npm test -- tests/afo
npm test
npm run build
python scripts/run_checks.py
git diff --check
# NODE_PATH 設好 playwright-core 安裝位置
node tests/afo/integration/crossGroup.cjs
node tests/afo/integration/officialLibrary.cjs
node tests/afo/integration/inline.cjs
# 預設 Edge；Linux 可設 AFO_BROWSER_EXECUTABLE 為 Chromium 路徑。
```

原有 [Group A](Group-A.md)、[Group F](Group-F.md)、[Group O](Group-O.md)、[O2](O2.md) 與 [候選報告](AFO-Integration.md) 均保留歷史證據。
